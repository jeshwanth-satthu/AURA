"""Health check endpoints for AURA backend and MongoDB Atlas."""

from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Response, status

from app.agents.graph import is_langgraph_ready
from app.core.config import Settings, get_settings
from app.db.mongodb import mongodb_manager

router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("")
async def get_health(settings: Settings = Depends(get_settings)) -> dict:
    """Return overall API, Gemini configuration, and LangGraph readiness status."""
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "integrations": {
            "gemini_configured": settings.is_gemini_configured,
            "gemini_model": settings.gemini_model,
            "mongodb_configured": settings.is_mongodb_configured,
            "brevo_configured": settings.is_brevo_configured,
            "langgraph_ready": is_langgraph_ready(),
        },
    }


@router.get("/database")
async def get_database_health(
    response: Response,
    settings: Settings = Depends(get_settings),
) -> dict:
    """Ping MongoDB Atlas and return connectivity status and latency."""
    result = await mongodb_manager.ping(settings)

    if not result.configured:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {
            "status": "unconfigured",
            "configured": False,
            "connected": False,
            "database": result.database_name,
            "latency_ms": None,
            "error": result.error,
        }

    if not result.connected:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return {
            "status": "error",
            "configured": True,
            "connected": False,
            "database": result.database_name,
            "latency_ms": result.latency_ms,
            "error": result.error,
        }

    return {
        "status": "ok",
        "configured": True,
        "connected": True,
        "database": result.database_name,
        "latency_ms": result.latency_ms,
        "error": None,
    }
