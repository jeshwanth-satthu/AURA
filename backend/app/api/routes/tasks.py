"""Multi-agent task execution and human-in-the-loop safety endpoints."""

from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Body, Depends, HTTPException, status

from app.agents.engine import run_multi_agent_task
from app.core.config import Settings, get_settings
from app.core.security import (
    RequestContext,
    enforce_permission,
    get_request_context,
)
from app.db.governance_repository import governance_repository
from app.db.mongodb import mongodb_manager
from app.db.task_repository import task_repository, utc_now_iso
from app.models.task import (
    ApprovalActionRequest,
    CreateTaskRequest,
    EmailDraft,
    ExecutionTraceResponse,
    TaskDocument,
    UpdateRecipientRequest,
)
from app.services.brevo_service import BrevoService, BrevoValidationError
from app.services.gemini_service import GeminiService
from app.services.trace_service import build_execution_trace
from app.tools.orders import ToolValidationError, validate_identifier
from app.tools.policy import extract_action_restrictions

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("")
async def list_tasks(
    limit: int = 50,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """List persisted multi-agent tasks for history, approvals, and analytics."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    tasks = await task_repository.list_tasks(
        db, limit=min(max(limit, 1), 100), org_id=scoped_org
    )
    return {
        "persisted": db is not None,
        "tasks": [task.model_dump() for task in tasks],
    }


@router.post("", response_model=TaskDocument, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: CreateTaskRequest,
    settings: Settings = Depends(get_settings),
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Create and execute a multi-agent task via LangGraph and Gemini."""
    enforce_permission(ctx, "tasks:create")
    gemini = GeminiService(settings)
    if not gemini.is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="GEMINI_API_KEY is not configured on the backend.",
        )

    try:
        validated_order_id = (
            validate_identifier(payload.order_id, "order_id")
            if payload.order_id
            else None
        )
        validated_sku = (
            validate_identifier(payload.sku, "sku") if payload.sku else None
        )
    except ToolValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    db = mongodb_manager.get_database()
    now = utc_now_iso()
    task_id = str(uuid4())
    restrictions = extract_action_restrictions(payload.goal)
    initial_task = TaskDocument(
        task_id=task_id,
        org_id=ctx.org_id,
        created_by=ctx.user_id,
        correlation_id=ctx.correlation_id,
        goal=payload.goal,
        order_id=validated_order_id,
        sku=validated_sku,
        status="running",
        current_node="planner",
        max_retries=payload.max_retries,
        action_restrictions=restrictions,
        created_at=now,
        updated_at=now,
    )
    await task_repository.create_task(initial_task, db)
    await task_repository.append_event(
        task_id=task_id,
        actor_type="system",
        actor_name="api",
        action="task_created",
        status="started",
        details={
            "goal": payload.goal,
            "action_restrictions": restrictions.model_dump(),
            "org_id": ctx.org_id,
            "correlation_id": ctx.correlation_id,
        },
        db=db,
        org_id=ctx.org_id,
        correlation_id=ctx.correlation_id,
    )

    await run_multi_agent_task(
        task_id=task_id,
        goal=payload.goal,
        gemini=gemini,
        db=db,
        order_id=validated_order_id,
        sku=validated_sku,
        max_retries=payload.max_retries,
        action_restrictions=restrictions.model_dump(),
        repository=task_repository,
        org_id=ctx.org_id,
    )

    updated = await task_repository.get_task(task_id, db)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Task state could not be retrieved after execution.",
        )
    return updated


@router.get("/{task_id}", response_model=TaskDocument)
async def get_task(
    task_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Retrieve persisted task execution state."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    return task


@router.get("/{task_id}/events")
async def get_task_events(
    task_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Retrieve chronological agent and tool execution logs for a task."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    events = await task_repository.list_events(task_id, db)
    return {"task_id": task_id, "events": [ev.model_dump() for ev in events]}


@router.get("/{task_id}/trace", response_model=ExecutionTraceResponse)
async def get_task_trace(
    task_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> ExecutionTraceResponse:
    """Return a structured execution trace assembled from persisted task state and events."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    events = await task_repository.list_events(task_id, db)
    return build_execution_trace(task, events)


async def _dispatch_email_for_task(
    task: TaskDocument,
    actor: str,
    settings: Settings,
    db,
) -> TaskDocument:
    """Validate and send an approved task's email draft via Brevo, recording audit logs."""
    assert task.resolution is not None and task.resolution.email_draft is not None
    draft = task.resolution.email_draft
    next_attempt = draft.attempt_count + 1
    idem_key = f"send_email:{task.task_id}:attempt:{next_attempt}"
    existing_idem = await governance_repository.acquire_idempotency_key(
        key=idem_key,
        org_id=task.org_id,
        action="send_customer_email",
        resource_id=task.task_id,
        db=db,
    )
    if existing_idem is not None:
        await task_repository.append_event(
            task_id=task.task_id,
            actor_type="system",
            actor_name="idempotency_guard",
            action="email_delivery_deduplicated",
            status="blocked",
            details={"idempotency_key": idem_key, "existing_status": existing_idem.status},
            db=db,
            org_id=task.org_id,
        )
        return task

    brevo = BrevoService(settings)

    try:
        result = await brevo.send_transactional_email(
            to_email=draft.to_email,
            subject=draft.subject,
            body=draft.body,
        )
    except BrevoValidationError as exc:
        updated_draft = EmailDraft(
            **{
                **draft.model_dump(),
                "sent": False,
                "delivery_status": "failed",
                "provider": "brevo",
                "last_error": str(exc),
                "requires_investigation": False,
                "attempt_count": next_attempt,
            }
        )
        updated_resolution = {
            **task.resolution.model_dump(),
            "email_draft": updated_draft.model_dump(),
        }
        updated_task = await task_repository.update_task(
            task.task_id, {"resolution": updated_resolution}, db
        )
        await task_repository.append_event(
            task_id=task.task_id,
            actor_type="tool",
            actor_name="brevo_email",
            action="email_delivery_failed",
            status="failed",
            details={"actor": actor, "attempt": next_attempt, "error": str(exc)},
            db=db,
        )
        assert updated_task is not None
        await governance_repository.complete_idempotency_key(
            idem_key, "failed", {"error": str(exc)}, db
        )
        return updated_task

    updated_draft = EmailDraft(
        **{
            **draft.model_dump(),
            "sent": result.delivery_status == "sent",
            "delivery_status": result.delivery_status,
            "provider": "brevo",
            "provider_message_id": result.provider_message_id,
            "provider_response": result.provider_response,
            "sent_at": result.sent_at,
            "last_error": result.error,
            "requires_investigation": result.requires_investigation,
            "attempt_count": next_attempt,
        }
    )
    updated_resolution = {
        **task.resolution.model_dump(),
        "email_draft": updated_draft.model_dump(),
    }
    updated_task = await task_repository.update_task(
        task.task_id, {"resolution": updated_resolution}, db
    )

    action_name = {
        "sent": "email_sent",
        "failed": "email_delivery_failed",
        "uncertain": "email_delivery_uncertain",
    }[result.delivery_status]

    await task_repository.append_event(
        task_id=task.task_id,
        actor_type="tool",
        actor_name="brevo_email",
        action=action_name,
        status=result.delivery_status,
        details={
            "actor": actor,
            "attempt": next_attempt,
            "provider_status_code": result.status_code,
            "provider_message_id": result.provider_message_id,
            "provider_response": result.provider_response,
            "sent_at": result.sent_at,
            "requires_investigation": result.requires_investigation,
            "error": result.error,
        },
        db=db,
    )
    assert updated_task is not None
    await governance_repository.complete_idempotency_key(
        idem_key,
        "completed" if result.delivery_status == "sent" else "failed",
        {"delivery_status": result.delivery_status, "message_id": result.provider_message_id},
        db,
    )
    return updated_task


@router.patch("/{task_id}/email-recipient", response_model=TaskDocument)
async def update_email_recipient(
    task_id: str,
    payload: UpdateRecipientRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Validate and persist an updated draft email recipient before approval (never sends)."""
    enforce_permission(ctx, "tasks:edit_recipient")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    if task.status != "awaiting_approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Recipient can only be edited while 'awaiting_approval' (current: '{task.status}').",
        )
    if not task.resolution or not task.resolution.email_draft:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task does not contain an email draft.",
        )

    draft = task.resolution.email_draft
    if draft.sent or draft.delivery_status in {"sent", "uncertain"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot edit recipient after email delivery has been attempted or completed.",
        )

    cleaned_email = payload.to_email.strip()
    try:
        BrevoService.validate_email_payload(cleaned_email, draft.subject, draft.body)
    except BrevoValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    previous_email = draft.to_email
    updated_draft = EmailDraft(**{**draft.model_dump(), "to_email": cleaned_email})
    updated_resolution = {
        **task.resolution.model_dump(),
        "email_draft": updated_draft.model_dump(),
    }
    updated = await task_repository.update_task(
        task_id, {"resolution": updated_resolution}, db
    )
    await task_repository.append_event(
        task_id=task_id,
        actor_type="human",
        actor_name=payload.actor,
        action="email_recipient_updated",
        status="updated",
        details={
            "previous_to_email": previous_email,
            "updated_to_email": cleaned_email,
        },
        db=db,
        org_id=task.org_id,
        correlation_id=ctx.correlation_id,
    )
    await governance_repository.append_audit_log(
        org_id=task.org_id,
        action="email_recipient_updated",
        resource_type="task",
        resource_id=task_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email if ctx.is_authenticated else payload.actor,
        actor_role=ctx.role,
        outcome="completed",
        correlation_id=ctx.correlation_id,
        details={"previous_to_email": previous_email, "updated_to_email": cleaned_email},
        db=db,
    )
    assert updated is not None
    return updated


@router.post("/{task_id}/approve", response_model=TaskDocument)
async def approve_task(
    task_id: str,
    payload: Optional[ApprovalActionRequest] = Body(default=None),
    settings: Settings = Depends(get_settings),
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Explicit human approval gate; sends email draft via Brevo only after approval."""
    enforce_permission(ctx, "tasks:approve")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    if task.cancelled or task.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot approve a cancelled task.",
        )
    if task.status != "awaiting_approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Task is in status '{task.status}', not 'awaiting_approval'.",
        )
    if not task.requires_human_approval:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Task does not require human approval.",
        )
    if task.resolution and task.resolution.action_type == "read_only_inventory_report":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Read-only inventory reports cannot trigger external actions or email delivery.",
        )

    kill_switch = await governance_repository.get_kill_switch(task.org_id, db)
    if kill_switch.enabled:
        await governance_repository.append_audit_log(
            org_id=task.org_id,
            action="approve_blocked_by_kill_switch",
            resource_type="task",
            resource_id=task_id,
            actor_user_id=ctx.user_id,
            actor_email=ctx.email,
            actor_role=ctx.role,
            outcome="denied",
            correlation_id=ctx.correlation_id,
            db=db,
        )
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Emergency automation kill switch is enabled; external approvals are paused.",
        )

    policy = await governance_repository.get_approval_policy(task.org_id, db)
    if (
        policy.require_separation_of_duties
        and ctx.is_authenticated
        and task.created_by
        and ctx.user_id == task.created_by
    ):
        await governance_repository.append_audit_log(
            org_id=task.org_id,
            action="approve_blocked_separation_of_duties",
            resource_type="task",
            resource_id=task_id,
            actor_user_id=ctx.user_id,
            actor_email=ctx.email,
            actor_role=ctx.role,
            outcome="denied",
            correlation_id=ctx.correlation_id,
            db=db,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Separation of duties policy prevents task creators from approving their own restricted actions.",
        )

    actor = payload.actor if payload else "operator"
    notes = payload.notes if payload else None
    requested_to_email = payload.to_email.strip() if (payload and payload.to_email) else None

    if requested_to_email and task.resolution and task.resolution.email_draft:
        draft = task.resolution.email_draft
        if requested_to_email != draft.to_email:
            if draft.sent or draft.delivery_status in {"sent", "uncertain"}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Cannot change recipient after email delivery has been attempted or completed.",
                )
            try:
                BrevoService.validate_email_payload(
                    requested_to_email, draft.subject, draft.body
                )
            except BrevoValidationError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=str(exc),
                ) from exc

            previous_email = draft.to_email
            updated_draft = EmailDraft(
                **{**draft.model_dump(), "to_email": requested_to_email}
            )
            updated_resolution = {
                **task.resolution.model_dump(),
                "email_draft": updated_draft.model_dump(),
            }
            await task_repository.update_task(
                task_id, {"resolution": updated_resolution}, db
            )
            await task_repository.append_event(
                task_id=task_id,
                actor_type="human",
                actor_name=actor,
                action="email_recipient_updated",
                status="updated",
                details={
                    "previous_to_email": previous_email,
                    "updated_to_email": requested_to_email,
                },
                db=db,
            )

    updated = await task_repository.update_task(
        task_id,
        {
            "status": "approved",
            "approval_status": "approved",
            "approval_actor": actor,
            "approval_notes": notes,
        },
        db,
    )
    await task_repository.append_event(
        task_id=task_id,
        actor_type="human",
        actor_name=actor,
        action="human_approved",
        status="approved",
        details={"notes": notes},
        db=db,
    )
    await governance_repository.append_audit_log(
        org_id=task.org_id,
        action="task_approved",
        resource_type="task",
        resource_id=task_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email if ctx.is_authenticated else actor,
        actor_role=ctx.role,
        outcome="allowed",
        correlation_id=ctx.correlation_id,
        details={"notes": notes},
        db=db,
    )
    assert updated is not None

    if (
        updated.resolution
        and updated.resolution.email_draft
        and updated.resolution.requires_external_action
        and not updated.action_restrictions.no_emails
        and not updated.action_restrictions.no_external_actions
    ):
        draft = updated.resolution.email_draft
        if draft.sent or draft.delivery_status in {"sent", "uncertain"} or draft.requires_investigation:
            await task_repository.append_event(
                task_id=task_id,
                actor_type="system",
                actor_name="brevo_guard",
                action="email_delivery_blocked",
                status="blocked",
                details={
                    "reason": "Duplicate or uncertain delivery prevented.",
                    "delivery_status": draft.delivery_status,
                },
                db=db,
            )
            return updated
        return await _dispatch_email_for_task(updated, actor, settings, db)

    return updated


@router.post("/{task_id}/retry-email", response_model=TaskDocument)
async def retry_task_email(
    task_id: str,
    payload: Optional[ApprovalActionRequest] = Body(default=None),
    settings: Settings = Depends(get_settings),
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Safely retry a failed email delivery on an already-approved task."""
    enforce_permission(ctx, "tasks:approve")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    if task.status != "approved" or task.approval_status != "approved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Email retry requires an approved task (current status: '{task.status}').",
        )
    if not task.resolution or not task.resolution.email_draft:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Task does not contain an email draft.",
        )

    draft = task.resolution.email_draft
    if draft.sent or draft.delivery_status == "sent":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email has already been sent; duplicate delivery prevented.",
        )
    if draft.delivery_status == "uncertain" or draft.requires_investigation:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email delivery status is uncertain and requires investigation before any resend.",
        )
    if draft.delivery_status != "failed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Email retry is only allowed when status is 'failed' (current: '{draft.delivery_status}').",
        )

    actor = payload.actor if payload else "operator"
    return await _dispatch_email_for_task(task, actor, settings, db)


@router.post("/{task_id}/reject", response_model=TaskDocument)
async def reject_task(
    task_id: str,
    payload: Optional[ApprovalActionRequest] = Body(default=None),
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Explicit human rejection gate for proposed actions."""
    enforce_permission(ctx, "tasks:reject")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    if task.cancelled or task.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot reject a cancelled task.",
        )
    if task.status != "awaiting_approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Task is in status '{task.status}', not 'awaiting_approval'.",
        )
    if not task.requires_human_approval:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Task does not require human approval.",
        )
    if task.resolution and task.resolution.action_type == "read_only_inventory_report":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Read-only inventory reports cannot trigger external actions or email delivery.",
        )

    kill_switch = await governance_repository.get_kill_switch(task.org_id, db)
    if kill_switch.enabled:
        await governance_repository.append_audit_log(
            org_id=task.org_id,
            action="approve_blocked_by_kill_switch",
            resource_type="task",
            resource_id=task_id,
            actor_user_id=ctx.user_id,
            actor_email=ctx.email,
            actor_role=ctx.role,
            outcome="denied",
            correlation_id=ctx.correlation_id,
            db=db,
        )
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Emergency automation kill switch is enabled; external approvals are paused.",
        )

    policy = await governance_repository.get_approval_policy(task.org_id, db)
    if (
        policy.require_separation_of_duties
        and ctx.is_authenticated
        and task.created_by
        and ctx.user_id == task.created_by
    ):
        await governance_repository.append_audit_log(
            org_id=task.org_id,
            action="approve_blocked_separation_of_duties",
            resource_type="task",
            resource_id=task_id,
            actor_user_id=ctx.user_id,
            actor_email=ctx.email,
            actor_role=ctx.role,
            outcome="denied",
            correlation_id=ctx.correlation_id,
            db=db,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Separation of duties policy prevents task creators from approving their own restricted actions.",
        )

    actor = payload.actor if payload else "operator"
    notes = payload.notes if payload else None

    updated = await task_repository.update_task(
        task_id,
        {
            "status": "rejected",
            "approval_status": "rejected",
            "approval_actor": actor,
            "approval_notes": notes,
        },
        db,
    )
    await task_repository.append_event(
        task_id=task_id,
        actor_type="human",
        actor_name=actor,
        action="human_rejected",
        status="rejected",
        details={"notes": notes},
        db=db,
        org_id=task.org_id,
        correlation_id=ctx.correlation_id,
    )
    await governance_repository.append_audit_log(
        org_id=task.org_id,
        action="task_rejected",
        resource_type="task",
        resource_id=task_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email if ctx.is_authenticated else actor,
        actor_role=ctx.role,
        outcome="completed",
        correlation_id=ctx.correlation_id,
        details={"notes": notes},
        db=db,
    )
    assert updated is not None
    return updated


@router.post("/{task_id}/cancel", response_model=TaskDocument)
async def cancel_task(
    task_id: str,
    payload: Optional[ApprovalActionRequest] = Body(default=None),
    ctx: RequestContext = Depends(get_request_context),
) -> TaskDocument:
    """Cancel an active or awaiting-approval task."""
    enforce_permission(ctx, "tasks:cancel")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    task = await task_repository.get_task(task_id, db, org_id=scoped_org)
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task '{task_id}' not found.",
        )
    if task.status in {"completed", "approved", "rejected"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel task in terminal status '{task.status}'.",
        )

    actor = payload.actor if payload else "operator"
    notes = payload.notes if payload else None

    updated = await task_repository.update_task(
        task_id,
        {
            "cancelled": True,
            "status": "cancelled",
            "approval_notes": notes,
        },
        db,
    )
    await task_repository.append_event(
        task_id=task_id,
        actor_type="human",
        actor_name=actor,
        action="task_cancelled",
        status="cancelled",
        details={"notes": notes},
        db=db,
        org_id=task.org_id,
        correlation_id=ctx.correlation_id,
    )
    await governance_repository.append_audit_log(
        org_id=task.org_id,
        action="task_cancelled",
        resource_type="task",
        resource_id=task_id,
        actor_user_id=ctx.user_id,
        actor_email=ctx.email if ctx.is_authenticated else actor,
        actor_role=ctx.role,
        outcome="completed",
        correlation_id=ctx.correlation_id,
        details={"notes": notes},
        db=db,
    )
    assert updated is not None
    return updated
