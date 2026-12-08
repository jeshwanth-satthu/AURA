"""Persistent Agent Memory endpoints scoped by organization and RBAC permissions."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.security import (
    RequestContext,
    enforce_permission,
    get_request_context,
)
from app.db.mongodb import mongodb_manager
from app.models.memory import (
    AgentMemoryItem,
    CreateMemoryRequest,
    MemoryType,
    UpdateMemoryRequest,
)
from app.services.memory_service import memory_service

router = APIRouter(prefix="/api/memory", tags=["memory"])


@router.get("")
async def list_memories(
    include_archived: bool = False,
    memory_type: Optional[MemoryType] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """List agent memories scoped to the caller's organization."""
    enforce_permission(ctx, "memory:read")
    db = mongodb_manager.get_database()
    items = await memory_service.list_memories(
        org_id=ctx.org_id,
        db=db,
        include_archived=include_archived,
        memory_type=memory_type,
        limit=limit,
    )
    return {
        "org_id": ctx.org_id,
        "memories": [item.model_dump() for item in items],
    }


@router.get("/search")
async def search_memories(
    q: str = Query(..., min_length=1, max_length=300),
    limit: int = Query(default=5, ge=1, le=20),
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Search relevant memories for a query within the caller's organization."""
    enforce_permission(ctx, "memory:read")
    db = mongodb_manager.get_database()
    results = await memory_service.retrieve_relevant_memories(
        org_id=ctx.org_id,
        query_text=q,
        db=db,
        limit=limit,
    )
    return {
        "org_id": ctx.org_id,
        "query": q,
        "results": [r.model_dump() for r in results],
    }


@router.post("", response_model=AgentMemoryItem, status_code=status.HTTP_201_CREATED)
async def create_memory(
    payload: CreateMemoryRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> AgentMemoryItem:
    """Create a persistent memory item in the caller's organization."""
    enforce_permission(ctx, "memory:write")
    db = mongodb_manager.get_database()
    return await memory_service.create_memory(
        org_id=ctx.org_id,
        payload=payload,
        created_by=ctx.user_id,
        provenance=f"operator:{ctx.email}",
        db=db,
    )


@router.patch("/{memory_id}", response_model=AgentMemoryItem)
async def update_memory(
    memory_id: str,
    payload: UpdateMemoryRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> AgentMemoryItem:
    """Update or correct a memory entry."""
    enforce_permission(ctx, "memory:write")
    db = mongodb_manager.get_database()
    updated = await memory_service.update_memory(
        memory_id=memory_id,
        org_id=ctx.org_id,
        payload=payload,
        db=db,
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory item not found in organization.",
        )
    return updated


@router.post("/{memory_id}/archive", response_model=AgentMemoryItem)
async def archive_memory(
    memory_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> AgentMemoryItem:
    """Archive a memory entry without deleting its audit history."""
    enforce_permission(ctx, "memory:write")
    db = mongodb_manager.get_database()
    updated = await memory_service.update_memory(
        memory_id=memory_id,
        org_id=ctx.org_id,
        payload=UpdateMemoryRequest(archived=True),
        db=db,
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory item not found in organization.",
        )
    return updated


@router.delete("/{memory_id}")
async def delete_memory(
    memory_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Delete a memory entry within the caller's organization."""
    enforce_permission(ctx, "memory:delete")
    db = mongodb_manager.get_database()
    deleted = await memory_service.delete_memory(
        memory_id=memory_id,
        org_id=ctx.org_id,
        db=db,
    )
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Memory item not found in organization.",
        )
    return {"deleted": True, "memory_id": memory_id}
