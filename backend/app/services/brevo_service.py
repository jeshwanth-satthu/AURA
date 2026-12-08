"""Dedicated Brevo transactional email service (server-side only)."""

from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import re
from typing import Any, Dict, Literal, Optional

import httpx

from app.core.config import Settings

logger = logging.getLogger(__name__)
BREVO_SMTP_EMAIL_URL = "https://api.brevo.com/v3/smtp/email"
_EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


class BrevoConfigurationError(RuntimeError):
    """Raised when Brevo credentials or sender settings are missing."""


class BrevoValidationError(ValueError):
    """Raised when recipient, subject, or body fails validation."""


@dataclass
class BrevoDeliveryResult:
    """Structured outcome of a Brevo transactional email attempt."""

    delivery_status: Literal["sent", "failed", "uncertain"]
    status_code: Optional[int] = None
    provider_message_id: Optional[str] = None
    provider_response: Optional[Dict[str, Any]] = None
    sent_at: Optional[str] = None
    error: Optional[str] = None
    requires_investigation: bool = False


def _sanitize_text(text: str, secret: str) -> str:
    if secret and secret in text:
        return text.replace(secret, "[REDACTED]")
    return text


def _sanitize_value(value: Any, secret: str) -> Any:
    if isinstance(value, str):
        return _sanitize_text(value, secret)
    if isinstance(value, dict):
        return {k: _sanitize_value(v, secret) for k, v in value.items()}
    if isinstance(value, list):
        return [_sanitize_value(v, secret) for v in value]
    return value


class BrevoService:
    """Encapsulates Brevo v3 transactional email delivery with safety controls."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    def is_configured(self) -> bool:
        """Return whether Brevo API key and sender email are configured."""
        return self._settings.is_brevo_configured

    @staticmethod
    def validate_email_payload(to_email: str, subject: str, body: str) -> None:
        """Validate recipient email, subject, and body before making an API request."""
        cleaned_to = (to_email or "").strip()
        if not _EMAIL_REGEX.match(cleaned_to):
            raise BrevoValidationError(
                f"Invalid recipient email address: '{cleaned_to}'."
            )
        if not (subject or "").strip():
            raise BrevoValidationError("Email subject cannot be empty.")
        if not (body or "").strip():
            raise BrevoValidationError("Email body cannot be empty.")

    def build_request(
        self,
        to_email: str,
        subject: str,
        body: str,
    ) -> tuple[str, Dict[str, str], Dict[str, Any]]:
        """Validate inputs and construct the Brevo v3 transactional email request."""
        self.validate_email_payload(to_email, subject, body)
        payload = {
            "sender": {
                "name": self._settings.brevo_sender_name.strip(),
                "email": self._settings.brevo_sender_email.strip(),
            },
            "to": [{"email": to_email.strip()}],
            "subject": subject.strip(),
            "textContent": body.strip(),
        }
        headers = {
            "api-key": self._settings.brevo_api_key.strip(),
            "accept": "application/json",
            "content-type": "application/json",
        }
        return BREVO_SMTP_EMAIL_URL, headers, payload

    async def send_transactional_email(
        self,
        to_email: str,
        subject: str,
        body: str,
    ) -> BrevoDeliveryResult:
        """Send a transactional email via Brevo v3 API with safe error & timeout handling."""
        url, headers, payload = self.build_request(to_email, subject, body)

        if not self.is_configured():
            return BrevoDeliveryResult(
                delivery_status="failed",
                error="Brevo is not configured (BREVO_API_KEY and BREVO_SENDER_EMAIL required).",
                requires_investigation=False,
            )

        max_connect_attempts = 2
        async with httpx.AsyncClient(timeout=self._settings.brevo_timeout_seconds) as client:
            for attempt in range(1, max_connect_attempts + 1):
                try:
                    response = await client.post(
                        url,
                        json=payload,
                        headers=headers,
                    )
                except httpx.TimeoutException as exc:
                    # Request may have reached Brevo; never auto-retry when outcome is uncertain.
                    return BrevoDeliveryResult(
                        delivery_status="uncertain",
                        error=(
                            "Brevo request timed out; delivery status is uncertain "
                            f"and requires investigation ({type(exc).__name__})."
                        ),
                        requires_investigation=True,
                    )
                except httpx.ConnectError as exc:
                    if attempt < max_connect_attempts:
                        continue
                    return BrevoDeliveryResult(
                        delivery_status="failed",
                        error=f"Unable to connect to Brevo API: {exc}",
                        requires_investigation=False,
                    )
                except httpx.HTTPError as exc:
                    return BrevoDeliveryResult(
                        delivery_status="uncertain",
                        error=(
                            "Unexpected transport error during Brevo request; "
                            f"requires investigation ({exc})."
                        ),
                        requires_investigation=True,
                    )

                if 200 <= response.status_code < 300:
                    try:
                        resp_json = response.json()
                    except ValueError:
                        resp_json = {"raw_status": response.status_code}
                    message_id = (
                        str(resp_json.get("messageId"))
                        if isinstance(resp_json, dict) and resp_json.get("messageId")
                        else None
                    )
                    return BrevoDeliveryResult(
                        delivery_status="sent",
                        status_code=response.status_code,
                        provider_message_id=message_id,
                        provider_response=resp_json if isinstance(resp_json, dict) else None,
                        sent_at=datetime.now(timezone.utc).isoformat(),
                        requires_investigation=False,
                    )

                # Non-2xx HTTP response from Brevo: definite non-delivery
                secret = self._settings.brevo_api_key.strip()
                try:
                    raw_err = response.json()
                except ValueError:
                    raw_err = {"detail": response.text[:300]}

                err_body = (
                    _sanitize_value(raw_err, secret)
                    if isinstance(raw_err, dict)
                    else {"detail": _sanitize_text(str(raw_err), secret)}
                )
                err_code = err_body.get("code")
                err_message = err_body.get("message") or err_body.get("detail")

                if err_code and err_message:
                    error_text = f"Brevo API returned HTTP {response.status_code} ({err_code}): {err_message}"
                elif err_message:
                    error_text = f"Brevo API returned HTTP {response.status_code}: {err_message}"
                else:
                    error_text = f"Brevo API returned HTTP {response.status_code}."

                logger.error(
                    "Brevo API request failed: status=%s code=%s message=%s",
                    response.status_code,
                    err_code,
                    err_message,
                )

                return BrevoDeliveryResult(
                    delivery_status="failed",
                    status_code=response.status_code,
                    provider_response=err_body,
                    error=error_text,
                    requires_investigation=False,
                )

        return BrevoDeliveryResult(
            delivery_status="failed",
            error="Brevo delivery failed after connection attempts.",
            requires_investigation=False,
        )
