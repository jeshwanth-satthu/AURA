"""Deterministic policy extraction for explicit user goal action restrictions."""

import re
from typing import Any, Dict, List

from app.models.task import ActionRestrictions

_NO_PO_PATTERNS = (
    re.compile(r"\b(?:do\s+not|don't|never|without)\s+(?:place|create|submit|issue|execute)\s+(?:a\s+|any\s+)?purchase\s+orders?\b", re.IGNORECASE),
    re.compile(r"\bno\s+purchase\s+orders?\b", re.IGNORECASE),
    re.compile(r"\bdo\s+not\s+modify\s+inventory\s+or\s+place\s+purchase\s+orders?\b", re.IGNORECASE),
)

_NO_INVENTORY_MOD_PATTERNS = (
    re.compile(r"\b(?:do\s+not|don't|never|without)\s+(?:modify|update|change|adjust|alter)\s+(?:the\s+)?(?:inventory|stock)\b", re.IGNORECASE),
    re.compile(r"\bno\s+(?:inventory|stock)\s+(?:modification|modifications|changes|adjustments)\b", re.IGNORECASE),
    re.compile(r"\bread[- ]?only\s+(?:inventory|stock)\b", re.IGNORECASE),
)

_NO_EMAIL_PATTERNS = (
    re.compile(r"\b(?:do\s+not|don't|never|without)\s+(?:send|sending|dispatch)\s+(?:any\s+|an?\s+|customer\s+)?emails?\b", re.IGNORECASE),
    re.compile(r"\bno\s+(?:customer\s+)?emails?\b", re.IGNORECASE),
)

_NO_REPLACEMENT_PATTERNS = (
    re.compile(r"\b(?:do\s+not|don't|never|without)\s+(?:dispatch|ship|send)\s+(?:a\s+|any\s+)?replacements?\b", re.IGNORECASE),
    re.compile(r"\bno\s+replacement\s+dispatch\b", re.IGNORECASE),
)

_NO_EXTERNAL_PATTERNS = (
    re.compile(r"\b(?:do\s+not|don't|never|without)\s+(?:perform|execute|take)\s+(?:any\s+)?external\s+actions?\b", re.IGNORECASE),
    re.compile(r"\bno\s+external\s+actions?\b", re.IGNORECASE),
    re.compile(r"\bread[- ]?only\b", re.IGNORECASE),
    re.compile(r"\banalysis\s+only\b", re.IGNORECASE),
    re.compile(r"\breport\s+only\b", re.IGNORECASE),
    re.compile(r"\bsuggestions?\s+only\b", re.IGNORECASE),
)

_COMMUNICATION_INTENT_PATTERNS = (
    re.compile(r"\be-?mails?\b", re.IGNORECASE),
    re.compile(r"\bcustomer\s+response\b", re.IGNORECASE),
    re.compile(r"\b(?:respond|reply)\s+to\s+(?:the\s+)?customer\b", re.IGNORECASE),
    re.compile(r"\b(?:notify|notification|apology|apologize|reach\s+out)\b", re.IGNORECASE),
    re.compile(
        r"\b(?:prepare|draft|send|write)\s+(?:a\s+|an\s+|the\s+)?(?:customer\s+)?(?:response|update|reply|message|notice|communication)\b",
        re.IGNORECASE,
    ),
    re.compile(r"\bcommunication\b", re.IGNORECASE),
)


def has_communication_intent(goal: str) -> bool:
    """Return True only when the goal explicitly requests an email, response, or notification."""
    text = goal or ""
    if any(p.search(text) for p in _NO_EMAIL_PATTERNS):
        return False
    return any(p.search(text) for p in _COMMUNICATION_INTENT_PATTERNS)


def extract_action_restrictions(goal: str) -> ActionRestrictions:
    """Detect explicit action restrictions from the user's natural-language goal."""
    text = goal or ""
    return ActionRestrictions(
        no_purchase_orders=any(p.search(text) for p in _NO_PO_PATTERNS),
        no_inventory_modification=any(p.search(text) for p in _NO_INVENTORY_MOD_PATTERNS),
        no_emails=any(p.search(text) for p in _NO_EMAIL_PATTERNS),
        no_replacements=any(p.search(text) for p in _NO_REPLACEMENT_PATTERNS),
        no_external_actions=any(p.search(text) for p in _NO_EXTERNAL_PATTERNS),
    )


def detect_resolution_policy_violations(
    restrictions: Dict[str, Any],
    resolution: Dict[str, Any],
) -> List[str]:
    """Return deterministic policy violation messages when resolution contradicts restrictions."""
    violations: List[str] = []
    if not restrictions:
        return violations

    no_po = bool(restrictions.get("no_purchase_orders"))
    no_inv_mod = bool(restrictions.get("no_inventory_modification"))
    no_emails = bool(restrictions.get("no_emails"))
    no_replacements = bool(restrictions.get("no_replacements"))
    no_external = bool(restrictions.get("no_external_actions"))

    action_type = str(resolution.get("action_type") or "").lower()
    recommended_action = str(resolution.get("recommended_action") or "").lower()
    rationale = str(resolution.get("rationale") or "").lower()
    combined_text = f"{recommended_action} {rationale}"
    requires_external = bool(resolution.get("requires_external_action"))
    has_email = resolution.get("email_draft") is not None

    if no_external and requires_external:
        violations.append(
            "Policy violation: goal prohibits external actions, so requires_external_action must be False."
        )

    if (no_po or no_external) and (
        action_type == "purchase_order_recommendation"
        or (
            requires_external
            and any(
                phrase in combined_text
                for phrase in ("purchase order", "place po", "submit po", "create po")
            )
        )
        or re.search(
            r"\b(?:request(?:ing)?\s+approval\s+to\s+(?:place|submit|create)|(?:submit|place|create)\s+(?:a\s+|an\s+)?purchase\s+order)\b",
            combined_text,
        )
    ):
        violations.append(
            "Policy violation: goal prohibits placing purchase orders; recommendations must be read-only suggestions without requesting purchase order approval."
        )

    if (no_inv_mod or no_external) and re.search(
        r"\b(?:request(?:ing)?\s+approval\s+to\s+(?:modify|adjust|update)|(?:modify|adjust|update)\s+(?:the\s+)?(?:inventory|stock))\b",
        combined_text,
    ):
        violations.append(
            "Policy violation: goal prohibits modifying inventory or stock."
        )

    if (no_emails or no_external) and has_email:
        violations.append(
            "Policy violation: goal prohibits sending emails; email_draft must be null."
        )

    if (no_replacements or no_external) and re.search(
        r"\b(?:dispatch|ship)\s+(?:a\s+|the\s+)?replacement\b",
        combined_text,
    ):
        violations.append(
            "Policy violation: goal prohibits dispatching replacements."
        )

    return violations
