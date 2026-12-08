"""FastAPI application entrypoint for AURA."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.agents import router as agents_router
from app.api.routes.auth import router as auth_router
from app.api.routes.cx import router as cx_router
from app.api.routes.finance import router as finance_router
from app.api.routes.health import router as health_router
from app.api.routes.integrations import router as integrations_router
from app.api.routes.memory import router as memory_router
from app.api.routes.observability import router as observability_router
from app.api.routes.predictive_inventory import router as predictive_inventory_router
from app.api.routes.security import router as security_router
from app.api.routes.tasks import router as tasks_router
from app.api.routes.workflows import router as workflows_router
from app.core.config import get_settings
from app.db.indexes import ensure_mongodb_indexes
from app.db.mongodb import mongodb_manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage startup and shutdown resources."""
    settings = get_settings()
    await mongodb_manager.connect(settings)
    await ensure_mongodb_indexes(mongodb_manager.get_database())
    try:
        yield
    finally:
        await mongodb_manager.close()


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(security_router)
    app.include_router(memory_router)
    app.include_router(integrations_router)
    app.include_router(predictive_inventory_router)
    app.include_router(cx_router)
    app.include_router(finance_router)
    app.include_router(observability_router)
    app.include_router(workflows_router)
    app.include_router(agents_router)
    app.include_router(tasks_router)
    return app


app = create_app()
