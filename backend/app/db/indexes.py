"""MongoDB index creation for AURA 2.0 collections."""

import logging
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING

logger = logging.getLogger(__name__)


async def ensure_mongodb_indexes(db: Optional[AsyncIOMotorDatabase]) -> None:
    """Create indexes idempotently on frequently queried collections."""
    if db is None:
        return
    try:
        await db["agent_tasks"].create_index([("task_id", ASCENDING)], unique=True)
        await db["agent_tasks"].create_index([("org_id", ASCENDING), ("created_at", DESCENDING)])
        await db["agent_events"].create_index([("task_id", ASCENDING), ("timestamp", ASCENDING)])
        await db["agent_events"].create_index([("org_id", ASCENDING), ("timestamp", DESCENDING)])
        await db["users"].create_index([("email", ASCENDING)], unique=True)
        await db["users"].create_index([("org_id", ASCENDING)])
        await db["organizations"].create_index([("org_id", ASCENDING)], unique=True)
        await db["approval_policies"].create_index([("org_id", ASCENDING)], unique=True)
        await db["kill_switches"].create_index([("org_id", ASCENDING)], unique=True)
        await db["idempotency_keys"].create_index([("key", ASCENDING)], unique=True)
        await db["audit_logs"].create_index([("org_id", ASCENDING), ("timestamp", DESCENDING)])
        await db["agent_memories"].create_index([("org_id", ASCENDING), ("memory_type", ASCENDING), ("archived", ASCENDING)])
    except Exception as exc:
        logger.warning("Failed to ensure MongoDB indexes: %s", exc)
