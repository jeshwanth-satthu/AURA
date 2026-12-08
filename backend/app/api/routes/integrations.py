"""Business integration registry, health checks, and webhook verification routes (Module 5)."""

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status

from app.core.config import Settings, get_settings
from app.core.security import RequestContext, enforce_permission, get_request_context
from app.integrations.registry import ADAPTERS

router = APIRouter(prefix="/api/integrations", tags=["integrations"])


@router.get("")
async def list_integrations(
    settings: Settings = Depends(get_settings),
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """List all integration adapters with honest configuration status and setup guides (never exposes secrets)."""
    enforce_permission(ctx, "tasks:read")
    statuses = []
    for adapter in ADAPTERS.values():
        configured = adapter.is_configured(settings)
        statuses.append(
            {
                "provider": adapter.provider,
                "display_name": adapter.display_name,
                "category": adapter.category,
                "configured": configured,
                "connected": True if adapter.is_demo else False,
                "is_demo": adapter.is_demo,
                "status": "demo_active" if adapter.is_demo else ("configured" if configured else "unconfigured"),
                "required_env_vars": adapter.required_env_vars,
                "capabilities": adapter.capabilities,
                "webhook_supported": adapter.webhook_supported,
                "setup_guide": adapter.setup_guide,
            }
        )
    return {"org_id": ctx.org_id, "integrations": statuses}


@router.post("/{provider}/test")
async def test_integration(
    provider: str,
    settings: Settings = Depends(get_settings),
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Run an honest connection health check for the specified integration adapter."""
    enforce_permission(ctx, "tasks:read")
    adapter = ADAPTERS.get(provider)
    if adapter is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown integration provider '{provider}'.",
        )
    result = await adapter.test_connection(settings)
    return result.to_dict()


@router.post("/{provider}/webhook")
async def receive_webhook(
    provider: str,
    request: Request,
    x_aura_signature: str | None = Header(default=None),
    x_shopify_hmac_sha256: str | None = Header(default=None),
    stripe_signature: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Verify webhook signature before accepting external provider events."""
    adapter = ADAPTERS.get(provider)
    if adapter is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Unknown integration provider '{provider}'.",
        )
    if not adapter.webhook_supported:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Provider '{provider}' does not support webhooks.",
        )

    raw_body = await request.body()
    sig = x_aura_signature or x_shopify_hmac_sha256 or stripe_signature
    if not adapter.verify_webhook_signature(raw_body, sig, settings):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing webhook signature.",
        )
    return {"accepted": True, "provider": provider, "bytes": len(raw_body)}
