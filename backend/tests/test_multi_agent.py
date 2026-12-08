"""Comprehensive mocked tests for AURA's 5-agent LangGraph engine, tools, safety, and /api/tasks."""

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.agents.engine import run_multi_agent_task
from app.core.config import Settings, get_settings
from app.db.task_repository import TaskRepository, utc_now_iso
from app.main import create_app
from app.models.task import TaskDocument
from app.services.gemini_service import GeminiService
from app.tools.inventory import lookup_inventory
from app.tools.orders import ToolValidationError, lookup_order
from app.tools.shipment import SeededShipmentTrackingAdapter


def _test_settings() -> Settings:
    return Settings(
        app_name="AURA Test",
        app_env="test",
        mongodb_uri="",
        gemini_api_key="mocked-test-key",
        gemini_model="gemini-2.5-flash",
    )


def _mock_db_with_data(order_doc=None, inventory_doc=None):
    orders_col = MagicMock()
    orders_col.find_one = AsyncMock(return_value=order_doc)
    inventory_col = MagicMock()
    inventory_col.find_one = AsyncMock(return_value=inventory_doc)
    tasks_col = MagicMock()
    tasks_col.insert_one = AsyncMock()
    tasks_col.update_one = AsyncMock()
    tasks_col.find_one = AsyncMock(return_value=None)
    events_col = MagicMock()
    events_col.insert_one = AsyncMock()

    collections = {
        "orders": orders_col,
        "inventory": inventory_col,
        "agent_tasks": tasks_col,
        "agent_events": events_col,
    }
    db = MagicMock()
    db.__getitem__.side_effect = collections.__getitem__
    return db


@pytest.mark.asyncio
async def test_tools_validate_inputs_and_query_mongodb():
    with pytest.raises(ToolValidationError):
        await lookup_order("bad order; DROP", None)

    with pytest.raises(ToolValidationError):
        await lookup_inventory("", None)

    order_doc = {
        "order_id": "ORD-1001",
        "customer_email": "alex@example.com",
        "sku": "SKU-HEADSET-01",
        "tracking_number": "TRK-1001",
        "status": "delayed",
    }
    inv_doc = {"sku": "SKU-HEADSET-01", "available_qty": 7, "warehouse": "DFW-1"}
    db = _mock_db_with_data(order_doc=order_doc, inventory_doc=inv_doc)

    order_res = await lookup_order("ORD-1001", db)
    assert order_res["found"] is True
    assert order_res["order"]["sku"] == "SKU-HEADSET-01"

    inv_res = await lookup_inventory("SKU-HEADSET-01", db)
    assert inv_res["in_stock"] is True
    assert inv_res["available_qty"] == 7

    shipment = SeededShipmentTrackingAdapter().get_events("TRK-1001")
    assert shipment["found"] is True
    assert shipment["seeded"] is True
    assert len(shipment["events"]) == 2


@pytest.mark.asyncio
async def test_full_langgraph_workflow_and_safety_approval_gate():
    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-workflow-1"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            goal="Resolve delayed order ORD-1001 and draft apology email",
            order_id="ORD-1001",
            status="running",
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    order_doc = {
        "order_id": "ORD-1001",
        "customer_email": "alex@example.com",
        "sku": "SKU-HEADSET-01",
        "tracking_number": "TRK-1001",
    }
    inv_doc = {"sku": "SKU-HEADSET-01", "available_qty": 5}
    db = _mock_db_with_data(order_doc=order_doc, inventory_doc=inv_doc)

    # Keep db=None for repo so get_task reads from in-memory repo, while tools use mocked db
    # To test both cleanly, patch lookup_order and lookup_inventory directly
    gemini = GeminiService(_test_settings())
    responses = [
        # 1. Planner
        {
            "summary": "Investigate ORD-1001, check SKU-HEADSET-01 stock, draft email, review.",
            "steps": [
                {"step_id": "step-1", "description": "Lookup order", "assigned_agent": "investigation", "risk_level": "low"},
                {"step_id": "step-2", "description": "Check stock", "assigned_agent": "inventory", "risk_level": "low"},
                {"step_id": "step-3", "description": "Draft resolution", "assigned_agent": "resolution", "risk_level": "medium"},
                {"step_id": "step-4", "description": "Verify safety", "assigned_agent": "reviewer", "risk_level": "low"},
            ],
        },
        # 2. Investigation synthesis
        {"summary": "Order ORD-1001 is delayed at Chicago Sort Facility (TRK-1001)."},
        # 3. Inventory synthesis
        {"summary": "Replacement SKU-HEADSET-01 has 5 units in stock."},
        # 4. Resolution
        {
            "recommended_action": "Offer expedited replacement shipment and send status update.",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "Shipment delayed in Chicago; replacement in stock.",
            "evidence_refs": ["mongodb:orders:ORD-1001", "shipment:TRK-1001", "mongodb:inventory:SKU-HEADSET-01"],
            "email_draft": {
                "to_email": "alex@example.com",
                "subject": "Update on your order ORD-1001",
                "body": "Your shipment TRK-1001 is delayed in Chicago; replacement stock is available.",
            },
        },
        # 5. Reviewer
        {
            "approved": True,
            "risk_level": "medium",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "All claims grounded in MongoDB and shipment evidence.",
        },
    ]

    with (
        patch.object(gemini, "generate_structured_json", side_effect=responses),
        patch("app.agents.nodes.investigation.lookup_order", new=AsyncMock(return_value={"found": True, "order_id": "ORD-1001", "order": order_doc, "source": "mongodb", "error": None})),
        patch("app.agents.nodes.inventory.lookup_inventory", new=AsyncMock(return_value={"found": True, "sku": "SKU-HEADSET-01", "in_stock": True, "available_qty": 5, "item": inv_doc, "source": "mongodb", "error": None})),
    ):
        final_state = await run_multi_agent_task(
            task_id=task_id,
            goal="Resolve delayed order ORD-1001 and draft apology email",
            gemini=gemini,
            db=None,
            order_id="ORD-1001",
            repository=repo,
        )

    assert final_state["status"] == "awaiting_approval"
    assert final_state["requires_human_approval"] is True
    assert final_state["resolution"]["email_draft"]["sent"] is False
    assert final_state["resolution"]["email_draft"]["requires_approval"] is True
    assert final_state["review"]["approved"] is True

    events = await repo.list_events(task_id, db=None)
    actor_names = [ev.actor_name for ev in events]
    assert "planner" in actor_names
    assert "investigation" in actor_names
    assert "inventory" in actor_names
    assert "resolution" in actor_names
    assert "reviewer" in actor_names
    assert "lookup_order" in actor_names
    assert "lookup_inventory" in actor_names


@pytest.mark.asyncio
async def test_bounded_retry_and_loop_prevention():
    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-retry-1"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            goal="Handle order issue",
            status="running",
            max_retries=1,
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    gemini = GeminiService(_test_settings())
    responses = [
        # Planner (skip investigation & inventory -> straight to resolution)
        {"summary": "Draft resolution", "steps": [{"step_id": "step-1", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "medium"}]},
        # Resolution #1 (cites unverified ref!)
        {"recommended_action": "Refund", "action_type": "refund", "requires_external_action": True, "rationale": "Claim", "evidence_refs": ["fake:ref:999"], "email_draft": None},
        # Reviewer #1 (rejects)
        {"approved": False, "risk_level": "high", "unsupported_claims": ["Unverified ref"], "issues": ["Missing evidence"], "feedback": "Remove unverified ref"},
        # Resolution #2 (retry)
        {"recommended_action": "Escalate", "action_type": "escalation", "requires_external_action": False, "rationale": "Fixed", "evidence_refs": [], "email_draft": None},
        # Reviewer #2 (still rejects -> hits max_retries=1 and halts!)
        {"approved": False, "risk_level": "high", "unsupported_claims": ["Still unsupported"], "issues": ["Insufficient evidence"], "feedback": "Rejecting"},
    ]

    with patch.object(gemini, "generate_structured_json", side_effect=responses):
        final_state = await run_multi_agent_task(
            task_id=task_id,
            goal="Handle order issue",
            gemini=gemini,
            db=None,
            max_retries=1,
            repository=repo,
        )

    assert final_state["retry_count"] == 1
    assert final_state["status"] == "rejected"
    assert final_state["review"]["approved"] is False


@pytest.mark.asyncio
async def test_cancellation_halts_graph_execution():
    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-cancel-1"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            goal="Check order ORD-1001",
            status="cancelled",
            cancelled=True,
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    gemini = GeminiService(_test_settings())
    with patch.object(gemini, "generate_structured_json") as mock_llm:
        final_state = await run_multi_agent_task(
            task_id=task_id,
            goal="Check order ORD-1001",
            gemini=gemini,
            db=None,
            repository=repo,
        )

    assert final_state["cancelled"] is True
    assert final_state["status"] == "cancelled"
    mock_llm.assert_not_called()


def test_tasks_api_lifecycle_approve_reject_and_cancel():
    app = create_app()
    app.dependency_overrides[get_settings] = _test_settings

    responses = [
        {"summary": "Plan", "steps": [{"step_id": "step-1", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "medium"}]},
        {
            "recommended_action": "Send update",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "Customer waiting",
            "evidence_refs": [],
            "email_draft": {"to_email": "c@example.com", "subject": "Update", "body": "Hello"},
        },
        {"approved": True, "risk_level": "medium", "unsupported_claims": [], "issues": [], "feedback": "OK"},
    ]

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=responses),
        TestClient(app) as client,
    ):
        create_res = client.post("/api/tasks", json={"goal": "Draft update for customer"})
        assert create_res.status_code == 201
        task = create_res.json()
        task_id = task["task_id"]
        assert task["status"] == "awaiting_approval"
        assert task["resolution"]["email_draft"]["sent"] is False

        get_res = client.get(f"/api/tasks/{task_id}")
        assert get_res.status_code == 200
        assert get_res.json()["task_id"] == task_id

        list_res = client.get("/api/tasks")
        assert list_res.status_code == 200
        assert any(t["task_id"] == task_id for t in list_res.json()["tasks"])

        events_res = client.get(f"/api/tasks/{task_id}/events")
        assert events_res.status_code == 200
        assert len(events_res.json()["events"]) >= 4

        approve_res = client.post(
            f"/api/tasks/{task_id}/approve",
            json={"actor": "lead-ops", "notes": "Looks accurate"},
        )
        assert approve_res.status_code == 200
        assert approve_res.json()["status"] == "approved"
        assert approve_res.json()["approval_actor"] == "lead-ops"

        # Cannot approve again once approved
        reapprove_res = client.post(f"/api/tasks/{task_id}/approve")
        assert reapprove_res.status_code == 409


def test_tasks_api_reject_and_cancel_endpoints():
    app = create_app()
    app.dependency_overrides[get_settings] = _test_settings

    responses_one = [
        {"summary": "Plan", "steps": [{"step_id": "step-1", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "medium"}]},
        {
            "recommended_action": "Send update",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "Customer waiting",
            "evidence_refs": [],
            "email_draft": {"to_email": "c@example.com", "subject": "Update", "body": "Hello"},
        },
        {"approved": True, "risk_level": "medium", "unsupported_claims": [], "issues": [], "feedback": "OK"},
    ]

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=list(responses_one)),
        TestClient(app) as client,
    ):
        t1 = client.post("/api/tasks", json={"goal": "Rejectable task"}).json()
        reject_res = client.post(
            f"/api/tasks/{t1['task_id']}/reject",
            json={"actor": "safety-lead", "notes": "Wrong tone"},
        )
        assert reject_res.status_code == 200
        assert reject_res.json()["status"] == "rejected"

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=list(responses_one)),
        TestClient(app) as client,
    ):
        t2 = client.post("/api/tasks", json={"goal": "Cancellable task"}).json()
        cancel_res = client.post(
            f"/api/tasks/{t2['task_id']}/cancel",
            json={"actor": "operator", "notes": "No longer needed"},
        )
        assert cancel_res.status_code == 200
        assert cancel_res.json()["status"] == "cancelled"
        assert cancel_res.json()["cancelled"] is True
