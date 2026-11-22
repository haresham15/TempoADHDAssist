"""
Tempo v2.0 Distributed Cognitive Execution & Scheduling Engine.
Main FastAPI Application Entrypoint.
"""

from __future__ import annotations
import os
import time
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

# Load environment variables from .env.local if present
env_path = Path(__file__).resolve().parent.parent.parent / ".env.local"
if env_path.exists():
    load_dotenv(dotenv_path=env_path)

from backend.app.api.v2.sync import router as sync_router
from backend.app.api.v2.tasks import router as tasks_router
from backend.app.api.v2.schedule import router as schedule_router
from backend.app.api.v2.comm import router as comm_router
from backend.app.api.v2.voice import router as voice_router
from backend.app.core.semantic_cache import global_semantic_cache

app = FastAPI(
    title="Tempo v2.0 — Distributed Cognitive Execution Engine",
    description="Low-latency local-first CRDT synchronization, deterministic DAG scheduling, and streaming audio intelligence.",
    version="2.0.0"
)

# Enable permissive CORS for Next.js 15 dev & production origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Attach API v2 routers
app.include_router(sync_router)
app.include_router(tasks_router)
app.include_router(schedule_router)
app.include_router(comm_router)
app.include_router(voice_router)


@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    t0 = time.perf_counter()
    response = await call_next(request)
    duration_ms = (time.perf_counter() - t0) * 1000
    response.headers["X-Response-Time-Ms"] = f"{duration_ms:.2f}"
    return response


@app.get("/health", tags=["Telemetry"])
async def health_check():
    """System health check and cache status."""
    return {
        "status": "healthy",
        "version": "2.0.0",
        "engine": "Tempo Cognitive Execution Engine",
        "redis_connected": global_semantic_cache.is_redis_connected,
        "semantic_cache_size": len(global_semantic_cache._memory_store),
        "timestamp_ms": int(time.time() * 1000)
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
