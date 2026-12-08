"""Mocked unit and API tests for Brevo transactional email integration."""

from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app
from app.services.brevo_service import (
    BREVO_SMTP_EMAIL_URL,
    BrevoService,
    BrevoValidationError,
)


def _brevo_settings(**overrides) -> Settings:
    defaults = {
        "app_name": "AURA Test",
        "app_env": "test",
        "mongodb_uri": "",
        "gemini_api_key": "mocked-gemini-key",
        "gemini_model": "gemini-2.5-flash",
        "brevo_api_key": "mocked-brevo-key",
        "brevo_sender_email": "ops@aura-test.example.com",
        "brevo_sender_name": "AURA Ops Test",
        "brevo_timeout_seconds": 5.0,
    }
    defaults.update(overrides)
    return Settings(**defaults)


def _create_awaiting_approval_task(client: TestClient, to_email: str = "controlled.test@example.com") -> str:
    llm_responses = [
        {
            "summary": "Plan",
            "steps": [
                {
                    "step_id": "step-1",
                    "description": "Draft response",
                    "assigned_agent": "resolution",
                    "risk_level": "medium",
                }
            ],
        },
        {
            "recommended_action": "Send delay update",
            "action_type": "customer_communication",
            "requires_external_action": True,
            "rationale": "Verified delay",
            "evidence_refs": [],
            "email_draft": {
                "to_email": to_email,
                "subject": "Order #1042 Update",
                "body": "Your order is delayed by 48 hours.",
            },
        },
        {
            "approved": True,
            "risk_level": "medium",
            "unsupported_claims": [],
            "issues": [],
            "feedback": "Grounded.",
        },
    ]
    with patch(
        "app.services.gemini_service.GeminiService.generate_structured_json",
        side_effect=llm_responses,
    ):
        res = client.post("/api/tasks", json={"goal": "Send update for order #1042"})
    assert res.status_code == 201
    return res.json()["task_id"]


def test_brevo_configuration_never_exposes_key():
    unconfigured = _brevo_settings(brevo_api_key="your_brevo_api_key_here")
    assert unconfigured.is_brevo_configured is False

    configured = _brevo_settings()
    assert configured.is_brevo_configured is True

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: configured
    with TestClient(app) as client:
        res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["integrations"]["brevo_configured"] is True
    assert "mocked-brevo-key" not in res.text


@pytest.mark.asyncio
async def test_brevo_validates_recipient_subject_and_body():
    svc = BrevoService(_brevo_settings())

    with pytest.raises(BrevoValidationError, match="Invalid recipient"):
        await svc.send_transactional_email("not-an-email", "Subject", "Body")

    with pytest.raises(BrevoValidationError, match="subject"):
        await svc.send_transactional_email("user@example.com", "   ", "Body")

    with pytest.raises(BrevoValidationError, match="body"):
        await svc.send_transactional_email("user@example.com", "Subject", "")


@pytest.mark.asyncio
async def test_brevo_timeout_marks_uncertain_without_auto_retry():
    svc = BrevoService(_brevo_settings())
    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(side_effect=httpx.ReadTimeout("read timed out"))

    with patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_client):
        result = await svc.send_transactional_email(
            "controlled.test@example.com", "Subject", "Body"
        )

    assert result.delivery_status == "uncertain"
    assert result.requires_investigation is True
    mock_client.post.assert_awaited_once()


def test_approve_sends_email_and_prevents_duplicate_delivery():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _brevo_settings()

    mock_http_response = MagicMock()
    mock_http_response.status_code = 201
    mock_http_response.json.return_value = {"messageId": "<msg-2026-001@brevo>"}

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(return_value=mock_http_response)

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_client),
        TestClient(app) as client,
    ):
        task_id = _create_awaiting_approval_task(client, "controlled.test@example.com")

        approve_res = client.post(
            f"/api/tasks/{task_id}/approve",
            json={"actor": "ops-lead", "notes": "Verified"},
        )
        assert approve_res.status_code == 200
        body = approve_res.json()
        draft = body["resolution"]["email_draft"]
        assert draft["sent"] is True
        assert draft["delivery_status"] == "sent"
        assert draft["provider_message_id"] == "<msg-2026-001@brevo>"
        assert draft["sent_at"] is not None
        assert draft["attempt_count"] == 1

        mock_client.post.assert_awaited_once()
        call_args = mock_client.post.call_args
        assert call_args.args[0] == BREVO_SMTP_EMAIL_URL

        # Duplicate-send prevention on retry-email and re-approve
        retry_res = client.post(f"/api/tasks/{task_id}/retry-email")
        assert retry_res.status_code == 409
        reapprove_res = client.post(f"/api/tasks/{task_id}/approve")
        assert reapprove_res.status_code == 409
        mock_client.post.assert_awaited_once()

        events_res = client.get(f"/api/tasks/{task_id}/events")
        actions = [ev["action"] for ev in events_res.json()["events"]]
        assert "human_approved" in actions
        assert "email_sent" in actions


def test_invalid_recipient_and_api_failure_then_safe_retry():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _brevo_settings()

    # Case 1: Invalid recipient fails validation without calling Brevo HTTP API
    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient") as mock_http_cls,
        TestClient(app) as client,
    ):
        bad_task_id = _create_awaiting_approval_task(client, "invalid-email")
        res = client.post(f"/api/tasks/{bad_task_id}/approve")
        assert res.status_code == 200
        draft = res.json()["resolution"]["email_draft"]
        assert draft["sent"] is False
        assert draft["delivery_status"] == "failed"
        assert "Invalid recipient" in draft["last_error"]
        mock_http_cls.assert_not_called()

    # Case 2: Brevo 502 failure -> FAILED -> safe retry succeeds
    fail_resp = MagicMock(status_code=502)
    fail_resp.json.return_value = {"message": "Bad Gateway"}
    ok_resp = MagicMock(status_code=201)
    ok_resp.json.return_value = {"messageId": "<retry-ok@brevo>"}

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(side_effect=[fail_resp, ok_resp])

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_client),
        TestClient(app) as client,
    ):
        task_id = _create_awaiting_approval_task(client, "controlled.test@example.com")
        first_res = client.post(f"/api/tasks/{task_id}/approve")
        assert first_res.status_code == 200
        assert first_res.json()["resolution"]["email_draft"]["delivery_status"] == "failed"

        retry_res = client.post(f"/api/tasks/{task_id}/retry-email")
        assert retry_res.status_code == 200
        retried_draft = retry_res.json()["resolution"]["email_draft"]
        assert retried_draft["sent"] is True
        assert retried_draft["delivery_status"] == "sent"
        assert retried_draft["attempt_count"] == 2


def test_rejected_and_unapproved_tasks_cannot_send_emails():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _brevo_settings()

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient") as mock_http_cls,
        TestClient(app) as client,
    ):
        task_id = _create_awaiting_approval_task(client, "controlled.test@example.com")

        # Unapproved task cannot retry/send
        unapproved_retry = client.post(f"/api/tasks/{task_id}/retry-email")
        assert unapproved_retry.status_code == 409

        # Rejecting never sends email
        reject_res = client.post(
            f"/api/tasks/{task_id}/reject",
            json={"actor": "ops-lead", "notes": "Do not send"},
        )
        assert reject_res.status_code == 200
        assert reject_res.json()["resolution"]["email_draft"]["sent"] is False

        # Rejected task cannot retry/send
        rejected_retry = client.post(f"/api/tasks/{task_id}/retry-email")
        assert rejected_retry.status_code == 409
        mock_http_cls.assert_not_called()


def test_edit_recipient_validates_persists_and_sends_to_updated_address():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _brevo_settings()

    ok_resp = MagicMock(status_code=201)
    ok_resp.json.return_value = {"messageId": "<updated-recipient@brevo>"}

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(return_value=ok_resp)

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_client),
        TestClient(app) as client,
    ):
        task_id = _create_awaiting_approval_task(client, "original.demo@example.com")

        # Invalid recipient is rejected with 422 and never sends
        bad_patch = client.patch(
            f"/api/tasks/{task_id}/email-recipient",
            json={"to_email": "bad-email", "actor": "ops-lead"},
        )
        assert bad_patch.status_code == 422
        mock_client.post.assert_not_called()

        # Valid recipient update persists without sending
        good_patch = client.patch(
            f"/api/tasks/{task_id}/email-recipient",
            json={"to_email": "real.operator.test@example.com", "actor": "ops-lead"},
        )
        assert good_patch.status_code == 200
        patched_body = good_patch.json()
        assert patched_body["status"] == "awaiting_approval"
        assert patched_body["resolution"]["email_draft"]["to_email"] == "real.operator.test@example.com"
        assert patched_body["resolution"]["email_draft"]["sent"] is False
        mock_client.post.assert_not_called()

        # Approve sends to updated recipient, not original demo address
        approve_res = client.post(
            f"/api/tasks/{task_id}/approve",
            json={"actor": "ops-lead", "notes": "Send to updated recipient"},
        )
        assert approve_res.status_code == 200
        approved_draft = approve_res.json()["resolution"]["email_draft"]
        assert approved_draft["sent"] is True
        assert approved_draft["to_email"] == "real.operator.test@example.com"

        sent_payload = mock_client.post.call_args.kwargs["json"]
        assert sent_payload["to"] == [{"email": "real.operator.test@example.com"}]

        events_res = client.get(f"/api/tasks/{task_id}/events")
        actions = [ev["action"] for ev in events_res.json()["events"]]
        assert "email_recipient_updated" in actions
        assert "email_sent" in actions


def test_approve_with_inline_invalid_or_updated_recipient():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: _brevo_settings()

    ok_resp = MagicMock(status_code=201)
    ok_resp.json.return_value = {"messageId": "<inline-updated@brevo>"}

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(return_value=ok_resp)

    with (
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_client),
        TestClient(app) as client,
    ):
        task_id = _create_awaiting_approval_task(client, "original.demo@example.com")

        # Inline invalid email blocks approval with 422
        bad_approve = client.post(
            f"/api/tasks/{task_id}/approve",
            json={"actor": "ops-lead", "to_email": "not-valid"},
        )
        assert bad_approve.status_code == 422
        assert client.get(f"/api/tasks/{task_id}").json()["status"] == "awaiting_approval"
        mock_client.post.assert_not_called()

        # Inline valid updated email persists and sends to new address
        good_approve = client.post(
            f"/api/tasks/{task_id}/approve",
            json={"actor": "ops-lead", "to_email": "inline.updated@example.com"},
        )
        assert good_approve.status_code == 200
        assert good_approve.json()["resolution"]["email_draft"]["to_email"] == "inline.updated@example.com"
        assert mock_client.post.call_args.kwargs["json"]["to"] == [
            {"email": "inline.updated@example.com"}
        ]


def test_brevo_request_construction_and_fresh_env_key(monkeypatch):
    monkeypatch.setenv("BREVO_API_KEY", "diag-key-v1")
    monkeypatch.setenv("BREVO_SENDER_EMAIL", "ops@aura-diag.example.com")
    monkeypatch.setenv("BREVO_SENDER_NAME", "AURA Diag")

    settings_v1 = get_settings()
    assert settings_v1.brevo_api_key == "diag-key-v1"

    # Updating BREVO_API_KEY in environment must not return a stale cached key
    monkeypatch.setenv("BREVO_API_KEY", "diag-key-v2")
    settings_v2 = get_settings()
    assert settings_v2.brevo_api_key == "diag-key-v2"

    service = BrevoService(settings_v2)
    url, headers, payload = service.build_request(
        to_email="  recipient@example.com ",
        subject=" Order #1042 Update ",
        body=" Delay update body ",
    )

    assert url == "https://api.brevo.com/v3/smtp/email"
    assert list(headers.keys()) == ["api-key", "accept", "content-type"]
    assert headers["api-key"] == "diag-key-v2"
    assert headers["accept"] == "application/json"
    assert headers["content-type"] == "application/json"
    assert payload == {
        "sender": {"name": "AURA Diag", "email": "ops@aura-diag.example.com"},
        "to": [{"email": "recipient@example.com"}],
        "subject": "Order #1042 Update",
        "textContent": "Delay update body",
    }


def test_brevo_401_response_details_captured_and_logged_without_exposing_key(caplog):
    app = create_app()
    secret_key = "xkeysib-super-secret-test-key-999"
    app.dependency_overrides[get_settings] = lambda: _brevo_settings(
        brevo_api_key=secret_key
    )

    err_resp = MagicMock(status_code=401)
    err_resp.json.return_value = {
        "code": "unauthorized",
        "message": f"Key not found ({secret_key})",
    }

    mock_client = MagicMock()
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client.__aexit__ = AsyncMock(return_value=False)
    mock_client.post = AsyncMock(return_value=err_resp)

    with (
        caplog.at_level("ERROR", logger="app.services.brevo_service"),
        patch("app.db.mongodb.mongodb_manager.get_database", return_value=None),
        patch("app.services.brevo_service.httpx.AsyncClient", return_value=mock_client),
        TestClient(app) as client,
    ):
        task_id = _create_awaiting_approval_task(client, "controlled.test@example.com")
        res = client.post(f"/api/tasks/{task_id}/approve", json={"actor": "ops-lead"})

    assert res.status_code == 200
    draft = res.json()["resolution"]["email_draft"]
    assert draft["sent"] is False
    assert draft["delivery_status"] == "failed"
    assert "401" in draft["last_error"]
    assert "unauthorized" in draft["last_error"]
    assert "Key not found" in draft["last_error"]
    assert draft["provider_response"]["code"] == "unauthorized"
    assert secret_key not in draft["last_error"]
    assert secret_key not in str(draft["provider_response"])

    assert "status=401" in caplog.text
    assert "code=unauthorized" in caplog.text
    assert secret_key not in caplog.text
    assert "api-key" not in caplog.text.lower()

    events_res = client.get(f"/api/tasks/{task_id}/events")
    failed_events = [
        ev for ev in events_res.json()["events"] if ev["action"] == "email_delivery_failed"
    ]
    assert len(failed_events) == 1
    assert failed_events[0]["details"]["provider_status_code"] == 401
    assert failed_events[0]["details"]["provider_response"]["code"] == "unauthorized"
    assert secret_key not in str(failed_events[0])
