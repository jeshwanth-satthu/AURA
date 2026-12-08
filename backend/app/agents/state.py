"""Typed shared state for the AURA LangGraph multi-agent engine."""

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, TypedDict

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.db.task_repository import TaskRepository
from app.services.gemini_service import GeminiService
from app.tools.shipment import ShipmentTrackingAdapter


class MultiAgentState(TypedDict):
    """Shared state passed across Planner, Investigation, Inventory, Resolution, and Reviewer nodes."""

    task_id: str
    org_id: str
    goal: str
    order_id: Optional[str]
    sku: Optional[str]
    status: str
    current_node: str
    failed_node: Optional[str]
    retry_count: int
    max_retries: int
    iteration_count: int
    max_iterations: int
    cancelled: bool
    requires_human_approval: bool
    action_restrictions: Dict[str, Any]
    retrieved_memories: List[Dict[str, Any]]
    parallel_branches: List[str]
    plan: Optional[Dict[str, Any]]
    investigation: Optional[Dict[str, Any]]
    inventory: Optional[Dict[str, Any]]
    inventory_report: Optional[Dict[str, Any]]
    resolution: Optional[Dict[str, Any]]
    review: Optional[Dict[str, Any]]
    error: Optional[str]


@dataclass
class AgentContext:
    """Dependencies injected into LangGraph agent nodes."""

    gemini: GeminiService
    db: Optional[AsyncIOMotorDatabase]
    repository: TaskRepository
    shipment_adapter: ShipmentTrackingAdapter
