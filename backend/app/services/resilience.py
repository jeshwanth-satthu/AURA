"""Self-healing resilience: failure taxonomy, bounded backoff+jitter, and circuit breakers."""

import asyncio
import random
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, Literal, Optional, TypeVar

FailureCategory = Literal[
    "transient",
    "permanent",
    "quota",
    "configuration",
    "permission",
    "validation",
    "external",
]

T = TypeVar("T")


def classify_failure(exc: Exception, service_name: str = "system") -> FailureCategory:
    """Classify an exception into an actionable failure category."""
    msg = str(exc).lower()
    if "limit: 0" in msg or ("resource_exhausted" in msg and "quota" in msg):
        return "quota"
    if any(m in msg for m in ("api_key", "not configured", "unconfigured", "missing key")):
        return "configuration"
    if any(m in msg for m in ("401", "403", "permission", "unauthorized", "forbidden")):
        return "permission"
    if any(m in msg for m in ("422", "validation", "invalid", "schema")):
        return "validation"
    if any(
        m in msg
        for m in ("429", "500", "502", "503", "504", "timeout", "timed out", "temporarily", "connection")
    ):
        return "transient"
    if service_name not in {"system", "planner", "reviewer"}:
        return "external"
    return "permanent"


@dataclass
class CircuitState:
    """Tracks failure streaks and open/half-open/closed circuit breaker state."""

    service_name: str
    failure_threshold: int = 3
    cooldown_seconds: float = 60.0
    consecutive_failures: int = 0
    state: Literal["closed", "open", "half_open"] = "closed"
    opened_at: Optional[float] = None
    last_error: Optional[str] = None
    last_category: Optional[FailureCategory] = None

    def can_execute(self) -> bool:
        if self.state == "closed":
            return True
        if self.state == "open" and self.opened_at is not None:
            if (time.monotonic() - self.opened_at) >= self.cooldown_seconds:
                self.state = "half_open"
                return True
            return False
        return True

    def record_success(self) -> None:
        self.consecutive_failures = 0
        self.state = "closed"
        self.opened_at = None
        self.last_error = None
        self.last_category = None

    def record_failure(self, exc: Exception) -> FailureCategory:
        category = classify_failure(exc, self.service_name)
        self.last_error = str(exc)[:300]
        self.last_category = category
        self.consecutive_failures += 1
        if category == "quota" or self.consecutive_failures >= self.failure_threshold:
            self.state = "open"
            self.opened_at = time.monotonic()
        return category

    def to_dict(self) -> Dict[str, Any]:
        return {
            "service_name": self.service_name,
            "state": self.state,
            "consecutive_failures": self.consecutive_failures,
            "failure_threshold": self.failure_threshold,
            "cooldown_seconds": self.cooldown_seconds,
            "last_error": self.last_error,
            "last_category": self.last_category,
        }


class CircuitBreakerRegistry:
    """Registry of per-integration circuit breakers."""

    def __init__(self) -> None:
        self._circuits: Dict[str, CircuitState] = {}

    def get(
        self,
        service_name: str,
        failure_threshold: int = 3,
        cooldown_seconds: float = 60.0,
    ) -> CircuitState:
        if service_name not in self._circuits:
            self._circuits[service_name] = CircuitState(
                service_name=service_name,
                failure_threshold=failure_threshold,
                cooldown_seconds=cooldown_seconds,
            )
        return self._circuits[service_name]

    def reset(self, service_name: str) -> Dict[str, Any]:
        circuit = self.get(service_name)
        circuit.record_success()
        return circuit.to_dict()

    def snapshot(self) -> Dict[str, Dict[str, Any]]:
        return {name: state.to_dict() for name, state in self._circuits.items()}


circuit_registry = CircuitBreakerRegistry()


async def execute_with_resilience(
    service_name: str,
    coro_factory: Callable[[], Awaitable[T]],
    *,
    idempotent: bool = True,
    max_attempts: int = 3,
    base_delay_seconds: float = 0.25,
) -> T:
    """Execute an async call with circuit breaker protection and bounded jittered retries."""
    circuit = circuit_registry.get(service_name)
    if not circuit.can_execute():
        raise RuntimeError(
            f"Circuit breaker OPEN for '{service_name}'; skipping call until cooldown expires."
        )

    attempts = max_attempts if idempotent else 1
    last_exc: Optional[Exception] = None

    for attempt in range(1, attempts + 1):
        try:
            result = await coro_factory()
            circuit.record_success()
            return result
        except Exception as exc:
            last_exc = exc
            category = circuit.record_failure(exc)
            # Never retry quota exhaustion, permanent, config, permission, or non-idempotent actions
            if not idempotent or category != "transient" or attempt >= attempts:
                raise
            delay = base_delay_seconds * (2 ** (attempt - 1)) + random.uniform(0.0, 0.15)
            await asyncio.sleep(delay)

    assert last_exc is not None
    raise last_exc
