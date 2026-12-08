"""FastAPI application entrypoint for AURA."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.agents import router as agents_router
from app.api.routes.health import router as health_router
from app.api.routes.tasks import router as tasks_router
from app.core.config import get_settings
from app.db.mongodb import mongodb_manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage startup and shutdown resources."""
    settings = get_settings()
    await mongodb_manager.connect(settings)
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
    app.include_router(agents_router)
    app.include_router(tasks_router)
    return app


app = create_app()
