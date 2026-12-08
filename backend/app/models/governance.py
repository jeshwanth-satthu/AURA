"""Pydantic models for AURA 2.0 authentication, RBAC, governance, and idempotency."""

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

UserRole = Literal["owner", "admin", "ops_manager", "operator", "viewer"]


class OrganizationDoc(BaseModel):
    org_id: str
    name: str
    created_at: str
    updated_at: str
    settings: Dict[str, Any] = Field(default_factory=dict)


class UserAccount(BaseModel):
    user_id: str
    email: str
    full_name: str
    org_id: str
    role: UserRole = "operator"
    password_hash: str
    is_active: bool = True
    created_at: str
    updated_at: str


class PublicUserProfile(BaseModel):
    user_id: str
    email: str
    full_name: str
    org_id: str
    role: UserRole
    is_active: bool = True
    is_demo: bool = False


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=180)
    organization_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=180)
    password: str = Field(..., min_length=1, max_length=128)


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    user: PublicUserProfile


class ApprovalPolicy(BaseModel):
    org_id: str
    require_separation_of_duties: bool = False
    multi_step_high_risk: bool = False
    approval_expiry_hours: int = Field(default=24, ge=1, le=720)
    auto_escalate_on_expiry: bool = True
    high_risk_financial_threshold: float = Field(default=500.0, ge=0.0)
    restricted_action_types: List[str] = Field(
        default_factory=lambda: [
            "send_customer_email",
            "dispatch_replacement",
            "issue_refund",
            "place_purchase_order",
            "modify_inventory",
        ]
    )
    agent_tool_permissions: Dict[str, List[str]] = Field(
        default_factory=lambda: {
            "planner": ["extract_restrictions", "memory_read"],
            "investigation": ["mongodb_orders", "shipment_adapter", "memory_read"],
            "inventory": ["mongodb_inventory", "memory_read"],
            "inventory_analysis": ["mongodb_inventory", "predictive_inventory", "memory_read"],
            "resolution": ["gemini_generate", "brevo_draft", "memory_read"],
            "reviewer": ["policy_check", "memory_write"],
        }
    )
    updated_at: str = ""
    updated_by: Optional[str] = None


class ApprovalPolicyUpdateRequest(BaseModel):
    require_separation_of_duties: Optional[bool] = None
    multi_step_high_risk: Optional[bool] = None
    approval_expiry_hours: Optional[int] = Field(default=None, ge=1, le=720)
    auto_escalate_on_expiry: Optional[bool] = None
    high_risk_financial_threshold: Optional[float] = Field(default=None, ge=0.0)
    agent_tool_permissions: Optional[Dict[str, List[str]]] = None


class KillSwitchState(BaseModel):
    org_id: str
    enabled: bool = False
    reason: Optional[str] = None
    updated_by: Optional[str] = None
    updated_at: str = ""


class KillSwitchUpdateRequest(BaseModel):
    enabled: bool
    reason: Optional[str] = Field(default=None, max_length=300)


class RoleUpdateRequest(BaseModel):
    role: UserRole


class AuditLogEntry(BaseModel):
    audit_id: str
    org_id: str
    actor_user_id: Optional[str] = None
    actor_email: Optional[str] = None
    actor_role: Optional[str] = None
    action: str
    resource_type: str
    resource_id: Optional[str] = None
    outcome: Literal["allowed", "denied", "completed", "failed"] = "completed"
    correlation_id: Optional[str] = None
    details: Dict[str, Any] = Field(default_factory=dict)
    timestamp: str


class IdempotencyRecord(BaseModel):
    key: str
    org_id: str
    action: str
    resource_id: str
    status: Literal["in_progress", "completed", "failed"]
    result: Dict[str, Any] = Field(default_factory=dict)
    created_at: str
    updated_at: str
