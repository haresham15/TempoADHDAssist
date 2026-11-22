"""
Deterministic Task DAG Rescheduler Router.
POST /api/v2/schedule/rebalance
Applies Priority-Weighted Topological Sort + Knapsack Packing under 15ms
with zero LLM inference dependencies.
"""

from __future__ import annotations
from fastapi import APIRouter, HTTPException

from backend.app.core.scheduler import DAGScheduler, TaskNodeInput, CycleDetectedException
from backend.app.models.schemas import (
    ScheduleRebalanceRequest,
    ScheduleRebalanceResponse,
    ScheduledSlotSchema
)

router = APIRouter(prefix="/api/v2/schedule", tags=["Deterministic Scheduler"])
scheduler = DAGScheduler()


@router.post("/rebalance", response_model=ScheduleRebalanceResponse)
async def rebalance_schedule(req: ScheduleRebalanceRequest) -> ScheduleRebalanceResponse:
    """
    Recalculates optimal task execution order minimizing context switching,
    deadline penalties, and cognitive overload.
    Supports instant 'stuck' / 'low_bandwidth' pivot re-balancing in <15ms.
    """
    node_inputs = [
        TaskNodeInput(
            id=n.id,
            title=n.title,
            estimated_mins=n.estimated_mins,
            cognitive_load=n.cognitive_load,
            context_tag=n.context_tag,
            parent_dependencies=n.parent_dependencies,
            deadline_mins=n.deadline_mins,
            status=n.status
        )
        for n in req.nodes
    ]

    try:
        res = scheduler.solve_schedule(
            nodes=node_inputs,
            start_minute=req.start_minute,
            energy_mode=req.energy_mode,
            pivot_on_node_id=req.pivot_node_id
        )
    except CycleDetectedException as e:
        raise HTTPException(status_code=400, detail=str(e))

    slot_schemas = [
        ScheduledSlotSchema(
            node_id=s.node_id,
            title=s.title,
            start_minute=s.start_minute,
            end_minute=s.end_minute,
            duration_mins=s.duration_mins,
            cognitive_load=s.cognitive_load,
            context_tag=s.context_tag,
            is_momentum_pivot=s.is_momentum_pivot,
            context_switched=s.context_switched,
            deadline_missed_mins=s.deadline_missed_mins,
            energy_strain=s.energy_strain
        )
        for s in res.slots
    ]

    return ScheduleRebalanceResponse(
        slots=slot_schemas,
        total_duration_mins=res.total_duration_mins,
        total_penalty_score=res.total_penalty_score,
        context_switch_count=res.context_switch_count,
        deadlines_missed=res.deadlines_missed,
        energy_overload_count=res.energy_overload_count,
        computation_time_ms=res.computation_time_ms,
        is_valid_dag=res.is_valid_dag
    )
