"""Predictive Inventory Intelligence (Module 4) with strict no-fabrication guards."""

from collections import defaultdict
from typing import Any, Dict, List, Optional

from app.tools.inventory_analytics import analyze_inventory_item

MIN_HISTORY_DAYS_FORECAST = 14
MIN_HISTORY_DAYS_SEASONAL = 28


def build_predictive_inventory_report(
    inventory_items: List[Dict[str, Any]],
    sales_history: Optional[List[Dict[str, Any]]] = None,
    supplier_records: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Generate demand forecasts and transfer/dead-stock insights only when sufficient history exists."""
    sales = sales_history or []
    suppliers = {
        str(s.get("sku", "")).strip(): s
        for s in (supplier_records or [])
        if str(s.get("sku", "")).strip()
    }

    sales_by_sku: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in sales:
        sku = str(row.get("sku") or "").strip()
        if sku:
            sales_by_sku[sku].append(row)

    missing_data: List[str] = []
    if not sales:
        missing_data.append(
            f"Historical sales records (`sales_history` with >= {MIN_HISTORY_DAYS_FORECAST} daily entries per SKU) are required for demand forecasting."
        )
    if not suppliers:
        missing_data.append(
            "Supplier lead-time records (`lead_time_days`, `safety_stock`) are optional/missing; lead-time-adjusted reorder targets are limited where absent."
        )

    sku_forecasts: List[Dict[str, Any]] = []
    warehouse_transfers: List[Dict[str, Any]] = []
    dead_stock_items: List[Dict[str, Any]] = []

    by_sku_warehouses: Dict[str, List[Dict[str, Any]]] = defaultdict(list)

    for item in inventory_items:
        base = analyze_inventory_item(item)
        sku = base["sku"]
        by_sku_warehouses[sku].append(base)
        sku_sales = sales_by_sku.get(sku, [])
        days_observed = len(sku_sales)

        supplier = suppliers.get(sku)
        lead_time_days = (
            int(supplier["lead_time_days"])
            if supplier and isinstance(supplier.get("lead_time_days"), (int, float))
            else None
        )

        if days_observed < MIN_HISTORY_DAYS_FORECAST:
            sku_forecasts.append(
                {
                    **base,
                    "forecast_available": False,
                    "days_of_history": days_observed,
                    "avg_daily_demand": None,
                    "predicted_30d_demand": None,
                    "estimated_days_remaining": None,
                    "stockout_risk": base["risk_level"],
                    "seasonal_trend": "unavailable",
                    "lead_time_days": lead_time_days,
                    "lead_time_reorder_qty": None,
                    "confidence": "unavailable",
                    "reason": (
                        f"Insufficient historical sales data ({days_observed}/{MIN_HISTORY_DAYS_FORECAST} days). "
                        "Forecasting is disabled to avoid manufacturing projections from static stock snapshots."
                    ),
                }
            )
            continue

        quantities = [max(0.0, float(r.get("units_sold", 0))) for r in sku_sales]
        avg_daily = sum(quantities) / len(quantities)
        predicted_30d = round(avg_daily * 30.0, 2)
        net_avail = max(0, int(base["net_available"]))
        est_days = round(net_avail / avg_daily, 1) if avg_daily > 0 else None

        # Simple first-half vs second-half trend
        mid = len(quantities) // 2
        first_avg = sum(quantities[:mid]) / max(1, mid)
        second_avg = sum(quantities[mid:]) / max(1, len(quantities) - mid)
        if first_avg == 0 and second_avg == 0:
            trend = "flat"
        elif second_avg > first_avg * 1.15:
            trend = "rising"
        elif second_avg < first_avg * 0.85:
            trend = "declining"
        else:
            trend = "stable"

        seasonal_trend = (
            trend if days_observed >= MIN_HISTORY_DAYS_SEASONAL else f"{trend} (short window < {MIN_HISTORY_DAYS_SEASONAL}d)"
        )

        eff_lead = lead_time_days if lead_time_days is not None else 7
        safety_stock = max(int(base["reorder_threshold"]), round(avg_daily * 3))
        lead_time_reorder = max(
            0, round((avg_daily * eff_lead) + safety_stock - net_avail)
        )

        if est_days is not None and est_days <= eff_lead:
            stockout_risk = "critical"
        elif est_days is not None and est_days <= eff_lead * 2:
            stockout_risk = "high"
        elif avg_daily < 0.05 and base["available_qty"] > 0:
            stockout_risk = "low"
            dead_stock_items.append(
                {
                    "sku": sku,
                    "warehouse": base["warehouse"],
                    "available_qty": base["available_qty"],
                    "avg_daily_demand": round(avg_daily, 4),
                    "classification": "dead_or_slow_moving",
                }
            )
        else:
            stockout_risk = base["risk_level"]

        sku_forecasts.append(
            {
                **base,
                "forecast_available": True,
                "days_of_history": days_observed,
                "avg_daily_demand": round(avg_daily, 3),
                "predicted_30d_demand": predicted_30d,
                "estimated_days_remaining": est_days,
                "stockout_risk": stockout_risk,
                "seasonal_trend": seasonal_trend,
                "lead_time_days": lead_time_days,
                "lead_time_reorder_qty": lead_time_reorder,
                "confidence": "high" if days_observed >= 28 else "moderate",
                "reason": (
                    f"Computed from {days_observed} daily sales entries "
                    f"(avg_daily={round(avg_daily, 3)}, lead_time={eff_lead}d, safety_stock={safety_stock})."
                ),
            }
        )

    # Multi-warehouse transfer candidates when same SKU has surplus in one warehouse and deficit in another
    for sku, entries in by_sku_warehouses.items():
        if len(entries) < 2:
            continue
        surplus = [e for e in entries if e["net_available"] > max(1, e["reorder_threshold"] * 2)]
        deficit = [e for e in entries if e["is_below_threshold"] or e["available_qty"] <= 0]
        for d_item in deficit:
            for s_item in surplus:
                transferable = max(0, s_item["net_available"] - s_item["reorder_threshold"])
                if transferable > 0:
                    needed = max(1, d_item["recommended_reorder_qty"])
                    warehouse_transfers.append(
                        {
                            "sku": sku,
                            "from_warehouse": s_item["warehouse"],
                            "to_warehouse": d_item["warehouse"],
                            "suggested_qty": min(transferable, needed),
                            "read_only": True,
                            "requires_approval": True,
                        }
                    )

    any_forecast_available = any(item["forecast_available"] for item in sku_forecasts)
    return {
        "forecast_available": any_forecast_available,
        "status": "ready" if any_forecast_available else "insufficient_historical_data",
        "data_period_days": max((len(v) for v in sales_by_sku.values()), default=0),
        "minimum_required_days": MIN_HISTORY_DAYS_FORECAST,
        "methodology": (
            "Moving daily demand average with first-half/second-half trend comparison, "
            "lead-time safety-stock buffer, and net-available coverage."
        ),
        "assumptions": [
            "Read-only advisory output; no purchase orders or inventory mutations are executed automatically.",
            "Forecasting is withheld whenever a SKU has fewer than 14 daily historical sales records.",
        ],
        "missing_data": missing_data,
        "total_skus_evaluated": len(sku_forecasts),
        "items": sku_forecasts,
        "dead_stock_items": dead_stock_items,
        "warehouse_transfers": warehouse_transfers,
        "requires_human_approval": True,
    }
