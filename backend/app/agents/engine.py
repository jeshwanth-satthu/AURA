"""LangGraph multi-agent orchestration engine for AURA (with parallel branches & memory)."""

import asyncio
from typing import Any, Dict, List, Optional

from langgraph.graph import END, START, StateGraph
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.agents.nodes.investigation import make_investigation_node
from app.agents.nodes.inventory import make_inventory_node
from app.agents.nodes.inventory_analysis import make_inventory_analysis_node
from app.agents.nodes.planner import make_planner_node
from app.agents.nodes.resolution import make_resolution_node
from app.agents.nodes.reviewer import make_reviewer_node
from app.agents.state import AgentContext, MultiAgentState
from app.db.task_repository import TaskRepository, task_repository
from app.models.memory import CreateMemoryRequest
from app.services.gemini_service import GeminiService
from app.services.memory_service import memory_service
from app.tools.policy import extract_action_restrictions
from app.tools.shipment import SeededShipmentTrackingAdapter, ShipmentTrackingAdapter


def _should_halt(state: MultiAgentState) -> bool:
    return (
        bool(state.get("cancelled"))
        or state.get("status") in {"failed", "cancelled"}
        or state.get("iteration_count", 0) >= state.get("max_iterations", 15)
    )


def _route_after_planner(state: MultiAgentState) -> str:
    if _should_halt(state):
        return END
    if state.get("failed_node") == "planner" and state.get("status") == "running":
        return "planner"
    plan = state.get("plan") or {}
    agents_in_plan = {
        step.get("assigned_agent") for step in plan.get("steps", [])
    }
    needs_investigation = "investigation" in agents_in_plan or bool(state.get("order_id"))
    needs_inventory = "inventory" in agents_in_plan or bool(state.get("sku"))
    # Parallelize only when both branches have independent inputs (explicit SKU provided);
    # if SKU must be discovered from investigation's order lookup, run sequentially.
    if needs_investigation and needs_inventory and bool(state.get("sku")):
        return "parallel_evidence"
    if needs_investigation:
        return "investigation"
    if "inventory_analysis" in agents_in_plan:
        return "inventory_analysis"
    if needs_inventory:
        return "inventory"
    return "resolution"


def _route_after_investigation(state: MultiAgentState) -> str:
    if _should_halt(state):
        return END
    plan = state.get("plan") or {}
    agents_in_plan = {
        step.get("assigned_agent") for step in plan.get("steps", [])
    }
    if "inventory" in agents_in_plan or state.get("sku"):
        return "inventory"
    return "resolution"


def _route_after_inventory(state: MultiAgentState) -> str:
    if _should_halt(state):
        return END
    return "resolution"


def _route_after_inventory_analysis(state: MultiAgentState) -> str:
    if _should_halt(state):
        return END
    if state.get("failed_node") == "inventory_analysis" and state.get("status") == "running":
        return "inventory_analysis"
    return "resolution"


def _route_after_resolution(state: MultiAgentState) -> str:
    if _should_halt(state):
        return END
    if state.get("failed_node") == "resolution" and state.get("status") == "running":
        return "resolution"
    return "reviewer"


def _route_after_reviewer(state: MultiAgentState) -> str:
    if _should_halt(state):
        return END
    if state.get("failed_node") == "reviewer" and state.get("status") == "running":
        return "reviewer"
    review = state.get("review") or {}
    if review.get("approved"):
        return END
    if state.get("status") == "running" and state.get("retry_count", 0) <= state.get(
        "max_retries", 2
    ):
        return "resolution"
    return END


def _make_parallel_evidence_node(ctx: AgentContext):
    """Execute independent investigation and inventory branches concurrently and synchronize."""
    investigate_fn = make_investigation_node(ctx)
    inventory_fn = make_inventory_node(ctx)

    async def parallel_evidence_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        org_id = state.get("org_id", "default_org")
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="system",
            actor_name="orchestrator",
            action="parallel_execution_started",
            status="running",
            details={"branches": ["investigation", "inventory"]},
            db=ctx.db,
            org_id=org_id,
        )

        async def _run_branches():
            return await asyncio.gather(
                investigate_fn(dict(state)),  # type: ignore[arg-type]
                inventory_fn(dict(state)),    # type: ignore[arg-type]
            )

        inv_res, stock_res = await asyncio.wait_for(_run_branches(), timeout=45.0)
        merged: Dict[str, Any] = {
            "parallel_branches": ["investigation", "inventory"],
            "investigation": inv_res.get("investigation"),
            "inventory": stock_res.get("inventory"),
            "current_node": "resolution",
            "iteration_count": max(
                inv_res.get("iteration_count", state.get("iteration_count", 0)),
                stock_res.get("iteration_count", state.get("iteration_count", 0)),
            ),
        }
        if inv_res.get("cancelled") or stock_res.get("cancelled"):
            merged["cancelled"] = True
            merged["status"] = "cancelled"
        elif inv_res.get("status") == "failed" or stock_res.get("status") == "failed":
            merged["status"] = "failed"
            merged["error"] = inv_res.get("error") or stock_res.get("error")

        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="system",
            actor_name="orchestrator",
            action="parallel_execution_completed",
            status="completed",
            details={"branches": ["investigation", "inventory"]},
            db=ctx.db,
            org_id=org_id,
        )
        return merged

    return parallel_evidence_node


def build_multi_agent_graph(ctx: AgentContext):
    """Build and compile the AURA LangGraph workflow with parallel branch support."""
    builder = StateGraph(MultiAgentState)
    builder.add_node("planner", make_planner_node(ctx))
    builder.add_node("parallel_evidence", _make_parallel_evidence_node(ctx))
    builder.add_node("investigation", make_investigation_node(ctx))
    builder.add_node("inventory", make_inventory_node(ctx))
    builder.add_node("inventory_analysis", make_inventory_analysis_node(ctx))
    builder.add_node("resolution", make_resolution_node(ctx))
    builder.add_node("reviewer", make_reviewer_node(ctx))

    builder.add_edge(START, "planner")
    builder.add_conditional_edges(
        "planner",
        _route_after_planner,
        {
            "planner": "planner",
            "parallel_evidence": "parallel_evidence",
            "investigation": "investigation",
            "inventory": "inventory",
            "inventory_analysis": "inventory_analysis",
            "resolution": "resolution",
            END: END,
        },
    )
    builder.add_conditional_edges(
        "parallel_evidence",
        lambda s: END if _should_halt(s) else "resolution",
        {"resolution": "resolution", END: END},
    )
    builder.add_conditional_edges(
        "investigation",
        _route_after_investigation,
        {
            "inventory": "inventory",
            "resolution": "resolution",
            END: END,
        },
    )
    builder.add_conditional_edges(
        "inventory",
        _route_after_inventory,
        {"resolution": "resolution", END: END},
    )
    builder.add_conditional_edges(
        "inventory_analysis",
        _route_after_inventory_analysis,
        {"inventory_analysis": "inventory_analysis", "resolution": "resolution", END: END},
    )
    builder.add_conditional_edges(
        "resolution",
        _route_after_resolution,
        {"resolution": "resolution", "reviewer": "reviewer", END: END},
    )
    builder.add_conditional_edges(
        "reviewer",
        _route_after_reviewer,
        {"reviewer": "reviewer", "resolution": "resolution", END: END},
    )

    return builder.compile()


async def run_multi_agent_task(
    task_id: str,
    goal: str,
    gemini: GeminiService,
    db: Optional[AsyncIOMotorDatabase],
    order_id: Optional[str] = None,
    sku: Optional[str] = None,
    max_retries: int = 2,
    action_restrictions: Optional[dict] = None,
    repository: TaskRepository = task_repository,
    shipment_adapter: Optional[ShipmentTrackingAdapter] = None,
    org_id: str = "default_org",
) -> MultiAgentState:
    """Execute the compiled multi-agent LangGraph workflow for a task."""
    max_iterations = 6 + (max_retries * 2)
    restrictions = (
        action_restrictions
        if action_restrictions is not None
        else extract_action_restrictions(goal).model_dump()
    )

    retrieved = await memory_service.retrieve_relevant_memories(
        org_id=org_id, query_text=goal, db=db, limit=5
    )
    retrieved_payload = [
        {
            "memory_id": r.item.memory_id,
            "title": r.item.title,
            "memory_type": r.item.memory_type,
            "verified_fact": r.item.verified_fact,
            "relevance_score": r.relevance_score,
            "retrieval_mode": r.retrieval_mode,
        }
        for r in retrieved
    ]
    if retrieved_payload:
        await repository.append_event(
            task_id=task_id,
            actor_type="system",
            actor_name="memory_service",
            action="memory_retrieved",
            status="completed",
            details={
                "count": len(retrieved_payload),
                "retrieval_mode": retrieved_payload[0]["retrieval_mode"],
                "memory_ids": [m["memory_id"] for m in retrieved_payload],
            },
            db=db,
            org_id=org_id,
        )

    ctx = AgentContext(
        gemini=gemini,
        db=db,
        repository=repository,
        shipment_adapter=shipment_adapter or SeededShipmentTrackingAdapter(),
    )
    graph = build_multi_agent_graph(ctx)
    initial_state: MultiAgentState = {
        "task_id": task_id,
        "org_id": org_id,
        "goal": goal,
        "order_id": order_id,
        "sku": sku,
        "status": "running",
        "current_node": "planner",
        "failed_node": None,
        "retry_count": 0,
        "max_retries": max_retries,
        "iteration_count": 0,
        "max_iterations": max_iterations,
        "cancelled": False,
        "requires_human_approval": False,
        "action_restrictions": restrictions,
        "retrieved_memories": retrieved_payload,
        "parallel_branches": [],
        "plan": None,
        "investigation": None,
        "inventory": None,
        "inventory_report": None,
        "resolution": None,
        "review": None,
        "error": None,
    }
    final_state = await graph.ainvoke(
        initial_state,
        config={"recursion_limit": max_iterations + 5},
    )

    resolution = final_state.get("resolution") or {}
    review = final_state.get("review") or {}
    if review.get("approved") and resolution.get("recommended_action"):
        stored = await memory_service.create_memory(
            org_id=org_id,
            payload=CreateMemoryRequest(
                memory_type="short_term",
                title=f"Task {task_id[:8]} outcome",
                content=str(resolution.get("recommended_action"))[:400],
                source_task_id=task_id,
                verified_fact=False,
                ttl_hours=168,
            ),
            created_by="agent_engine",
            provenance=f"task:{task_id}",
            db=db,
        )
        await repository.append_event(
            task_id=task_id,
            actor_type="system",
            actor_name="memory_service",
            action="memory_stored",
            status="completed",
            details={"memory_id": stored.memory_id, "memory_type": stored.memory_type},
            db=db,
            org_id=org_id,
        )

    return final_state
