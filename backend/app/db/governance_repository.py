"""Repository for AURA 2.0 users, organizations, approval policies, kill switches, audit logs, and idempotency."""

from typing import Any, Dict, List, Optional
from uuid import uuid4

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.task_repository import utc_now_iso
from app.models.governance import (
    ApprovalPolicy,
    AuditLogEntry,
    IdempotencyRecord,
    KillSwitchState,
    OrganizationDoc,
    UserAccount,
    UserRole,
)


class GovernanceRepository:
    """Persists security, RBAC, audit, and idempotency records with in-memory fallback."""

    def __init__(self) -> None:
        self._users_by_email: Dict[str, Dict[str, Any]] = {}
        self._orgs: Dict[str, Dict[str, Any]] = {}
        self._policies: Dict[str, Dict[str, Any]] = {}
        self._kill_switches: Dict[str, Dict[str, Any]] = {}
        self._audit_logs: List[Dict[str, Any]] = []
        self._idempotency: Dict[str, Dict[str, Any]] = {}

    async def get_or_create_organization(
        self, org_id: str, name: str, db: Optional[AsyncIOMotorDatabase]
    ) -> OrganizationDoc:
        if db is not None:
            existing = await db["organizations"].find_one({"org_id": org_id}, {"_id": 0})
            if existing:
                return OrganizationDoc(**existing)
            now = utc_now_iso()
            org = OrganizationDoc(org_id=org_id, name=name, created_at=now, updated_at=now)
            await db["organizations"].insert_one(org.model_dump())
            return org

        if org_id in self._orgs:
            return OrganizationDoc(**self._orgs[org_id])
        now = utc_now_iso()
        org = OrganizationDoc(org_id=org_id, name=name, created_at=now, updated_at=now)
        self._orgs[org_id] = org.model_dump()
        return org

    async def get_user_by_email(
        self, email: str, db: Optional[AsyncIOMotorDatabase]
    ) -> Optional[UserAccount]:
        normalized = email.strip().lower()
        if db is not None:
            doc = await db["users"].find_one({"email": normalized}, {"_id": 0})
            if doc:
                return UserAccount(**doc)
        mem = self._users_by_email.get(normalized)
        return UserAccount(**mem) if mem else None

    async def create_user(
        self, user: UserAccount, db: Optional[AsyncIOMotorDatabase]
    ) -> UserAccount:
        doc = user.model_dump()
        doc["email"] = doc["email"].strip().lower()
        if db is not None:
            await db["users"].insert_one(dict(doc))
        else:
            self._users_by_email[doc["email"]] = doc
        return UserAccount(**doc)

    async def list_org_users(
        self, org_id: str, db: Optional[AsyncIOMotorDatabase]
    ) -> List[UserAccount]:
        if db is not None:
            cursor = db["users"].find({"org_id": org_id}, {"_id": 0}).sort("created_at", 1)
            docs = await cursor.to_list(length=200)
            return [UserAccount(**d) for d in docs]
        return [
            UserAccount(**d)
            for d in self._users_by_email.values()
            if d.get("org_id") == org_id
        ]

    async def update_user_role(
        self,
        org_id: str,
        user_id: str,
        new_role: UserRole,
        db: Optional[AsyncIOMotorDatabase],
    ) -> Optional[UserAccount]:
        now = utc_now_iso()
        if db is not None:
            await db["users"].update_one(
                {"org_id": org_id, "user_id": user_id},
                {"$set": {"role": new_role, "updated_at": now}},
            )
            doc = await db["users"].find_one(
                {"org_id": org_id, "user_id": user_id}, {"_id": 0}
            )
            return UserAccount(**doc) if doc else None

        for email, udoc in self._users_by_email.items():
            if udoc.get("org_id") == org_id and udoc.get("user_id") == user_id:
                udoc["role"] = new_role
                udoc["updated_at"] = now
                self._users_by_email[email] = udoc
                return UserAccount(**udoc)
        return None

    async def get_approval_policy(
        self, org_id: str, db: Optional[AsyncIOMotorDatabase]
    ) -> ApprovalPolicy:
        if db is not None:
            doc = await db["approval_policies"].find_one({"org_id": org_id}, {"_id": 0})
            if doc:
                return ApprovalPolicy(**doc)
        mem = self._policies.get(org_id)
        if mem:
            return ApprovalPolicy(**mem)
        return ApprovalPolicy(org_id=org_id, updated_at=utc_now_iso())

    async def upsert_approval_policy(
        self, policy: ApprovalPolicy, db: Optional[AsyncIOMotorDatabase]
    ) -> ApprovalPolicy:
        doc = policy.model_dump()
        doc["updated_at"] = utc_now_iso()
        if db is not None:
            await db["approval_policies"].update_one(
                {"org_id": policy.org_id},
                {"$set": doc},
                upsert=True,
            )
        else:
            self._policies[policy.org_id] = doc
        return ApprovalPolicy(**doc)

    async def get_kill_switch(
        self, org_id: str, db: Optional[AsyncIOMotorDatabase]
    ) -> KillSwitchState:
        if db is not None:
            doc = await db["kill_switches"].find_one({"org_id": org_id}, {"_id": 0})
            if doc:
                return KillSwitchState(**doc)
        mem = self._kill_switches.get(org_id)
        if mem:
            return KillSwitchState(**mem)
        return KillSwitchState(org_id=org_id, enabled=False, updated_at=utc_now_iso())

    async def set_kill_switch(
        self,
        org_id: str,
        enabled: bool,
        reason: Optional[str],
        actor_email: str,
        db: Optional[AsyncIOMotorDatabase],
    ) -> KillSwitchState:
        state = KillSwitchState(
            org_id=org_id,
            enabled=enabled,
            reason=reason,
            updated_by=actor_email,
            updated_at=utc_now_iso(),
        )
        doc = state.model_dump()
        if db is not None:
            await db["kill_switches"].update_one(
                {"org_id": org_id},
                {"$set": doc},
                upsert=True,
            )
        else:
            self._kill_switches[org_id] = doc
        return state

    async def append_audit_log(
        self,
        org_id: str,
        action: str,
        resource_type: str,
        outcome: str = "completed",
        actor_user_id: Optional[str] = None,
        actor_email: Optional[str] = None,
        actor_role: Optional[str] = None,
        resource_id: Optional[str] = None,
        correlation_id: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
        db: Optional[AsyncIOMotorDatabase] = None,
    ) -> AuditLogEntry:
        entry = AuditLogEntry(
            audit_id=str(uuid4()),
            org_id=org_id,
            actor_user_id=actor_user_id,
            actor_email=actor_email,
            actor_role=actor_role,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            outcome=outcome,  # type: ignore[arg-type]
            correlation_id=correlation_id,
            details=details or {},
            timestamp=utc_now_iso(),
        )
        doc = entry.model_dump()
        if db is not None:
            await db["audit_logs"].insert_one(dict(doc))
        else:
            self._audit_logs.append(doc)
        return entry

    async def list_audit_logs(
        self, org_id: str, db: Optional[AsyncIOMotorDatabase], limit: int = 100
    ) -> List[AuditLogEntry]:
        if db is not None:
            cursor = (
                db["audit_logs"]
                .find({"org_id": org_id}, {"_id": 0})
                .sort("timestamp", -1)
                .limit(limit)
            )
            docs = await cursor.to_list(length=limit)
            return [AuditLogEntry(**d) for d in docs]
        filtered = [d for d in self._audit_logs if d.get("org_id") == org_id]
        return [AuditLogEntry(**d) for d in reversed(filtered[-limit:])]

    async def acquire_idempotency_key(
        self,
        key: str,
        org_id: str,
        action: str,
        resource_id: str,
        db: Optional[AsyncIOMotorDatabase],
    ) -> Optional[IdempotencyRecord]:
        """Return existing completed/in-progress record if duplicate, or None after reserving."""
        now = utc_now_iso()
        if db is not None:
            existing = await db["idempotency_keys"].find_one({"key": key}, {"_id": 0})
            if existing and existing.get("status") in {"completed", "in_progress"}:
                return IdempotencyRecord(**existing)
            rec = IdempotencyRecord(
                key=key,
                org_id=org_id,
                action=action,
                resource_id=resource_id,
                status="in_progress",
                created_at=now,
                updated_at=now,
            )
            await db["idempotency_keys"].update_one(
                {"key": key}, {"$set": rec.model_dump()}, upsert=True
            )
            return None

        existing = self._idempotency.get(key)
        if existing and existing.get("status") in {"completed", "in_progress"}:
            return IdempotencyRecord(**existing)
        rec = IdempotencyRecord(
            key=key,
            org_id=org_id,
            action=action,
            resource_id=resource_id,
            status="in_progress",
            created_at=now,
            updated_at=now,
        )
        self._idempotency[key] = rec.model_dump()
        return None

    async def complete_idempotency_key(
        self,
        key: str,
        status_value: str,
        result: Dict[str, Any],
        db: Optional[AsyncIOMotorDatabase],
    ) -> None:
        now = utc_now_iso()
        if db is not None:
            await db["idempotency_keys"].update_one(
                {"key": key},
                {"$set": {"status": status_value, "result": result, "updated_at": now}},
            )
        elif key in self._idempotency:
            self._idempotency[key]["status"] = status_value
            self._idempotency[key]["result"] = result
            self._idempotency[key]["updated_at"] = now


governance_repository = GovernanceRepository()
