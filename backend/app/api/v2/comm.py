"""
Context-Aware Communication Buffer Router.
POST /api/v2/comm/speculate (JSON or SSE stream)
Pre-generates three distinct response trajectories (Accept, Defer, Clarify) with personal tone calibration.
"""

from __future__ import annotations
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from backend.app.core.comm_buffer import CommBufferEngine
from backend.app.models.schemas import CommSpeculateRequest

router = APIRouter(prefix="/api/v2/comm", tags=["Communication Buffer"])
engine = CommBufferEngine()


@router.post("/speculate")
async def speculate_comm_json(req: CommSpeculateRequest):
    """Generates three speculative response vectors and emotional friction score."""
    result = await engine.speculate(req.inbound_text, req.relationship)
    return result


@router.get("/speculate/stream")
async def speculate_comm_sse(inbound_text: str, relationship: str = "colleague"):
    """Server-Sent Events (SSE) streaming endpoint for parallel draft trajectories."""
    return StreamingResponse(
        engine.stream_speculate_sse(inbound_text, relationship),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )
