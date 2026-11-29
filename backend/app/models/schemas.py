"""
Pydantic V2 Schemas for Tempo v2.0 Distributed Engine.
Covers HLC LWW-Element-Set CRDT state deltas, DAG schemas, scheduling requests,
communication speculation, and streaming telemetry.
"""

from __future__ import annotations
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


# -------------------------------------------------------------
# 1. HLC CRDT State & Delta Schemas
# -------------------------------------------------------------

class TaskNodeDelta(BaseModel):
    id: str
    user_id: Optional[str] = None
    parent_goal_id: Optional[str] = "default-goal"
    title: str
    status: str = Field(default="PENDING", pattern="^(PENDING|ACTIVE|COMPLETED|DEFERRED)$")
    estimated_mins: int = Field(default=15, ge=1, le=180)
    cognitive_load: int = Field(default=3, ge=1, le=5)
    context_tag: str = Field(default="deep_work")
    parent_dependencies: List[str] = Field(default_factory=list)
    scheduled_start: Optional[str] = None
    deadline: Optional[str] = None
    deadline_mins: Optional[int] = None
    hlc_timestamp: str  # Format: <epoch_ms>:<counter>:<node_id>
    is_deleted: bool = False
    updated_at: Optional[str] = None


class TaskEdgeDelta(BaseModel):
    from_node_id: str
    to_node_id: str
    hlc_timestamp: str
    user_id: Optional[str] = None
    is_deleted: bool = False


class SyncDeltaRequest(BaseModel):
    client_id: str
    client_hlc: str
    node_deltas: List[TaskNodeDelta] = Field(default_factory=list)
    edge_deltas: List[TaskEdgeDelta] = Field(default_factory=list)


class SyncDeltaResponse(BaseModel):
    server_hlc: str
    applied_node_ids: List[str]
    rejected_node_ids: List[str]
    applied_edge_ids: List[str]
    server_deltas: List[Dict[str, Any]] = Field(default_factory=list)
    sync_latency_ms: float


# -------------------------------------------------------------
# 2. DAG Compiler & Dynamic Scheduler Schemas
# -------------------------------------------------------------

class CompileDAGRequest(BaseModel):
    goal: str
    bypass_cache: bool = False


class ScheduledSlotSchema(BaseModel):
    node_id: str
    title: str
    start_minute: int
    end_minute: int
    duration_mins: int
    cognitive_load: int
    context_tag: str
    is_momentum_pivot: bool = False
    context_switched: bool = False
    deadline_missed_mins: int = 0
    energy_strain: float = 0.0


class ScheduleRebalanceRequest(BaseModel):
    nodes: List[TaskNodeDelta]
    edges: List[TaskEdgeDelta] = []
    start_minute: int = 0
    energy_mode: str = Field(default="normal", pattern="^(normal|high_energy|low_bandwidth|stuck|micro_ignition)$")
    pivot_node_id: Optional[str] = None


class MicroIgnitionNodeResult(BaseModel):
    node_id: Optional[str] = None
    title: Optional[str] = None
    cognitive_load: Optional[int] = None
    duration_seconds: Optional[int] = 90
    compute_ms: float = 0.0


class ScheduleRebalanceResponse(BaseModel):
    slots: List[ScheduledSlotSchema]
    total_duration_mins: int
    total_penalty_score: float
    context_switch_count: int
    deadlines_missed: int
    energy_overload_count: int
    computation_time_ms: float
    is_valid_dag: bool
    micro_ignition: Optional[MicroIgnitionNodeResult] = None


# -------------------------------------------------------------
# 3. Speculative Communication Buffer Schemas
# -------------------------------------------------------------

class CommSpeculateRequest(BaseModel):
    inbound_text: str
    relationship: str = Field(default="colleague")


class CommTriageScore(BaseModel):
    urgency: int = Field(ge=1, le=5)
    cognitive_friction: int = Field(ge=1, le=5)
    required_action: str
    emotional_trigger_diagnosis: Optional[str] = None


class CommTrajectoryAccept(BaseModel):
    draft: str
    injected_dag_tasks: List[Dict[str, Any]] = Field(default_factory=list)


class CommTrajectoryDefer(BaseModel):
    draft: str
    suggested_new_deadline: Optional[str] = None


class CommTrajectoryClarify(BaseModel):
    draft: str


class CommTrajectories(BaseModel):
    accept: CommTrajectoryAccept
    defer: CommTrajectoryDefer
    clarify: CommTrajectoryClarify


class CommSpeculateResponse(BaseModel):
    triage: CommTriageScore
    trajectories: CommTrajectories
    missing_data_hypotheses: List[str] = Field(default_factory=list)
    cached: bool = False
    latency_ms: float


# -------------------------------------------------------------
# 5. Tempo v5.1 Voice Stream Contracts
# -------------------------------------------------------------

class VoiceStreamInitMessage(BaseModel):
    type: Literal["session_init"] = "session_init"
    client_id: str
    session_mode: Literal["open_vent", "replay_vault"] = "open_vent"
    # When session_mode == "replay_vault", pipeline MUST skip emitting:
    # NODE_CREATED, DEPENDENCY_LINKED, COMM_DRAFT_QUEUED
