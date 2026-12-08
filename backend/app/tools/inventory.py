"""Real MongoDB inventory lookup tool with input validation."""

from typing import Any, Dict, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.tools.orders import validate_identifier


async def lookup_inventory(
    sku: str, db: Optional[AsyncIOMotorDatabase]
) -> Dict[str, Any]:
    """Query MongoDB `inventory` collection for stock availability."""
    validated_sku = validate_identifier(sku, "sku")

    if db is None:
        return {
            "found": False,
            "sku": validated_sku,
            "in_stock": False,
            "available_qty": 0,
            "item": None,
            "source": "mongodb",
            "error": "MongoDB is not connected.",
        }

    doc = await db["inventory"].find_one({"sku": validated_sku}, {"_id": 0})
    if doc is None:
        return {
            "found": False,
            "sku": validated_sku,
            "in_stock": False,
            "available_qty": 0,
            "item": None,
            "source": "mongodb",
            "error": f"SKU '{validated_sku}' not found in MongoDB inventory.",
        }

    available_qty = int(doc.get("available_qty", 0))
    return {
        "found": True,
        "sku": validated_sku,
        "in_stock": available_qty > 0,
        "available_qty": available_qty,
        "item": doc,
        "source": "mongodb",
        "error": None,
    }


async def list_inventory_records(
    db: Optional[AsyncIOMotorDatabase], limit: int = 200
) -> Dict[str, Any]:
    """Query all inventory records from MongoDB `inventory` collection without fabricating data."""
    if db is None:
        return {
            "found": False,
            "items": [],
            "count": 0,
            "source": "mongodb",
            "error": "MongoDB is not connected.",
        }

    cursor = db["inventory"].find({}, {"_id": 0}).limit(limit)
    items = await cursor.to_list(length=limit)
    return {
        "found": len(items) > 0,
        "items": items,
        "count": len(items),
        "source": "mongodb",
        "error": None if items else "No inventory records found in MongoDB.",
    }
