"""Deterministic inventory risk, warehouse comparison, and reorder calculations."""

from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple


def _parse_optional_int(
    item: Dict[str, Any], key: str, missing_fields: List[str]
) -> int:
    raw = item.get(key)
    if raw is None or isinstance(raw, bool):
        missing_fields.append(key)
        return 0
    try:
        return int(raw)
    except (TypeError, ValueError):
        missing_fields.append(key)
        return 0


def analyze_inventory_item(item: Dict[str, Any]) -> Dict[str, Any]:
    """Calculate stock risk and reorder quantity from real MongoDB inventory fields."""
    missing_fields: List[str] = []
    sku = str(item.get("sku") or "").strip()
    if not sku:
        sku = "UNKNOWN_SKU"
        missing_fields.append("sku")

    name = str(item.get("name") or "").strip() or None
    warehouse = str(item.get("warehouse") or "").strip()
    if not warehouse:
        warehouse = "unassigned"
        missing_fields.append("warehouse")

    available_qty = _parse_optional_int(item, "available_qty", missing_fields)
    reserved_qty = _parse_optional_int(item, "reserved_qty", missing_fields)
    reorder_threshold = _parse_optional_int(item, "reorder_threshold", missing_fields)

    net_available = available_qty - reserved_qty
    is_below_threshold = reorder_threshold > 0 and (
        available_qty < reorder_threshold or net_available < reorder_threshold
    )

    if available_qty <= 0:
        stock_status = "zero_stock"
        risk_level = "critical"
    elif is_below_threshold:
        stock_status = "below_threshold"
        risk_level = "high"
    elif reorder_threshold > 0 and available_qty == reorder_threshold:
        stock_status = "at_threshold"
        risk_level = "medium"
    elif missing_fields:
        stock_status = "incomplete_data"
        risk_level = "medium"
    else:
        stock_status = "sufficient"
        risk_level = "low"

    recommended_reorder_qty = 0
    if stock_status in {"zero_stock", "below_threshold", "at_threshold"}:
        target_buffer = max(
            reorder_threshold * 2,
            reorder_threshold + max(0, reserved_qty),
            1,
        )
        recommended_reorder_qty = max(0, target_buffer - max(0, net_available))

    explanation = (
        f"available_qty={available_qty}, reserved_qty={reserved_qty}, "
        f"net_available={net_available}, reorder_threshold={reorder_threshold}, "
        f"below_threshold={is_below_threshold} "
        f"-> status={stock_status}, risk={risk_level}, "
        f"recommended_reorder_qty={recommended_reorder_qty}"
    )
    if missing_fields:
        explanation += f" (missing/invalid fields: {', '.join(missing_fields)})"

    return {
        "sku": sku,
        "name": name,
        "warehouse": warehouse,
        "available_qty": available_qty,
        "reserved_qty": reserved_qty,
        "net_available": net_available,
        "reorder_threshold": reorder_threshold,
        "is_below_threshold": is_below_threshold,
        "stock_status": stock_status,
        "risk_level": risk_level,
        "recommended_reorder_qty": recommended_reorder_qty,
        "missing_fields": missing_fields,
        "calculation_explanation": explanation,
    }


def analyze_inventory_catalog(
    items: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Analyze all inventory items and aggregate per-warehouse comparisons."""
    analyses = [analyze_inventory_item(item) for item in items]

    by_warehouse: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for entry in analyses:
        by_warehouse[entry["warehouse"]].append(entry)

    warehouse_summary: List[Dict[str, Any]] = []
    for wh, group in sorted(by_warehouse.items()):
        warehouse_summary.append(
            {
                "warehouse": wh,
                "total_skus": len(group),
                "total_available_qty": sum(x["available_qty"] for x in group),
                "total_reserved_qty": sum(x["reserved_qty"] for x in group),
                "zero_stock_skus": [
                    x["sku"] for x in group if x["stock_status"] == "zero_stock"
                ],
                "below_threshold_skus": [
                    x["sku"] for x in group if x["is_below_threshold"]
                ],
            }
        )

    return analyses, warehouse_summary
