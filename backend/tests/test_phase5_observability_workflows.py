"""Phase 5 backend tests: Observability metrics, SSE streaming, deterministic replay, and custom workflows."""

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.security import create_access_token
from app.db.task_repository import task_repository, utc_now_iso
from app.main import create_app
from app.models.governance import PublicUserProfile
from app.models.task import ReviewVerdict, TaskDocument


def test_observability_metrics_sse_and_deterministic_replay():
    app = create_app()
    client = TestClient(app)

    now = utc_now_iso()
    task_id = "task-obs-replay-1"
    task_repository._memory_tasks[task_id] = TaskDocument(
        task_id=task_id,
        org_id="default_org",
        goal="Read-only audit",
        status="completed",
        review=ReviewVerdict(approved=True, risk_level="low"),
        created_at=now,
        updated_at=now,
    ).model_dump()

    metrics = client.get("/api/observability/metrics")
    assert metrics.status_code == 200
    assert metrics.json()["token_telemetry"]["observed"] is False

    replay = client.post(f"/api/observability/tasks/{task_id}/replay")
    assert replay.status_code == 200
    assert replay.json()["external_actions_executed"] is False
    assert replay.json()["replay_mode"] == "deterministic_read_only"

    sse = client.get(f"/api/observability/tasks/{task_id}/events/stream")
    assert sse.status_code == 200
    assert "text/event-stream" in sse.headers["content-type"]
    assert "stream_end" in sse.text


def test_custom_workflow_templates_org_isolation():
    app = create_app()
    client = TestClient(app)
    settings = Settings()

    tok_a, _ = create_access_token(
        PublicUserProfile(
            user_id="oa", email="a@wf.test", full_name="A", org_id="org_wf_a", role="owner"
        ),
        settings,
    )
    tok_b, _ = create_access_token(
        PublicUserProfile(
            user_id="ob", email="b@wf.test", full_name="B", org_id="org_wf_b", role="owner"
        ),
        settings,
    )

    created = client.post(
        "/api/workflows/templates",
        json={
            "name": "VIP Expedite Workflow",
            "goal_template": "Expedite order #{order_id}",
            "enabled_agents": ["planner", "investigation", "resolution", "reviewer"],
        },
        headers={"Authorization": f"Bearer {tok_a}"},
    )
    assert created.status_code == 201
    tpl_id = created.json()["template_id"]

    list_a = client.get("/api/workflows/templates", headers={"Authorization": f"Bearer {tok_a}"})
    list_b = client.get("/api/workflows/templates", headers={"Authorization": f"Bearer {tok_b}"})
    assert any(t["template_id"] == tpl_id for t in list_a.json()["templates"])
    assert not any(t["template_id"] == tpl_id for t in list_b.json()["templates"])
