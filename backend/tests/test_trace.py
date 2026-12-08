"""Tests for structured Agent Execution Trace endpoint and trace builder."""

from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app


def _trace_settings() -> Settings:
    return Settings(
        app_name="AURA Trace Test",
        app_env="test",
        mongodb_uri="",
        gemini_api_key="mocked-gemini-key",
        gemini_model="gemini-2.5-flash",
        brevo_api_key="mocked-brevo-key",
        brevo_sender_email="ops@aura-test.example.com",
        brevo_sender_name="AURA Ops",
    )


def test_execution_trace_endpoint_captures_all_5_agents_tools_transitions_and_approvals():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _trace_settings()

    order_doc = {
        "order_id": "ORD-1042",
        "customer_email": "customer@example.com",
        "sku": "SKU-SENSOR-PRO",
        "tracking_number": "TRK-1042",
        "status": "delayed",
    }
    inv_doc = {
        "sku": "SKU-SENSOR-PRO",
        "available_qty": 14,
        "warehouse": "DFW-NORTH-1",
    }

    llm_responses = [
        # 1. Planner
        {
            "summary": "Investigate ORD-1042, check stock, draft email, review.",
            "steps": [
                {"step_id": "step-1", "description": "Investigate", "assigned_agent": "investigation", "risk_level": "low"},
                {"step_id": "step-2", "description": "Inventory", "assigned_agent": "inventory", "risk_level": "low"},
                {"step_id": "step-3", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "medium"},
                {"step_id": "step-4", "description": "Review", "assigned_agent": "reviewer", "risk_level": "low"},
            ],
        },
        # 2. Investigation synthesis
        {"summary": "Order ORD-1042 delayed at Louisville Air Hub."},
        # 3. Inventory synthesis
        {"summary": "14 units available at DFW-NORTH-1."},
        # 4. Resolution #1 (rejected by reviewer to test replan transition)
        {
            "recommended_action": "Initial draft",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "Drafting",
            "evidence_refs": ["mongodb:orders:ORD-1042"],
            "email_draft": {"to_email": "customer@example.com", "subject": "Update", "body": "Initial"},
        },
        # 5. Reviewer #1 rejects -> triggers replan back to resolution
        {
            "approved": False,
            "risk_level": "medium",
            "unsupported_claims": [],
            "issues": ["Include inventory ref"],
            "feedback": "Cite inventory evidence ref.",
        },
        # 6. Resolution #2
        {
            "recommended_action": "Notify customer and offer replacement from DFW-NORTH-1.",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "14 units available at DFW-NORTH-1.",
            "evidence_refs": ["mongodb:orders:ORD-1042", "mongodb:inventory:SKU-SENSOR-PRO"],
            "email_draft": {"to_email": "customer@example.com", "subject": "Update", "body": "14 units ready."},
        },
        # 7. Reviewer #2 approves
        {
            "approved": True,
            "risk_level": "medium",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Grounded in MongoDB and seeded shipment evidence.",
        },
    ]

    ok_brevo = MagicMock(status_code=201)
    ok_brevo.json.return_value = {"messageId": "<trace-msg-1@brevo>"}
    mock_http = MagicMock()
    mock_http.__aenter__ = AsyncMock(return_value=mock_http)
    mock_http.__aexit__ = AsyncMock(return_value=False)
    mock_http.post = AsyncMock(return_value=ok_brevo)

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.GeminiService.generate_structured_json", side_effect=llm_responses),
        patch("app.agents.nodes.investigation.lookup_order", new=AsyncMock(return_value={"found": True, "order_id": "ORD-1042", "order": order_doc, "source": "mongodb", "error": None})),
        patch("app.agents.nodes.inventory.lookup_inventory", new=AsyncMock(return_value={"found": True, "sku": "SKU-SENSOR-PRO", "in_stock": True, "available_qty": 14, "item": inv_doc, "source": "mongodb", "error": None})),
        patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_http),
        TestClient(app) as client,
    ):
        create_res = client.post(
            "/api/tasks",
            json={"goal": "Investigate delayed order #1042 and prepare response"},
        )
        assert create_res.status_code == 201
        task_id = create_res.json()["task_id"]

        # Approve so human_approval & Brevo external_actions are populated
        approve_res = client.post(
            f"/api/tasks/{task_id}/approve",
            json={"actor": "ops-director", "notes": "Approved for dispatch"},
        )
        assert approve_res.status_code == 200

        trace_res = client.get(f"/api/tasks/{task_id}/trace")
        assert trace_res.status_code == 200
        trace = trace_res.json()

    # All 5 stages present in order
    assert [s["agent"] for s in trace["stages"]] == [
        "planner",
        "investigation",
        "inventory",
        "resolution",
        "reviewer",
    ]
    inv_stage = trace["stages"][1]
    assert inv_stage["duration_ms"] is not None
    assert inv_stage["input_summary"] is not None
    assert inv_stage["output_summary"] is not None
    assert [t["tool_name"] for t in inv_stage["tools_invoked"]] == [
        "lookup_order",
        "seeded_shipment_adapter",
    ]
    assert "shipment_source:seeded_dataset" in inv_stage["evidence_sources"]

    # Replan transition recorded
    assert any(
        tr["from_agent"] == "reviewer" and tr["to_agent"] == "resolution" and tr["event_type"] == "replan"
        for tr in trace["transitions"]
    )

    # AI review and Human approval clearly separated
    assert trace["ai_review"]["approved"] is True
    assert trace["human_approval"]["approval_status"] == "approved"
    assert trace["human_approval"]["approval_actor"] == "ops-director"
    assert trace["human_approval"]["decided_at"] is not None

    # External Brevo action separated
    assert trace["external_actions"]["has_email_draft"] is True
    assert trace["external_actions"]["email_draft"]["sent"] is True
    assert trace["external_actions"]["email_draft"]["provider_message_id"] == "<trace-msg-1@brevo>"
