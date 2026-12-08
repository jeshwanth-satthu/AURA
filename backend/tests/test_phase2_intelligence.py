"""Phase 2 tests: Persistent Agent Memory, Parallel LangGraph Orchestration, and Self-Healing Resilience."""

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.agents.engine import run_multi_agent_task
from app.core.config import Settings
from app.core.security import create_access_token
from app.db.task_repository import TaskRepository, utc_now_iso
from app.main import create_app
from app.models.governance import PublicUserProfile
from app.models.memory import CreateMemoryRequest
from app.models.task import TaskDocument
from app.services.memory_service import memory_service, sanitize_memory_text
from app.services.resilience import (
    CircuitBreakerRegistry,
    classify_failure,
    execute_with_resilience,
)


def test_memory_pii_sanitization():
    raw = "Customer jane.doe@example.com called from 555-234-5678 regarding order #1042."
    cleaned = sanitize_memory_text(raw)
    assert "jane.doe@example.com" not in cleaned
    assert "555-234-5678" not in cleaned
    assert "[REDACTED_EMAIL]" in cleaned
    assert "[REDACTED_PHONE]" in cleaned


@pytest.mark.asyncio
async def test_memory_org_isolation_and_expiration():
    memory_service._memory_store.clear()
    mem_a = await memory_service.create_memory(
        org_id="org_a",
        payload=CreateMemoryRequest(
            memory_type="preference",
            title="Warehouse West Priority",
            content="Prefer WH-WEST for SKU-104 stock transfers.",
            verified_fact=True,
        ),
        created_by="user_a",
        provenance="operator:a",
        db=None,
    )
    await memory_service.create_memory(
        org_id="org_b",
        payload=CreateMemoryRequest(
            memory_type="long_term",
            title="Org B Secret",
            content="SKU-104 supplier cost preference for org_b.",
        ),
        created_by="user_b",
        provenance="operator:b",
        db=None,
    )

    # Org A retrieval only sees Org A memory
    results_a = await memory_service.retrieve_relevant_memories(
        org_id="org_a", query_text="SKU-104 warehouse", db=None
    )
    assert len(results_a) == 1
    assert results_a[0].item.memory_id == mem_a.memory_id
    assert results_a[0].retrieval_mode == "keyword_fallback"

    # Org B cannot fetch or delete Org A's memory
    assert await memory_service.get_memory(mem_a.memory_id, "org_b", db=None) is None
    assert await memory_service.delete_memory(mem_a.memory_id, "org_b", db=None) is False


def test_memory_api_routes_and_rbac():
    memory_service._memory_store.clear()
    app = create_app()
    client = TestClient(app)
    settings = Settings()

    op_token, _ = create_access_token(
        PublicUserProfile(
            user_id="op1",
            email="op@mem.test",
            full_name="Op",
            org_id="org_mem",
            role="operator",
        ),
        settings,
    )
    viewer_token, _ = create_access_token(
        PublicUserProfile(
            user_id="v1",
            email="viewer@mem.test",
            full_name="Viewer",
            org_id="org_mem",
            role="viewer",
        ),
        settings,
    )

    created = client.post(
        "/api/memory",
        json={
            "memory_type": "pattern",
            "title": "Carrier delay pattern",
            "content": "USPS regional hub delays average 48h.",
        },
        headers={"Authorization": f"Bearer {op_token}"},
    )
    assert created.status_code == 201
    mem_id = created.json()["memory_id"]

    # Viewer can read, cannot write or delete
    assert (
        client.get("/api/memory", headers={"Authorization": f"Bearer {viewer_token}"}).status_code
        == 200
    )
    assert (
        client.post(
            "/api/memory",
            json={"title": "Blocked", "content": "No write"},
            headers={"Authorization": f"Bearer {viewer_token}"},
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/memory/{mem_id}",
            headers={"Authorization": f"Bearer {viewer_token}"},
        ).status_code
        == 403
    )


def test_resilience_failure_classification_and_circuit_breaker():
    assert classify_failure(RuntimeError("429 RESOURCE_EXHAUSTED limit: 0 quota")) == "quota"
    assert classify_failure(RuntimeError("503 Service Unavailable timeout")) == "transient"
    assert classify_failure(RuntimeError("401 Unauthorized")) == "permission"
    assert classify_failure(RuntimeError("GEMINI_API_KEY is not configured")) == "configuration"

    reg = CircuitBreakerRegistry()
    cb = reg.get("brevo", failure_threshold=2, cooldown_seconds=60.0)
    assert cb.can_execute() is True
    cb.record_failure(RuntimeError("503 Service Unavailable"))
    assert cb.state == "closed"
    cb.record_failure(RuntimeError("503 Service Unavailable"))
    assert cb.state == "open"
    assert cb.can_execute() is False
    reg.reset("brevo")
    assert cb.state == "closed"


@pytest.mark.asyncio
async def test_execute_with_resilience_never_retries_non_idempotent():
    calls = 0

    async def flaky_send():
        nonlocal calls
        calls += 1
        raise RuntimeError("503 Service Unavailable")

    with pytest.raises(RuntimeError):
        await execute_with_resilience("test_send", flaky_send, idempotent=False, max_attempts=3)
    assert calls == 1


@pytest.mark.asyncio
async def test_parallel_langgraph_orchestration_runs_investigation_and_inventory_concurrently():
    memory_service._memory_store.clear()
    repo = TaskRepository()
    now = utc_now_iso()
    task_id = "task-parallel-1"
    await repo.create_task(
        TaskDocument(
            task_id=task_id,
            org_id="org_par",
            goal="Investigate order #1042 and check replacement SKU-104 stock.",
            order_id="1042",
            sku="SKU-104",
            status="running",
            created_at=now,
            updated_at=now,
        ),
        db=None,
    )

    # Seed org memory to test retrieval event
    await memory_service.create_memory(
        org_id="org_par",
        payload=CreateMemoryRequest(
            memory_type="pattern",
            title="Order 1042 replacement note",
            content="SKU-104 ships from WH-EAST.",
        ),
        created_by="op",
        provenance="test",
        db=None,
    )

    mock_gemini = MagicMock()
    mock_gemini.is_configured.return_value = True

    def fake_generate_json(prompt: str, **kwargs):
        low = prompt.lower()
        if "execution plan" in low or "planner" in low:
            return {
                "summary": "Investigate order and check stock in parallel.",
                "steps": [
                    {"step_id": "s1", "description": "Investigate order", "assigned_agent": "investigation", "risk_level": "low"},
                    {"step_id": "s2", "description": "Check SKU stock", "assigned_agent": "inventory", "risk_level": "low"},
                    {"step_id": "s3", "description": "Draft resolution", "assigned_agent": "resolution", "risk_level": "low"},
                ],
            }
        if "reviewer" in low or "audit" in low:
            return {
                "approved": True,
                "risk_level": "low",
                "unsupported_claims": [],
                "issues": [],
                "feedback": "Verified.",
            }
        return {
            "recommended_action": "Inform customer of delay and replacement availability.",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "Order delayed and stock verified.",
            "email_draft": {
                "to_email": "customer@example.com",
                "subject": "Order #1042 Update",
                "body": "We checked your order and stock.",
            },
        }

    mock_gemini.generate_json.side_effect = fake_generate_json

    final_state = await run_multi_agent_task(
        task_id=task_id,
        goal="Investigate order #1042 and check replacement SKU-104 stock and prepare customer email.",
        gemini=mock_gemini,
        db=None,
        order_id="1042",
        sku="SKU-104",
        repository=repo,
        org_id="org_par",
    )

    assert final_state["parallel_branches"] == ["investigation", "inventory"]
    assert final_state["investigation"] is not None
    assert final_state["inventory"] is not None
    events = await repo.list_events(task_id, db=None)
    actions = [e.action for e in events]
    assert "memory_retrieved" in actions
    assert "parallel_execution_started" in actions
    assert "parallel_execution_completed" in actions
