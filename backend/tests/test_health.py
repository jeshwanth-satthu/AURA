"""Backend API and integration readiness tests."""

from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.db.mongodb import DatabaseHealth
from app.main import create_app


def _override_settings(**kwargs) -> Settings:
    defaults = {
        "app_name": "AURA Test Platform",
        "app_env": "test",
        "mongodb_uri": "",
        "mongodb_db_name": "aura_test",
        "gemini_api_key": "",
        "gemini_model": "gemini-2.5-flash",
    }
    defaults.update(kwargs)
    return Settings(**defaults)


def test_health_endpoint_returns_ok():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _override_settings()

    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "AURA Test Platform"
    assert payload["integrations"]["langgraph_ready"] is True
    assert payload["integrations"]["gemini_configured"] is False
    assert payload["integrations"]["mongodb_configured"] is False


def test_database_health_unconfigured_returns_503():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _override_settings()

    with TestClient(app) as client:
        response = client.get("/api/health/database")

    assert response.status_code == 503
    payload = response.json()
    assert payload["status"] == "unconfigured"
    assert payload["configured"] is False
    assert payload["connected"] is False
    assert payload["database"] == "aura_test"


def test_database_health_connected_returns_200():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _override_settings(
        mongodb_uri="mongodb+srv://user:pass@cluster.example.mongodb.net/?retryWrites=true"
    )

    mock_health = DatabaseHealth(
        configured=True,
        connected=True,
        database_name="aura_test",
        latency_ms=12.4,
    )

    with patch("app.api.routes.health.mongodb_manager.ping", new=AsyncMock(return_value=mock_health)):
        with TestClient(app) as client:
            response = client.get("/api/health/database")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["configured"] is True
    assert payload["connected"] is True
    assert payload["latency_ms"] == 12.4


def test_agents_status_endpoint():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _override_settings()

    with TestClient(app) as client:
        response = client.get("/api/agents/status")

    assert response.status_code == 200
    payload = response.json()
    assert payload["langgraph_ready"] is True
    assert payload["nodes"] == ["planner", "verifier"]


def test_plan_endpoint_requires_gemini_configuration():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _override_settings()

    with TestClient(app) as client:
        response = client.post(
            "/api/agents/plan",
            json={"objective": "Triage production latency spike"},
        )

    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]


def test_plan_endpoint_executes_langgraph_with_gemini_output():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _override_settings(
        gemini_api_key="test-key-not-real"
    )

    mocked_plan = {
        "model": "gemini-2.5-flash",
        "summary": "Investigate and mitigate latency spike.",
        "tasks": [
            {
                "title": "Collect p95 latency metrics",
                "agent_role": "Analyst",
                "priority": "high",
                "rationale": "Identify affected endpoints.",
            },
            {
                "title": "Verify database connection pool",
                "agent_role": "Verifier",
                "priority": "medium",
                "rationale": "Rule out saturation.",
            },
        ],
    }

    with patch(
        "app.api.routes.agents.GeminiService.generate_operational_plan",
        return_value=mocked_plan,
    ):
        with TestClient(app) as client:
            response = client.post(
                "/api/agents/plan",
                json={"objective": "Triage production latency spike"},
            )

    assert response.status_code == 200
    payload = response.json()
    assert payload["graph_status"] == "ready"
    assert payload["summary"] == "Investigate and mitigate latency spike."
    assert len(payload["tasks"]) == 2
    assert payload["tasks"][0]["agent_role"] == "Analyst"
