"""Secure server-side Google Gemini API integration with retry and fallback."""

import json
import logging
import re
import time
from typing import Any, Callable, Dict, List, Optional

from google import genai
from google.genai import types

from app.core.config import Settings

logger = logging.getLogger(__name__)

_TRANSIENT_STATUS_CODES = {429, 500, 502, 503, 504}
_PERMANENT_STATUS_CODES = {400, 401, 403, 404}
_PERMANENT_MARKERS = (
    "api_key_invalid",
    "invalid api key",
    "permission_denied",
    "unauthenticated",
    "invalid_argument",
    "401",
    "403",
)
_TRANSIENT_MARKERS = (
    "429",
    "500",
    "502",
    "503",
    "504",
    "unavailable",
    "resource_exhausted",
    "deadline_exceeded",
    "high demand",
    "timed out",
    "timeout",
    "connection reset",
)
_RETRY_DELAY_PATTERNS = (
    re.compile(r"retry\s+in\s+(\d+(?:\.\d+)?)\s*s", re.IGNORECASE),
    re.compile(r"retryDelay['\"]?\s*[:=]\s*['\"]?(\d+(?:\.\d+)?)s?", re.IGNORECASE),
    re.compile(r"retry_delay\s*\{\s*seconds:\s*(\d+)", re.IGNORECASE),
)


def extract_retry_delay_seconds(exc: Exception) -> Optional[float]:
    """Extract Google's suggested retry delay (in seconds) from a 429 error message."""
    text = str(exc)
    for pattern in _RETRY_DELAY_PATTERNS:
        match = pattern.search(text)
        if match:
            try:
                val = float(match.group(1))
                if val > 0:
                    return val
            except ValueError:
                continue
    return None


def is_zero_quota_error(exc: Exception) -> bool:
    """Return True if 429 explicitly indicates zero quota (limit: 0) on the model."""
    lowered = str(exc).lower()
    return ("429" in lowered or "resource_exhausted" in lowered) and "limit: 0" in lowered


class GeminiConfigurationError(RuntimeError):
    """Raised when Gemini API is invoked without a valid server-side key."""


class GeminiExecutionError(RuntimeError):
    """Raised when a Gemini API request fails."""


class GeminiTransientError(GeminiExecutionError):
    """Raised when a Gemini API request fails with a transient/retryable error."""


class GeminiPermanentError(GeminiExecutionError):
    """Raised when a Gemini API request fails with a non-retryable error."""


def _sanitize_error_message(exc: Exception, api_key: str) -> str:
    msg = str(exc)
    if api_key and api_key in msg:
        msg = msg.replace(api_key, "[REDACTED]")
    return msg


def is_transient_gemini_error(exc: Exception) -> bool:
    """Classify whether a Gemini SDK exception is transient (429/500/502/503/504)."""
    if isinstance(exc, GeminiPermanentError):
        return False
    if isinstance(exc, (GeminiTransientError, TimeoutError, ConnectionError)):
        return True

    status_code = getattr(exc, "code", None) or getattr(exc, "status_code", None)
    if isinstance(status_code, int):
        if status_code in _PERMANENT_STATUS_CODES:
            return False
        if status_code in _TRANSIENT_STATUS_CODES:
            return True

    lowered = str(exc).lower()
    if any(marker in lowered for marker in _PERMANENT_MARKERS):
        return False
    return any(marker in lowered for marker in _TRANSIENT_MARKERS)


class GeminiService:
    """Encapsulates all Gemini API calls on the backend."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self.last_model_used: Optional[str] = None

    @property
    def configured_model(self) -> str:
        """Return the active configured Gemini model name."""
        return self._settings.gemini_model.strip()

    def is_configured(self) -> bool:
        """Return whether a non-placeholder Gemini API key is set."""
        return self._settings.is_gemini_configured

    def _run_with_backoff(
        self,
        model_name: str,
        fn: Callable[[str], Any],
    ) -> Any:
        max_attempts = max(1, self._settings.gemini_max_attempts)
        base_delay = max(0.0, self._settings.gemini_backoff_base_seconds)
        max_delay = max(0.0, self._settings.gemini_max_retry_delay_seconds)
        last_exc: Exception | None = None

        for attempt in range(1, max_attempts + 1):
            try:
                result = fn(model_name)
                self.last_model_used = model_name
                return result
            except Exception as exc:  # noqa: BLE001
                sanitized = _sanitize_error_message(exc, self._settings.gemini_api_key)
                if not is_transient_gemini_error(exc):
                    logger.error(
                        "Gemini permanent error on model=%s attempt=%d/%d: %s",
                        model_name,
                        attempt,
                        max_attempts,
                        sanitized,
                    )
                    raise GeminiPermanentError(f"Gemini API call failed: {sanitized}") from exc

                last_exc = exc
                if is_zero_quota_error(exc):
                    logger.warning(
                        "Gemini zero-quota error on model=%s; skipping remaining retries: %s",
                        model_name,
                        sanitized,
                    )
                    raise GeminiTransientError(f"Gemini API call failed: {sanitized}") from exc

                logger.warning(
                    "Gemini transient error on model=%s attempt=%d/%d: %s",
                    model_name,
                    attempt,
                    max_attempts,
                    sanitized,
                )
                if attempt < max_attempts:
                    backoff_delay = base_delay * (2 ** (attempt - 1)) if base_delay > 0 else 0.0
                    provider_delay = extract_retry_delay_seconds(exc)
                    delay = backoff_delay
                    if provider_delay is not None:
                        delay = min(max(backoff_delay, provider_delay), max_delay) if max_delay > 0 else max(backoff_delay, provider_delay)
                    if delay > 0:
                        time.sleep(delay)

        sanitized = _sanitize_error_message(
            last_exc or RuntimeError("Unknown transient error"),
            self._settings.gemini_api_key,
        )
        raise GeminiTransientError(f"Gemini API call failed: {sanitized}") from last_exc

    def _execute_with_fallback(self, fn: Callable[[str], Any]) -> tuple[Any, str]:
        """Execute Gemini call with exponential backoff and optional fallback model."""
        if not self.is_configured():
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured on the backend."
            )

        primary = self._settings.gemini_model.strip()
        try:
            return self._run_with_backoff(primary, fn), primary
        except GeminiTransientError as primary_err:
            if not self._settings.is_gemini_fallback_configured:
                raise

            fallback = self._settings.gemini_fallback_model.strip()
            logger.warning(
                "Primary Gemini model=%s exhausted retries; switching to fallback model=%s",
                primary,
                fallback,
            )
            try:
                return self._run_with_backoff(fallback, fn), fallback
            except GeminiTransientError:
                raise primary_err

    def ping(self) -> str:
        """Run a minimal Gemini API request to verify live model connectivity."""
        if not self.is_configured():
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured on the backend."
            )

        client = genai.Client(api_key=self._settings.gemini_api_key)

        def _invoke(model_name: str) -> str:
            response = client.models.generate_content(
                model=model_name,
                contents='Reply with the exact text: "AURA Gemini online"',
                config=types.GenerateContentConfig(temperature=0.0),
            )
            return (response.text or "").strip().strip('"')

        result, _ = self._execute_with_fallback(_invoke)
        return result

    def generate_structured_json(
        self,
        system_instruction: str,
        prompt: str,
        temperature: float = 0.2,
    ) -> Dict[str, Any]:
        """Generate structured JSON from Gemini using system instructions."""
        if not self.is_configured():
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured on the backend."
            )

        client = genai.Client(api_key=self._settings.gemini_api_key)

        def _invoke(model_name: str) -> Dict[str, Any]:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    response_mime_type="application/json",
                    temperature=temperature,
                ),
            )
            raw_text = response.text or "{}"
            parsed = json.loads(raw_text)
            if not isinstance(parsed, dict):
                raise ValueError("Gemini JSON output must be a JSON object.")
            return parsed

        result, _ = self._execute_with_fallback(_invoke)
        return result

    def generate_operational_plan(self, objective: str) -> Dict[str, Any]:
        """Decompose an operational objective into multi-agent tasks using Gemini."""
        if not self.is_configured():
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured on the backend."
            )

        client = genai.Client(api_key=self._settings.gemini_api_key)
        prompt = (
            "You are AURA, an autonomous multi-agent operations orchestrator. "
            "Break down the following operational objective into 3 to 5 concrete tasks "
            "assigned to specialized agents (Planner, Executor, Verifier, Analyst).\n\n"
            f"Objective: {objective}\n\n"
            "Return valid JSON with keys: "
            '"summary" (string) and "tasks" (array of objects with '
            '"title", "agent_role", "priority" ["high"|"medium"|"low"], "rationale").'
        )

        def _invoke(model_name: str) -> Dict[str, Any]:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            raw_text = response.text or "{}"
            parsed = json.loads(raw_text)
            tasks: List[Dict[str, Any]] = parsed.get("tasks", [])
            return {
                "model": model_name,
                "summary": parsed.get("summary", ""),
                "tasks": tasks,
            }

        result, _ = self._execute_with_fallback(_invoke)
        return result
