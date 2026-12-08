"""Shared helpers for AURA agent nodes."""

from time import perf_counter
from typing import Any, Dict, Optional

from app.agents.state import AgentContext, MultiAgentState


def elapsed_ms(start_perf: float) -> float:
    """Return rounded elapsed milliseconds since `start_perf`."""
    return round((perf_counter() - start_perf) * 1000, 2)


async def check_cancelled(state: MultiAgentState, ctx: AgentContext) -> bool:
    """Return True if the task was cancelled in state or persistence."""
    if state.get("cancelled"):
        return True
    return await ctx.repository.is_cancelled(state["task_id"], ctx.db)


def mark_plan_step(
    plan: Optional[Dict[str, Any]],
    agent_name: str,
    status: str,
    notes: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Return an updated copy of plan with steps assigned to `agent_name` updated."""
    if not plan:
        return plan
    updated_steps = []
    for step in plan.get("steps", []):
        step_copy = dict(step)
        if step_copy.get("assigned_agent") == agent_name:
            step_copy["status"] = status
            if notes is not None:
                step_copy["notes"] = notes
        updated_steps.append(step_copy)
    return {**plan, "steps": updated_steps}
