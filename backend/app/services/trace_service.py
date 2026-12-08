"""Builds a structured Agent Execution Trace strictly from persisted task state and events."""

from datetime import datetime
from typing import Any, Dict, List, Optional

from app.models.task import (
    AgentEventLog,
    AgentRole,
    AgentStageTrace,
    AgentTransitionTrace,
    ExecutionTraceResponse,
    TaskDocument,
    ToolInvocationTrace,
)

AGENT_ORDER: List[AgentRole] = [
    "planner",
    "investigation",
    "inventory",
    "resolution",
    "reviewer",
]
ALL_TRACE_AGENTS: List[AgentRole] = [
    "planner",
    "investigation",
    "inventory",
    "inventory_analysis",
    "resolution",
    "reviewer",
]


def _parse_iso(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except ValueError:
        return None


def _compute_duration_ms(
    events: List[AgentEventLog],
    started_at: Optional[str],
    ended_at: Optional[str],
) -> Optional[float]:
    for ev in reversed(events):
        raw_dur = ev.details.get("duration_ms")
        if isinstance(raw_dur, (int, float)):
            return round(float(raw_dur), 2)
    start_dt = _parse_iso(started_at)
    end_dt = _parse_iso(ended_at)
    if start_dt and end_dt:
        return round(max(0.0, (end_dt - start_dt).total_seconds() * 1000), 2)
    return None


def _fallback_input_summary(agent: AgentRole, task: TaskDocument) -> Optional[str]:
    if agent == "planner":
        return f"Goal: {task.goal[:140]}"
    if agent == "investigation" and task.investigation:
        return f"Order ID: {task.investigation.order_id or task.order_id or 'none'}"
    if agent == "inventory" and task.inventory:
        return f"SKU: {task.inventory.sku or task.sku or 'none'}"
    if agent == "inventory_analysis":
        return f"Catalog inventory scan for: {task.goal[:100]}"
    if agent == "resolution" and task.resolution:
        return f"Action type: {task.resolution.action_type}"
    if agent == "reviewer" and task.review:
        return f"Risk audit for {task.resolution.action_type if task.resolution else 'proposal'}"
    return None


def _fallback_output_summary(agent: AgentRole, task: TaskDocument) -> Optional[str]:
    if agent == "planner" and task.plan:
        return task.plan.summary
    if agent == "investigation" and task.investigation:
        return task.investigation.summary
    if agent == "inventory" and task.inventory:
        return task.inventory.summary
    if agent == "inventory_analysis" and task.inventory_report:
        return task.inventory_report.summary
    if agent == "resolution" and task.resolution:
        return task.resolution.recommended_action
    if agent == "reviewer" and task.review:
        return task.review.feedback or f"approved={task.review.approved}, risk={task.review.risk_level}"
    return None


def _evidence_for_agent(agent: AgentRole, task: TaskDocument) -> List[str]:
    if agent == "investigation" and task.investigation:
        refs = list(task.investigation.evidence_refs)
        if task.investigation.shipment_events:
            sources = sorted({ev.source for ev in task.investigation.shipment_events})
            refs.extend(f"shipment_source:{src}" for src in sources)
        return refs
    if agent == "inventory" and task.inventory:
        return list(task.inventory.evidence_refs)
    if agent == "inventory_analysis" and task.inventory_report:
        return list(task.inventory_report.evidence_refs)
    if agent == "resolution" and task.resolution:
        return list(task.resolution.evidence_refs)
    return []


def build_execution_trace(
    task: TaskDocument,
    events: List[AgentEventLog],
) -> ExecutionTraceResponse:
    """Assemble an honest execution trace from persisted task state and event logs."""
    ordered_events = sorted(events, key=lambda e: e.timestamp)

    has_inventory_analysis = bool(task.inventory_report) or any(
        ev.actor_name == "inventory_analysis" for ev in ordered_events
    )
    active_stage_order: List[AgentRole] = (
        ["planner", "inventory_analysis", "resolution", "reviewer"]
        if has_inventory_analysis
        and not any(ev.actor_name in {"investigation", "inventory"} for ev in ordered_events)
        else (ALL_TRACE_AGENTS if has_inventory_analysis else AGENT_ORDER)
    )

    # Map tool invocations to the agent that was active when the tool ran
    tools_by_agent: Dict[AgentRole, List[ToolInvocationTrace]] = {
        role: [] for role in ALL_TRACE_AGENTS
    }
    current_agent: Optional[AgentRole] = None
    for ev in ordered_events:
        if ev.actor_type == "agent" and ev.actor_name in ALL_TRACE_AGENTS:
            current_agent = ev.actor_name  # type: ignore[assignment]
        elif ev.actor_type == "tool" and ev.actor_name != "brevo_email":
            target_agent = current_agent
            if target_agent is None:
                if ev.actor_name in {"lookup_order", "seeded_shipment_adapter"}:
                    target_agent = "investigation"
                elif ev.actor_name == "lookup_inventory":
                    target_agent = "inventory"
                elif ev.actor_name == "list_inventory_records":
                    target_agent = "inventory_analysis"
            if target_agent is not None:
                tools_by_agent[target_agent].append(
                    ToolInvocationTrace(
                        tool_name=ev.actor_name,
                        action=ev.action,
                        status=ev.status,
                        timestamp=ev.timestamp,
                        details=ev.details,
                    )
                )

    stages: List[AgentStageTrace] = []
    for role in active_stage_order:
        agent_events = [
            ev for ev in ordered_events if ev.actor_type == "agent" and ev.actor_name == role
        ]
        if not agent_events:
            stage_status = (
                "skipped"
                if task.status in {"awaiting_approval", "approved", "rejected", "completed", "cancelled", "failed"}
                else "pending"
            )
            stages.append(
                AgentStageTrace(
                    agent=role,
                    status=stage_status,
                    evidence_sources=_evidence_for_agent(role, task),
                    attempts=0,
                )
            )
            continue

        started_events = [ev for ev in agent_events if ev.status == "started"]
        terminal_events = [
            ev
            for ev in agent_events
            if ev.status in {"completed", "approved", "rejected", "failed", "retrying"}
        ]
        started_at = started_events[0].timestamp if started_events else agent_events[0].timestamp
        ended_at = terminal_events[-1].timestamp if terminal_events else None
        last_ev = agent_events[-1]

        input_summary = next(
            (str(ev.details["input_summary"]) for ev in agent_events if ev.details.get("input_summary")),
            None,
        ) or _fallback_input_summary(role, task)

        output_summary = next(
            (str(ev.details["output_summary"]) for ev in reversed(agent_events) if ev.details.get("output_summary")),
            None,
        ) or _fallback_output_summary(role, task)

        stages.append(
            AgentStageTrace(
                agent=role,
                status=last_ev.status,
                started_at=started_at,
                ended_at=ended_at,
                duration_ms=_compute_duration_ms(agent_events, started_at, ended_at),
                input_summary=input_summary,
                output_summary=output_summary,
                tools_invoked=tools_by_agent[role],
                evidence_sources=_evidence_for_agent(role, task),
                attempts=max(1, len(started_events)),
            )
        )

    # Derive real agent-to-agent transitions & retry/replan events
    transitions: List[AgentTransitionTrace] = []
    last_completed_agent: Optional[str] = None
    for ev in ordered_events:
        if ev.actor_type == "agent" and ev.actor_name in ALL_TRACE_AGENTS:
            if ev.status == "retrying":
                transitions.append(
                    AgentTransitionTrace(
                        timestamp=ev.timestamp,
                        from_agent=ev.actor_name,
                        to_agent=ev.actor_name,
                        reason=str(ev.details.get("error") or ev.action),
                        event_type="retry",
                    )
                )
            elif ev.status == "started":
                if last_completed_agent and last_completed_agent != ev.actor_name:
                    is_replan = last_completed_agent == "reviewer" and ev.actor_name == "resolution"
                    transitions.append(
                        AgentTransitionTrace(
                            timestamp=ev.timestamp,
                            from_agent=last_completed_agent,
                            to_agent=ev.actor_name,
                            reason=(
                                "Reviewer requested revision"
                                if is_replan
                                else "LangGraph conditional handoff"
                            ),
                            event_type="replan" if is_replan else "transition",
                        )
                    )
            elif ev.status in {"completed", "approved", "rejected"}:
                last_completed_agent = ev.actor_name
        elif ev.actor_type == "human" and ev.action == "task_cancelled":
            transitions.append(
                AgentTransitionTrace(
                    timestamp=ev.timestamp,
                    from_agent=last_completed_agent or task.current_node,
                    to_agent="cancelled",
                    reason=str(ev.details.get("notes") or "Cancelled by operator"),
                    event_type="halt",
                )
            )

    human_decision_ev = next(
        (
            ev
            for ev in reversed(ordered_events)
            if ev.actor_type == "human" and ev.action in {"human_approved", "human_rejected", "task_cancelled"}
        ),
        None,
    )
    human_approval: Dict[str, Any] = {
        "requires_human_approval": task.requires_human_approval,
        "approval_status": task.approval_status,
        "approval_actor": task.approval_actor,
        "approval_notes": task.approval_notes,
        "decided_at": human_decision_ev.timestamp if human_decision_ev else None,
    }

    email_events = [
        ev.model_dump()
        for ev in ordered_events
        if ev.actor_name in {"brevo_email", "brevo_guard"}
        or ev.action in {"email_recipient_updated", "email_sent", "email_delivery_failed", "email_delivery_uncertain", "email_delivery_blocked"}
    ]
    external_actions: Dict[str, Any] = {
        "has_email_draft": bool(task.resolution and task.resolution.email_draft),
        "email_draft": task.resolution.email_draft.model_dump()
        if (task.resolution and task.resolution.email_draft)
        else None,
        "email_events": email_events,
    }

    return ExecutionTraceResponse(
        task_id=task.task_id,
        goal=task.goal,
        task_status=task.status,
        persisted=task.persisted,
        created_at=task.created_at,
        updated_at=task.updated_at,
        retry_count=task.retry_count,
        max_retries=task.max_retries,
        stages=stages,
        transitions=transitions,
        ai_review=task.review,
        human_approval=human_approval,
        external_actions=external_actions,
        events=ordered_events,
    )
