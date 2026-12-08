"""Authentication endpoints for AURA 2.0 (PBKDF2-HMAC-SHA256 + signed JWT)."""

import re
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.core.config import Settings, get_settings
from app.core.security import (
    RequestContext,
    create_access_token,
    hash_password,
    require_authenticated,
    verify_password,
)
from app.db.governance_repository import governance_repository
from app.db.mongodb import mongodb_manager
from app.db.task_repository import utc_now_iso
from app.models.governance import (
    AuthTokenResponse,
    LoginRequest,
    PublicUserProfile,
    RegisterRequest,
    UserAccount,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])

_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


def _slugify_org(name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", name.strip().lower()).strip("-")
    return f"org_{cleaned[:24]}_{uuid4().hex[:6]}" if cleaned else f"org_{uuid4().hex[:8]}"


def _set_auth_cookie(response: Response, token: str, ttl: int, settings: Settings) -> None:
    response.set_cookie(
        key="aura_session",
        value=token,
        max_age=ttl,
        httponly=True,
        samesite="lax",
        secure=settings.app_env.lower() == "production",
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: RegisterRequest,
    response: Response,
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    """Create a new organization and owner user with hashed credentials."""
    email = payload.email.strip().lower()
    if not _EMAIL_RE.match(email):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please provide a valid work email address.",
        )

    db = mongodb_manager.get_database()
    existing = await governance_repository.get_user_by_email(email, db)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An operator account with this email already exists.",
        )

    org_id = _slugify_org(payload.organization_name)
    await governance_repository.get_or_create_organization(
        org_id=org_id, name=payload.organization_name.strip(), db=db
    )

    now = utc_now_iso()
    user = UserAccount(
        user_id=str(uuid4()),
        email=email,
        full_name=payload.full_name.strip(),
        org_id=org_id,
        role="owner",
        password_hash=hash_password(payload.password),
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    await governance_repository.create_user(user, db)
    profile = PublicUserProfile(
        user_id=user.user_id,
        email=user.email,
        full_name=user.full_name,
        org_id=user.org_id,
        role=user.role,
        is_active=True,
        is_demo=False,
    )
    token, ttl = create_access_token(profile, settings)
    _set_auth_cookie(response, token, ttl, settings)

    await governance_repository.append_audit_log(
        org_id=org_id,
        action="user_registered",
        resource_type="user",
        resource_id=user.user_id,
        actor_user_id=user.user_id,
        actor_email=user.email,
        actor_role=user.role,
        outcome="completed",
        db=db,
    )
    return AuthTokenResponse(
        access_token=token,
        expires_in_seconds=ttl,
        user=profile,
    )


@router.post("/login", response_model=AuthTokenResponse)
async def login_user(
    payload: LoginRequest,
    response: Response,
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    """Authenticate an operator using email and password."""
    email = payload.email.strip().lower()
    db = mongodb_manager.get_database()
    user = await governance_repository.get_user_by_email(email, db)
    if user is None or not verify_password(payload.password, user.password_hash):
        await governance_repository.append_audit_log(
            org_id=user.org_id if user else settings.default_org_id,
            action="user_login_failed",
            resource_type="auth",
            actor_email=email,
            outcome="denied",
            db=db,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Operator account is disabled.",
        )

    profile = PublicUserProfile(
        user_id=user.user_id,
        email=user.email,
        full_name=user.full_name,
        org_id=user.org_id,
        role=user.role,
        is_active=user.is_active,
        is_demo=False,
    )
    token, ttl = create_access_token(profile, settings)
    _set_auth_cookie(response, token, ttl, settings)

    await governance_repository.append_audit_log(
        org_id=user.org_id,
        action="user_login",
        resource_type="auth",
        actor_user_id=user.user_id,
        actor_email=user.email,
        actor_role=user.role,
        outcome="allowed",
        db=db,
    )
    return AuthTokenResponse(
        access_token=token,
        expires_in_seconds=ttl,
        user=profile,
    )


@router.post("/demo", response_model=AuthTokenResponse)
async def demo_login(
    response: Response,
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    """Issue a scoped Demo Operator session in the default organization when enabled."""
    if not settings.demo_access_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo access is disabled in this environment.",
        )

    db = mongodb_manager.get_database()
    org_id = settings.default_org_id
    await governance_repository.get_or_create_organization(
        org_id=org_id, name="AURA Demo Organization", db=db
    )
    profile = PublicUserProfile(
        user_id="demo-operator",
        email="demo.operator@aura.ops",
        full_name="Demo Operator",
        org_id=org_id,
        role="operator",
        is_active=True,
        is_demo=True,
    )
    token, ttl = create_access_token(profile, settings)
    _set_auth_cookie(response, token, ttl, settings)

    await governance_repository.append_audit_log(
        org_id=org_id,
        action="demo_session_started",
        resource_type="auth",
        actor_user_id=profile.user_id,
        actor_email=profile.email,
        actor_role=profile.role,
        outcome="allowed",
        db=db,
    )
    return AuthTokenResponse(
        access_token=token,
        expires_in_seconds=ttl,
        user=profile,
    )


@router.post("/logout")
async def logout_user(response: Response) -> dict:
    """Clear the session cookie."""
    response.delete_cookie("aura_session")
    return {"status": "logged_out"}


@router.get("/me", response_model=PublicUserProfile)
async def current_user(
    ctx: RequestContext = Depends(require_authenticated),
) -> PublicUserProfile:
    """Return the authenticated operator profile and role."""
    return PublicUserProfile(
        user_id=ctx.user_id or "unknown",
        email=ctx.email,
        full_name=ctx.full_name,
        org_id=ctx.org_id,
        role=ctx.role,
        is_active=True,
        is_demo=ctx.is_demo,
    )
