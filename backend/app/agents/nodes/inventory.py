"""Inventory Agent: queries MongoDB inventory to check replacement stock."""

import re
from time import perf_counter
from typing import Any, Dict, List, Optional

from app.agents.nodes.common import check_cancelled, elapsed_ms, mark_plan_step
from app.agents.state import AgentContext, MultiAgentState
from app.models.task import InventoryFindings
from app.tools.inventory import lookup_inventory
from app.tools.orders import ToolValidationError

_SKU_REGEX = re.compile(r"\b(SKU-[A-Za-z0-9_-]+)\b", re.IGNORECASE)


def _extract_sku(state: MultiAgentState) -> Optional[str]:
    if state.get("sku"):
        return state["sku"]
    inv = state.get("investigation") or {}
    order = inv.get("order") or {}
    if order.get("sku"):
        return str(order["sku"])
    match = _SKU_REGEX.search(state["goal"])
    return match.group(1) if match else None


def make_inventory_node(ctx: AgentContext):
    """Create the Inventory Agent LangGraph node."""

    async def inventory_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        if await check_cancelled(state, ctx):
            return {"cancelled": True, "status": "cancelled", "current_node": "cancelled"}

        started_perf = perf_counter()
        sku = _extract_sku(state)
        input_summary = f"SKU: {sku or 'none extracted'}"
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="inventory",
            action="inventory_check_started",
            status="started",
            details={"input_summary": input_summary},
            db=ctx.db,
        )
        inv_result: Dict[str, Any] = {
            "found": False,
            "in_stock": False,
            "available_qty": 0,
            "item": None,
            "error": None,
        }
        evidence_refs: List[str] = []

        if sku:
            try:
                inv_result = await lookup_inventory(sku, ctx.db)
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="tool",
                    actor_name="lookup_inventory",
                    action="mongodb_inventory_lookup",
                    status="completed" if inv_result["found"] else "not_found",
                    details={
                        "sku": sku,
                        "in_stock": inv_result["in_stock"],
                        "available_qty": inv_result["available_qty"],
                        "error": inv_result.get("error"),
                    },
                    db=ctx.db,
                )
                if inv_result["found"]:
                    evidence_refs.append(f"mongodb:inventory:{sku}")
            except ToolValidationError as exc:
                inv_result["error"] = str(exc)
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="tool",
                    actor_name="lookup_inventory",
                    action="mongodb_inventory_lookup",
                    status="validation_error",
                    details={"sku": sku, "error": str(exc)},
                    db=ctx.db,
                )

        try:
            synth = ctx.gemini.generate_structured_json(
                system_instruction=(
                    "You are AURA's Inventory Agent. Summarize replacement stock status "
                    "using ONLY the provided MongoDB inventory lookup result."
                ),
                prompt=(
                    f"SKU: {sku or 'none'}\n"
                    f"Inventory lookup result: {inv_result}\n\n"
                    'Return JSON: {"summary": str}.'
                ),
            )
            summary = str(synth.get("summary") or "Inventory check completed.")
        except Exception as exc:  # noqa: BLE001
            summary = f"Inventory lookup completed; synthesis fallback ({exc})."

        findings = InventoryFindings(
            sku=sku,
            in_stock=bool(inv_result.get("in_stock")),
            available_qty=int(inv_result.get("available_qty", 0)),
            item=inv_result.get("item"),
            summary=summary,
            evidence_refs=evidence_refs,
        ).model_dump()

        updated_plan = mark_plan_step(
            state.get("plan"),
            "inventory",
            "completed",
            notes=f"In stock: {findings['in_stock']} (qty={findings['available_qty']})",
        )

        await ctx.repository.update_task(
            task_id,
            {
                "current_node": "inventory",
                "sku": sku,
                "plan": updated_plan,
                "inventory": findings,
            },
            ctx.db,
        )
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="inventory",
            action="inventory_check_completed",
            status="completed",
            details={
                "sku": sku,
                "in_stock": findings["in_stock"],
                "available_qty": findings["available_qty"],
                "duration_ms": elapsed_ms(started_perf),
                "input_summary": input_summary,
                "output_summary": findings["summary"],
            },
            db=ctx.db,
        )

        return {
            "current_node": "inventory",
            "sku": sku,
            "iteration_count": state["iteration_count"] + 1,
            "plan": updated_plan,
            "inventory": findings,
        }

    return inventory_node
