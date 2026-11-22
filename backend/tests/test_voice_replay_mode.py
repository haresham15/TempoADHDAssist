"""
Tests for replay_vault suppression on the /ws/v2/voice-stream WebSocket.
In replay_vault mode the pipeline must not emit task-graph events.
"""

from starlette.testclient import TestClient
from backend.app.main import app

client = TestClient(app)

REPLAY_SUPPRESSED_EVENTS = frozenset({"NODE_CREATED", "DEPENDENCY_LINKED", "COMM_DRAFT_QUEUED"})

CHUNK = (
    "I'm so overwhelmed. I need to finish the report, then email my manager. "
    "I have to fix the tests."
)


def _send_chunk_and_flush(ws, text=CHUNK):
    """Send a transcript chunk, then PING; return all frames received before PONG."""
    ws.send_json({"type": "TRANSCRIPT_CHUNK", "text": text})
    ws.send_json({"type": "PING"})
    frames = []
    while True:
        frame = ws.receive_json()
        if frame["type"] == "PONG":
            return frames
        frames.append(frame)


def test_replay_vault_suppresses_graph_events():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user&session_mode=replay_vault") as ws:
        init_frame = ws.receive_json()
        assert init_frame["type"] == "SESSION_INITIALIZED"
        assert init_frame["session_mode"] == "replay_vault"

        frames = _send_chunk_and_flush(ws)

    types = [f["type"] for f in frames]
    assert sum(1 for t in types if t in REPLAY_SUPPRESSED_EVENTS) == 0
    assert types.count("SENTIMENT_SHIFT") >= 1


def test_open_vent_still_emits_nodes():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user") as ws:
        init_frame = ws.receive_json()
        assert init_frame["session_mode"] == "open_vent"

        frames = _send_chunk_and_flush(ws)

    types = [f["type"] for f in frames]
    assert types.count("NODE_CREATED") >= 1


def test_invalid_session_mode_query_falls_back_to_open_vent():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user&session_mode=bogus") as ws:
        init_frame = ws.receive_json()
        assert init_frame["session_mode"] == "open_vent"


def test_session_init_frame_switches_mode():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user") as ws:
        ws.receive_json()  # SESSION_INITIALIZED
        ws.send_json({
            "type": "session_init",
            "client_id": "test-client",
            "session_mode": "replay_vault",
        })

        frames = _send_chunk_and_flush(ws)

    types = [f["type"] for f in frames]
    assert sum(1 for t in types if t in REPLAY_SUPPRESSED_EVENTS) == 0
    assert types.count("SENTIMENT_SHIFT") >= 1


def test_invalid_session_init_returns_error():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user") as ws:
        ws.receive_json()  # SESSION_INITIALIZED
        ws.send_json({"type": "session_init", "session_mode": "replay_vault"})  # no client_id

        error_frame = ws.receive_json()
        assert error_frame["type"] == "ERROR"
        assert error_frame["code"] == "invalid_session_init"

        ws.send_json({"type": "PING"})
        assert ws.receive_json()["type"] == "PONG"


def test_replay_vault_mode_is_sticky():
    with client.websocket_connect("/ws/v2/voice-stream?user_id=test-user&session_mode=replay_vault") as ws:
        ws.receive_json()  # SESSION_INITIALIZED
        ws.send_json({
            "type": "session_init",
            "client_id": "test-client",
            "session_mode": "open_vent",
        })

        frames = _send_chunk_and_flush(ws)

    types = [f["type"] for f in frames]
    assert sum(1 for t in types if t in REPLAY_SUPPRESSED_EVENTS) == 0
    assert types.count("SENTIMENT_SHIFT") >= 1
