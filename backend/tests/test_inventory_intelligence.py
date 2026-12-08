"""Tests for Inventory Intelligence analytics, agent workflow, trace, and edge cases."""

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app
from app.tools.inventory_analytics import analyze_inventory_catalog, analyze_inventory_item


def _inv_settings() -> Settings:
    return Settings(
        app_name="AURA Inventory Intelligence Test",
        app_env="test",
        mongodb_uri="",
        gemini_api_key="mocked-gemini-key",
        gemini_model="gemini-2.5-flash",
    )


def test_inventory_analytics_empty_low_sufficient_and_missing_fields():
    # Empty inventory
    empty_items, empty_wh = analyze_inventory_catalog([])
    assert empty_items == []
    assert empty_wh == []

    # Low stock (below threshold)
    low = analyze_inventory_item(
        {
            "sku": "SKU-LOW-1",
            "name": "Low Stock Item",
            "warehouse": "ORD-CENTRAL-2",
            "available_qty": 3,
            "reserved_qty": 1,
            "reorder_threshold": 5,
        }
    )
    assert low["stock_status"] == "below_threshold"
    assert low["risk_level"] == "high"
    assert low["net_available"] == 2
    assert low["recommended_reorder_qty"] == 8  # target_buffer=max(10,6,1)=10, 10-2=8
    assert "available_qty=3" in low["calculation_explanation"]

    # Zero stock
    zero = analyze_inventory_item(
        {
            "sku": "SKU-ZERO-1",
            "warehouse": "EWR-EAST-1",
            "available_qty": 0,
            "reserved_qty": 0,
            "reorder_threshold": 4,
        }
    )
    assert zero["stock_status"] == "zero_stock"
    assert zero["risk_level"] == "critical"
    assert zero["recommended_reorder_qty"] == 8

    # Sufficient stock
    ok = analyze_inventory_item(
        {
            "sku": "SKU-OK-1",
            "warehouse": "DFW-NORTH-1",
            "available_qty": 20,
            "reserved_qty": 2,
            "reorder_threshold": 5,
        }
    )
    assert ok["stock_status"] == "sufficient"
    assert ok["risk_level"] == "low"
    assert ok["recommended_reorder_qty"] == 0
    assert ok["missing_fields"] == []

    # Missing fields
    missing = analyze_inventory_item({"sku": "SKU-PARTIAL-1"})
    assert "warehouse" in missing["missing_fields"]
    assert "available_qty" in missing["missing_fields"]
    assert "reserved_qty" in missing["missing_fields"]
    assert "reorder_threshold" in missing["missing_fields"]
    assert missing["warehouse"] == "unassigned"


def test_inventory_intelligence_workflow_empty_catalog():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _inv_settings()

    llm_responses = [
        # Planner chooses inventory_analysis
        {
            "summary": "Scan MongoDB inventory for stock risks.",
            "steps": [
                {"step_id": "step-1", "description": "Analyze catalog", "assigned_agent": "inventory_analysis", "risk_level": "low"},
                {"step_id": "step-2", "description": "Propose actions", "assigned_agent": "resolution", "risk_level": "low"},
                {"step_id": "step-3", "description": "Review", "assigned_agent": "reviewer", "risk_level": "low"},
            ],
        },
        # Resolution
        {
            "recommended_action": "No inventory records found; verify catalog sync.",
            "action_type": "inventory_audit",
            "requires_external_action": False,
            "rationale": "MongoDB inventory returned 0 records.",
            "evidence_refs": ["mongodb:inventory:catalog_empty"],
            "email_draft": None,
        },
        # Reviewer
        {
            "approved": True,
            "risk_level": "low",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Grounded in empty MongoDB scan.",
        },
    ]

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=llm_responses),
        patch(
            "app.agents.nodes.inventory_analysis.list_inventory_records",
            new=AsyncMock(return_value={"found": False, "items": [], "count": 0, "source": "mongodb", "error": "No inventory records found in MongoDB."}),
        ),
        TestClient(app) as client,
    ):
        res = client.post(
            "/api/tasks",
            json={"goal": "Identify products below reorder threshold or zero stock"},
        )
        assert res.status_code == 201
        task = res.json()
        assert task["status"] == "completed"
        assert task["inventory_report"]["total_skus_analyzed"] == 0
        assert task["inventory_report"]["items"] == []


def test_inventory_intelligence_workflow_requires_human_approval_and_records_trace():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _inv_settings()

    catalog = [
        {
            "sku": "SKU-DOCK-USB4",
            "name": "USB4 Dock",
            "warehouse": "EWR-EAST-1",
            "available_qty": 0,
            "reserved_qty": 0,
            "reorder_threshold": 4,
        },
        {
            "sku": "SKU-SENSOR-PRO",
            "name": "Sensor Pro",
            "warehouse": "DFW-NORTH-1",
            "available_qty": 14,
            "reserved_qty": 2,
            "reorder_threshold": 5,
        },
        {
            "sku": "SKU-PARTIAL",
            "available_qty": 2,
            "reorder_threshold": 5,
        },
    ]

    llm_responses = [
        # Planner
        {
            "summary": "Run inventory intelligence analysis across warehouses.",
            "steps": [
                {"step_id": "step-1", "description": "Analyze inventory", "assigned_agent": "inventory_analysis", "risk_level": "low"},
                {"step_id": "step-2", "description": "Recommend reorders", "assigned_agent": "resolution", "risk_level": "medium"},
                {"step_id": "step-3", "description": "Verify calculations", "assigned_agent": "reviewer", "risk_level": "low"},
            ],
        },
        # Inventory Analysis synthesis
        {
            "summary": "Found 1 zero-stock SKU (SKU-DOCK-USB4) and 1 low-stock SKU (SKU-PARTIAL).",
            "recommendations": [
                "Reorder 8 units of SKU-DOCK-USB4 for EWR-EAST-1.",
                "Reorder 8 units of SKU-PARTIAL (missing reserved_qty, warehouse).",
            ],
        },
        # Resolution
        {
            "recommended_action": "Submit purchase order recommendations for SKU-DOCK-USB4 (8 units) and SKU-PARTIAL (8 units) for human approval.",
            "action_type": "purchase_order_recommendation",
            "requires_external_action": True,
            "rationale": "Calculated from MongoDB available_qty, reserved_qty, and reorder_threshold.",
            "evidence_refs": [
                "mongodb:inventory:SKU-DOCK-USB4",
                "mongodb:inventory:SKU-SENSOR-PRO",
                "mongodb:inventory:SKU-PARTIAL",
            ],
            "email_draft": None,
        },
        # Reviewer
        {
            "approved": True,
            "risk_level": "medium",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Calculations and warehouse comparisons match MongoDB records.",
        },
    ]

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=llm_responses),
        patch(
            "app.agents.nodes.inventory_analysis.list_inventory_records",
            new=AsyncMock(return_value={"found": True, "items": catalog, "count": 3, "source": "mongodb", "error": None}),
        ),
        TestClient(app) as client,
    ):
        res = client.post(
            "/api/tasks",
            json={"goal": "Compare stock across warehouses and recommend reorder quantities"},
        )
        assert res.status_code == 201
        task = res.json()
        assert task["status"] == "awaiting_approval"
        assert task["requires_human_approval"] is True

        report = task["inventory_report"]
        assert report["total_skus_analyzed"] == 3
        assert report["zero_stock_count"] == 1
        assert report["low_stock_only_count"] == 1
        assert report["below_threshold_count"] == 2
        assert report["sufficient_stock_count"] == 1
        assert report["missing_fields_count"] == 1
        assert len(report["warehouse_comparison"]) == 3

        trace_res = client.get(f"/api/tasks/{task['task_id']}/trace")
        assert trace_res.status_code == 200
        trace = trace_res.json()
        assert [s["agent"] for s in trace["stages"]] == [
            "planner",
            "inventory_analysis",
            "resolution",
            "reviewer",
        ]
        inv_stage = trace["stages"][1]
        assert [t["tool_name"] for t in inv_stage["tools_invoked"]] == ["list_inventory_records"]
