"""
Integration tests for Tempo v2.0 FastAPI Endpoints.
Verifies /health, /api/v2/sync/delta, /api/v2/schedule/rebalance,
/api/v2/tasks/compile-dag, and WebSocket voice stream.
"""

import pytest
from starlette.testclient import TestClient
from backend.app.main import app

client = TestClient(app)


def test_health_check():
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["version"] == "2.0.0"


def test_sync_delta_endpoint():
    payload = {
        "client_id": "test-client-nextjs",
        "client_hlc": "1700000000000:0:test-client-nextjs",
        "node_deltas": [
            {
                "id": "node-delta-1",
                "title": "Refactor CRDT Worker",
                "status": "PENDING",
                "estimated_mins": 25,
                "cognitive_load": 4,
                "context_tag": "coding",
                "hlc_timestamp": "1700000000000:1:test-client-nextjs"
            }
        ],
        "edge_deltas": []
    }
    resp = client.post("/api/v2/sync/delta", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert "server_hlc" in data
    assert "node-delta-1" in data["applied_node_ids"]
    assert data["sync_latency_ms"] < 25.0


def test_schedule_rebalance_endpoint():
    payload = {
        "nodes": [
            {
                "id": "task-1",
                "title": "Setup local environment",
                "estimated_mins": 15,
                "cognitive_load": 2,
                "context_tag": "admin",
                "parent_dependencies": [],
                "hlc_timestamp": "100:0:client"
            },
            {
                "id": "task-2",
                "title": "Write unit tests",
                "estimated_mins": 20,
                "cognitive_load": 3,
                "context_tag": "coding",
                "parent_dependencies": ["task-1"],
                "hlc_timestamp": "100:1:client"
            }
        ],
        "start_minute": 0,
        "energy_mode": "normal"
    }
    resp = client.post("/api/v2/schedule/rebalance", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert data["is_valid_dag"] is True
    assert len(data["slots"]) == 2
    assert data["slots"][0]["node_id"] == "task-1"
    assert data["slots"][1]["node_id"] == "task-2"
    assert data["computation_time_ms"] < 15.0


def test_compile_dag_endpoint():
    payload = {
        "goal": "Prepare presentation for executive team sync",
        "bypass_cache": False
    }
    resp = client.post("/api/v2/tasks/compile-dag", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert "dag" in data
    assert len(data["dag"]["nodes"]) > 0
    assert len(data["dag"]["edges"]) > 0


def test_comm_speculate_endpoint():
    payload = {
        "inbound_text": "Can we meet tomorrow at 8 AM to discuss the project delays?",
        "relationship": "manager"
    }
    resp = client.post("/api/v2/comm/speculate", json=payload)
    assert resp.status_code == 200
    data = resp.json()
    assert "triage" in data
    assert "trajectories" in data
    assert "accept" in data["trajectories"]
    assert "defer" in data["trajectories"]
    assert "clarify" in data["trajectories"]


def test_websocket_voice_stream():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user") as ws:
        init_frame = ws.receive_json()
        assert init_frame["type"] == "SESSION_INITIALIZED"

        # Send speech transcript chunk followed by a ping marker
        ws.send_json({
            "type": "TRANSCRIPT_CHUNK",
            "text": "I need to fix the Docker networking bug. Then I should write the design report."
        })
        ws.send_json({"type": "PING"})

        # Read frames until PONG marker is received
        received_types = []
        while True:
            frame = ws.receive_json()
            received_types.append(frame["type"])
            if frame["type"] == "PONG":
                break

        assert "NODE_CREATED" in received_types
        assert "PONG" in received_types


def test_speculate_includes_missing_data(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY_TEMPO", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    resp = client.post("/api/v2/comm/speculate", json={
        "inbound_text": "k. missing-data fallback probe 1",
        "relationship": "manager",
    })
    assert resp.status_code == 200
    hyps = resp.json()["missing_data_hypotheses"]
    assert len(hyps) == 3
    assert all(isinstance(h, str) and 10 <= len(h) <= 220 for h in hyps)


def test_speculate_sse_emits_missing_data_before_accept(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY_TEMPO", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    resp = client.get("/api/v2/comm/speculate/stream", params={
        "inbound_text": "k. missing-data sse probe 2",
        "relationship": "manager",
    })
    assert resp.status_code == 200
    events = [line[len("event: "):] for line in resp.text.splitlines() if line.startswith("event: ")]
    assert "missing_data" in events and "trajectory_accept" in events
    assert events.index("missing_data") < events.index("trajectory_accept")
