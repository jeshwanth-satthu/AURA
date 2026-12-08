"""Planner Agent: decomposes natural-language goals into structured execution plans."""

from time import perf_counter
from typing import Any, Dict

from app.agents.nodes.common import check_cancelled, elapsed_ms
from app.agents.state import AgentContext, MultiAgentState
from app.models.task import ExecutionPlan, ExecutionStep
from app.services.gemini_service import GeminiTransientError


def make_planner_node(ctx: AgentContext):
    """Create the Planner Agent LangGraph node."""

    async def planner_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        if await check_cancelled(state, ctx):
            return {"cancelled": True, "status": "cancelled", "current_node": "cancelled"}

        started_perf = perf_counter()
        input_summary = f"Goal: {state['goal'][:140]}"
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="planner",
            action="plan_generation_started",
            status="started",
            details={"goal": state["goal"], "input_summary": input_summary},
            db=ctx.db,
        )

        system_instruction = (
            "You are AURA's Planner Agent. Convert the user's operational goal into a "
            "structured multi-agent execution plan. Assign each step's `assigned_agent` "
            "to one of: 'investigation', 'inventory', 'inventory_analysis', 'resolution', 'reviewer'. "
            "Use 'inventory_analysis' for catalog-wide inventory intelligence goals (low stock, "
            "below reorder threshold, zero stock, warehouse comparison, reorder quantities). "
            "Use 'investigation' + 'inventory' for specific customer order investigations. "
            "Classify each step's `risk_level` as 'low', 'medium', 'high', or 'critical'."
        )
        prompt = (
            f"Goal: {state['goal']}\n"
            f"Known order_id: {state.get('order_id') or 'none provided'}\n"
            f"Known sku: {state.get('sku') or 'none provided'}\n\n"
            'Return JSON: {"summary": str, "steps": [{"step_id": "step-1", '
            '"description": str, "assigned_agent": str, "risk_level": str}]}.'
        )

        try:
            raw = ctx.gemini.generate_structured_json(system_instruction, prompt)
            steps = [
                ExecutionStep(
                    step_id=str(item.get("step_id") or f"step-{idx + 1}"),
                    description=str(item.get("description", "Execute step")),
                    assigned_agent=_normalize_agent(item.get("assigned_agent")),
                    status="pending",
                    risk_level=_normalize_risk(item.get("risk_level")),
                )
                for idx, item in enumerate(raw.get("steps", []))
            ]
            if not steps:
                steps = _default_steps()

            plan = ExecutionPlan(
                summary=str(raw.get("summary") or f"Execution plan for: {state['goal']}"),
                steps=steps,
            ).model_dump()

            await ctx.repository.update_task(
                task_id,
                {"status": "running", "current_node": "planner", "plan": plan},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="planner",
                action="plan_generation_completed",
                status="completed",
                details={
                    "step_count": len(steps),
                    "duration_ms": elapsed_ms(started_perf),
                    "input_summary": input_summary,
                    "output_summary": plan["summary"],
                },
                db=ctx.db,
            )

            return {
                "status": "running",
                "current_node": "planner",
                "failed_node": None,
                "error": None,
                "iteration_count": state["iteration_count"] + 1,
                "plan": plan,
            }
        except GeminiTransientError as exc:
            if state["retry_count"] < state["max_retries"]:
                next_retry = state["retry_count"] + 1
                await ctx.repository.update_task(
                    task_id,
                    {
                        "status": "running",
                        "current_node": "planner",
                        "retry_count": next_retry,
                        "error": str(exc),
                    },
                    ctx.db,
                )
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="agent",
                    actor_name="planner",
                    action="plan_transient_retry",
                    status="retrying",
                    details={"retry_count": next_retry, "error": str(exc)},
                    db=ctx.db,
                )
                return {
                    "status": "running",
                    "current_node": "planner",
                    "failed_node": "planner",
                    "retry_count": next_retry,
                    "iteration_count": state["iteration_count"] + 1,
                    "error": str(exc),
                }

            await ctx.repository.update_task(
                task_id,
                {"status": "failed", "current_node": "planner", "error": str(exc)},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="planner",
                action="plan_generation_failed",
                status="failed",
                details={"error": str(exc)},
                db=ctx.db,
            )
            return {
                "status": "failed",
                "current_node": "planner",
                "failed_node": None,
                "iteration_count": state["iteration_count"] + 1,
                "error": str(exc),
            }
        except Exception as exc:  # noqa: BLE001
            await ctx.repository.update_task(
                task_id,
                {"status": "failed", "current_node": "planner", "error": str(exc)},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="planner",
                action="plan_generation_failed",
                status="failed",
                details={"error": str(exc)},
                db=ctx.db,
            )
            return {
                "status": "failed",
                "current_node": "planner",
                "iteration_count": state["iteration_count"] + 1,
                "error": str(exc),
            }

    return planner_node


def _normalize_agent(value: Any) -> str:
    allowed = {"investigation", "inventory", "inventory_analysis", "resolution", "reviewer"}
    candidate = str(value or "investigation").strip().lower()
    return candidate if candidate in allowed else "investigation"


def _normalize_risk(value: Any) -> str:
    allowed = {"low", "medium", "high", "critical"}
    candidate = str(value or "low").strip().lower()
    return candidate if candidate in allowed else "low"


def _default_steps() -> list[ExecutionStep]:
    return [
        ExecutionStep(
            step_id="step-1",
            description="Investigate order and shipment tracking events",
            assigned_agent="investigation",
            risk_level="low",
        ),
        ExecutionStep(
            step_id="step-2",
            description="Check replacement inventory availability in MongoDB",
            assigned_agent="inventory",
            risk_level="low",
        ),
        ExecutionStep(
            step_id="step-3",
            description="Recommend resolution and draft customer communication",
            assigned_agent="resolution",
            risk_level="medium",
        ),
        ExecutionStep(
            step_id="step-4",
            description="Verify evidence grounding and classify safety risk",
            assigned_agent="reviewer",
            risk_level="low",
        ),
    ]
