"""
CRDT Hybrid Logical Clock (HLC) Delta Synchronization Router.
POST /api/v2/sync/delta
Supports conflict-free LWW-Element-Set resolution with sub-25ms latency.
"""

from __future__ import annotations
import time
from typing import Any, Dict
from fastapi import APIRouter, HTTPException

from backend.app.core.hlc import HLCClock, HLCTimestamp, LWWElementSetResolver
from backend.app.models.schemas import SyncDeltaRequest, SyncDeltaResponse

router = APIRouter(prefix="/api/v2/sync", tags=["CRDT Sync"])

# Stateful in-memory server state mirror (persisted asynchronously to Supabase PostgreSQL)
SERVER_CLOCK = HLCClock(node_id="tempo-server-us-central")
SERVER_TASK_STORE: Dict[str, Dict[str, Any]] = {}
SERVER_EDGE_STORE: Dict[str, Dict[str, Any]] = {}


@router.post("/delta", response_model=SyncDeltaResponse)
async def sync_deltas(req: SyncDeltaRequest) -> SyncDeltaResponse:
    """
    Ingests batched LWW-Element-Set HLC state deltas from a client.
    Deterministically resolves conflicts using HLC ordering and returns server's updated state.
    """
    t0 = time.perf_counter()

    # Advance server HLC with client timestamp
    try:
        client_hlc = HLCTimestamp.parse(req.client_hlc)
        server_hlc = SERVER_CLOCK.update(client_hlc)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid HLC timestamp: {str(e)}")

    # Resolve node deltas
    node_deltas_dict = [n.model_dump() for n in req.node_deltas]
    updated_nodes, applied_nodes, rejected_nodes = LWWElementSetResolver.merge_deltas(
        SERVER_TASK_STORE, node_deltas_dict
    )
    SERVER_TASK_STORE.update(updated_nodes)

    # Resolve edge deltas
    edge_deltas_dict = [
        {
            "id": f"{e.from_node_id}->{e.to_node_id}",
            **e.model_dump()
        }
        for e in req.edge_deltas
    ]
    updated_edges, applied_edges, rejected_edges = LWWElementSetResolver.merge_deltas(
        SERVER_EDGE_STORE, edge_deltas_dict
    )
    SERVER_EDGE_STORE.update(updated_edges)

    latency_ms = (time.perf_counter() - t0) * 1000

    return SyncDeltaResponse(
        server_hlc=server_hlc.serialize(),
        applied_node_ids=applied_nodes,
        rejected_node_ids=rejected_nodes,
        applied_edge_ids=applied_edges,
        server_deltas=list(SERVER_TASK_STORE.values()),
        sync_latency_ms=round(latency_ms, 3)
    )
