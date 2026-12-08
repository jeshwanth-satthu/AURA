"""Security primitives: password hashing, HS256 JWT tokens, RBAC, and tenant context."""

import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Dict, Optional, Set

from fastapi import Depends, HTTPException, Request, status

from app.core.config import Settings, get_settings
from app.models.governance import PublicUserProfile, UserRole

ROLE_PERMISSIONS: Dict[UserRole, Set[str]] = {
    "owner": {
        "tasks:read",
        "tasks:create",
        "tasks:cancel",
        "tasks:approve",
        "tasks:reject",
        "tasks:edit_recipient",
        "memory:read",
        "memory:write",
        "memory:delete",
        "security:read",
        "security:manage",
        "kill_switch:toggle",
        "workflows:manage",
        "integrations:manage",
        "finance:read",
    },
    "admin": {
        "tasks:read",
        "tasks:create",
        "tasks:cancel",
        "tasks:approve",
        "tasks:reject",
        "tasks:edit_recipient",
        "memory:read",
        "memory:write",
        "memory:delete",
        "security:read",
        "security:manage",
        "kill_switch:toggle",
        "workflows:manage",
        "integrations:manage",
        "finance:read",
    },
    "ops_manager": {
        "tasks:read",
        "tasks:create",
        "tasks:cancel",
        "tasks:approve",
        "tasks:reject",
        "tasks:edit_recipient",
        "memory:read",
        "memory:write",
        "security:read",
        "kill_switch:toggle",
        "workflows:manage",
        "finance:read",
    },
    "operator": {
        "tasks:read",
        "tasks:create",
        "tasks:cancel",
        "tasks:approve",
        "tasks:reject",
        "tasks:edit_recipient",
        "memory:read",
        "memory:write",
        "finance:read",
    },
    "viewer": {
        "tasks:read",
        "memory:read",
        "finance:read",
    },
}


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"pbkdf2_sha256$120000${base64.urlsafe_b64encode(salt).decode()}${base64.urlsafe_b64encode(derived).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored PBKDF2-HMAC-SHA256 hash."""
    try:
        scheme, iter_str, salt_b64, digest_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.urlsafe_b64decode(salt_b64.encode())
        expected = base64.urlsafe_b64decode(digest_b64.encode())
        candidate = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, iterations
        )
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def create_access_token(
    user: PublicUserProfile,
    settings: Settings,
) -> tuple[str, int]:
    """Create a signed HS256 JWT token with explicit expiry."""
    now = int(time.time())
    ttl = settings.access_token_expire_minutes * 60
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user.user_id,
        "email": user.email,
        "name": user.full_name,
        "org_id": user.org_id,
        "role": user.role,
        "is_demo": user.is_demo,
        "iat": now,
        "exp": now + ttl,
    }
    signing_input = (
        f"{_b64url_encode(json.dumps(header, separators=(',', ':')).encode())}."
        f"{_b64url_encode(json.dumps(payload, separators=(',', ':')).encode())}"
    )
    signature = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{signing_input}.{_b64url_encode(signature)}", ttl


def decode_access_token(token: str, settings: Settings) -> Dict[str, object]:
    """Verify and decode an HS256 JWT token; raises HTTPException(401) if invalid/expired."""
    parts = token.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token format.",
        )
    signing_input = f"{parts[0]}.{parts[1]}"
    expected_sig = hmac.new(
        settings.jwt_secret_key.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()
    try:
        actual_sig = _b64url_decode(parts[2])
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token signature.",
        ) from exc

    if not hmac.compare_digest(actual_sig, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token signature.",
        )

    try:
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed token payload.",
        ) from exc

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or int(time.time()) >= int(exp):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired.",
        )
    return payload


@dataclass
class RequestContext:
    """Resolved security & tenant context for an incoming API request."""

    user_id: Optional[str]
    email: str
    full_name: str
    org_id: str
    role: UserRole
    is_authenticated: bool
    is_demo: bool
    correlation_id: str

    def has_permission(self, permission: str) -> bool:
        return permission in ROLE_PERMISSIONS.get(self.role, set())


def _extract_bearer_token(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        return token or None
    cookie_token = request.cookies.get("aura_session")
    return cookie_token.strip() if cookie_token else None


def get_request_context(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> RequestContext:
    """Resolve authenticated tenant context when Bearer/cookie token is present, or legacy single-org context."""
    correlation_id = (
        request.headers.get("X-Correlation-ID", "").strip()
        or secrets.token_hex(8)
    )
    token = _extract_bearer_token(request)
    if token:
        payload = decode_access_token(token, settings)
        role_raw = str(payload.get("role") or "viewer")
        role: UserRole = (
            role_raw
            if role_raw in ROLE_PERMISSIONS
            else "viewer"  # type: ignore[assignment]
        )
        return RequestContext(
            user_id=str(payload.get("sub") or ""),
            email=str(payload.get("email") or ""),
            full_name=str(payload.get("name") or "Operator"),
            org_id=str(payload.get("org_id") or settings.default_org_id),
            role=role,
            is_authenticated=True,
            is_demo=bool(payload.get("is_demo", False)),
            correlation_id=correlation_id,
        )

    # Backward-compatible single-org context for unauthenticated legacy callers/tests
    return RequestContext(
        user_id=None,
        email="legacy-system@aura.local",
        full_name="Legacy System",
        org_id=settings.default_org_id,
        role="owner",
        is_authenticated=False,
        is_demo=False,
        correlation_id=correlation_id,
    )


def require_authenticated(
    ctx: RequestContext = Depends(get_request_context),
) -> RequestContext:
    """Require a verified Bearer token or session cookie."""
    if not ctx.is_authenticated:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return ctx


def enforce_permission(ctx: RequestContext, permission: str) -> None:
    """Raise 403 Forbidden if an authenticated context lacks the requested permission."""
    if ctx.is_authenticated and not ctx.has_permission(permission):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{ctx.role}' lacks required permission '{permission}'.",
        )
