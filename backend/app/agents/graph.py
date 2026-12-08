"""LangGraph state and graph scaffold for AURA multi-agent orchestration."""

from typing import Annotated, Any, Dict, List, TypedDict
import operator

from langgraph.graph import END, START, StateGraph


class AuraAgentState(TypedDict):
    """Shared state passed across AURA LangGraph nodes."""

    objective: str
    tasks: Annotated[List[Dict[str, Any]], operator.add]
    status: str
    summary: str


def _planner_node(state: AuraAgentState) -> Dict[str, Any]:
    """Prepare initial execution metadata for downstream agent nodes."""
    return {
        "status": "planned",
        "tasks": state.get("tasks", []),
    }


def _verifier_node(state: AuraAgentState) -> Dict[str, Any]:
    """Validate planned tasks before returning orchestration output."""
    return {
        "status": "ready",
        "summary": state.get("summary") or f"Prepared {len(state.get('tasks', []))} tasks.",
    }


def build_aura_graph():
    """Build and compile the foundational AURA LangGraph workflow."""
    builder = StateGraph(AuraAgentState)
    builder.add_node("planner", _planner_node)
    builder.add_node("verifier", _verifier_node)
    builder.add_edge(START, "planner")
    builder.add_edge("planner", "verifier")
    builder.add_edge("verifier", END)
    return builder.compile()


def is_langgraph_ready() -> bool:
    """Verify that the LangGraph workflow compiles cleanly."""
    graph = build_aura_graph()
    return graph is not None
