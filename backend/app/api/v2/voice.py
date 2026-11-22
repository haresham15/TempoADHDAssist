"""
Bi-Directional WebSocket Audio-to-Graph Stream Handler.
/ws/v2/voice-stream
Ingests streaming 16kHz PCM audio or client-VAD transcript chunks,
emits live DAG nodes, dependency links, communication drafts, and episodic memory insights.
"""

from __future__ import annotations
import base64
import json
import uuid
from typing import Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from backend.app.core.voice_processor import StreamingVoiceProcessor
from backend.app.models.schemas import VoiceStreamInitMessage

router = APIRouter(tags=["Streaming Voice Journal"])


@router.websocket("/ws/v2/voice-stream")
async def voice_stream_endpoint(
    websocket: WebSocket,
    user_id: Optional[str] = None,
    session_mode: Optional[str] = None,
):
    """
    Persistent bi-directional WebSocket connection for real-time speech journaling.
    session_mode (query or session_init frame): "replay_vault" suppresses task-graph events.
    """
    await websocket.accept()
    session_id = f"voice-session-{uuid.uuid4().hex[:8]}"
    mode = session_mode if session_mode in ("open_vent", "replay_vault") else "open_vent"
    processor = StreamingVoiceProcessor(session_id=session_id, user_id=user_id, session_mode=mode)

    # Handshake frame
    await websocket.send_text(json.dumps({
        "type": "SESSION_INITIALIZED",
        "session_id": session_id,
        "protocol": "tempo-v2.0-pcm-vad",
        "target_sample_rate": 16000,
        "session_mode": mode
    }))

    try:
        while True:
            message = await websocket.receive()

            # Handle Binary PCM Audio Frames
            if "bytes" in message and message["bytes"]:
                pcm_bytes = message["bytes"]
                telemetry = processor.process_pcm_frame(pcm_bytes)
                if telemetry.get("frame_idx", 0) % 10 == 0:
                    await websocket.send_text(json.dumps({
                        "type": "AUDIO_TELEMETRY",
                        **telemetry
                    }))

            # Handle JSON Text Frames (Live VAD Transcript or Commands)
            elif "text" in message and message["text"]:
                try:
                    payload = json.loads(message["text"])
                except Exception:
                    continue

                msg_type = payload.get("type")

                if msg_type == "TRANSCRIPT_CHUNK":
                    text_chunk = payload.get("text", "")
                    events = processor.append_transcript_chunk(text_chunk)
                    for ev in events:
                        await websocket.send_text(json.dumps(ev))

                elif msg_type == "session_init":
                    try:
                        init = VoiceStreamInitMessage.model_validate(payload)
                    except ValidationError:
                        await websocket.send_text(json.dumps({
                            "type": "ERROR",
                            "code": "invalid_session_init"
                        }))
                        continue
                    # replay_vault is sticky for the session: an open_vent init cannot downgrade it.
                    if processor.session_mode != "replay_vault":
                        processor.session_mode = init.session_mode

                elif msg_type == "AUDIO_BASE64_FRAME":
                    raw_b64 = payload.get("data", "")
                    try:
                        pcm_bytes = base64.b64decode(raw_b64)
                        telemetry = processor.process_pcm_frame(pcm_bytes)
                        if telemetry.get("frame_idx", 0) % 10 == 0:
                            await websocket.send_text(json.dumps({
                                "type": "AUDIO_TELEMETRY",
                                **telemetry
                            }))
                    except Exception:
                        pass

                elif msg_type == "SIMULATE_SPEECH":
                    # Synthetic test driver for end-to-end integration
                    speech_text = payload.get("text", "")
                    events = processor.append_transcript_chunk(speech_text)
                    for ev in events:
                        await websocket.send_text(json.dumps(ev))

                elif msg_type == "PING":
                    import time
                    await websocket.send_text(json.dumps({
                        "type": "PONG",
                        "timestamp_ms": int(time.time() * 1000)
                    }))

    except WebSocketDisconnect:
        pass
    except Exception:
        pass
