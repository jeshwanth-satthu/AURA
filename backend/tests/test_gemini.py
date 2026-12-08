"""Unit tests for GeminiService using mocks."""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from app.core.config import Settings
from app.services.gemini_service import (
    GeminiConfigurationError,
    GeminiExecutionError,
    GeminiService,
)


def test_gemini_ping_requires_api_key():
    service = GeminiService(Settings(gemini_api_key="", gemini_model="gemini-2.5-flash"))

    with pytest.raises(GeminiConfigurationError, match="GEMINI_API_KEY"):
        service.ping()


def test_gemini_ping_returns_expected_response():
    service = GeminiService(
        Settings(gemini_api_key="mocked-test-key", gemini_model="gemini-2.5-flash")
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.return_value = SimpleNamespace(
        text="AURA Gemini online"
    )

    with patch("app.services.gemini_service.genai.Client", return_value=mock_client) as client_cls:
        result = service.ping()

    assert result == "AURA Gemini online"
    client_cls.assert_called_once_with(api_key="mocked-test-key")
    mock_client.models.generate_content.assert_called_once()


def test_gemini_ping_wraps_sdk_errors():
    service = GeminiService(
        Settings(gemini_api_key="mocked-test-key", gemini_model="gemini-2.5-flash")
    )
    mock_client = MagicMock()
    mock_client.models.generate_content.side_effect = RuntimeError("network timeout")

    with patch("app.services.gemini_service.genai.Client", return_value=mock_client):
        with pytest.raises(GeminiExecutionError, match="Gemini API call failed"):
            service.ping()
