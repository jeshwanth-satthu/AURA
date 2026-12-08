"""Phase 4 tests: Business integration adapters, honest unconfigured checks, and webhook verification."""

import hashlib
import hmac

from fastapi.testclient import TestClient

from app.core.config import Settings, get_settings
from app.main import create_app


def test_unconfigured_integrations_never_claim_connected():
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(
        shopify_store_domain="",
        shopify_access_token="",
        stripe_api_key="",
    )
    client = TestClient(app)

    res = client.get("/api/integrations")
    assert res.status_code == 200
    items = {i["provider"]: i for i in res.json()["integrations"]}

    assert items["seeded_shipment"]["is_demo"] is True
    assert items["seeded_shipment"]["status"] == "demo_active"
    assert items["shopify"]["configured"] is False
    assert items["shopify"]["connected"] is False

    test_shopify = client.post("/api/integrations/shopify/test")
    assert test_shopify.status_code == 200
    assert test_shopify.json()["connected"] is False
    assert test_shopify.json()["status"] == "unconfigured"


def test_webhook_hmac_signature_verification():
    app = create_app()
    secret = "whsec_test_secret_123"
    app.dependency_overrides[get_settings] = lambda: Settings(
        shopify_store_domain="demo.myshopify.com",
        shopify_access_token="shpat_dummy",
        shopify_webhook_secret=secret,
    )
    client = TestClient(app)
    body = b'{"order_id":"1042","event":"orders/updated"}'
    valid_sig = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()

    # Invalid signature rejected
    bad = client.post(
        "/api/integrations/shopify/webhook",
        content=body,
        headers={"X-Aura-Signature": "sha256=deadbeef"},
    )
    assert bad.status_code == 401

    # Valid signature accepted
    good = client.post(
        "/api/integrations/shopify/webhook",
        content=body,
        headers={"X-Aura-Signature": f"sha256={valid_sig}"},
    )
    assert good.status_code == 200
    assert good.json()["accepted"] is True
