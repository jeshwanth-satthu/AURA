"""Phase 3 tests: Predictive Inventory, AI Customer Experience Triage, and Financial Intelligence."""

from fastapi.testclient import TestClient

from app.main import create_app
from app.tools.cx_triage import sanitize_customer_facing_text, triage_customer_complaint
from app.tools.financial_analytics import analyze_financial_operations
from app.tools.predictive_inventory import build_predictive_inventory_report


def test_predictive_inventory_refuses_to_manufacture_forecasts_from_demo_skus():
    demo_items = [
        {"sku": "SKU-104", "name": "Wireless Earbuds", "warehouse": "WH-EAST", "available_qty": 4, "reserved_qty": 1, "reorder_threshold": 10},
        {"sku": "SKU-202", "name": "USB-C Hub", "warehouse": "WH-WEST", "available_qty": 0, "reserved_qty": 0, "reorder_threshold": 5},
    ]
    report = build_predictive_inventory_report(inventory_items=demo_items, sales_history=[])
    assert report["forecast_available"] is False
    assert report["status"] == "insufficient_historical_data"
    assert len(report["missing_data"]) >= 1
    assert all(item["forecast_available"] is False for item in report["items"])
    assert report["requires_human_approval"] is True


def test_predictive_inventory_computes_forecast_when_sufficient_history_exists():
    items = [
        {"sku": "SKU-104", "warehouse": "WH-WEST", "available_qty": 20, "reserved_qty": 2, "reorder_threshold": 10},
        {"sku": "SKU-104", "warehouse": "WH-EAST", "available_qty": 80, "reserved_qty": 5, "reorder_threshold": 10},
    ]
    sales_history = [{"sku": "SKU-104", "units_sold": 3} for _ in range(20)]
    suppliers = [{"sku": "SKU-104", "lead_time_days": 5}]

    report = build_predictive_inventory_report(
        inventory_items=items, sales_history=sales_history, supplier_records=suppliers
    )
    assert report["forecast_available"] is True
    assert report["status"] == "ready"
    west_item = report["items"][0]
    assert west_item["avg_daily_demand"] == 3.0
    assert west_item["estimated_days_remaining"] == 6.0
    assert west_item["lead_time_reorder_qty"] is not None


def test_cx_triage_strips_internal_notes_supports_multilingual_and_never_autosends():
    cleaned = sanitize_customer_facing_text(
        "Hello!\n[INTERNAL ONLY] Warehouse messed up again.\nInternal note: check vendor.\nYour order is shipping."
    )
    assert "[INTERNAL" not in cleaned
    assert "Internal note" not in cleaned
    assert "Your order is shipping." in cleaned

    res_es = triage_customer_complaint(
        message="This is unacceptable! My item arrived damaged!!",
        language="es",
        order_doc={"order_id": "1042", "status": "delayed"},
        no_emails=False,
    )
    assert res_es["category"] == "damaged_item"
    assert res_es["sentiment"] == "angry"
    assert res_es["escalation_recommended"] is True
    assert res_es["auto_sent"] is False
    assert res_es["draft_response"].startswith("Hola,")

    res_no_email = triage_customer_complaint(
        message="Where is my package?",
        no_emails=True,
    )
    assert res_no_email["draft_response"] is None
    assert res_no_email["requires_human_approval"] is False


def test_financial_intelligence_handles_empty_and_real_transactions():
    empty = analyze_financial_operations(transactions=[])
    assert empty["data_available"] is False
    assert empty["actual_recorded_figures"]["gross_revenue"] == 0.0

    txs = [
        {"transaction_id": "t1", "type": "payment", "status": "succeeded", "amount": 500.0, "customer_ref": "c1"},
        {"transaction_id": "t2", "type": "payment", "status": "failed", "amount": 200.0, "customer_ref": "c2"},
        {"transaction_id": "t3", "type": "refund", "status": "succeeded", "amount": 1200.0, "customer_ref": "c1"},
    ]
    catalog = [{"sku": "SKU-104", "unit_cost": 18.0, "selling_price": 45.0}]
    report = analyze_financial_operations(transactions=txs, catalog_items=catalog)
    assert report["data_available"] is True
    assert report["actual_recorded_figures"]["gross_revenue"] == 500.0
    assert report["actual_recorded_figures"]["refunds_total"] == 1200.0
    assert report["actual_recorded_figures"]["payment_success_rate"] == 50.0
    assert report["margin_data_available"] is True
    assert report["product_margins"][0]["margin_pct"] == 60.0
    assert len(report["suspicious_indicators"]) == 1
    assert report["ai_estimates"] is None


def test_phase3_routes_smoke():
    app = create_app()
    client = TestClient(app)

    assert client.get("/api/inventory/predictive").status_code == 200
    assert client.get("/api/finance/summary").status_code == 200
    cx = client.post(
        "/api/cx/triage",
        json={"customer_message": "My package is delayed!", "language": "fr"},
    )
    assert cx.status_code == 200
    assert cx.json()["language"] == "fr"
