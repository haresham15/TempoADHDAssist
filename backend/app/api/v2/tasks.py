"""
DAG Task Compiler Router.
POST /api/v2/tasks/compile-dag (JSON or SSE stream)
Transforms high-level intent into a validated task DAG using Gemini Flash-Lite/DeepSeek Flash
with sub-15ms semantic caching.
"""

from __future__ import annotations
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from backend.app.core.llm_compiler import LLMDAGCompiler
from backend.app.models.schemas import CompileDAGRequest

router = APIRouter(prefix="/api/v2/tasks", tags=["DAG Compiler"])
compiler = LLMDAGCompiler()


@router.post("/compile-dag")
async def compile_dag_json(req: CompileDAGRequest):
    """Compiles high-level goal into validated DAG. Intercepts via Semantic Cache first."""
    dag_dict, was_cached, latency = await compiler.compile_dag(req.goal, req.bypass_cache)
    return {
        "dag": dag_dict,
        "cached": was_cached,
        "latency_ms": latency
    }


@router.get("/compile-dag/stream")
async def compile_dag_sse(goal: str):
    """Server-Sent Events (SSE) streaming endpoint for real-time node discovery."""
    return StreamingResponse(
        compiler.stream_dag_sse(goal),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )
