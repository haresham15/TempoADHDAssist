"""
Streaming Voice Journal & Live Graph Extraction Processor.
Processes real-time audio streams, maintains a rolling context window, extracts actionable tasks
and dependencies at sentence boundaries, and links to episodic memory (pgvector).
"""

from __future__ import annotations
import asyncio
import json
import re
import uuid
from typing import Any, AsyncGenerator, Dict, List, Literal, Optional, Tuple

from backend.app.core.semantic_cache import compute_fast_embedding, cosine_similarity


# Historical episodic memory store (in-memory + Supabase pgvector mirror)
# Task-graph events withheld from the client when session_mode == "replay_vault"
REPLAY_SUPPRESSED_EVENTS = frozenset({"NODE_CREATED", "DEPENDENCY_LINKED", "COMM_DRAFT_QUEUED"})

HISTORICAL_EPISODIC_MEMORIES = [
    {
        "id": "mem-1",
        "topic": "Docker networking & port forwarding",
        "count": 3,
        "embedding": compute_fast_embedding("docker networking port forwarding container connection refused"),
        "insight": "You mentioned getting blocked on Docker networking 3 times this week — recommend a 15-minute diagnostic spike before diving in."
    },
    {
        "id": "mem-2",
        "topic": "Replying to manager Slack threads",
        "count": 4,
        "embedding": compute_fast_embedding("slack message from manager urgent panic avoidance delaying reply"),
        "insight": "High emotional friction detected when replying to terse Slack messages. Comm Buffer is pre-drafting an executive status update."
    },
    {
        "id": "mem-3",
        "topic": "Context switching between coding and admin",
        "count": 5,
        "embedding": compute_fast_embedding("switching back and forth context switch lost focus emails forms"),
        "insight": "Frequent context switching penalty detected in past logs. Grouping all admin tasks into a single batch slot."
    }
]


class StreamingVoiceProcessor:
    """
    Stateful session processor for bi-directional WebSocket voice streams.
    Handles rolling sentence buffering, live intent classification, DAG node extraction,
    and episodic memory linking.
    """

    def __init__(
        self,
        session_id: str,
        user_id: Optional[str] = None,
        session_mode: Literal["open_vent", "replay_vault"] = "open_vent",
    ):
        self.session_id = session_id
        self.user_id = user_id or "anonymous"
        self.session_mode = session_mode
        self.rolling_transcript = ""
        self.extracted_node_ids: List[str] = []
        self.last_emitted_sentence_idx = 0
        self.speech_frame_count = 0

    def _is_suppressed(self, event_type: str) -> bool:
        return self.session_mode == "replay_vault" and event_type in REPLAY_SUPPRESSED_EVENTS

    def process_pcm_frame(self, frame_bytes: bytes) -> Dict[str, Any]:
        """
        Receives 16kHz PCM 16-bit audio frame (e.g. 30ms = 960 bytes).
        Calculates Root-Mean-Square (RMS) amplitude and frame energy telemetry.
        """
        self.speech_frame_count += 1
        # Extract audio energy
        if len(frame_bytes) >= 2:
            import struct
            sample_count = len(frame_bytes) // 2
            samples = struct.unpack(f"{sample_count}h", frame_bytes[: sample_count * 2])
            rms = (sum(s * s for s in samples) / max(1, sample_count)) ** 0.5
        else:
            rms = 0.0

        return {
            "frame_idx": self.speech_frame_count,
            "rms_energy": round(rms, 2),
            "is_speech": rms > 150.0
        }

    def append_transcript_chunk(self, text_chunk: str) -> List[Dict[str, Any]]:
        """
        Appends live speech recognition text chunk to rolling buffer and triggers
        sentence-boundary extraction frames.
        Returns list of typed WebSocket events to emit.
        """
        self.rolling_transcript += " " + text_chunk.strip()
        events: List[Dict[str, Any]] = []

        # Split into sentences
        sentences = [s.strip() for s in re.split(r'[.!?]+', self.rolling_transcript) if len(s.strip()) > 5]

        # Process any new complete sentence
        while self.last_emitted_sentence_idx < len(sentences):
            sentence = sentences[self.last_emitted_sentence_idx]
            self.last_emitted_sentence_idx += 1

            new_events = self._extract_intents_from_sentence(sentence)
            events.extend(ev for ev in new_events if not self._is_suppressed(ev["type"]))

            # Check episodic memory linking
            memory_event = self._check_episodic_memory(sentence)
            if memory_event:
                events.append(memory_event)

        return events

    def _extract_intents_from_sentence(self, sentence: str) -> List[Dict[str, Any]]:
        """Extracts task nodes, dependencies, and communication drafts from a sentence."""
        events: List[Dict[str, Any]] = []
        lower = sentence.lower()

        # 1. Sentiment Shift Detection
        if any(w in lower for w in ["overwhelmed", "stuck", "stressed", "paralyzed", "too much", "anxious"]):
            events.append({
                "type": "SENTIMENT_SHIFT",
                "sentiment": "overwhelmed",
                "cognitive_state_score": 0.85,
                "trigger_phrase": sentence[:50]
            })
        elif any(w in lower for w in ["done", "finished", "good", "making progress", "clear"]):
            events.append({
                "type": "SENTIMENT_SHIFT",
                "sentiment": "focused",
                "cognitive_state_score": 0.35,
                "trigger_phrase": sentence[:50]
            })

        # 2. Task & DAG Node Detection
        task_indicators = ["need to", "have to", "must", "should", "want to", "first", "next", "build", "write", "finish", "test", "fix", "clean", "organize"]
        if any(w in lower for w in task_indicators):
            # Clean actionable title
            title = sentence.strip().capitalize()
            if len(title) > 60:
                title = title[:57] + "..."

            # Cognitive load heuristics
            cog_load = 3
            if any(w in lower for w in ["debug", "architecture", "refactor", "complex", "write report", "systems"]):
                cog_load = 4
            elif any(w in lower for w in ["email", "reply", "quick", "check", "submit", "file"]):
                cog_load = 2

            context = "deep_work"
            if any(w in lower for w in ["code", "bug", "docker", "test", "build", "api"]):
                context = "coding"
            elif any(w in lower for w in ["email", "slack", "call", "message", "tell"]):
                context = "communication"
            elif any(w in lower for w in ["form", "submit", "schedule", "invoice"]):
                context = "admin"

            node_id = f"node-{uuid.uuid4().hex[:6]}"
            node_event = {
                "type": "NODE_CREATED",
                "node": {
                    "id": node_id,
                    "title": title,
                    "estimated_mins": 20,
                    "cognitive_load": cog_load,
                    "context_tag": context,
                    "parent_dependencies": []
                }
            }
            events.append(node_event)

            # If a prior node exists and user said "then", "after that", "next", link dependency
            if self.extracted_node_ids and any(w in lower for w in ["then", "after", "next", "once"]):
                prior_id = self.extracted_node_ids[-1]
                events.append({
                    "type": "DEPENDENCY_LINKED",
                    "from_node_id": prior_id,
                    "to_node_id": node_id
                })

            if not self._is_suppressed("NODE_CREATED"):
                self.extracted_node_ids.append(node_id)

        # 3. Communication Draft Detection
        if any(w in lower for w in ["reply to", "email", "slack", "message", "tell my boss", "tell alex", "let them know"]):
            events.append({
                "type": "COMM_DRAFT_QUEUED",
                "recipient": "Colleague",
                "intent": "defer" if "busy" in lower or "later" in lower else "status_update",
                "snippet": sentence[:80]
            })

        return events

    def _check_episodic_memory(self, sentence: str) -> Optional[Dict[str, Any]]:
        """Queries episodic memory vector index for recurring patterns/blockers."""
        emb = compute_fast_embedding(sentence)
        best_sim = 0.0
        best_mem = None

        for mem in HISTORICAL_EPISODIC_MEMORIES:
            sim = cosine_similarity(emb, mem["embedding"])
            if sim > best_sim:
                best_sim = sim
                best_mem = mem

        if best_mem and best_sim >= 0.75:
            return {
                "type": "EPISODIC_INSIGHT",
                "similarity": round(best_sim, 3),
                "topic": best_mem["topic"],
                "recurring_count": best_mem["count"],
                "insight": best_mem["insight"]
            }
        return None
