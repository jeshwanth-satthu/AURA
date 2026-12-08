"""Pydantic models for AURA 2.0 Persistent Agent Memory (Module 1)."""

from typing import List, Literal, Optional
from pydantic import BaseModel, Field

MemoryType = Literal["short_term", "long_term", "preference", "pattern", "verified_fact"]


class AgentMemoryItem(BaseModel):
    """Scoped, auditable memory entry stored in MongoDB (or in-memory fallback)."""

    memory_id: str
    org_id: str = "default_org"
    created_by: Optional[str] = None
    memory_type: MemoryType = "long_term"
    title: str = Field(..., min_length=2, max_length=160)
    content: str = Field(..., min_length=2, max_length=2000)
    keywords: List[str] = Field(default_factory=list)
    source_task_id: Optional[str] = None
    provenance: str = "operator"
    confidence: float = Field(default=0.8, ge=0.0, le=1.0)
    verified_fact: bool = False
    archived: bool = False
    expires_at: Optional[str] = None
    created_at: str
    updated_at: str


class CreateMemoryRequest(BaseModel):
    memory_type: MemoryType = "long_term"
    title: str = Field(..., min_length=2, max_length=160)
    content: str = Field(..., min_length=2, max_length=2000)
    keywords: List[str] = Field(default_factory=list)
    source_task_id: Optional[str] = None
    verified_fact: bool = False
    ttl_hours: Optional[int] = Field(default=None, ge=1, le=8760)


class UpdateMemoryRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=160)
    content: Optional[str] = Field(default=None, min_length=2, max_length=2000)
    keywords: Optional[List[str]] = None
    verified_fact: Optional[bool] = None
    archived: Optional[bool] = None


class MemorySearchResult(BaseModel):
    item: AgentMemoryItem
    relevance_score: float
    retrieval_mode: Literal["semantic", "keyword_fallback"] = "keyword_fallback"
