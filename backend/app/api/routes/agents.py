"""Agent orchestration endpoints backed by Gemini API, LangGraph, and MongoDB."""

from datetime import datetime, timezone
from typing import List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.agents.graph import build_aura_graph, is_langgraph_ready
from app.core.config import Settings, get_settings
from app.db.mongodb import mongodb_manager
from app.services.gemini_service import (
    GeminiConfigurationError,
    GeminiExecutionError,
    GeminiService,
)

router = APIRouter(prefix="/api/agents", tags=["agents"])


class PlanRequest(BaseModel):
    """Request payload for creating an autonomous operational plan."""

    objective: str = Field(..., min_length=3, max_length=2000)


class PlannedTask(BaseModel):
    """Single task produced by the Gemini planner and verified via LangGraph."""

    id: str
    title: str
    agent_role: str
    priority: str
    rationale: str
    status: str = "queued"
    created_at: str


class PlanResponse(BaseModel):
    """Response payload for operational planning."""

    run_id: str
    objective: str
    model: str
    summary: str
    graph_status: str
    persisted: bool
    tasks: List[PlannedTask]


@router.get("/status")
async def get_agents_status(settings: Settings = Depends(get_settings)) -> dict:
    """Return live orchestration capabilities and readiness."""
    return {
        "langgraph_ready": is_langgraph_ready(),
        "gemini_configured": settings.is_gemini_configured,
        "gemini_model": settings.gemini_model,
        "mongodb_configured": settings.is_mongodb_configured,
        "nodes": ["planner", "verifier"],
    }


@router.get("/tasks")
async def list_tasks() -> dict:
    """List persisted operational tasks from MongoDB if connected."""
    db = mongodb_manager.get_database()
    if db is None:
        return {"persisted": False, "tasks": []}

    try:
        cursor = db["tasks"].find({}, {"_id": 0}).sort("created_at", -1).limit(50)
        tasks = await cursor.to_list(length=50)
        return {"persisted": True, "tasks": tasks}
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Failed to query MongoDB tasks: {exc}",
        ) from exc


@router.post("/plan", response_model=PlanResponse)
async def create_operational_plan(
    payload: PlanRequest,
    settings: Settings = Depends(get_settings),
) -> PlanResponse:
    """Generate a multi-agent task plan via Gemini and validate it through LangGraph."""
    gemini = GeminiService(settings)
    try:
        plan = gemini.generate_operational_plan(payload.objective)
    except GeminiConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiExecutionError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    now = datetime.now(timezone.utc).isoformat()
    run_id = str(uuid4())
    planned_tasks = [
        PlannedTask(
            id=str(uuid4()),
            title=str(item.get("title", "Untitled Task")),
            agent_role=str(item.get("agent_role", "Executor")),
            priority=str(item.get("priority", "medium")).lower(),
            rationale=str(item.get("rationale", "")),
            status="queued",
            created_at=now,
        )
        for item in plan.get("tasks", [])
    ]

    graph = build_aura_graph()
    graph_result = graph.invoke(
        {
            "objective": payload.objective,
            "tasks": [task.model_dump() for task in planned_tasks],
            "status": "pending",
            "summary": plan.get("summary", ""),
        }
    )

    persisted = False
    db = mongodb_manager.get_database()
    if db is not None and planned_tasks:
        try:
            await db["tasks"].insert_many([task.model_dump() for task in planned_tasks])
            persisted = True
        except Exception:  # noqa: BLE001
            persisted = False

    return PlanResponse(
        run_id=run_id,
        objective=payload.objective,
        model=plan["model"],
        summary=graph_result.get("summary", plan.get("summary", "")),
        graph_status=graph_result.get("status", "ready"),
        persisted=persisted,
        tasks=planned_tasks,
    )
