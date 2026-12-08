"""Reviewer / Safety Agent: verifies evidence grounding, detects unsupported claims, and classifies risk."""

from time import perf_counter
from typing import Any, Dict, List

from app.agents.nodes.common import check_cancelled, elapsed_ms, mark_plan_step
from app.agents.state import AgentContext, MultiAgentState
from app.models.task import ReviewVerdict
from app.services.gemini_service import GeminiTransientError
from app.tools.policy import detect_resolution_policy_violations, has_communication_intent


def make_reviewer_node(ctx: AgentContext):
    """Create the Reviewer / Safety Agent LangGraph node."""

    async def reviewer_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        if await check_cancelled(state, ctx):
            return {"cancelled": True, "status": "cancelled", "current_node": "cancelled"}

        started_perf = perf_counter()
        investigation = state.get("investigation") or {}
        inventory = state.get("inventory") or {}
        inventory_report = state.get("inventory_report") or {}
        resolution = state.get("resolution") or {}
        input_summary = (
            f"Auditing {resolution.get('action_type') or 'proposal'} "
            f"(retry_count={state['retry_count']})"
        )
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="reviewer",
            action="review_started",
            status="started",
            details={"retry_count": state["retry_count"], "input_summary": input_summary},
            db=ctx.db,
        )

        collected_refs = (
            set(investigation.get("evidence_refs", []))
            | set(inventory.get("evidence_refs", []))
            | set(inventory_report.get("evidence_refs", []))
        )
        cited_refs = set(resolution.get("evidence_refs", []))
        unverified_refs = sorted(cited_refs - collected_refs)

        # Deterministic safety & policy guardrails
        restrictions = state.get("action_restrictions") or {}
        deterministic_issues: List[str] = []
        email_draft = resolution.get("email_draft")
        if isinstance(email_draft, dict) and email_draft.get("sent") is True:
            deterministic_issues.append("Safety violation: email_draft.sent must be False.")
        if email_draft is not None and not has_communication_intent(state["goal"]):
            deterministic_issues.append(
                "Policy violation: unsolicited email_draft generated when goal did not request communication."
            )
        if not resolution.get("recommended_action"):
            deterministic_issues.append("Resolution is missing a recommended_action.")
        if unverified_refs:
            deterministic_issues.append(
                f"Resolution cites uncollected evidence refs: {', '.join(unverified_refs)}"
            )
        deterministic_issues.extend(
            detect_resolution_policy_violations(restrictions, resolution)
        )

        system_instruction = (
            "You are AURA's Reviewer and Safety Agent. Audit the proposed resolution and "
            "email draft against the original user goal, Action Restrictions, and actual "
            "investigation/inventory evidence. Detect any unsupported claims, policy violations "
            "(such as recommending purchase orders, inventory edits, emails, or external actions "
            "when prohibited), or unsafe actions. Never approve a resolution with an unresolved "
            "policy conflict. Classify risk_level as 'low', 'medium', 'high', or 'critical'."
        )
        prompt = (
            f"Goal: {state['goal']}\n"
            f"Action Restrictions: {restrictions}\n"
            f"Investigation evidence: {investigation}\n"
            f"Inventory evidence: {inventory}\n"
            f"Inventory intelligence evidence: {inventory_report}\n"
            f"Proposed resolution: {resolution}\n"
            f"Deterministic safety/policy issues detected: {deterministic_issues}\n\n"
            "Return JSON: "
            '{"approved": bool, "risk_level": str, '
            '"unsupported_claims": [str], "issues": [str], "feedback": str}.'
        )

        try:
            raw = ctx.gemini.generate_structured_json(system_instruction, prompt)
            unsupported = [str(c) for c in raw.get("unsupported_claims", [])]
            issues = deterministic_issues + [str(i) for i in raw.get("issues", [])]
            approved = bool(raw.get("approved", False)) and len(deterministic_issues) == 0 and len(unsupported) == 0

            risk_level = _normalize_risk(raw.get("risk_level"))
            if resolution.get("requires_external_action") or email_draft is not None:
                if risk_level == "low":
                    risk_level = "medium"

            verdict = ReviewVerdict(
                approved=approved,
                risk_level=risk_level,
                unsupported_claims=unsupported,
                issues=issues,
                feedback=str(raw.get("feedback") or ""),
            ).model_dump()

            requires_approval = bool(
                resolution.get("requires_external_action") or email_draft is not None
            )

            next_retry_count = state["retry_count"]
            if approved:
                final_status = "awaiting_approval" if requires_approval else "completed"
                approval_status = "pending" if requires_approval else "not_required"
            elif state["retry_count"] < state["max_retries"]:
                next_retry_count = state["retry_count"] + 1
                final_status = "running"
                approval_status = "not_required"
            else:
                final_status = "rejected"
                approval_status = "rejected"

            updated_plan = mark_plan_step(
                state.get("plan"),
                "reviewer",
                "completed" if approved else "failed",
                notes=f"approved={approved}, risk={risk_level}",
            )

            await ctx.repository.update_task(
                task_id,
                {
                    "status": final_status,
                    "current_node": "reviewer",
                    "retry_count": next_retry_count,
                    "requires_human_approval": requires_approval if approved else False,
                    "approval_status": approval_status,
                    "plan": updated_plan,
                    "review": verdict,
                },
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="reviewer",
                action="review_completed",
                status="approved" if approved else "rejected",
                details={
                    "approved": approved,
                    "risk_level": risk_level,
                    "unsupported_claims": unsupported,
                    "issues": issues,
                    "retry_count": next_retry_count,
                    "duration_ms": elapsed_ms(started_perf),
                    "input_summary": input_summary,
                    "output_summary": verdict["feedback"] or f"approved={approved}, risk={risk_level}",
                },
                db=ctx.db,
            )

            return {
                "status": final_status,
                "current_node": "reviewer",
                "failed_node": None,
                "error": None,
                "retry_count": next_retry_count,
                "iteration_count": state["iteration_count"] + 1,
                "requires_human_approval": requires_approval if approved else False,
                "plan": updated_plan,
                "review": verdict,
            }
        except GeminiTransientError as exc:
            if state["retry_count"] < state["max_retries"]:
                next_retry = state["retry_count"] + 1
                await ctx.repository.update_task(
                    task_id,
                    {
                        "status": "running",
                        "current_node": "reviewer",
                        "retry_count": next_retry,
                        "error": str(exc),
                    },
                    ctx.db,
                )
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="agent",
                    actor_name="reviewer",
                    action="review_transient_retry",
                    status="retrying",
                    details={"retry_count": next_retry, "error": str(exc)},
                    db=ctx.db,
                )
                return {
                    "status": "running",
                    "current_node": "reviewer",
                    "failed_node": "reviewer",
                    "retry_count": next_retry,
                    "iteration_count": state["iteration_count"] + 1,
                    "error": str(exc),
                }

            await ctx.repository.update_task(
                task_id,
                {"status": "failed", "current_node": "reviewer", "error": str(exc)},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="reviewer",
                action="review_failed",
                status="failed",
                details={"error": str(exc)},
                db=ctx.db,
            )
            return {
                "status": "failed",
                "current_node": "reviewer",
                "failed_node": None,
                "iteration_count": state["iteration_count"] + 1,
                "error": str(exc),
            }
        except Exception as exc:  # noqa: BLE001
            await ctx.repository.update_task(
                task_id,
                {"status": "failed", "current_node": "reviewer", "error": str(exc)},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="reviewer",
                action="review_failed",
                status="failed",
                details={"error": str(exc)},
                db=ctx.db,
            )
            return {
                "status": "failed",
                "current_node": "reviewer",
                "iteration_count": state["iteration_count"] + 1,
                "error": str(exc),
            }

    return reviewer_node


def _normalize_risk(value: Any) -> str:
    allowed = {"low", "medium", "high", "critical"}
    candidate = str(value or "medium").strip().lower()
    return candidate if candidate in allowed else "medium"
