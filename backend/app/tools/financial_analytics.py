"""Financial Operations Intelligence (Module 8) with strict actuals-vs-estimates separation."""

from collections import Counter
from typing import Any, Dict, List


def analyze_financial_operations(
    transactions: List[Dict[str, Any]],
    catalog_items: List[Dict[str, Any]] | None = None,
) -> Dict[str, Any]:
    """Compute verified financial metrics, margin checks (when cost & price exist), and anomaly flags."""
    if not transactions:
        return {
            "data_available": False,
            "status": "no_transaction_data",
            "message": "No financial transaction records found. Financial figures are never invented.",
            "actual_recorded_figures": {
                "transaction_count": 0,
                "gross_revenue": 0.0,
                "refunds_total": 0.0,
                "net_revenue": 0.0,
                "payment_success_rate": None,
                "refund_rate": None,
            },
            "product_margins": [],
            "margin_data_available": False,
            "suspicious_indicators": [],
            "ai_estimates": None,
            "requires_human_approval_for_actions": True,
        }

    gross_revenue = 0.0
    refunds_total = 0.0
    succeeded = 0
    failed = 0
    refund_count = 0
    refunds_by_customer: Counter[str] = Counter()
    suspicious: List[Dict[str, Any]] = []

    for tx in transactions:
        amount = float(tx.get("amount") or 0.0)
        tx_type = str(tx.get("type") or "payment").lower()
        tx_status = str(tx.get("status") or "succeeded").lower()
        customer_key = str(tx.get("customer_ref") or tx.get("order_id") or "unknown")

        if tx_type == "refund":
            refunds_total += abs(amount)
            refund_count += 1
            refunds_by_customer[customer_key] += 1
            if abs(amount) >= 1000.0:
                suspicious.append(
                    {
                        "transaction_id": tx.get("transaction_id", "unknown"),
                        "rule": "high_value_refund_threshold",
                        "reason": f"Refund amount {abs(amount):.2f} exceeds 1000.00 review threshold.",
                    }
                )
        else:
            if tx_status in {"succeeded", "paid", "captured"}:
                gross_revenue += max(0.0, amount)
                succeeded += 1
            elif tx_status in {"failed", "declined"}:
                failed += 1

    for cust, count in refunds_by_customer.items():
        if count >= 3:
            suspicious.append(
                {
                    "customer_ref": cust,
                    "rule": "repeat_refund_frequency",
                    "reason": f"{count} refunds recorded for '{cust}' (threshold >= 3).",
                }
            )

    total_attempts = succeeded + failed
    payment_success_rate = (
        round((succeeded / total_attempts) * 100.0, 2) if total_attempts > 0 else None
    )
    refund_rate = (
        round((refunds_total / gross_revenue) * 100.0, 2)
        if gross_revenue > 0
        else None
    )

    product_margins: List[Dict[str, Any]] = []
    for item in catalog_items or []:
        cost = item.get("unit_cost")
        price = item.get("selling_price")
        if isinstance(cost, (int, float)) and isinstance(price, (int, float)) and price > 0:
            margin_amt = round(float(price) - float(cost), 2)
            margin_pct = round((margin_amt / float(price)) * 100.0, 2)
            product_margins.append(
                {
                    "sku": item.get("sku", "unknown"),
                    "unit_cost": float(cost),
                    "selling_price": float(price),
                    "gross_margin": margin_amt,
                    "margin_pct": margin_pct,
                }
            )

    return {
        "data_available": True,
        "status": "ready",
        "actual_recorded_figures": {
            "transaction_count": len(transactions),
            "gross_revenue": round(gross_revenue, 2),
            "refunds_total": round(refunds_total, 2),
            "net_revenue": round(gross_revenue - refunds_total, 2),
            "payment_succeeded_count": succeeded,
            "payment_failed_count": failed,
            "payment_success_rate": payment_success_rate,
            "refund_count": refund_count,
            "refund_rate": refund_rate,
        },
        "product_margins": product_margins,
        "margin_data_available": len(product_margins) > 0,
        "suspicious_indicators": suspicious,
        "ai_estimates": None,
        "requires_human_approval_for_actions": True,
    }
