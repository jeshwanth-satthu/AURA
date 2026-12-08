"""Inventory Analysis Agent: analyzes MongoDB inventory for stock risk, warehouse comparison, and reorder recommendations."""

from time import perf_counter
from typing import Any, Dict, List

from app.agents.nodes.common import check_cancelled, elapsed_ms, mark_plan_step
from app.agents.state import AgentContext, MultiAgentState
from app.models.task import InventoryIntelligenceReport
from app.services.gemini_service import GeminiTransientError
from app.tools.inventory import list_inventory_records
from app.tools.inventory_analytics import analyze_inventory_catalog


def make_inventory_analysis_node(ctx: AgentContext):
    """Create the Inventory Analysis Agent LangGraph node."""

    async def inventory_analysis_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        if await check_cancelled(state, ctx):
            return {"cancelled": True, "status": "cancelled", "current_node": "cancelled"}

        started_perf = perf_counter()
        input_summary = f"Catalog inventory analysis for goal: {state['goal'][:120]}"
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="inventory_analysis",
            action="inventory_analysis_started",
            status="started",
            details={"input_summary": input_summary},
            db=ctx.db,
        )

        scan_result = await list_inventory_records(ctx.db)
        raw_items: List[Dict[str, Any]] = scan_result.get("items", [])

        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="tool",
            actor_name="list_inventory_records",
            action="mongodb_inventory_scan",
            status="completed" if scan_result.get("found") else "empty",
            details={
                "count": len(raw_items),
                "source": "mongodb",
                "error": scan_result.get("error"),
            },
            db=ctx.db,
        )

        analyses, warehouse_summary = analyze_inventory_catalog(raw_items)
        evidence_refs = [f"mongodb:inventory:{item['sku']}" for item in analyses]
        if not evidence_refs:
            evidence_refs = ["mongodb:inventory:catalog_empty"]

        zero_count = sum(1 for a in analyses if a["stock_status"] == "zero_stock")
        low_only_count = sum(
            1
            for a in analyses
            if a["stock_status"] in {"below_threshold", "at_threshold"}
        )
        below_threshold_count = sum(1 for a in analyses if a["is_below_threshold"])
        sufficient_count = sum(1 for a in analyses if a["stock_status"] == "sufficient")
        missing_count = sum(1 for a in analyses if a["missing_fields"])
        restrictions = state.get("action_restrictions") or {}
        read_only_mode = bool(
            restrictions.get("no_purchase_orders")
            or restrictions.get("no_inventory_modification")
            or restrictions.get("no_external_actions")
        )

        default_recs = [
            (
                f"Suggestion only (no PO created): reorder {a['recommended_reorder_qty']} units of {a['sku']} "
                f"for warehouse {a['warehouse']} ({a['calculation_explanation']})."
                if read_only_mode
                else f"Recommend reordering {a['recommended_reorder_qty']} units of {a['sku']} "
                f"for warehouse {a['warehouse']} ({a['calculation_explanation']})."
            )
            for a in analyses
            if a["recommended_reorder_qty"] > 0
        ]

        summary = (
            f"Analyzed {len(analyses)} inventory SKUs: {zero_count} zero-stock, "
            f"{low_only_count} low-stock (above zero), {below_threshold_count} total below reorder threshold, "
            f"{sufficient_count} sufficient."
            if analyses
            else (scan_result.get("error") or "No inventory records found in MongoDB.")
        )
        recommendations = default_recs

        if analyses:
            try:
                synth = ctx.gemini.generate_structured_json(
                    system_instruction=(
                        "You are AURA's Inventory Intelligence Agent. Summarize the "
                        "calculated MongoDB inventory findings, warehouse comparisons, "
                        "and reorder recommendations. Cite exact SKUs, warehouses, and "
                        "quantities from the provided calculations. Never invent SKUs or "
                        "stock numbers, and never claim a purchase order was placed."
                    ),
                    prompt=(
                        f"Goal: {state['goal']}\n"
                        f"Calculated Item Analyses: {analyses}\n"
                        f"Warehouse Comparison: {warehouse_summary}\n\n"
                        'Return JSON: {"summary": str, "recommendations": [str]}.'
                    ),
                )
                if synth.get("summary"):
                    summary = str(synth["summary"])
                if isinstance(synth.get("recommendations"), list) and synth["recommendations"]:
                    recommendations = [str(r) for r in synth["recommendations"]]
            except GeminiTransientError as exc:
                if state["retry_count"] < state["max_retries"]:
                    next_retry = state["retry_count"] + 1
                    await ctx.repository.update_task(
                        task_id,
                        {
                            "status": "running",
                            "current_node": "inventory_analysis",
                            "retry_count": next_retry,
                            "error": str(exc),
                        },
                        ctx.db,
                    )
                    await ctx.repository.append_event(
                        task_id=task_id,
                        actor_type="agent",
                        actor_name="inventory_analysis",
                        action="inventory_analysis_transient_retry",
                        status="retrying",
                        details={"retry_count": next_retry, "error": str(exc)},
                        db=ctx.db,
                    )
                    return {
                        "status": "running",
                        "current_node": "inventory_analysis",
                        "failed_node": "inventory_analysis",
                        "retry_count": next_retry,
                        "iteration_count": state["iteration_count"] + 1,
                        "error": str(exc),
                    }
            except Exception:  # noqa: BLE001
                # Keep deterministic summary/recommendations if synthesis fails
                pass

        report = InventoryIntelligenceReport(
            total_skus_analyzed=len(analyses),
            zero_stock_count=zero_count,
            low_stock_only_count=low_only_count,
            below_threshold_count=below_threshold_count,
            sufficient_stock_count=sufficient_count,
            missing_fields_count=missing_count,
            items=analyses,  # type: ignore[arg-type]
            warehouse_comparison=warehouse_summary,  # type: ignore[arg-type]
            recommendations=recommendations,
            requires_human_approval=not read_only_mode,
            summary=summary,
            evidence_refs=evidence_refs,
        ).model_dump()

        updated_plan = mark_plan_step(
            state.get("plan"),
            "inventory_analysis",
            "completed",
            notes=f"Analyzed {len(analyses)} SKUs; {zero_count} zero-stock, {below_threshold_count} below-threshold",
        )

        await ctx.repository.update_task(
            task_id,
            {
                "status": "running",
                "current_node": "inventory_analysis",
                "error": None,
                "plan": updated_plan,
                "inventory_report": report,
            },
            ctx.db,
        )
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="inventory_analysis",
            action="inventory_analysis_completed",
            status="completed",
            details={
                "total_skus_analyzed": len(analyses),
                "zero_stock_count": zero_count,
                "low_stock_only_count": low_only_count,
                "below_threshold_count": below_threshold_count,
                "duration_ms": elapsed_ms(started_perf),
                "input_summary": input_summary,
                "output_summary": summary,
            },
            db=ctx.db,
        )

        return {
            "status": "running",
            "current_node": "inventory_analysis",
            "failed_node": None,
            "error": None,
            "iteration_count": state["iteration_count"] + 1,
            "plan": updated_plan,
            "inventory_report": report,
        }

    return inventory_analysis_node
