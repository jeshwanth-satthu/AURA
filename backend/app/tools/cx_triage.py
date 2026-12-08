"""AI Customer Experience (CX) complaint triage & policy-grounded response engine (Module 6)."""

import re
from typing import Any, Dict, List, Optional

_INTERNAL_MARKER_PATTERNS = (
    re.compile(r"\[internal[^\]]*\].*", re.IGNORECASE),
    re.compile(r"internal\s+note\s*:.*", re.IGNORECASE),
)

_LANG_GREETINGS = {
    "en": "Hello,",
    "es": "Hola,",
    "fr": "Bonjour,",
    "de": "Hallo,",
    "hi": "Namaste,",
}

_LANG_CLOSINGS = {
    "en": "Thank you for your patience. Our operations team is monitoring this for you.",
    "es": "Gracias por su paciencia. Nuestro equipo de operaciones está dando seguimiento a su caso.",
    "fr": "Merci pour votre patience. Notre équipe des opérations suit votre dossier.",
    "de": "Vielen Dank für Ihre Geduld. Unser Operationsteam kümmert sich darum.",
    "hi": "Aapke dhairya ke liye dhanyavaad. Hamari operations team is par nazar rakh rahi hai.",
}


def sanitize_customer_facing_text(text: str) -> str:
    """Strip any internal operational notes before returning a customer draft."""
    lines: List[str] = []
    for line in (text or "").splitlines():
        if any(p.search(line) for p in _INTERNAL_MARKER_PATTERNS):
            continue
        lines.append(line)
    return "\n".join(lines).strip()


def triage_customer_complaint(
    message: str,
    language: str = "en",
    order_doc: Optional[Dict[str, Any]] = None,
    no_emails: bool = False,
) -> Dict[str, Any]:
    """Classify complaint category, urgency, sentiment, and recommend a verified policy action."""
    text = (message or "").strip()
    lowered = text.lower()

    # Category classification
    if any(k in lowered for k in ("damaged", "broken", "cracked", "defective")):
        category = "damaged_item"
    elif any(k in lowered for k in ("refund", "money back", "chargeback")):
        category = "refund_request"
    elif any(k in lowered for k in ("delay", "late", "where is", "stuck", "shipping", "tracking")):
        category = "delivery_delay"
    elif any(k in lowered for k in ("charged twice", "invoice", "billing", "payment")):
        category = "billing_issue"
    elif any(k in lowered for k in ("stock", "available", "out of stock")):
        category = "stock_inquiry"
    else:
        category = "general"

    # Sentiment & urgency
    angry_markers = ("unacceptable", "furious", "scam", "lawsuit", "worst", "terrible", "angry", "immediately")
    frustrated_markers = ("disappointed", "still waiting", "delayed", "frustrated", "problem", "issue")
    if any(m in lowered for m in angry_markers) or text.count("!") >= 2:
        sentiment = "angry"
        urgency = "critical" if ("lawsuit" in lowered or "chargeback" in lowered) else "high"
    elif any(m in lowered for m in frustrated_markers):
        sentiment = "frustrated"
        urgency = "high" if category in {"damaged_item", "refund_request"} else "medium"
    else:
        sentiment = "neutral"
        urgency = "low"

    escalation_recommended = sentiment == "angry" or urgency == "critical"

    # Policy-grounded recommendation
    evidence_refs: List[str] = []
    if order_doc:
        oid = str(order_doc.get("order_id") or "")
        evidence_refs.append(f"mongodb:orders:{oid}")
        status_val = str(order_doc.get("status") or "unknown")
        if category == "damaged_item":
            recommended_action = "replacement"
            rationale = f"Order #{oid} is verified ({status_val}); customer reported physical damage."
        elif category == "refund_request" or escalation_recommended:
            recommended_action = "escalation" if escalation_recommended else "refund"
            rationale = f"Order #{oid} ({status_val}) requires supervisor review under refund/escalation policy."
        else:
            recommended_action = "waiting_period"
            rationale = f"Order #{oid} ({status_val}) is active; provide verified tracking update."
    else:
        if escalation_recommended:
            recommended_action = "escalation"
            rationale = "High-urgency / angry sentiment detected without verified order context; escalate to operations manager."
        else:
            recommended_action = "waiting_period"
            rationale = "No verified order record supplied; request order identifier before issuing refund or replacement."

    lang_code = language.lower() if language.lower() in _LANG_GREETINGS else "en"
    greeting = _LANG_GREETINGS[lang_code]
    closing = _LANG_CLOSINGS[lang_code]

    if order_doc:
        order_line = f"We reviewed your order #{order_doc.get('order_id')} (current status: {order_doc.get('status', 'in review')})."
    else:
        order_line = "We received your inquiry and need your order ID to verify shipment and fulfillment details."

    draft_body = sanitize_customer_facing_text(
        f"{greeting}\n\n{order_line}\nRecommended next step: {recommended_action.replace('_', ' ')}.\n\n{closing}"
    )

    return {
        "category": category,
        "urgency": urgency,
        "sentiment": sentiment,
        "escalation_recommended": escalation_recommended,
        "recommended_action": recommended_action,
        "rationale": rationale,
        "evidence_refs": evidence_refs,
        "language": lang_code,
        "draft_response": None if no_emails else draft_body,
        "internal_notes_stripped": True,
        "auto_sent": False,
        "requires_human_approval": not no_emails,
    }
