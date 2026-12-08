"""Core configuration for AURA backend."""

from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=str(_BACKEND_ENV_FILE),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = Field(default="AURA Operations Platform")
    app_env: str = Field(default="development")
    backend_host: str = Field(default="0.0.0.0")
    backend_port: int = Field(default=8000)
    cors_origins: str = Field(default="http://localhost:5173,http://127.0.0.1:5173")

    mongodb_uri: str = Field(default="")
    mongodb_db_name: str = Field(default="aura_ops")

    gemini_api_key: str = Field(default="")
    gemini_model: str = Field(default="gemini-2.5-flash")
    gemini_fallback_model: str = Field(default="")
    gemini_max_attempts: int = Field(default=3, ge=1, le=5)
    gemini_backoff_base_seconds: float = Field(default=1.0, ge=0.0, le=30.0)
    gemini_max_retry_delay_seconds: float = Field(default=65.0, ge=0.0, le=300.0)

    brevo_api_key: str = Field(default="")
    brevo_sender_email: str = Field(default="")
    brevo_sender_name: str = Field(default="AURA Operations")
    brevo_timeout_seconds: float = Field(default=10.0)

    # Security, Auth & Multi-Tenancy (AURA 2.0)
    jwt_secret_key: str = Field(default="dev-only-insecure-change-in-production")
    jwt_algorithm: str = Field(default="HS256")
    access_token_expire_minutes: int = Field(default=480, ge=5, le=10080)
    demo_access_enabled: bool = Field(default=True)
    default_org_id: str = Field(default="default_org")
    rate_limit_requests_per_minute: int = Field(default=120, ge=10, le=5000)

    # External Business Integrations (server-side only; optional)
    shopify_store_domain: str = Field(default="")
    shopify_access_token: str = Field(default="")
    shopify_webhook_secret: str = Field(default="")
    woocommerce_url: str = Field(default="")
    woocommerce_consumer_key: str = Field(default="")
    woocommerce_consumer_secret: str = Field(default="")
    shiprocket_email: str = Field(default="")
    shiprocket_password: str = Field(default="")
    stripe_api_key: str = Field(default="")
    stripe_webhook_secret: str = Field(default="")
    razorpay_key_id: str = Field(default="")
    razorpay_key_secret: str = Field(default="")
    whatsapp_token: str = Field(default="")
    whatsapp_phone_number_id: str = Field(default="")
    slack_bot_token: str = Field(default="")
    slack_signing_secret: str = Field(default="")
    amazon_seller_refresh_token: str = Field(default="")

    @property
    def cors_origin_list(self) -> List[str]:
        """Parse comma-separated CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_mongodb_configured(self) -> bool:
        """Return True if a non-placeholder MongoDB URI is provided."""
        uri = self.mongodb_uri.strip()
        return bool(uri) and "<username>" not in uri and "<cluster>" not in uri

    @property
    def is_gemini_configured(self) -> bool:
        """Return True if a non-placeholder Gemini API key is set."""
        key = self.gemini_api_key.strip()
        return bool(key) and key != "your_gemini_api_key_here"

    @property
    def is_gemini_fallback_configured(self) -> bool:
        """Return True if a distinct fallback Gemini model is configured."""
        fallback = self.gemini_fallback_model.strip()
        return bool(fallback) and fallback != self.gemini_model.strip()

    @property
    def is_brevo_configured(self) -> bool:
        """Return True if non-placeholder Brevo API key and sender email are set."""
        key = self.brevo_api_key.strip()
        sender = self.brevo_sender_email.strip()
        return (
            bool(key)
            and key != "your_brevo_api_key_here"
            and "@" in sender
            and sender != "ops@yourdomain.com"
        )


def get_settings() -> Settings:
    """Return current application settings without caching stale keys."""
    return Settings()
