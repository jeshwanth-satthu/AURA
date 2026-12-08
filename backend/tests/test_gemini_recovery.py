"""Mocked tests for Gemini transient retries, backoff, fallback model, and LangGraph recovery."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient
import pytest

from app.agents.engine import run_multi_agent_task
from app.core.config import Settings, get_settings
from app.main import create_app
from app.db.task_repository import TaskRepository, utc_now_iso
from app.models.task import TaskDocument
from app.services.gemini_service import (
    GeminiPermanentError,
    GeminiService,
    GeminiTransientError,
)


def _settings(**overrides) -> Settings:
    defaults = {
        "gemini_api_key": "mocked-gemini-key",
        "gemini_model": "gemini-3.5-flash",
        "gemini_fallback_model": "",
        "gemini_max_attempts": 3,
        "gemini_backoff_base_seconds": 0.5,
    }
    defaults.update(overrides)
    return Settings(**defaults)


def test_gemini_503_then_success_uses_exponential_backoff():
    service = GeminiService(_settings())
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        RuntimeError("503 UNAVAILABLE. The model is currently experiencing high demand."),
        RuntimeError("503 UNAVAILABLE. The model is currently experiencing high demand."),
        SimpleNamespace(text='{"summary": "recovered"}'),
    ]

    with (
        patch("app.services.gemini_service.genai.Client", return_value=mock_client),
        patch("app.services.gemini_service.time.sleep") as mock_sleep,
    ):
        result = service.generate_structured_json("sys", "prompt")

    assert result == {"summary": "recovered"}
    assert mock_client.models.generate_content.call_count == 3
    assert [call.args[0] for call in mock_sleep.call_args_list] == [0.5, 1.0]


def test_gemini_repeated_503_raises_transient_error():
    service = GeminiService(_settings(gemini_backoff_base_seconds=0.0))
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = RuntimeError("503 UNAVAILABLE")

    with patch("app.services.gemini_service.genai.Client", return_value=mock_client):
        with pytest.raises(GeminiTransientError, match="503 UNAVAILABLE"):
            service.generate_structured_json("sys", "prompt")

    assert mock_client.models.generate_content.call_count == 3


def test_gemini_429_retries_and_recovers():
    service = GeminiService(_settings(gemini_backoff_base_seconds=0.0))
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        RuntimeError("429 RESOURCE_EXHAUSTED: rate limit"),
        SimpleNamespace(text='{"ok": true}'),
    ]

    with patch("app.services.gemini_service.genai.Client", return_value=mock_client):
        result = service.generate_structured_json("sys", "prompt")

    assert result == {"ok": True}
    assert mock_client.models.generate_content.call_count == 2


def test_gemini_fallback_model_used_only_when_configured():
    service = GeminiService(
        _settings(
            gemini_fallback_model="gemini-2.5-flash",
            gemini_backoff_base_seconds=0.0,
        )
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        RuntimeError("503 UNAVAILABLE"),
        RuntimeError("503 UNAVAILABLE"),
        RuntimeError("503 UNAVAILABLE"),
        SimpleNamespace(text='{"fallback": true}'),
    ]

    with patch("app.services.gemini_service.genai.Client", return_value=mock_client):
        result = service.generate_structured_json("sys", "prompt")

    assert result == {"fallback": True}
    models_called = [
        call.kwargs["model"] for call in mock_client.models.generate_content.call_args_list
    ]
    assert models_called == [
        "gemini-3.5-flash",
        "gemini-3.5-flash",
        "gemini-3.5-flash",
        "gemini-2.5-flash",
    ]


def test_gemini_invalid_api_key_does_not_retry_or_fallback():
    service = GeminiService(
        _settings(
            gemini_api_key="secret-key-should-not-leak",
            gemini_fallback_model="gemini-2.5-flash",
            gemini_backoff_base_seconds=1.0,
        )
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = RuntimeError(
        "401 API_KEY_INVALID for secret-key-should-not-leak"
    )

    with (
        patch("app.services.gemini_service.genai.Client", return_value=mock_client),
        patch("app.services.gemini_service.time.sleep") as mock_sleep,
    ):
        with pytest.raises(GeminiPermanentError) as exc_info:
            service.generate_structured_json("sys", "prompt")

    assert mock_client.models.generate_content.call_count == 1
    mock_sleep.assert_not_called()
    assert "secret-key-should-not-leak" not in str(exc_info.value)


@pytest.mark.asyncio
async def test_langgraph_recovers_from_resolution_503_and_grounds_inventory():
    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-recover-1042"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            goal="Investigate delayed order #1042, check replacement stock, and prepare response.",
            order_id="ORD-1042",
            status="running",
            max_retries=2,
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    order_doc = {
        "order_id": "ORD-1042",
        "customer_email": "jordan.rivera.demo@example.com",
        "sku": "SKU-SENSOR-PRO",
        "tracking_number": "TRK-1042",
        "status": "delayed",
    }
    inv_doc = {
        "sku": "SKU-SENSOR-PRO",
        "available_qty": 14,
        "warehouse": "DFW-NORTH-1",
    }

    gemini = GeminiService(_settings(gemini_backoff_base_seconds=0.0))
    captured_resolution_prompts: list[str] = []

    call_index = {"n": 0}

    def _mock_generate(system_instruction: str, prompt: str, temperature: float = 0.2):
        idx = call_index["n"]
        call_index["n"] += 1
        if idx == 0:
            # Planner
            return {
                "summary": "Investigate ORD-1042, check SKU-SENSOR-PRO, draft response, review.",
                "steps": [
                    {"step_id": "step-1", "description": "Investigate", "assigned_agent": "investigation", "risk_level": "low"},
                    {"step_id": "step-2", "description": "Inventory", "assigned_agent": "inventory", "risk_level": "low"},
                    {"step_id": "step-3", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "medium"},
                    {"step_id": "step-4", "description": "Review", "assigned_agent": "reviewer", "risk_level": "low"},
                ],
            }
        if idx == 1:
            # Investigation synthesis
            return {"summary": "Order ORD-1042 is delayed at Louisville Air Hub."}
        if idx == 2:
            # Inventory synthesis
            return {"summary": "14 units of SKU-SENSOR-PRO available at DFW-NORTH-1."}
        if idx == 3:
            # First Resolution attempt fails with transient 503
            captured_resolution_prompts.append(prompt)
            raise GeminiTransientError("Gemini API call failed: 503 UNAVAILABLE.")
        if idx == 4:
            # Second Resolution attempt succeeds (even if LLM says unconfirmed, grounding fixes it)
            captured_resolution_prompts.append(prompt)
            return {
                "recommended_action": "Notify customer of delay and prepare replacement option.",
                "action_type": "customer_communication",
                "requires_external_action": True,
                "rationale": "Shipment delayed; inventory was unconfirmed.",
                "evidence_refs": [
                    "mongodb:orders:ORD-1042",
                    "shipment:TRK-1042",
                    "mongodb:inventory:SKU-SENSOR-PRO",
                ],
                "email_draft": {
                    "to_email": "jordan.rivera.demo@example.com",
                    "subject": "Order ORD-1042 Delay Update",
                    "body": "We have 14 replacement units available at DFW-NORTH-1.",
                },
            }
        # Reviewer approves
        return {
            "approved": True,
            "risk_level": "medium",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Grounded in investigation and inventory evidence.",
        }

    with (
        patch.object(gemini, "generate_structured_json", side_effect=_mock_generate),
        patch(
            "app.agents.nodes.investigation.lookup_order",
            new=AsyncMock(
                return_value={
                    "found": True,
                    "order_id": "ORD-1042",
                    "order": order_doc,
                    "source": "mongodb",
                    "error": None,
                }
            ),
        ),
        patch(
            "app.agents.nodes.inventory.lookup_inventory",
            new=AsyncMock(
                return_value={
                    "found": True,
                    "sku": "SKU-SENSOR-PRO",
                    "in_stock": True,
                    "available_qty": 14,
                    "item": inv_doc,
                    "source": "mongodb",
                    "error": None,
                }
            ),
        ),
    ):
        final_state = await run_multi_agent_task(
            task_id=task_id,
            goal="Investigate delayed order #1042, check replacement stock, and prepare response.",
            gemini=gemini,
            db=None,
            order_id="ORD-1042",
            max_retries=2,
            repository=repo,
        )

    assert final_state["retry_count"] == 1
    assert final_state["status"] == "awaiting_approval"
    assert final_state["requires_human_approval"] is True
    assert final_state["investigation"]["order_found"] is True
    assert final_state["inventory"]["available_qty"] == 14
    assert "14 available units" in captured_resolution_prompts[0]
    assert "DFW-NORTH-1" in captured_resolution_prompts[0]
    assert "14 units" in final_state["resolution"]["rationale"]
    assert "DFW-NORTH-1" in final_state["resolution"]["rationale"]
    assert final_state["resolution"]["email_draft"]["sent"] is False
    assert final_state["review"]["approved"] is True


def test_gemini_429_respects_provider_retry_delay():
    service = GeminiService(
        _settings(
            gemini_backoff_base_seconds=0.5,
            gemini_max_retry_delay_seconds=60.0,
        )
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        RuntimeError("429 RESOURCE_EXHAUSTED. Please retry in 12.5s."),
        SimpleNamespace(text='{"recovered": true}'),
    ]

    with (
        patch("app.services.gemini_service.genai.Client", return_value=mock_client),
        patch("app.services.gemini_service.time.sleep") as mock_sleep,
    ):
        result = service.generate_structured_json("sys", "prompt")

    assert result == {"recovered": True}
    assert mock_client.models.generate_content.call_count == 2
    mock_sleep.assert_called_once_with(12.5)


def test_gemini_zero_quota_429_avoids_duplicate_retries_and_uses_fallback():
    service = GeminiService(
        _settings(
            gemini_model="gemini-3.5-flash",
            gemini_fallback_model="gemini-2.5-flash",
            gemini_backoff_base_seconds=1.0,
        )
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        RuntimeError("429 RESOURCE_EXHAUSTED: Quota exceeded for metric, limit: 0"),
        SimpleNamespace(text='{"ok": true}'),
    ]

    with (
        patch("app.services.gemini_service.genai.Client", return_value=mock_client),
        patch("app.services.gemini_service.time.sleep") as mock_sleep,
    ):
        result = service.generate_structured_json("sys", "prompt")

    assert result == {"ok": True}
    models_called = [
        call.kwargs["model"] for call in mock_client.models.generate_content.call_args_list
    ]
    assert models_called == ["gemini-3.5-flash", "gemini-2.5-flash"]
    mock_sleep.assert_not_called()


def test_model_consistency_across_health_and_all_langgraph_agents():
    configured = _settings(gemini_model="gemini-3.5-flash")
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: configured

    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = [
        # 1. Planner
        SimpleNamespace(
            text='{"summary": "Analyze inventory", "steps": [{"step_id": "step-1", "description": "Scan", "assigned_agent": "inventory_analysis", "risk_level": "low"}, {"step_id": "step-2", "description": "Resolve", "assigned_agent": "resolution", "risk_level": "low"}, {"step_id": "step-3", "description": "Review", "assigned_agent": "reviewer", "risk_level": "low"}]}'
        ),
        # 2. Inventory Analysis
        SimpleNamespace(text='{"summary": "1 SKU checked.", "recommendations": ["None"]}'),
        # 3. Resolution
        SimpleNamespace(
            text='{"recommended_action": "No reorder needed.", "action_type": "inventory_audit", "requires_external_action": false, "rationale": "Sufficient stock.", "evidence_refs": ["mongodb:inventory:SKU-1"], "email_draft": null}'
        ),
        # 4. Reviewer
        SimpleNamespace(
            text='{"approved": true, "risk_level": "low", "unsupported_claims": [], "issues": [], "feedback": "Consistent."}'
        ),
    ]

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.gemini_service.genai.Client", return_value=mock_client),
        patch(
            "app.agents.nodes.inventory_analysis.list_inventory_records",
            new=AsyncMock(
                return_value={
                    "found": True,
                    "items": [{"sku": "SKU-1", "warehouse": "DFW-NORTH-1", "available_qty": 20, "reserved_qty": 0, "reorder_threshold": 5}],
                    "count": 1,
                    "source": "mongodb",
                    "error": None,
                }
            ),
        ),
        TestClient(app) as client,
    ):
        health_res = client.get("/api/health")
        assert health_res.status_code == 200
        assert health_res.json()["integrations"]["gemini_model"] == "gemini-3.5-flash"

        task_res = client.post(
            "/api/tasks",
            json={"goal": "Identify products below reorder threshold"},
        )
        assert task_res.status_code == 201
        assert task_res.json()["status"] == "completed"

    models_used = {
        call.kwargs["model"] for call in mock_client.models.generate_content.call_args_list
    }
    assert models_used == {"gemini-3.5-flash"}
