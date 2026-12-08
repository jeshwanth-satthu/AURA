"""Financial Operations Intelligence API endpoints (Module 8)."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import RequestContext, enforce_permission, get_request_context
from app.db.mongodb import mongodb_manager
from app.tools.financial_analytics import analyze_financial_operations
from app.tools.inventory import list_inventory_records

router = APIRouter(prefix="/api/finance", tags=["finance"])


class FinanceAnalyzeRequest(BaseModel):
    transactions: List[Dict[str, Any]] = Field(default_factory=list)
    catalog_items: Optional[List[Dict[str, Any]]] = Field(default=None)


@router.get("/summary")
async def get_financial_summary(
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Return financial summary from persisted financial_transactions (never fabricates missing data)."""
    enforce_permission(ctx, "finance:read")
    db = mongodb_manager.get_database()
    transactions: List[Dict[str, Any]] = []
    if db is not None:
        transactions = (
            await db["financial_transactions"]
            .find({"org_id": ctx.org_id}, {"_id": 0})
            .to_list(length=2000)
        )
    inv_res = await list_inventory_records(db)
    items = inv_res.get("items", [])
    report = analyze_financial_operations(transactions=transactions, catalog_items=items)
    return {"org_id": ctx.org_id, **report}


@router.post("/analyze")
async def analyze_financial_payload(
    payload: FinanceAnalyzeRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Analyze provided transaction records with strict separation of actuals vs AI estimates."""
    enforce_permission(ctx, "finance:read")
    report = analyze_financial_operations(
        transactions=payload.transactions,
        catalog_items=payload.catalog_items,
    )
    return {"org_id": ctx.org_id, **report}
