"""MongoDB persistence repository for multi-agent tasks and execution event logs."""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.task import AgentEventLog, TaskDocument


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat()


def _org_query(org_id: Optional[str]) -> Dict[str, Any]:
    if not org_id:
        return {}
    if org_id == "default_org":
        # Backward-compatible migration: legacy single-org docs without org_id belong to default_org
        return {"$or": [{"org_id": "default_org"}, {"org_id": {"$exists": False}}]}
    return {"org_id": org_id}


def _mem_matches_org(doc: Dict[str, Any], org_id: Optional[str]) -> bool:
    if not org_id:
        return True
    doc_org = doc.get("org_id") or "default_org"
    return doc_org == org_id


class TaskRepository:
    """Persists task execution state and event logs in MongoDB (with memory fallback)."""

    def __init__(self) -> None:
        self._memory_tasks: Dict[str, Dict[str, Any]] = {}
        self._memory_events: Dict[str, List[Dict[str, Any]]] = {}

    async def create_task(
        self, task: TaskDocument, db: Optional[AsyncIOMotorDatabase]
    ) -> TaskDocument:
        """Store a new task document."""
        doc = task.model_dump()
        if db is not None:
            doc["persisted"] = True
            await db["agent_tasks"].insert_one(dict(doc))
            task.persisted = True
        else:
            doc["persisted"] = False
            self._memory_tasks[task.task_id] = doc
            task.persisted = False
        return task

    async def get_task(
        self,
        task_id: str,
        db: Optional[AsyncIOMotorDatabase],
        org_id: Optional[str] = None,
    ) -> Optional[TaskDocument]:
        """Retrieve a task document by task_id, optionally scoped by org_id."""
        if db is not None:
            query: Dict[str, Any] = {"task_id": task_id, **_org_query(org_id)}
            doc = await db["agent_tasks"].find_one(query, {"_id": 0})
            if doc is not None:
                return TaskDocument(**doc)
        mem_doc = self._memory_tasks.get(task_id)
        if mem_doc is not None and _mem_matches_org(mem_doc, org_id):
            return TaskDocument(**mem_doc)
        return None

    async def update_task(
        self,
        task_id: str,
        updates: Dict[str, Any],
        db: Optional[AsyncIOMotorDatabase],
    ) -> Optional[TaskDocument]:
        """Update fields on an existing task document."""
        patch = {**updates, "updated_at": utc_now_iso()}
        if db is not None:
            patch["persisted"] = True
            await db["agent_tasks"].update_one({"task_id": task_id}, {"$set": patch})
            doc = await db["agent_tasks"].find_one({"task_id": task_id}, {"_id": 0})
            if doc is not None:
                return TaskDocument(**doc)
        if task_id in self._memory_tasks:
            self._memory_tasks[task_id].update(patch)
            return TaskDocument(**self._memory_tasks[task_id])
        return None

    async def is_cancelled(
        self, task_id: str, db: Optional[AsyncIOMotorDatabase]
    ) -> bool:
        """Check whether the task has been marked cancelled."""
        task = await self.get_task(task_id, db)
        return bool(task and (task.cancelled or task.status == "cancelled"))

    async def append_event(
        self,
        task_id: str,
        actor_type: str,
        actor_name: str,
        action: str,
        status: str,
        details: Optional[Dict[str, Any]] = None,
        db: Optional[AsyncIOMotorDatabase] = None,
        org_id: str = "default_org",
        correlation_id: Optional[str] = None,
    ) -> AgentEventLog:
        """Append an immutable agent/tool/human execution log entry."""
        event = AgentEventLog(
            event_id=str(uuid4()),
            task_id=task_id,
            org_id=org_id,
            correlation_id=correlation_id,
            timestamp=utc_now_iso(),
            actor_type=actor_type,  # type: ignore[arg-type]
            actor_name=actor_name,
            action=action,
            status=status,
            details=details or {},
        )
        doc = event.model_dump()
        if db is not None:
            await db["agent_events"].insert_one(dict(doc))
        else:
            self._memory_events.setdefault(task_id, []).append(doc)
        return event

    async def list_events(
        self, task_id: str, db: Optional[AsyncIOMotorDatabase]
    ) -> List[AgentEventLog]:
        """List all execution events for a task in chronological order."""
        if db is not None:
            cursor = (
                db["agent_events"]
                .find({"task_id": task_id}, {"_id": 0})
                .sort("timestamp", 1)
            )
            docs = await cursor.to_list(length=500)
            return [AgentEventLog(**doc) for doc in docs]
        return [
            AgentEventLog(**doc) for doc in self._memory_events.get(task_id, [])
        ]

    async def list_tasks(
        self,
        db: Optional[AsyncIOMotorDatabase],
        limit: int = 50,
        org_id: Optional[str] = None,
    ) -> List[TaskDocument]:
        """List persisted multi-agent tasks ordered by newest first."""
        if db is not None:
            cursor = (
                db["agent_tasks"]
                .find(_org_query(org_id), {"_id": 0})
                .sort("created_at", -1)
                .limit(limit)
            )
            docs = await cursor.to_list(length=limit)
            return [TaskDocument(**doc) for doc in docs]

        mem_docs = sorted(
            (d for d in self._memory_tasks.values() if _mem_matches_org(d, org_id)),
            key=lambda d: d.get("created_at", ""),
            reverse=True,
        )[:limit]
        return [TaskDocument(**doc) for doc in mem_docs]


task_repository = TaskRepository()
