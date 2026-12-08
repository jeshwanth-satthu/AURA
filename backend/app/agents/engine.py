"""LangGraph multi-agent orchestration engine for AURA."""

from typing import Optional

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
from app.services.gemini_service import GeminiService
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
    if "investigation" in agents_in_plan or state.get("order_id"):
        return "investigation"
    if "inventory_analysis" in agents_in_plan:
        return "inventory_analysis"
    if "inventory" in agents_in_plan or state.get("sku"):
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


def build_multi_agent_graph(ctx: AgentContext):
    """Build and compile the 5-agent AURA LangGraph workflow."""
    builder = StateGraph(MultiAgentState)
    builder.add_node("planner", make_planner_node(ctx))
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
            "investigation": "investigation",
            "inventory": "inventory",
            "inventory_analysis": "inventory_analysis",
            "resolution": "resolution",
            END: END,
        },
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
) -> MultiAgentState:
    """Execute the compiled multi-agent LangGraph workflow for a task."""
    max_iterations = 6 + (max_retries * 2)
    restrictions = (
        action_restrictions
        if action_restrictions is not None
        else extract_action_restrictions(goal).model_dump()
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
        "plan": None,
        "investigation": None,
        "inventory": None,
        "inventory_report": None,
        "resolution": None,
        "review": None,
        "error": None,
    }
    return await graph.ainvoke(
        initial_state,
        config={"recursion_limit": max_iterations + 5},
    )
