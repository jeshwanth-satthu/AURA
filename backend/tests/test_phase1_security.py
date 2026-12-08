"""Phase 1 tests: Authentication, RBAC, multi-tenant isolation, kill switch, and idempotency."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db.governance_repository import governance_repository
from app.db.task_repository import task_repository, utc_now_iso
from app.main import create_app
from app.models.governance import PublicUserProfile
from app.models.task import EmailDraft, ResolutionProposal, ReviewVerdict, TaskDocument


@pytest.fixture
def client():
    # Isolate in-memory stores per test
    governance_repository._users_by_email.clear()
    governance_repository._orgs.clear()
    governance_repository._policies.clear()
    governance_repository._kill_switches.clear()
    governance_repository._audit_logs.clear()
    governance_repository._idempotency.clear()
    app = create_app()
    return TestClient(app)


def test_password_hashing_never_stores_plaintext():
    raw = "Sup3rS3cret!Pass"
    hashed = hash_password(raw)
    assert raw not in hashed
    assert hashed.startswith("pbkdf2_sha256$")
    assert verify_password(raw, hashed) is True
    assert verify_password("wrong-password", hashed) is False


def test_register_login_and_me_flow(client: TestClient):
    reg_res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alice Owner",
            "email": "alice@acme.test",
            "organization_name": "Acme Retail",
            "password": "StrongPassword!123",
        },
    )
    assert reg_res.status_code == 201
    reg_data = reg_res.json()
    assert reg_data["user"]["role"] == "owner"
    assert reg_data["user"]["email"] == "alice@acme.test"
    token = reg_data["access_token"]

    # Password hash is not plaintext
    stored = governance_repository._users_by_email["alice@acme.test"]
    assert stored["password_hash"] != "StrongPassword!123"

    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_res.status_code == 200
    assert me_res.json()["org_id"] == reg_data["user"]["org_id"]

    # Wrong password rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "alice@acme.test", "password": "wrong"},
    )
    assert bad_login.status_code == 401

    # Tampered token rejected
    bad_token_res = client.get(
        "/api/auth/me", headers={"Authorization": "Bearer invalid.token.sig"}
    )
    assert bad_token_res.status_code == 401


def test_rbac_viewer_cannot_mutate_or_approve(client: TestClient):
    settings = Settings()
    viewer = PublicUserProfile(
        user_id="u-viewer",
        email="viewer@acme.test",
        full_name="Victor Viewer",
        org_id="org_acme",
        role="viewer",
    )
    token, _ = create_access_token(viewer, settings)
    headers = {"Authorization": f"Bearer {token}"}

    res_create = client.post(
        "/api/tasks",
        json={"goal": "Investigate delayed order #1042"},
        headers=headers,
    )
    assert res_create.status_code == 403

    res_policy = client.put(
        "/api/security/policies",
        json={"require_separation_of_duties": True},
        headers=headers,
    )
    assert res_policy.status_code == 403

    res_approve = client.post("/api/tasks/nonexistent/approve", headers=headers)
    assert res_approve.status_code == 403


def test_cross_tenant_isolation_blocks_other_org_access(client: TestClient):
    settings = Settings()
    org_a_user = PublicUserProfile(
        user_id="u-a",
        email="op@orga.test",
        full_name="Op A",
        org_id="org_alpha",
        role="owner",
    )
    org_b_user = PublicUserProfile(
        user_id="u-b",
        email="op@orgb.test",
        full_name="Op B",
        org_id="org_beta",
        role="owner",
    )
    token_a, _ = create_access_token(org_a_user, settings)
    token_b, _ = create_access_token(org_b_user, settings)

    task_id = str(uuid4())
    now = utc_now_iso()
    task_doc = TaskDocument(
        task_id=task_id,
        org_id="org_alpha",
        created_by="u-a",
        goal="Confidential Org Alpha task",
        status="awaiting_approval",
        requires_human_approval=True,
        approval_status="pending",
        created_at=now,
        updated_at=now,
    )
    task_repository._memory_tasks[task_id] = task_doc.model_dump()

    # Org A can list and fetch it
    list_a = client.get("/api/tasks", headers={"Authorization": f"Bearer {token_a}"})
    assert list_a.status_code == 200
    assert any(t["task_id"] == task_id for t in list_a.json()["tasks"])

    # Org B cannot list, fetch, or approve Org A's task
    list_b = client.get("/api/tasks", headers={"Authorization": f"Bearer {token_b}"})
    assert list_b.status_code == 200
    assert not any(t["task_id"] == task_id for t in list_b.json()["tasks"])

    get_b = client.get(
        f"/api/tasks/{task_id}", headers={"Authorization": f"Bearer {token_b}"}
    )
    assert get_b.status_code == 404

    approve_b = client.post(
        f"/api/tasks/{task_id}/approve",
        headers={"Authorization": f"Bearer {token_b}"},
    )
    assert approve_b.status_code == 404


def test_separation_of_duties_and_kill_switch_on_approve(client: TestClient):
    settings = Settings()
    owner = PublicUserProfile(
        user_id="u-owner",
        email="owner@sec.test",
        full_name="Owner",
        org_id="org_sec",
        role="owner",
    )
    reviewer_op = PublicUserProfile(
        user_id="u-reviewer",
        email="rev@sec.test",
        full_name="Reviewer Op",
        org_id="org_sec",
        role="ops_manager",
    )
    owner_token, _ = create_access_token(owner, settings)
    rev_token, _ = create_access_token(reviewer_op, settings)

    # Enable separation of duties
    pol_res = client.put(
        "/api/security/policies",
        json={"require_separation_of_duties": True},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert pol_res.status_code == 200
    assert pol_res.json()["require_separation_of_duties"] is True

    task_id = str(uuid4())
    now = utc_now_iso()
    task_doc = TaskDocument(
        task_id=task_id,
        org_id="org_sec",
        created_by="u-owner",
        goal="Send customer apology email",
        status="awaiting_approval",
        requires_human_approval=True,
        approval_status="pending",
        resolution=ResolutionProposal(
            recommended_action="Send apology email",
            action_type="customer_communication",
            requires_external_action=True,
            email_draft=EmailDraft(
                to_email="customer@example.com",
                subject="Order Update",
                body="Sorry for the delay.",
            ),
        ),
        review=ReviewVerdict(approved=True, risk_level="low"),
        created_at=now,
        updated_at=now,
    )
    task_repository._memory_tasks[task_id] = task_doc.model_dump()

    # Creator cannot self-approve
    self_approve = client.post(
        f"/api/tasks/{task_id}/approve",
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert self_approve.status_code == 403

    # Enable kill switch -> blocks even a different approver
    ks_res = client.put(
        "/api/security/kill-switch",
        json={"enabled": True, "reason": "Emergency incident"},
        headers={"Authorization": f"Bearer {owner_token}"},
    )
    assert ks_res.status_code == 200
    assert ks_res.json()["enabled"] is True

    blocked_approve = client.post(
        f"/api/tasks/{task_id}/approve",
        headers={"Authorization": f"Bearer {rev_token}"},
    )
    assert blocked_approve.status_code == 423


@pytest.mark.asyncio
async def test_idempotency_guard_prevents_duplicate_action():
    governance_repository._idempotency.clear()
    key = "send_email:task-999:attempt:1"
    first = await governance_repository.acquire_idempotency_key(
        key=key,
        org_id="default_org",
        action="send_customer_email",
        resource_id="task-999",
        db=None,
    )
    assert first is None

    duplicate = await governance_repository.acquire_idempotency_key(
        key=key,
        org_id="default_org",
        action="send_customer_email",
        resource_id="task-999",
        db=None,
    )
    assert duplicate is not None
    assert duplicate.status == "in_progress"
