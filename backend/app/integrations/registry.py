"""Modular business integration adapter registry, health checks, and webhook signature verification."""

import base64
import hashlib
import hmac
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import Settings
from app.services.resilience import circuit_registry


@dataclass
class IntegrationHealthResult:
    provider: str
    display_name: str
    category: str
    configured: bool
    connected: bool
    is_demo: bool
    status: str
    required_env_vars: List[str]
    setup_guide: str
    capabilities: List[str] = field(default_factory=list)
    webhook_supported: bool = False
    error: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "provider": self.provider,
            "display_name": self.display_name,
            "category": self.category,
            "configured": self.configured,
            "connected": self.connected,
            "is_demo": self.is_demo,
            "status": self.status,
            "required_env_vars": self.required_env_vars,
            "setup_guide": self.setup_guide,
            "capabilities": self.capabilities,
            "webhook_supported": self.webhook_supported,
            "circuit_state": circuit_registry.get(self.provider).state,
            "error": self.error,
        }


class BaseIntegrationAdapter:
    provider: str = ""
    display_name: str = ""
    category: str = ""
    is_demo: bool = False
    required_env_vars: List[str] = []
    capabilities: List[str] = []
    webhook_supported: bool = False
    setup_guide: str = ""

    def is_configured(self, settings: Settings) -> bool:
        return False

    def webhook_secret(self, settings: Settings) -> str:
        return ""

    async def test_connection(self, settings: Settings) -> IntegrationHealthResult:
        if not self.is_configured(settings):
            return IntegrationHealthResult(
                provider=self.provider,
                display_name=self.display_name,
                category=self.category,
                configured=False,
                connected=False,
                is_demo=self.is_demo,
                status="unconfigured",
                required_env_vars=self.required_env_vars,
                setup_guide=self.setup_guide,
                capabilities=self.capabilities,
                webhook_supported=self.webhook_supported,
                error=f"Missing required backend environment variables: {', '.join(self.required_env_vars)}.",
            )
        return await self._live_health_check(settings)

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        raise NotImplementedError

    def verify_webhook_signature(
        self, raw_body: bytes, signature: Optional[str], settings: Settings
    ) -> bool:
        secret = self.webhook_secret(settings)
        if not secret or not signature:
            return False
        digest_hex = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        digest_b64 = base64.b64encode(
            hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).digest()
        ).decode("ascii")
        cleaned = signature.strip()
        if cleaned.startswith("sha256="):
            cleaned = cleaned[7:]
        return hmac.compare_digest(cleaned, digest_hex) or hmac.compare_digest(cleaned, digest_b64)


class SeededShipmentDemoAdapter(BaseIntegrationAdapter):
    provider = "seeded_shipment"
    display_name = "Seeded Shipment Adapter (Demo)"
    category = "logistics_demo"
    is_demo = True
    required_env_vars = []
    capabilities = ["order_tracking_demo"]
    webhook_supported = False
    setup_guide = "Built-in deterministic demonstration tracking dataset (no external credentials)."

    def is_configured(self, settings: Settings) -> bool:
        return True

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=True,
            is_demo=True,
            status="demo_active",
            required_env_vars=[],
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=False,
        )


class ShopifyAdapter(BaseIntegrationAdapter):
    provider = "shopify"
    display_name = "Shopify Admin API"
    category = "ecommerce"
    required_env_vars = ["SHOPIFY_STORE_DOMAIN", "SHOPIFY_ACCESS_TOKEN"]
    capabilities = ["orders_read", "products_read", "inventory_read", "webhooks"]
    webhook_supported = True
    setup_guide = "Create a Shopify Custom App with read_orders & read_inventory scopes and set SHOPIFY_STORE_DOMAIN, SHOPIFY_ACCESS_TOKEN, SHOPIFY_WEBHOOK_SECRET in backend/.env."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.shopify_store_domain.strip() and settings.shopify_access_token.strip())

    def webhook_secret(self, settings: Settings) -> str:
        return settings.shopify_webhook_secret.strip()

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        url = f"https://{settings.shopify_store_domain.strip()}/admin/api/2024-10/shop.json"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    url, headers={"X-Shopify-Access-Token": settings.shopify_access_token.strip()}
                )
            ok = resp.status_code == 200
            return IntegrationHealthResult(
                provider=self.provider,
                display_name=self.display_name,
                category=self.category,
                configured=True,
                connected=ok,
                is_demo=False,
                status="connected" if ok else "error",
                required_env_vars=self.required_env_vars,
                setup_guide=self.setup_guide,
                capabilities=self.capabilities,
                webhook_supported=True,
                error=None if ok else f"HTTP {resp.status_code}",
            )
        except Exception as exc:
            return IntegrationHealthResult(
                provider=self.provider,
                display_name=self.display_name,
                category=self.category,
                configured=True,
                connected=False,
                is_demo=False,
                status="error",
                required_env_vars=self.required_env_vars,
                setup_guide=self.setup_guide,
                capabilities=self.capabilities,
                webhook_supported=True,
                error=str(exc),
            )


class WooCommerceAdapter(BaseIntegrationAdapter):
    provider = "woocommerce"
    display_name = "WooCommerce REST API"
    category = "ecommerce"
    required_env_vars = ["WOOCOMMERCE_URL", "WOOCOMMERCE_CONSUMER_KEY", "WOOCOMMERCE_CONSUMER_SECRET"]
    capabilities = ["orders_read", "products_read", "webhooks"]
    webhook_supported = True
    setup_guide = "Generate WooCommerce REST API keys (Read/Write) and configure WOOCOMMERCE_URL, WOOCOMMERCE_CONSUMER_KEY, WOOCOMMERCE_CONSUMER_SECRET."

    def is_configured(self, settings: Settings) -> bool:
        return bool(
            settings.woocommerce_url.strip()
            and settings.woocommerce_consumer_key.strip()
            and settings.woocommerce_consumer_secret.strip()
        )

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=False,
            is_demo=False,
            status="configured_pending_probe",
            required_env_vars=self.required_env_vars,
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=True,
            error="Run live HTTP probe with valid store credentials.",
        )


class ShiprocketAdapter(BaseIntegrationAdapter):
    provider = "shiprocket"
    display_name = "Shiprocket Tracking API"
    category = "logistics"
    required_env_vars = ["SHIPROCKET_EMAIL", "SHIPROCKET_PASSWORD"]
    capabilities = ["shipment_tracking", "awb_lookup"]
    webhook_supported = True
    setup_guide = "Create a Shiprocket API User and set SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD in backend/.env."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.shiprocket_email.strip() and settings.shiprocket_password.strip())

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=False,
            is_demo=False,
            status="configured_pending_probe",
            required_env_vars=self.required_env_vars,
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=True,
        )


class StripeAdapter(BaseIntegrationAdapter):
    provider = "stripe"
    display_name = "Stripe Payments"
    category = "payments"
    required_env_vars = ["STRIPE_API_KEY"]
    capabilities = ["payments_read", "refund_audit", "webhooks"]
    webhook_supported = True
    setup_guide = "Set restricted STRIPE_API_KEY and STRIPE_WEBHOOK_SECRET in backend/.env."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.stripe_api_key.strip())

    def webhook_secret(self, settings: Settings) -> str:
        return settings.stripe_webhook_secret.strip()

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(
                    "https://api.stripe.com/v1/balance",
                    auth=(settings.stripe_api_key.strip(), ""),
                )
            ok = resp.status_code == 200
            return IntegrationHealthResult(
                provider=self.provider,
                display_name=self.display_name,
                category=self.category,
                configured=True,
                connected=ok,
                is_demo=False,
                status="connected" if ok else "error",
                required_env_vars=self.required_env_vars,
                setup_guide=self.setup_guide,
                capabilities=self.capabilities,
                webhook_supported=True,
                error=None if ok else f"HTTP {resp.status_code}",
            )
        except Exception as exc:
            return IntegrationHealthResult(
                provider=self.provider,
                display_name=self.display_name,
                category=self.category,
                configured=True,
                connected=False,
                is_demo=False,
                status="error",
                required_env_vars=self.required_env_vars,
                setup_guide=self.setup_guide,
                capabilities=self.capabilities,
                webhook_supported=True,
                error=str(exc),
            )


class RazorpayAdapter(BaseIntegrationAdapter):
    provider = "razorpay"
    display_name = "Razorpay Payments"
    category = "payments"
    required_env_vars = ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"]
    capabilities = ["payments_read", "refund_audit", "webhooks"]
    webhook_supported = True
    setup_guide = "Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend/.env."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.razorpay_key_id.strip() and settings.razorpay_key_secret.strip())

    def webhook_secret(self, settings: Settings) -> str:
        return settings.razorpay_key_secret.strip()

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=False,
            is_demo=False,
            status="configured_pending_probe",
            required_env_vars=self.required_env_vars,
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=True,
        )


class WhatsAppAdapter(BaseIntegrationAdapter):
    provider = "whatsapp"
    display_name = "WhatsApp Business API"
    category = "messaging"
    required_env_vars = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"]
    capabilities = ["customer_notifications"]
    webhook_supported = True
    setup_guide = "Configure Meta WhatsApp Cloud API permanent token and phone number ID."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.whatsapp_token.strip() and settings.whatsapp_phone_number_id.strip())

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=False,
            is_demo=False,
            status="configured_pending_probe",
            required_env_vars=self.required_env_vars,
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=True,
        )


class SlackAdapter(BaseIntegrationAdapter):
    provider = "slack"
    display_name = "Slack Operations Alerts"
    category = "notifications"
    required_env_vars = ["SLACK_BOT_TOKEN"]
    capabilities = ["internal_alerts", "approval_notifications"]
    webhook_supported = True
    setup_guide = "Install Slack Bot app and set SLACK_BOT_TOKEN and SLACK_SIGNING_SECRET."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.slack_bot_token.strip())

    def webhook_secret(self, settings: Settings) -> str:
        return settings.slack_signing_secret.strip()

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=False,
            is_demo=False,
            status="configured_pending_probe",
            required_env_vars=self.required_env_vars,
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=True,
        )


class AmazonSellerAdapter(BaseIntegrationAdapter):
    provider = "amazon_seller"
    display_name = "Amazon Seller Central SP-API"
    category = "ecommerce"
    required_env_vars = ["AMAZON_SELLER_REFRESH_TOKEN"]
    capabilities = ["orders_read", "inventory_read"]
    webhook_supported = False
    setup_guide = "Register SP-API developer credentials and set AMAZON_SELLER_REFRESH_TOKEN."

    def is_configured(self, settings: Settings) -> bool:
        return bool(settings.amazon_seller_refresh_token.strip())

    async def _live_health_check(self, settings: Settings) -> IntegrationHealthResult:
        return IntegrationHealthResult(
            provider=self.provider,
            display_name=self.display_name,
            category=self.category,
            configured=True,
            connected=False,
            is_demo=False,
            status="configured_pending_probe",
            required_env_vars=self.required_env_vars,
            setup_guide=self.setup_guide,
            capabilities=self.capabilities,
            webhook_supported=False,
        )


ADAPTERS: Dict[str, BaseIntegrationAdapter] = {
    a.provider: a
    for a in (
        SeededShipmentDemoAdapter(),
        ShopifyAdapter(),
        WooCommerceAdapter(),
        AmazonSellerAdapter(),
        ShiprocketAdapter(),
        StripeAdapter(),
        RazorpayAdapter(),
        WhatsAppAdapter(),
        SlackAdapter(),
    )
}
