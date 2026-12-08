"""Advanced Observability, SSE streaming, circuit reset, and deterministic replay (Module 9)."""

import json
from collections import Counter, defaultdict
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.core.security import RequestContext, enforce_permission, get_request_context
from app.db.mongodb import mongodb_manager
from app.db.task_repository import task_repository
from app.services.resilience import circuit_registry, classify_failure
from app.services.trace_service import build_execution_trace

router = APIRouter(prefix="/api/observability", tags=["observability"])

# Documented pricing assumptions (USD per 1M tokens) used ONLY when provider returns real token counts
GEMINI_PRICING_PER_1M_TOKENS = {
    "gemini-2.5-flash": {"input_usd": 0.15, "output_usd": 0.60},
    "gemini-2.5-flash-lite": {"input_usd": 0.075, "output_usd": 0.30},
}


@router.get("/metrics")
async def get_observability_metrics(
    status_filter: Optional[str] = Query(default=None),
    agent_filter: Optional[str] = Query(default=None),
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Compute agent-level duration, success rates, error categories, bottlenecks, and circuit health."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    scoped_org = ctx.org_id if ctx.is_authenticated else None
    tasks = await task_repository.list_tasks(db, limit=100, org_id=scoped_org)
    if status_filter:
        tasks = [t for t in tasks if t.status == status_filter]

    agent_durations: Dict[str, List[float]] = defaultdict(list)
    agent_outcomes: Dict[str, Counter[str]] = defaultdict(Counter)
    error_categories: Counter[str] = Counter()
    total_prompt_tokens = 0
    total_completion_tokens = 0
    token_data_observed = False

    for t in tasks:
        events = await task_repository.list_events(t.task_id, db)
        trace = build_execution_trace(t, events)
        for stage in trace.stages:
            if agent_filter and stage.agent != agent_filter:
                continue
            if stage.status in {"completed", "failed", "rejected"}:
                agent_outcomes[stage.agent][stage.status] += 1
            if stage.duration_ms is not None:
                agent_durations[stage.agent].append(float(stage.duration_ms))

        if t.error:
            cat = classify_failure(RuntimeError(t.error), t.current_node or "system")
            error_categories[cat] += 1

        for ev in events:
            if ev.details.get("error"):
                cat = classify_failure(RuntimeError(str(ev.details["error"])), ev.actor_name)
                error_categories[cat] += 1
            usage = ev.details.get("token_usage")
            if isinstance(usage, dict):
                token_data_observed = True
                total_prompt_tokens += int(usage.get("prompt_tokens", 0) or 0)
                total_completion_tokens += int(usage.get("completion_tokens", 0) or 0)

    agent_summary = []
    bottleneck_agent: Optional[str] = None
    bottleneck_avg_ms = 0.0
    for agent_name in sorted(set(agent_durations.keys()) | set(agent_outcomes.keys())):
        durs = agent_durations[agent_name]
        avg_ms = round(sum(durs) / len(durs), 2) if durs else None
        outcomes = agent_outcomes[agent_name]
        total_runs = sum(outcomes.values())
        success_rate = (
            round((outcomes.get("completed", 0) / total_runs) * 100.0, 1)
            if total_runs > 0
            else None
        )
        if avg_ms is not None and avg_ms > bottleneck_avg_ms:
            bottleneck_avg_ms = avg_ms
            bottleneck_agent = agent_name
        agent_summary.append(
            {
                "agent": agent_name,
                "runs": total_runs,
                "success_rate_pct": success_rate,
                "avg_duration_ms": avg_ms,
                "failures": outcomes.get("failed", 0),
            }
        )

    estimated_cost_usd: Optional[float] = None
    if token_data_observed:
        rates = GEMINI_PRICING_PER_1M_TOKENS["gemini-2.5-flash"]
        estimated_cost_usd = round(
            (total_prompt_tokens / 1_000_000) * rates["input_usd"]
            + (total_completion_tokens / 1_000_000) * rates["output_usd"],
            6,
        )

    return {
        "org_id": ctx.org_id,
        "tasks_analyzed": len(tasks),
        "agents": agent_summary,
        "bottleneck": {
            "agent": bottleneck_agent,
            "avg_duration_ms": bottleneck_avg_ms if bottleneck_agent else None,
        },
        "error_categories": dict(error_categories),
        "token_telemetry": {
            "observed": token_data_observed,
            "prompt_tokens": total_prompt_tokens if token_data_observed else None,
            "completion_tokens": total_completion_tokens if token_data_observed else None,
            "estimated_cost_usd": estimated_cost_usd,
            "pricing_assumptions": GEMINI_PRICING_PER_1M_TOKENS,
        },
        "circuit_breakers": circuit_registry.snapshot(),
    }


@router.get("/tasks/{task_id}/events/stream")
async def stream_task_events(
    task_id: str,
    ctx: RequestContext = Depends(get_request_context),
):
    """Stream persisted task execution events as Server-Sent Events (SSE)."""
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

    async def event_generator():
        for ev in events:
            payload = json.dumps(ev.model_dump())
            yield f"event: agent_event\ndata: {payload}\n\n"
        yield f"event: stream_end\ndata: {json.dumps({'task_id': task_id, 'status': task.status})}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.post("/tasks/{task_id}/replay")
async def replay_task_execution(
    task_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Deterministic execution replay from persisted trace without repeating any external actions."""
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
    trace = build_execution_trace(task, events)
    return {
        "replay_id": str(uuid4()),
        "task_id": task_id,
        "org_id": task.org_id,
        "replay_mode": "deterministic_read_only",
        "external_actions_executed": False,
        "total_events": len(events),
        "stages": [s.model_dump() for s in trace.stages],
        "transitions": [tr.model_dump() for tr in trace.transitions],
        "final_status": task.status,
    }


@router.post("/circuits/{service_name}/reset")
async def reset_circuit_breaker(
    service_name: str,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Reset a tripped circuit breaker back to closed state."""
    enforce_permission(ctx, "security:manage")
    return circuit_registry.reset(service_name)
