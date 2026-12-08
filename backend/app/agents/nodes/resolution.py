"""Resolution Agent: recommends an action and drafts customer emails (never auto-sent)."""

from time import perf_counter
from typing import Any, Dict, List

from app.agents.nodes.common import check_cancelled, elapsed_ms, mark_plan_step
from app.agents.state import AgentContext, MultiAgentState
from app.models.task import EmailDraft, ResolutionProposal
from app.services.gemini_service import GeminiTransientError
from app.tools.policy import has_communication_intent


def _format_inventory_context(inventory: Dict[str, Any]) -> str:
    if not inventory:
        return "No inventory check was executed."
    sku = inventory.get("sku") or "unknown"
    in_stock = bool(inventory.get("in_stock"))
    available_qty = int(inventory.get("available_qty", 0))
    item = inventory.get("item") or {}
    warehouse = item.get("warehouse") or "unspecified warehouse"
    if in_stock:
        return (
            f"CONFIRMED IN STOCK: SKU {sku} has {available_qty} available units "
            f"at warehouse {warehouse}."
        )
    return f"CONFIRMED OUT OF STOCK / NOT FOUND: SKU {sku} (available_qty={available_qty})."


def make_resolution_node(ctx: AgentContext):
    """Create the Resolution Agent LangGraph node."""

    async def resolution_node(state: MultiAgentState) -> Dict[str, Any]:
        task_id = state["task_id"]
        if await check_cancelled(state, ctx):
            return {"cancelled": True, "status": "cancelled", "current_node": "cancelled"}

        started_perf = perf_counter()
        investigation = state.get("investigation") or {}
        inventory = state.get("inventory") or {}
        inventory_report = state.get("inventory_report") or {}
        prior_review = state.get("review") or {}
        input_summary = (
            f"Order found={bool(investigation.get('order_found'))}, "
            f"Inventory in_stock={bool(inventory.get('in_stock'))} (qty={inventory.get('available_qty', 0)}), "
            f"Catalog SKUs={inventory_report.get('total_skus_analyzed', 0)}"
        )
        await ctx.repository.append_event(
            task_id=task_id,
            actor_type="agent",
            actor_name="resolution",
            action="resolution_started",
            status="started",
            details={"retry_count": state["retry_count"], "input_summary": input_summary},
            db=ctx.db,
        )

        available_evidence: List[str] = [
            *investigation.get("evidence_refs", []),
            *inventory.get("evidence_refs", []),
            *inventory_report.get("evidence_refs", []),
        ]

        customer_email = (
            (investigation.get("order") or {}).get("customer_email")
            or "customer@example.com"
        )
        inventory_summary_line = _format_inventory_context(inventory)

        system_instruction = (
            "You are AURA's Resolution Agent. Recommend a concrete operational resolution "
            "and draft a customer email grounded STRICTLY in BOTH the provided investigation "
            "findings AND inventory findings. Never claim an email was sent or a replacement "
            "was already dispatched. When inventory is confirmed in stock, explicitly state "
            "the confirmed available quantity and warehouse; NEVER say inventory is unconfirmed "
            "if Confirmed Inventory Status reports IN STOCK. "
            "STRICTLY OBEY Action Restrictions: if purchase orders, inventory modifications, "
            "emails, replacements, or external actions are prohibited, NEVER recommend or request "
            "approval to execute those prohibited actions; provide read-only suggestions only, "
            "set requires_external_action=false, and state that no purchase order was created. "
            "ONLY generate email_draft when the user's goal explicitly requests an email, customer "
            "response, notification, or communication; otherwise set email_draft=null. "
            "If prior reviewer feedback is provided, fix all identified issues."
        )
        restrictions = state.get("action_restrictions") or {}
        communication_requested = has_communication_intent(state["goal"])
        prompt = (
            f"Goal: {state['goal']}\n"
            f"Communication Requested: {communication_requested}\n"
            f"Action Restrictions (MUST OBEY): {restrictions}\n"
            f"Investigation findings: {investigation}\n"
            f"Inventory findings: {inventory}\n"
            f"Inventory intelligence report: {inventory_report}\n"
            f"Confirmed Inventory Status: {inventory_summary_line}\n"
            f"Available evidence_refs: {available_evidence}\n"
            f"Prior reviewer feedback: {prior_review.get('feedback') or 'none'}\n\n"
            "Return JSON: "
            '{"recommended_action": str, "action_type": str, '
            '"requires_external_action": bool, "rationale": str, '
            '"evidence_refs": [str], '
            '"email_draft": {"to_email": str, "subject": str, "body": str} | null}.'
        )

        try:
            raw = ctx.gemini.generate_structured_json(system_instruction, prompt)
            draft_raw = raw.get("email_draft")
            email_draft = None
            if isinstance(draft_raw, dict) and draft_raw.get("subject"):
                email_draft = EmailDraft(
                    to_email=str(draft_raw.get("to_email") or customer_email),
                    subject=str(draft_raw.get("subject")),
                    body=str(draft_raw.get("body") or ""),
                    requires_approval=True,
                    sent=False,  # Safety invariant: never auto-send emails
                )

            recommended_action = str(
                raw.get("recommended_action")
                or "Escalate to human operator for review."
            )
            rationale = str(raw.get("rationale") or "")

            # Ground rationale deterministically when inventory is confirmed in stock
            if inventory.get("in_stock"):
                inv_qty = int(inventory.get("available_qty", 0))
                inv_wh = (inventory.get("item") or {}).get("warehouse")
                inv_sku = inventory.get("sku")
                if "unconfirmed" in rationale.lower() or (
                    inv_wh and inv_wh not in rationale
                ):
                    rationale = (
                        f"{rationale} Confirmed replacement stock: {inv_qty} units of "
                        f"{inv_sku} available at warehouse {inv_wh}."
                    ).strip()

            no_emails = bool(
                restrictions.get("no_emails")
                or restrictions.get("no_external_actions")
                or not communication_requested
            )
            if no_emails:
                email_draft = None

            read_only_inventory = bool(
                inventory_report
                and (
                    restrictions.get("no_purchase_orders")
                    or restrictions.get("no_inventory_modification")
                    or restrictions.get("no_external_actions")
                )
            )

            if read_only_inventory:
                action_type = "read_only_inventory_report"
                requires_ext = False
                recs = inventory_report.get("recommendations") or []
                rec_text = "; ".join(str(r) for r in recs) if recs else "No reorder needed."
                recommended_action = (
                    f"Read-only inventory analysis suggestions: {rec_text} "
                    "No purchase order was created and no inventory was modified."
                )
                if "no purchase order" not in rationale.lower():
                    rationale = (
                        f"{rationale} Read-only analysis only: no purchase order was created "
                        "and no inventory was modified."
                    ).strip()
            else:
                action_type = str(
                    raw.get("action_type")
                    or (
                        "purchase_order_recommendation"
                        if inventory_report
                        else "customer_communication"
                    )
                )
                requires_ext = bool(
                    raw.get("requires_external_action", email_draft is not None)
                    or (
                        inventory_report
                        and (
                            inventory_report.get("zero_stock_count", 0) > 0
                            or inventory_report.get("below_threshold_count", 0) > 0
                        )
                    )
                )
                if restrictions.get("no_external_actions"):
                    requires_ext = False

            proposal = ResolutionProposal(
                recommended_action=recommended_action,
                action_type=action_type,
                requires_external_action=requires_ext,
                email_draft=email_draft,
                rationale=rationale,
                evidence_refs=[
                    str(ref) for ref in raw.get("evidence_refs", available_evidence)
                ],
            ).model_dump()

            updated_plan = mark_plan_step(
                state.get("plan"),
                "resolution",
                "completed",
                notes=proposal["action_type"],
            )

            await ctx.repository.update_task(
                task_id,
                {
                    "status": "running",
                    "current_node": "resolution",
                    "error": None,
                    "plan": updated_plan,
                    "resolution": proposal,
                },
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="resolution",
                action="resolution_completed",
                status="completed",
                details={
                    "action_type": proposal["action_type"],
                    "has_email_draft": proposal["email_draft"] is not None,
                    "requires_external_action": proposal["requires_external_action"],
                    "duration_ms": elapsed_ms(started_perf),
                    "input_summary": input_summary,
                    "output_summary": proposal["recommended_action"],
                },
                db=ctx.db,
            )

            return {
                "status": "running",
                "current_node": "resolution",
                "failed_node": None,
                "error": None,
                "iteration_count": state["iteration_count"] + 1,
                "plan": updated_plan,
                "resolution": proposal,
            }
        except GeminiTransientError as exc:
            if state["retry_count"] < state["max_retries"]:
                next_retry = state["retry_count"] + 1
                await ctx.repository.update_task(
                    task_id,
                    {
                        "status": "running",
                        "current_node": "resolution",
                        "retry_count": next_retry,
                        "error": str(exc),
                    },
                    ctx.db,
                )
                await ctx.repository.append_event(
                    task_id=task_id,
                    actor_type="agent",
                    actor_name="resolution",
                    action="resolution_transient_retry",
                    status="retrying",
                    details={"retry_count": next_retry, "error": str(exc)},
                    db=ctx.db,
                )
                return {
                    "status": "running",
                    "current_node": "resolution",
                    "failed_node": "resolution",
                    "retry_count": next_retry,
                    "iteration_count": state["iteration_count"] + 1,
                    "error": str(exc),
                }

            await ctx.repository.update_task(
                task_id,
                {"status": "failed", "current_node": "resolution", "error": str(exc)},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="resolution",
                action="resolution_failed",
                status="failed",
                details={"error": str(exc)},
                db=ctx.db,
            )
            return {
                "status": "failed",
                "current_node": "resolution",
                "failed_node": None,
                "iteration_count": state["iteration_count"] + 1,
                "error": str(exc),
            }
        except Exception as exc:  # noqa: BLE001
            await ctx.repository.update_task(
                task_id,
                {"status": "failed", "current_node": "resolution", "error": str(exc)},
                ctx.db,
            )
            await ctx.repository.append_event(
                task_id=task_id,
                actor_type="agent",
                actor_name="resolution",
                action="resolution_failed",
                status="failed",
                details={"error": str(exc)},
                db=ctx.db,
            )
            return {
                "status": "failed",
                "current_node": "resolution",
                "failed_node": None,
                "iteration_count": state["iteration_count"] + 1,
                "error": str(exc),
            }

    return resolution_node
