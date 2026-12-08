"""Investigation Agent: retrieves order records and shipment tracking events."""

import re
from time import perf_counter
from typing import Any, Dict, List, Optional

from app.agents.nodes.common import check_cancelled, elapsed_ms, mark_plan_step
from app.agents.state import AgentContext, MultiAgentState
from app.models.task import InvestigationFindings, ShipmentEvent
from app.tools.orders import ToolValidationError, lookup_order

_ORDER_REGEX = re.compile(r"\b(ORD-[A-Za-z0-9_-]+)\b", re.IGNORECASE)
_ORDER_NUM_REGEX = re.compile(r"\border\s*#?\s*([A-Za-z0-9_-]+)\b", re.IGNORECASE)
_TRK_REGEX = re.compile(r"\b(TRK-[A-Za-z0-9_-]+)\b", re.IGNORECASE)


def _extract_order_id(state: MultiAgentState) -> Optional[str]:
    if state.get("order_id"):
        return state["order_id"]
    match = _ORDER_REGEX.search(state["goal"])
    if match:
        return match.group(1).upper()
    num_match = _ORDER_NUM_REGEX.search(state["goal"])
    if num_match:
        raw = num_match.group(1).upper()
        return raw if raw.startswith("ORD-") else f"ORD-{raw}"
    return None


def _extract_tracking_from_goal(goal: str) -> Optional[str]:
    match = _TRK_REGEX.search(goal)
    return match.group(1) if match else None


def make_investigation_node(ctx: AgentContext):
    """Create the Investigation Agent LangGraph node."""

    async def investigation_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        if await check_cancelled(state, ctx):
            return {"cancelled": True, "status": "cancelled", "current_node": "cancelled"}

        started_perf = perf_counter()
        order_id = _extract_order_id(state)
        input_summary = f"Order ID: {order_id or 'none extracted'}"
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="investigation",
            action="investigation_started",
            status="started",
            details={"input_summary": input_summary},
            db=ctx.db,
        )
        order_result: Dict[str, Any] = {"found": False, "order": None, "error": None}
        evidence_refs: List[str] = []

        if order_id:
            try:
                order_result = await lookup_order(order_id, ctx.db)
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="tool",
                    actor_name="lookup_order",
                    action="mongodb_order_lookup",
                    status="completed" if order_result["found"] else "not_found",
                    details={
                        "order_id": order_id,
                        "found": order_result["found"],
                        "error": order_result.get("error"),
                    },
                    db=ctx.db,
                )
                if order_result["found"]:
                    evidence_refs.append(f"mongodb:orders:{order_id}")
            except ToolValidationError as exc:
                order_result = {"found": False, "order": None, "error": str(exc)}
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="tool",
                    actor_name="lookup_order",
                    action="mongodb_order_lookup",
                    status="validation_error",
                    details={"order_id": order_id, "error": str(exc)},
                    db=ctx.db,
                )

        order_doc = order_result.get("order") or {}
        tracking_number = order_doc.get("tracking_number") or _extract_tracking_from_goal(
            state["goal"]
        )
        shipment_events: List[ShipmentEvent] = []

        if tracking_number:
            try:
                trk_res = ctx.shipment_adapter.get_events(tracking_number)
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="tool",
                    actor_name=ctx.shipment_adapter.adapter_name,
                    action="shipment_tracking_lookup",
                    status="completed" if trk_res["found"] else "not_found",
                    details={
                        "tracking_number": tracking_number,
                        "event_count": len(trk_res["events"]),
                        "seeded": trk_res.get("seeded", True),
                    },
                    db=ctx.db,
                )
                shipment_events = [ShipmentEvent(**ev) for ev in trk_res["events"]]
                if shipment_events:
                    evidence_refs.append(f"shipment:{tracking_number}")
            except ToolValidationError as exc:
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="tool",
                    actor_name=ctx.shipment_adapter.adapter_name,
                    action="shipment_tracking_lookup",
                    status="validation_error",
                    details={"tracking_number": tracking_number, "error": str(exc)},
                    db=ctx.db,
                )

        # Synthesize grounded findings via Gemini
        try:
            synth = ctx.gemini.generate_structured_json(
                system_instruction=(
                    "You are AURA's Investigation Agent. Summarize ONLY facts present in the "
                    "provided order record and shipment events. Do not invent order details."
                ),
                prompt=(
                    f"Goal: {state['goal']}\n"
                    f"Order lookup result: {order_result}\n"
                    f"Shipment events: {[ev.model_dump() for ev in shipment_events]}\n\n"
                    'Return JSON: {"summary": str}.'
                ),
            )
            summary = str(synth.get("summary") or "Investigation completed.")
        except Exception as exc:  # noqa: BLE001
            summary = f"Investigation data gathered; synthesis fallback ({exc})."

        inferred_sku = state.get("sku") or order_doc.get("sku")
        findings = InvestigationFindings(
            order_id=order_id,
            order_found=bool(order_result.get("found")),
            order=order_result.get("order"),
            tracking_number=tracking_number,
            shipment_events=shipment_events,
            summary=summary,
            evidence_refs=evidence_refs,
        ).model_dump()

        updated_plan = mark_plan_step(
            state.get("plan"),
            "investigation",
            "completed",
            notes=f"Evidence refs: {len(evidence_refs)}",
        )

        await ctx.repository.update_task(
            task_id,
            {
                "current_node": "investigation",
                "sku": inferred_sku,
                "plan": updated_plan,
                "investigation": findings,
            },
            ctx.db,
        )
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="investigation",
            action="investigation_completed",
            status="completed",
            details={
                "order_found": findings["order_found"],
                "evidence_refs": evidence_refs,
                "duration_ms": elapsed_ms(started_perf),
                "input_summary": input_summary,
                "output_summary": findings["summary"],
            },
            db=ctx.db,
        )

        return {
            "current_node": "investigation",
            "sku": inferred_sku,
            "iteration_count": state["iteration_count"] + 1,
            "plan": updated_plan,
            "investigation": findings,
        }

    return investigation_node
