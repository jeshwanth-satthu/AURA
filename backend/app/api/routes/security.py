"""Enterprise governance, RBAC, approval policy, kill switch, and audit endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import (
    ROLE_PERMISSIONS,
    RequestContext,
    enforce_permission,
    require_authenticated,
)
from app.db.governance_repository import governance_repository
from app.db.mongodb import mongodb_manager
from app.models.governance import (
    ApprovalPolicy,
    ApprovalPolicyUpdateRequest,
    KillSwitchState,
    KillSwitchUpdateRequest,
    PublicUserProfile,
    RoleUpdateRequest,
)

router = APIRouter(prefix="/api/security", tags=["security"])


@router.get("/permissions")
async def list_permissions(
    ctx: RequestContext = Depends(require_authenticated),
) -> dict:
    """Return the caller's role permissions and the full RBAC matrix."""
    return {
        "current_role": ctx.role,
        "org_id": ctx.org_id,
        "permissions": sorted(ROLE_PERMISSIONS.get(ctx.role, set())),
        "role_matrix": {
            role: sorted(perms) for role, perms in ROLE_PERMISSIONS.items()
        },
    }


@router.get("/policies", response_model=ApprovalPolicy)
async def get_approval_policy(
    ctx: RequestContext = Depends(require_authenticated),
) -> ApprovalPolicy:
    """Return the organization's approval policy and per-agent tool permissions."""
    enforce_permission(ctx, "security:read")
    db = mongodb_manager.get_database()
    return await governance_repository.get_approval_policy(ctx.org_id, db)


@router.put("/policies", response_model=ApprovalPolicy)
async def update_approval_policy(
    payload: ApprovalPolicyUpdateRequest,
    ctx: RequestContext = Depends(require_authenticated),
) -> ApprovalPolicy:
    """Update the organization's approval policy (admin/owner only)."""
    enforce_permission(ctx, "security:manage")
    db = mongodb_manager.get_database()
    current = await governance_repository.get_approval_policy(ctx.org_id, db)

    updated = current.model_copy(
        update={
            k: v
            for k, v in payload.model_dump(exclude_none=True).items()
        }
    )
    updated.updated_by = ctx.email
    saved = await governance_repository.upsert_approval_policy(updated, db)

    await governance_repository.append_audit_log(
        org_id=ctx.org_id,
        action="approval_policy_updated",
        resource_type="approval_policy",
        resource_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email,
        actor_role=ctx.role,
        outcome="completed",
        correlation_id=ctx.correlation_id,
        details=payload.model_dump(exclude_none=True),
        db=db,
    )
    return saved


@router.get("/kill-switch", response_model=KillSwitchState)
async def get_kill_switch(
    ctx: RequestContext = Depends(require_authenticated),
) -> KillSwitchState:
    """Return the organization's emergency automation kill-switch status."""
    enforce_permission(ctx, "security:read")
    db = mongodb_manager.get_database()
    return await governance_repository.get_kill_switch(ctx.org_id, db)


@router.put("/kill-switch", response_model=KillSwitchState)
async def toggle_kill_switch(
    payload: KillSwitchUpdateRequest,
    ctx: RequestContext = Depends(require_authenticated),
) -> KillSwitchState:
    """Enable or disable the emergency automation kill switch."""
    enforce_permission(ctx, "kill_switch:toggle")
    db = mongodb_manager.get_database()
    state = await governance_repository.set_kill_switch(
        org_id=ctx.org_id,
        enabled=payload.enabled,
        reason=payload.reason,
        actor_email=ctx.email,
        db=db,
    )
    await governance_repository.append_audit_log(
        org_id=ctx.org_id,
        action="kill_switch_toggled",
        resource_type="kill_switch",
        resource_id=ctx.org_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email,
        actor_role=ctx.role,
        outcome="completed",
        correlation_id=ctx.correlation_id,
        details={"enabled": payload.enabled, "reason": payload.reason},
        db=db,
    )
    return state


@router.get("/users")
async def list_org_users(
    ctx: RequestContext = Depends(require_authenticated),
) -> dict:
    """List users scoped strictly to the caller's organization."""
    enforce_permission(ctx, "security:read")
    db = mongodb_manager.get_database()
    users = await governance_repository.list_org_users(ctx.org_id, db)
    profiles = [
        PublicUserProfile(
            user_id=u.user_id,
            email=u.email,
            full_name=u.full_name,
            org_id=u.org_id,
            role=u.role,
            is_active=u.is_active,
            is_demo=False,
        ).model_dump()
        for u in users
    ]
    return {"org_id": ctx.org_id, "users": profiles}


@router.patch("/users/{user_id}/role", response_model=PublicUserProfile)
async def update_user_role(
    user_id: str,
    payload: RoleUpdateRequest,
    ctx: RequestContext = Depends(require_authenticated),
) -> PublicUserProfile:
    """Update an organization member's RBAC role."""
    enforce_permission(ctx, "security:manage")
    db = mongodb_manager.get_database()
    updated = await governance_repository.update_user_role(
        org_id=ctx.org_id,
        user_id=user_id,
        new_role=payload.role,
        db=db,
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found in organization.",
        )
    await governance_repository.append_audit_log(
        org_id=ctx.org_id,
        action="user_role_updated",
        resource_type="user",
        resource_id=user_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email,
        actor_role=ctx.role,
        outcome="completed",
        correlation_id=ctx.correlation_id,
        details={"new_role": payload.role},
        db=db,
    )
    return PublicUserProfile(
        user_id=updated.user_id,
        email=updated.email,
        full_name=updated.full_name,
        org_id=updated.org_id,
        role=updated.role,
        is_active=updated.is_active,
        is_demo=False,
    )


@router.get("/audit")
async def list_audit_logs(
    limit: int = 100,
    ctx: RequestContext = Depends(require_authenticated),
) -> dict:
    """Return security audit trail for the caller's organization."""
    enforce_permission(ctx, "security:read")
    db = mongodb_manager.get_database()
    entries = await governance_repository.list_audit_logs(
        ctx.org_id, db, limit=min(max(limit, 1), 300)
    )
    return {
        "org_id": ctx.org_id,
        "audit_logs": [entry.model_dump() for entry in entries],
    }
