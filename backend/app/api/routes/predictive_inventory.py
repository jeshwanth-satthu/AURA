"""Predictive Inventory Intelligence API routes (Module 4)."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import RequestContext, enforce_permission, get_request_context
from app.db.mongodb import mongodb_manager
from app.tools.inventory import list_inventory_records
from app.tools.predictive_inventory import build_predictive_inventory_report

router = APIRouter(prefix="/api/inventory", tags=["predictive-inventory"])


class PredictiveAnalyzeRequest(BaseModel):
    sales_history: Optional[List[Dict[str, Any]]] = Field(default=None)
    supplier_records: Optional[List[Dict[str, Any]]] = Field(default=None)


@router.get("/predictive")
async def get_predictive_inventory(
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Compute predictive inventory report from persisted inventory and sales_history."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    inv_res = await list_inventory_records(db)
    items = inv_res.get("items", [])

    sales_history: List[Dict[str, Any]] = []
    supplier_records: List[Dict[str, Any]] = []
    if db is not None:
        sales_history = await db["sales_history"].find({}, {"_id": 0}).to_list(length=5000)
        supplier_records = await db["suppliers"].find({}, {"_id": 0}).to_list(length=500)

    report = build_predictive_inventory_report(
        inventory_items=items,
        sales_history=sales_history,
        supplier_records=supplier_records,
    )
    return {"org_id": ctx.org_id, **report}


@router.post("/predictive/analyze")
async def analyze_predictive_inventory(
    payload: PredictiveAnalyzeRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Analyze inventory with explicitly provided historical sales and supplier records."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    inv_res = await list_inventory_records(db)
    items = inv_res.get("items", [])
    report = build_predictive_inventory_report(
        inventory_items=items,
        sales_history=payload.sales_history,
        supplier_records=payload.supplier_records,
    )
    return {"org_id": ctx.org_id, **report}
