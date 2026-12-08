"""MongoDB Atlas async connection manager."""

from dataclasses import dataclass
from time import perf_counter
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo.errors import PyMongoError

from app.core.config import Settings


@dataclass
class DatabaseHealth:
    """Result of a MongoDB connectivity check."""

    configured: bool
    connected: bool
    database_name: str
    latency_ms: Optional[float] = None
    error: Optional[str] = None


class MongoDBManager:
    """Manages the lifecycle of the Motor MongoDB client."""

    def __init__(self) -> None:
        self._client: Optional[AsyncIOMotorClient] = None
        self._database_name: str = "aura_ops"
        self._connected: bool = False

    async def connect(self, settings: Settings) -> None:
        """Initialize the Motor client if MONGODB_URI is configured."""
        self._database_name = settings.mongodb_db_name
        if not settings.is_mongodb_configured:
            self._client = None
            self._connected = False
            return

        self._client = AsyncIOMotorClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=2500,
            connectTimeoutMS=2500,
        )
        try:
            await self._client.admin.command("ping")
            self._connected = True
        except PyMongoError:
            self._connected = False

    async def close(self) -> None:
        """Close the Motor client if open."""
        if self._client is not None:
            self._client.close()
            self._client = None
        self._connected = False

    def get_database(self) -> Optional[AsyncIOMotorDatabase]:
        """Return the configured database handle, or None when not connected."""
        if self._client is None or not self._connected:
            return None
        return self._client[self._database_name]

    async def ping(self, settings: Settings) -> DatabaseHealth:
        """Ping MongoDB Atlas and measure round-trip latency."""
        if not settings.is_mongodb_configured:
            return DatabaseHealth(
                configured=False,
                connected=False,
                database_name=settings.mongodb_db_name,
                error="MONGODB_URI is not configured.",
            )

        if self._client is None:
            await self.connect(settings)

        assert self._client is not None
        start = perf_counter()
        try:
            await self._client.admin.command("ping")
            self._connected = True
            elapsed_ms = round((perf_counter() - start) * 1000, 2)
            return DatabaseHealth(
                configured=True,
                connected=True,
                database_name=self._database_name,
                latency_ms=elapsed_ms,
            )
        except PyMongoError as exc:
            self._connected = False
            elapsed_ms = round((perf_counter() - start) * 1000, 2)
            return DatabaseHealth(
                configured=True,
                connected=False,
                database_name=self._database_name,
                latency_ms=elapsed_ms,
                error=str(exc),
            )


mongodb_manager = MongoDBManager()
