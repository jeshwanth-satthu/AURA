"""Idempotent seed script for AURA demo orders and inventory in MongoDB Atlas."""

import asyncio
import sys
from pathlib import Path

# Allow running directly via `python scripts/seed_demo_data.py` from backend/
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings
from app.db.mongodb import mongodb_manager

DEMO_ORDERS = [
    {
        "order_id": "ORD-1042",
        "demo_data": True,
        "data_label": "DEMO_SEED_DATA",
        "customer_name": "Jordan Rivera (Demo)",
        "customer_email": "jordan.rivera.demo@example.com",
        "sku": "SKU-SENSOR-PRO",
        "quantity": 1,
        "tracking_number": "TRK-1042",
        "status": "delayed",
        "created_at": "2026-12-05T06:00:00Z",
    },
    {
        "order_id": "ORD-1001",
        "demo_data": True,
        "data_label": "DEMO_SEED_DATA",
        "customer_name": "Alex Chen (Demo)",
        "customer_email": "alex.chen.demo@example.com",
        "sku": "SKU-HEADSET-01",
        "quantity": 1,
        "tracking_number": "TRK-1001",
        "status": "delayed",
        "created_at": "2026-12-05T07:00:00Z",
    },
    {
        "order_id": "ORD-1002",
        "demo_data": True,
        "data_label": "DEMO_SEED_DATA",
        "customer_name": "Priya Nair (Demo)",
        "customer_email": "priya.nair.demo@example.com",
        "sku": "SKU-DOCK-USB4",
        "quantity": 2,
        "tracking_number": "TRK-1002",
        "status": "in_transit",
        "created_at": "2026-12-06T09:00:00Z",
    },
]

DEMO_INVENTORY = [
    {
        "sku": "SKU-SENSOR-PRO",
        "demo_data": True,
        "data_label": "DEMO_SEED_DATA",
        "name": "AURA Industrial Sensor Pro (Demo)",
        "available_qty": 14,
        "reserved_qty": 2,
        "warehouse": "DFW-NORTH-1",
        "reorder_threshold": 5,
    },
    {
        "sku": "SKU-HEADSET-01",
        "demo_data": True,
        "data_label": "DEMO_SEED_DATA",
        "name": "AURA Operator Headset v2 (Demo)",
        "available_qty": 8,
        "reserved_qty": 1,
        "warehouse": "ORD-CENTRAL-2",
        "reorder_threshold": 3,
    },
    {
        "sku": "SKU-DOCK-USB4",
        "demo_data": True,
        "data_label": "DEMO_SEED_DATA",
        "name": "AURA USB4 Telemetry Dock (Demo)",
        "available_qty": 0,
        "reserved_qty": 0,
        "warehouse": "EWR-EAST-1",
        "reorder_threshold": 4,
    },
]


async def seed_demo_data() -> dict:
    """Upsert demo orders and inventory into MongoDB without duplicating records."""
    settings = get_settings()
    if not settings.is_mongodb_configured:
        raise RuntimeError("MONGODB_URI is not configured in backend/.env.")

    await mongodb_manager.connect(settings)
    try:
        db = mongodb_manager.get_database()
        if db is None:
            raise RuntimeError("MongoDB database handle is unavailable.")

        orders_upserted = 0
        orders_matched = 0
        for order in DEMO_ORDERS:
            res = await db["orders"].update_one(
                {"order_id": order["order_id"]},
                {"$set": order},
                upsert=True,
            )
            if res.upserted_id is not None:
                orders_upserted += 1
            else:
                orders_matched += 1

        inv_upserted = 0
        inv_matched = 0
        for item in DEMO_INVENTORY:
            res = await db["inventory"].update_one(
                {"sku": item["sku"]},
                {"$set": item},
                upsert=True,
            )
            if res.upserted_id is not None:
                inv_upserted += 1
            else:
                inv_matched += 1

        demo_orders_count = await db["orders"].count_documents({"demo_data": True})
        demo_inv_count = await db["inventory"].count_documents({"demo_data": True})

        return {
            "database": settings.mongodb_db_name,
            "orders_upserted": orders_upserted,
            "orders_matched": orders_matched,
            "inventory_upserted": inv_upserted,
            "inventory_matched": inv_matched,
            "total_demo_orders": demo_orders_count,
            "total_demo_inventory": demo_inv_count,
        }
    finally:
        await mongodb_manager.close()


if __name__ == "__main__":
    summary = asyncio.run(seed_demo_data())
    print(summary)
