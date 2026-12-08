"""Real MongoDB order lookup tool with input validation."""

import re
from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

_IDENTIFIER_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class ToolValidationError(ValueError):
    """Raised when tool input fails validation."""


def validate_identifier(value: str, field_name: str) -> str:
    """Validate an order ID or SKU identifier."""
    if not isinstance(value, str):
        raise ToolValidationError(f"{field_name} must be a string.")
    cleaned = value.strip()
    if not _IDENTIFIER_PATTERN.match(cleaned):
        raise ToolValidationError(
            f"{field_name} must be 1-64 characters (alphanumeric, hyphen, or underscore)."
        )
    return cleaned


async def lookup_order(
    order_id: str, db: Optional[AsyncIOMotorDatabase]
) -> Dict[str, Any]:
    """Look up an order in MongoDB `orders` collection without fabricating data."""
    validated_id = validate_identifier(order_id, "order_id")

    if db is None:
        return {
            "found": False,
            "order_id": validated_id,
            "order": None,
            "source": "mongodb",
            "error": "MongoDB is not connected.",
        }

    doc = await db["orders"].find_one({"order_id": validated_id}, {"_id": 0})
    if doc is None:
        return {
            "found": False,
            "order_id": validated_id,
            "order": None,
            "source": "mongodb",
            "error": f"Order '{validated_id}' not found in MongoDB.",
        }

    return {
        "found": True,
        "order_id": validated_id,
        "order": doc,
        "source": "mongodb",
        "error": None,
    }
