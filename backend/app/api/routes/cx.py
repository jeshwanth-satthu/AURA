"""AI Customer Experience (CX) triage and draft generation endpoints (Module 6)."""

from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import RequestContext, enforce_permission, get_request_context
from app.db.mongodb import mongodb_manager
from app.db.task_repository import utc_now_iso
from app.tools.cx_triage import triage_customer_complaint
from app.tools.orders import lookup_order

router = APIRouter(prefix="/api/cx", tags=["customer-experience"])

_MEMORY_CX_HISTORY: List[Dict[str, Any]] = []


class CXTriageRequest(BaseModel):
    customer_message: str = Field(..., min_length=3, max_length=3000)
    order_id: Optional[str] = Field(default=None, max_length=64)
    language: str = Field(default="en", max_length=10)
    no_emails: bool = False


@router.post("/triage")
async def triage_complaint(
    payload: CXTriageRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Classify a customer complaint, retrieve verified order context, and draft a policy-safe response."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    order_doc = None
    if payload.order_id:
        order_doc, _ = await lookup_order(payload.order_id, db)

    result = triage_customer_complaint(
        message=payload.customer_message,
        language=payload.language,
        order_doc=order_doc,
        no_emails=payload.no_emails,
    )
    record = {
        "triage_id": str(uuid4()),
        "org_id": ctx.org_id,
        "order_id": payload.order_id,
        "created_at": utc_now_iso(),
        **result,
    }
    if db is not None:
        await db["cx_history"].insert_one(dict(record))
    else:
        _MEMORY_CX_HISTORY.append(record)
    return record


@router.get("/history")
async def list_cx_history(
    limit: int = 50,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Return customer experience triage history scoped to the caller's organization."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    if db is not None:
        docs = (
            await db["cx_history"]
            .find({"org_id": ctx.org_id}, {"_id": 0})
            .sort("created_at", -1)
            .limit(min(max(limit, 1), 200))
            .to_list(length=limit)
        )
    else:
        docs = [
            d for d in reversed(_MEMORY_CX_HISTORY) if d.get("org_id") == ctx.org_id
        ][:limit]
    return {"org_id": ctx.org_id, "history": docs}
