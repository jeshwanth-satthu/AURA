"""Persistent Agent Memory service with org isolation, PII minimization, and keyword/semantic fallback."""

import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from uuid import uuid4

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.task_repository import utc_now_iso
from app.models.memory import (
    AgentMemoryItem,
    CreateMemoryRequest,
    MemorySearchResult,
    MemoryType,
    UpdateMemoryRequest,
)

_EMAIL_PATTERN = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_PATTERN = re.compile(r"\b(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3}\)?[\s-]?)\d{3}[\s-]?\d{4}\b")


def sanitize_memory_text(text: str) -> str:
    """Strip unnecessary personal email addresses and phone numbers before persisting memory."""
    cleaned = _EMAIL_PATTERN.sub("[REDACTED_EMAIL]", text or "")
    cleaned = _PHONE_PATTERN.sub("[REDACTED_PHONE]", cleaned)
    return cleaned.strip()


def _tokenize(text: str) -> set[str]:
    return {tok for tok in re.findall(r"[a-z0-9_#-]{2,}", (text or "").lower())}


def _is_expired(expires_at: Optional[str]) -> bool:
    if not expires_at:
        return False
    try:
        dt = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        return datetime.now(timezone.utc) >= dt
    except ValueError:
        return False


class MemoryService:
    """Manages short-term and long-term organization-scoped memories."""

    def __init__(self) -> None:
        self._memory_store: Dict[str, Dict[str, Any]] = {}

    async def create_memory(
        self,
        org_id: str,
        payload: CreateMemoryRequest,
        created_by: Optional[str],
        provenance: str,
        db: Optional[AsyncIOMotorDatabase],
        confidence: float = 0.85,
    ) -> AgentMemoryItem:
        now = utc_now_iso()
        expires_at: Optional[str] = None
        if payload.ttl_hours is not None:
            expires_at = (
                datetime.now(timezone.utc) + timedelta(hours=payload.ttl_hours)
            ).isoformat()

        sanitized_content = sanitize_memory_text(payload.content)
        sanitized_title = sanitize_memory_text(payload.title)
        auto_keywords = sorted(
            _tokenize(sanitized_title) | _tokenize(sanitized_content) | {k.lower() for k in payload.keywords}
        )[:20]

        item = AgentMemoryItem(
            memory_id=str(uuid4()),
            org_id=org_id,
            created_by=created_by,
            memory_type=payload.memory_type,
            title=sanitized_title,
            content=sanitized_content,
            keywords=auto_keywords,
            source_task_id=payload.source_task_id,
            provenance=provenance,
            confidence=confidence if payload.verified_fact else min(confidence, 0.8),
            verified_fact=payload.verified_fact,
            archived=False,
            expires_at=expires_at,
            created_at=now,
            updated_at=now,
        )
        doc = item.model_dump()
        if db is not None:
            await db["agent_memories"].insert_one(dict(doc))
        else:
            self._memory_store[item.memory_id] = doc
        return item

    async def list_memories(
        self,
        org_id: str,
        db: Optional[AsyncIOMotorDatabase],
        include_archived: bool = False,
        memory_type: Optional[MemoryType] = None,
        limit: int = 100,
    ) -> List[AgentMemoryItem]:
        query: Dict[str, Any] = {"org_id": org_id}
        if not include_archived:
            query["archived"] = False
        if memory_type:
            query["memory_type"] = memory_type

        if db is not None:
            cursor = (
                db["agent_memories"]
                .find(query, {"_id": 0})
                .sort("updated_at", -1)
                .limit(limit)
            )
            docs = await cursor.to_list(length=limit)
        else:
            docs = [
                d
                for d in self._memory_store.values()
                if d.get("org_id") == org_id
                and (include_archived or not d.get("archived", False))
                and (memory_type is None or d.get("memory_type") == memory_type)
            ]
            docs.sort(key=lambda d: d.get("updated_at", ""), reverse=True)
            docs = docs[:limit]

        items = [AgentMemoryItem(**d) for d in docs]
        return [it for it in items if not _is_expired(it.expires_at)]

    async def get_memory(
        self,
        memory_id: str,
        org_id: str,
        db: Optional[AsyncIOMotorDatabase],
    ) -> Optional[AgentMemoryItem]:
        if db is not None:
            doc = await db["agent_memories"].find_one(
                {"memory_id": memory_id, "org_id": org_id}, {"_id": 0}
            )
            return AgentMemoryItem(**doc) if doc else None
        doc = self._memory_store.get(memory_id)
        if doc and doc.get("org_id") == org_id:
            return AgentMemoryItem(**doc)
        return None

    async def update_memory(
        self,
        memory_id: str,
        org_id: str,
        payload: UpdateMemoryRequest,
        db: Optional[AsyncIOMotorDatabase],
    ) -> Optional[AgentMemoryItem]:
        existing = await self.get_memory(memory_id, org_id, db)
        if existing is None:
            return None

        patch: Dict[str, Any] = {"updated_at": utc_now_iso()}
        if payload.title is not None:
            patch["title"] = sanitize_memory_text(payload.title)
        if payload.content is not None:
            patch["content"] = sanitize_memory_text(payload.content)
        if payload.keywords is not None:
            patch["keywords"] = [k.lower().strip() for k in payload.keywords if k.strip()]
        if payload.verified_fact is not None:
            patch["verified_fact"] = payload.verified_fact
        if payload.archived is not None:
            patch["archived"] = payload.archived

        if db is not None:
            await db["agent_memories"].update_one(
                {"memory_id": memory_id, "org_id": org_id},
                {"$set": patch},
            )
            return await self.get_memory(memory_id, org_id, db)

        self._memory_store[memory_id].update(patch)
        return AgentMemoryItem(**self._memory_store[memory_id])

    async def delete_memory(
        self,
        memory_id: str,
        org_id: str,
        db: Optional[AsyncIOMotorDatabase],
    ) -> bool:
        if db is not None:
            res = await db["agent_memories"].delete_one(
                {"memory_id": memory_id, "org_id": org_id}
            )
            return res.deleted_count > 0
        doc = self._memory_store.get(memory_id)
        if doc and doc.get("org_id") == org_id:
            del self._memory_store[memory_id]
            return True
        return False

    async def retrieve_relevant_memories(
        self,
        org_id: str,
        query_text: str,
        db: Optional[AsyncIOMotorDatabase],
        limit: int = 5,
    ) -> List[MemorySearchResult]:
        """Retrieve relevant org-scoped memories using keyword/relevance scoring fallback."""
        candidates = await self.list_memories(org_id=org_id, db=db, include_archived=False, limit=200)
        q_tokens = _tokenize(query_text)
        if not q_tokens:
            return []

        scored: List[MemorySearchResult] = []
        for item in candidates:
            item_tokens = _tokenize(item.title) | _tokenize(item.content) | {
                k.lower() for k in item.keywords
            }
            overlap = len(q_tokens & item_tokens)
            if overlap == 0:
                continue
            union = max(1, len(q_tokens | item_tokens))
            jaccard = overlap / union
            bonus = 0.15 if item.verified_fact else 0.0
            score = round(min(1.0, jaccard * 2.5 + bonus), 3)
            scored.append(
                MemorySearchResult(
                    item=item,
                    relevance_score=score,
                    retrieval_mode="keyword_fallback",
                )
            )

        scored.sort(key=lambda r: r.relevance_score, reverse=True)
        return scored[:limit]


memory_service = MemoryService()
