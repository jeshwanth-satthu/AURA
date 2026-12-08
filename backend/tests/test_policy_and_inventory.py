"""Regression tests for action restrictions, Reviewer policy enforcement, and inventory reporting."""

from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from app.agents.nodes.reviewer import make_reviewer_node
from app.agents.state import AgentContext
from app.core.config import Settings, get_settings
from app.db.task_repository import TaskRepository, utc_now_iso
from app.main import create_app
from app.models.task import TaskDocument
from app.services.gemini_service import GeminiService
from app.tools.policy import extract_action_restrictions, has_communication_intent
from app.tools.shipment import SeededShipmentTrackingAdapter


def _settings() -> Settings:
    return Settings(
        app_name="AURA Policy Test",
        app_env="test",
        mongodb_uri="",
        gemini_api_key="mocked-gemini-key",
        gemini_model="gemini-2.5-flash",
    )


def test_extract_action_restrictions_detects_all_prohibitions():
    r1 = extract_action_restrictions(
        "Identify low stock. Do not modify inventory or place purchase orders."
    )
    assert r1.no_purchase_orders is True
    assert r1.no_inventory_modification is True
    assert r1.no_emails is False

    r2 = extract_action_restrictions(
        "Investigate order #1042. Do not send emails, do not dispatch replacements, and do not perform external actions."
    )
    assert r2.no_emails is True
    assert r2.no_replacements is True
    assert r2.no_external_actions is True


def test_read_only_inventory_analysis_and_zero_stock_threshold_counts():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _settings()

    catalog = [
        {
            "sku": "SKU-ZERO",
            "name": "Zero Stock Dock",
            "warehouse": "EWR-EAST-1",
            "available_qty": 0,
            "reserved_qty": 0,
            "reorder_threshold": 4,
        },
        {
            "sku": "SKU-LOW",
            "name": "Low Stock Cable",
            "warehouse": "ORD-CENTRAL-2",
            "available_qty": 2,
            "reserved_qty": 0,
            "reorder_threshold": 5,
        },
        {
            "sku": "SKU-OK",
            "name": "Healthy Sensor",
            "warehouse": "DFW-NORTH-1",
            "available_qty": 14,
            "reserved_qty": 2,
            "reorder_threshold": 5,
        },
    ]

    llm_responses = [
        # Planner
        {
            "summary": "Read-only inventory analysis.",
            "steps": [
                {"step_id": "step-1", "description": "Analyze inventory", "assigned_agent": "inventory_analysis", "risk_level": "low"},
                {"step_id": "step-2", "description": "Suggest reorders", "assigned_agent": "resolution", "risk_level": "low"},
                {"step_id": "step-3", "description": "Audit policy", "assigned_agent": "reviewer", "risk_level": "low"},
            ],
        },
        # Inventory analysis synthesis
        {
            "summary": "1 zero-stock SKU (SKU-ZERO) and 1 low-stock SKU (SKU-LOW); 2 total below reorder threshold.",
            "recommendations": [
                "Suggestion only (no PO created): reorder 8 units of SKU-ZERO.",
                "Suggestion only (no PO created): reorder 8 units of SKU-LOW.",
            ],
        },
        # Resolution (even if LLM tries to propose PO, deterministic policy enforces read-only)
        {
            "recommended_action": "Request approval to place a purchase order for SKU-ZERO.",
            "action_type": "purchase_order_recommendation",
            "requires_external_action": True,
            "rationale": "Stock is low.",
            "evidence_refs": [
                "mongodb:inventory:SKU-ZERO",
                "mongodb:inventory:SKU-LOW",
                "mongodb:inventory:SKU-OK",
            ],
            "email_draft": None,
        },
        # Reviewer approves compliant read-only output
        {
            "approved": True,
            "risk_level": "low",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Read-only suggestions comply with goal restrictions.",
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
            json={
                "goal": "Analyze inventory and recommend reorder quantities. Do not modify inventory or place purchase orders."
            },
        )

    assert res.status_code == 201
    task = res.json()
    assert task["action_restrictions"]["no_purchase_orders"] is True
    assert task["action_restrictions"]["no_inventory_modification"] is True
    assert task["status"] == "completed"
    assert task["requires_human_approval"] is False
    assert task["resolution"]["requires_external_action"] is False
    assert task["resolution"]["action_type"] == "read_only_inventory_report"
    assert "no purchase order was created" in task["resolution"]["recommended_action"].lower()

    report = task["inventory_report"]
    assert report["total_skus_analyzed"] == 3
    assert report["zero_stock_count"] == 1
    assert report["low_stock_only_count"] == 1
    assert report["below_threshold_count"] == 2
    assert report["sufficient_stock_count"] == 1
    assert report["zero_stock_count"] + report["low_stock_only_count"] + report["sufficient_stock_count"] == 3
    assert "target_buffer" in report["reorder_formula"]


@pytest.mark.asyncio
async def test_reviewer_rejects_prohibited_purchase_order_and_inventory_modification():
    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-policy-reject"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            goal="Analyze inventory. Do not modify inventory or place purchase orders.",
            status="running",
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    gemini = GeminiService(_settings())
    ctx = AgentContext(
        gemini=gemini,
        db=None,
        repository=repo,
        shipment_adapter=SeededShipmentTrackingAdapter(),
    )
    reviewer_node = make_reviewer_node(ctx)

    state = {
        "task_id": task_id,
        "goal": "Analyze inventory. Do not modify inventory or place purchase orders.",
        "order_id": None,
        "sku": None,
        "status": "running",
        "current_node": "resolution",
        "failed_node": None,
        "retry_count": 0,
        "max_retries": 1,
        "iteration_count": 3,
        "max_iterations": 10,
        "cancelled": False,
        "requires_human_approval": False,
        "action_restrictions": {
            "no_purchase_orders": True,
            "no_inventory_modification": True,
            "no_emails": False,
            "no_replacements": False,
            "no_external_actions": False,
        },
        "plan": None,
        "investigation": None,
        "inventory": None,
        "inventory_report": {"evidence_refs": ["mongodb:inventory:SKU-ZERO"]},
        "resolution": {
            "recommended_action": "Request approval to place a purchase order and adjust stock in MongoDB.",
            "action_type": "purchase_order_recommendation",
            "requires_external_action": True,
            "email_draft": None,
            "rationale": "Need to modify inventory.",
            "evidence_refs": ["mongodb:inventory:SKU-ZERO"],
        },
        "review": None,
        "error": None,
    }

    # Even if LLM mistakenly says approved=True, deterministic policy guardrail must reject!
    with patch.object(
        gemini,
        "generate_structured_json",
        return_value={
            "approved": True,
            "risk_level": "low",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Looks fine",
        },
    ):
        result = await reviewer_node(state)  # type: ignore[arg-type]

    assert result["review"]["approved"] is False
    assert any("Policy violation:" in issue for issue in result["review"]["issues"])
    assert result["status"] == "running"
    assert result["retry_count"] == 1


def test_read_only_inventory_strips_unsolicited_email_and_finishes_completed():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _settings()

    catalog = [
        {
            "sku": "SKU-LOW",
            "warehouse": "DFW-NORTH-1",
            "available_qty": 2,
            "reserved_qty": 0,
            "reorder_threshold": 5,
        }
    ]

    llm_responses = [
        {
            "summary": "Read-only inventory analysis.",
            "steps": [
                {"step_id": "step-1", "description": "Analyze", "assigned_agent": "inventory_analysis", "risk_level": "low"},
                {"step_id": "step-2", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "low"},
                {"step_id": "step-3", "description": "Review", "assigned_agent": "reviewer", "risk_level": "low"},
            ],
        },
        {"summary": "1 low-stock SKU.", "recommendations": ["Suggestion only: reorder 8 units."]},
        # LLM returns an UNSOLICITED email_draft even though goal didn't ask for communication!
        {
            "recommended_action": "Review stock levels.",
            "action_type": "read_only_inventory_report",
            "requires_external_action": False,
            "rationale": "Low stock detected.",
            "evidence_refs": ["mongodb:inventory:SKU-LOW"],
            "email_draft": {
                "to_email": "someone@example.com",
                "subject": "Unsolicited email",
                "body": "Should be stripped!",
            },
        },
        {
            "approved": True,
            "risk_level": "low",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Compliant read-only report.",
        },
    ]

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=llm_responses),
        patch(
            "app.agents.nodes.inventory_analysis.list_inventory_records",
            new=AsyncMock(return_value={"found": True, "items": catalog, "count": 1, "source": "mongodb", "error": None}),
        ),
        patch("app.services.brevo_service.httpx.AsyncClient") as mock_brevo_http,
        TestClient(app) as client,
    ):
        res = client.post(
            "/api/tasks",
            json={
                "goal": "Identify products below reorder threshold. Do not modify inventory or place purchase orders."
            },
        )
        assert res.status_code == 201
        task = res.json()

        # Task-level, resolution-level, and inventory-report approval states are all consistent
        assert task["status"] == "completed"
        assert task["requires_human_approval"] is False
        assert task["approval_status"] == "not_required"
        assert task["resolution"]["requires_external_action"] is False
        assert task["resolution"]["email_draft"] is None
        assert task["inventory_report"]["requires_human_approval"] is False

        # Approving a read-only completed task is blocked with 409 and never calls Brevo
        approve_res = client.post(f"/api/tasks/{task['task_id']}/approve")
        assert approve_res.status_code == 409
        mock_brevo_http.assert_not_called()


@pytest.mark.asyncio
async def test_reviewer_rejects_unsolicited_email_without_communication_intent():
    assert has_communication_intent("Identify products below reorder threshold") is False
    assert has_communication_intent("Investigate order #1042 and prepare a customer response") is True

    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-unsolicited-email"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            goal="Identify products below reorder threshold",
            status="running",
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    gemini = GeminiService(_settings())
    ctx = AgentContext(
        gemini=gemini,
        db=None,
        repository=repo,
        shipment_adapter=SeededShipmentTrackingAdapter(),
    )
    reviewer_node = make_reviewer_node(ctx)
    state = {
        "task_id": task_id,
        "goal": "Identify products below reorder threshold",
        "order_id": None,
        "sku": None,
        "status": "running",
        "current_node": "resolution",
        "failed_node": None,
        "retry_count": 0,
        "max_retries": 1,
        "iteration_count": 3,
        "max_iterations": 10,
        "cancelled": False,
        "requires_human_approval": False,
        "action_restrictions": {},
        "plan": None,
        "investigation": None,
        "inventory": None,
        "inventory_report": {"evidence_refs": ["mongodb:inventory:SKU-LOW"]},
        "resolution": {
            "recommended_action": "Review stock.",
            "action_type": "read_only_inventory_report",
            "requires_external_action": False,
            "email_draft": {"to_email": "x@example.com", "subject": "Hi", "body": "Hi", "sent": False},
            "rationale": "Low stock.",
            "evidence_refs": ["mongodb:inventory:SKU-LOW"],
        },
        "review": None,
        "error": None,
    }

    with patch.object(
        gemini,
        "generate_structured_json",
        return_value={"approved": True, "risk_level": "low", "unsupported_claims": [], "issues": [], "feedback": "OK"},
    ):
        result = await reviewer_node(state)  # type: ignore[arg-type]

    assert result["review"]["approved"] is False
    assert any("unsolicited email_draft" in issue for issue in result["review"]["issues"])
