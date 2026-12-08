"""Enterprise custom workflows, reusable task templates, and org settings (Module 10)."""

from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.core.security import RequestContext, enforce_permission, get_request_context
from app.db.mongodb import mongodb_manager
from app.db.task_repository import utc_now_iso

router = APIRouter(prefix="/api/workflows", tags=["workflows"])

_DEFAULT_TEMPLATES = [
    {
        "template_id": "tpl-delayed-order",
        "org_id": "default_org",
        "name": "Delayed Order Resolution",
        "description": "Investigate order & shipment delay, check replacement stock, and draft gated apology email.",
        "goal_template": "Investigate delayed order #{order_id}, verify replacement SKU stock, and prepare customer response.",
        "enabled_agents": ["planner", "investigation", "inventory", "resolution", "reviewer"],
        "requires_human_approval": True,
        "is_builtin": True,
    },
    {
        "template_id": "tpl-readonly-inventory",
        "org_id": "default_org",
        "name": "Read-Only Inventory Audit",
        "description": "Compare stock across warehouses and calculate reorder targets with no mutations or POs.",
        "goal_template": "Identify products below reorder threshold or with zero available stock and recommend reorder quantities. Do not modify inventory or place purchase orders.",
        "enabled_agents": ["planner", "inventory_analysis", "resolution", "reviewer"],
        "requires_human_approval": False,
        "is_builtin": True,
    },
]

_MEM_TEMPLATES: Dict[str, List[Dict[str, Any]]] = {}
_MEM_ORG_SETTINGS: Dict[str, Dict[str, Any]] = {}


class CreateWorkflowTemplateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    goal_template: str = Field(..., min_length=5, max_length=2000)
    enabled_agents: List[str] = Field(
        default_factory=lambda: ["planner", "investigation", "inventory", "resolution", "reviewer"]
    )
    requires_human_approval: bool = True
    custom_rules: List[str] = Field(default_factory=list)


class OrgWorkflowSettingsUpdate(BaseModel):
    enabled_agents: Optional[Dict[str, bool]] = None
    default_language: Optional[str] = None
    require_approval_for_external: Optional[bool] = None
    custom_operational_rules: Optional[List[str]] = None


@router.get("/templates")
async def list_workflow_templates(
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """List built-in and organization-custom workflow templates."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    custom: List[Dict[str, Any]] = []
    if db is not None:
        custom = (
            await db["workflow_templates"]
            .find({"org_id": ctx.org_id}, {"_id": 0})
            .to_list(length=100)
        )
    else:
        custom = list(_MEM_TEMPLATES.get(ctx.org_id, []))

    return {
        "org_id": ctx.org_id,
        "templates": [*_DEFAULT_TEMPLATES, *custom],
    }


@router.post("/templates", status_code=status.HTTP_201_CREATED)
async def create_workflow_template(
    payload: CreateWorkflowTemplateRequest,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Create a custom reusable workflow template for the caller's organization."""
    enforce_permission(ctx, "workflows:manage")
    db = mongodb_manager.get_database()
    doc = {
        "template_id": f"tpl-{uuid4().hex[:8]}",
        "org_id": ctx.org_id,
        "created_by": ctx.user_id,
        "name": payload.name.strip(),
        "description": payload.description.strip(),
        "goal_template": payload.goal_template.strip(),
        "enabled_agents": payload.enabled_agents,
        "requires_human_approval": payload.requires_human_approval,
        "custom_rules": payload.custom_rules,
        "is_builtin": False,
        "created_at": utc_now_iso(),
    }
    if db is not None:
        await db["workflow_templates"].insert_one(dict(doc))
    else:
        _MEM_TEMPLATES.setdefault(ctx.org_id, []).append(doc)
    return doc


@router.delete("/templates/{template_id}")
async def delete_workflow_template(
    template_id: str,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Delete an organization custom workflow template."""
    enforce_permission(ctx, "workflows:manage")
    db = mongodb_manager.get_database()
    if db is not None:
        res = await db["workflow_templates"].delete_one(
            {"template_id": template_id, "org_id": ctx.org_id}
        )
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Template not found.")
        return {"deleted": True, "template_id": template_id}

    existing = _MEM_TEMPLATES.get(ctx.org_id, [])
    filtered = [t for t in existing if t["template_id"] != template_id]
    if len(filtered) == len(existing):
        raise HTTPException(status_code=404, detail="Template not found.")
    _MEM_TEMPLATES[ctx.org_id] = filtered
    return {"deleted": True, "template_id": template_id}


@router.get("/settings")
async def get_org_workflow_settings(
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Retrieve organization workflow and agent enablement settings."""
    enforce_permission(ctx, "tasks:read")
    db = mongodb_manager.get_database()
    default_cfg = {
        "org_id": ctx.org_id,
        "enabled_agents": {
            "planner": True,
            "investigation": True,
            "inventory": True,
            "inventory_analysis": True,
            "resolution": True,
            "reviewer": True,
        },
        "default_language": "en",
        "require_approval_for_external": True,
        "custom_operational_rules": [
            "Never execute purchase orders or inventory mutations without explicit human approval."
        ],
    }
    if db is not None:
        doc = await db["org_workflow_settings"].find_one({"org_id": ctx.org_id}, {"_id": 0})
        return doc or default_cfg
    return _MEM_ORG_SETTINGS.get(ctx.org_id, default_cfg)


@router.put("/settings")
async def update_org_workflow_settings(
    payload: OrgWorkflowSettingsUpdate,
    ctx: RequestContext = Depends(get_request_context),
) -> dict:
    """Update organization workflow settings and agent enable/disable switches."""
    enforce_permission(ctx, "workflows:manage")
    current = await get_org_workflow_settings(ctx)
    updates = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    merged = {**current, **updates, "org_id": ctx.org_id, "updated_at": utc_now_iso()}
    db = mongodb_manager.get_database()
    if db is not None:
        await db["org_workflow_settings"].update_one(
            {"org_id": ctx.org_id}, {"$set": merged}, upsert=True
        )
    else:
        _MEM_ORG_SETTINGS[ctx.org_id] = merged
    return merged
