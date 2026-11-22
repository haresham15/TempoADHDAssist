"""
Context-Aware Communication Buffer Engine.
Performs intent & emotional friction scoring and speculative parallel generation of three distinct
response trajectories: Accept/Execute, Defer/Boundary, and Clarify/Compress.
"""

from __future__ import annotations
import asyncio
import json
import os
import re
from typing import Any, AsyncGenerator, Dict, List, Optional
import httpx

from backend.app.core.semantic_cache import global_semantic_cache


COMM_SPECULATE_SYSTEM_PROMPT = """You are Tempo's Context-Aware Communication Engine.
A neurodivergent professional has received a stressful or high-friction inbound message.
Analyze the inbound message and generate THREE distinct, polite, professionally calibrated response vectors:

1. ACCEPT / EXECUTE:
   - Confirms the request calmly and professionally.
   - Defines 1-2 concrete action nodes to be inserted into their Task DAG.
2. DEFER / BOUNDARY:
   - Sets a healthy boundary and proposes an alternative timeline based on current workload.
   - Politeness-optimized, zero defensive tone.
3. CLARIFY / COMPRESS:
   - Maximum 2 sentences.
   - Asks for the minimal missing piece of information needed to proceed.

Also score the inbound message:
- urgency: 1 to 5
- cognitive_friction: 1 to 5
- required_action: "decision" | "status_update" | "scheduling" | "deep_review"

Output STRICT JSON:
{
  "triage": {
    "urgency": 3,
    "cognitive_friction": 4,
    "required_action": "status_update",
    "emotional_trigger_diagnosis": "Perceived urgency triggering fear of confrontation"
  },
  "trajectories": {
    "accept": {
      "draft": "Draft text...",
      "injected_dag_tasks": [
        {"title": "Review spec document", "estimated_mins": 20, "cognitive_load": 3, "context_tag": "admin"}
      ]
    },
    "defer": {
      "draft": "Draft text...",
      "suggested_new_deadline": "Tomorrow by 2:00 PM"
    },
    "clarify": {
      "draft": "Draft text..."
    }
  }
}
"""


class CommBufferEngine:
    """Speculative triage & three-vector parallel drafter."""

    def __init__(self):
        pass

    def _get_api_keys(self) -> Tuple[Optional[str], Optional[str]]:
        gemini_key = os.environ.get("GEMINI_API_KEY_TEMPO") or os.environ.get("GEMINI_API_KEY")
        deepseek_key = os.environ.get("DEEPSEEK_API_KEY")
        return gemini_key, deepseek_key

    def _synthetic_fallback_trajectories(self, inbound_text: str, relationship: str = "colleague") -> Dict[str, Any]:
        """High-quality deterministic fallback drafts."""
        snippet = inbound_text[:60].strip()
        return {
            "triage": {
                "urgency": 3,
                "cognitive_friction": 4,
                "required_action": "status_update",
                "emotional_trigger_diagnosis": "Abrupt communication tone triggering acute RSD alert."
            },
            "trajectories": {
                "accept": {
                    "draft": f"Hi, thanks for reaching out regarding '{snippet}'. I am on it and will send over the completed update shortly.",
                    "injected_dag_tasks": [
                        {
                            "title": f"Complete requested item: {snippet}",
                            "estimated_mins": 20,
                            "cognitive_load": 3,
                            "context_tag": "communication"
                        }
                    ]
                },
                "defer": {
                    "draft": f"Hi, I received your note about '{snippet}'. My focus is committed to high-priority deliverables right now, but I can review this tomorrow afternoon by 2:00 PM. Let me know if that works.",
                    "suggested_new_deadline": "Tomorrow by 2:00 PM"
                },
                "clarify": {
                    "draft": f"Thanks for the note. Could you clarify the exact deadline and the primary deliverable needed for this so I can prioritize accordingly?"
                }
            }
        }

    async def speculate(self, inbound_text: str, relationship: str = "colleague") -> Dict[str, Any]:
        """Generates the three response vectors, checking semantic cache first."""
        cache_key = f"comm_buffer:{relationship}:{inbound_text}"
        cached, score, lat = global_semantic_cache.query(cache_key)
        if cached is not None:
            return cached

        gemini_key, deepseek_key = self._get_api_keys()
        raw_text = None

        if gemini_key:
            try:
                url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
                payload = {
                    "contents": [{
                        "parts": [{
                            "text": f"{COMM_SPECULATE_SYSTEM_PROMPT}\nRelationship context: {relationship}\nInbound message: {inbound_text}"
                        }]
                    }],
                    "generationConfig": {"temperature": 0.3, "responseMimeType": "application/json"}
                }
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(url, json=payload)
                    resp.raise_for_status()
                    raw_text = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
            except Exception:
                raw_text = None

        if not raw_text and deepseek_key:
            try:
                url = "https://api.deepseek.com/v1/chat/completions"
                headers = {"Authorization": f"Bearer {deepseek_key}", "Content-Type": "application/json"}
                payload = {
                    "model": "deepseek-chat",
                    "messages": [
                        {"role": "system", "content": COMM_SPECULATE_SYSTEM_PROMPT},
                        {"role": "user", "content": f"Relationship: {relationship}\nInbound message: {inbound_text}"}
                    ],
                    "temperature": 0.3,
                    "response_format": {"type": "json_object"}
                }
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(url, headers=headers, json=payload)
                    resp.raise_for_status()
                    raw_text = resp.json()["choices"][0]["message"]["content"]
            except Exception:
                raw_text = None

        if not raw_text:
            result = self._synthetic_fallback_trajectories(inbound_text, relationship)
        else:
            try:
                clean_json = re.sub(r"^```json\s*|\s*```$", "", raw_text.strip(), flags=re.MULTILINE)
                result = json.loads(clean_json)
            except Exception:
                result = self._synthetic_fallback_trajectories(inbound_text, relationship)

        global_semantic_cache.set(cache_key, result)
        return result

    async def stream_speculate_sse(self, inbound_text: str, relationship: str = "colleague") -> AsyncGenerator[str, None]:
        """Streams speculative drafting stages as SSE."""
        yield f"event: triage\ndata: {json.dumps({'status': 'Triaging urgency & cognitive friction...'})}\n\n"
        result = await self.speculate(inbound_text, relationship)

        # Emit triage scores
        yield f"event: triage_scored\ndata: {json.dumps(result.get('triage', {}))}\n\n"
        await asyncio.sleep(0.05)

        trajectories = result.get("trajectories", {})
        # Emit each trajectory
        if "accept" in trajectories:
            yield f"event: trajectory_accept\ndata: {json.dumps(trajectories['accept'])}\n\n"
            await asyncio.sleep(0.04)

        if "defer" in trajectories:
            yield f"event: trajectory_defer\ndata: {json.dumps(trajectories['defer'])}\n\n"
            await asyncio.sleep(0.04)

        if "clarify" in trajectories:
            yield f"event: trajectory_clarify\ndata: {json.dumps(trajectories['clarify'])}\n\n"

        yield f"event: complete\ndata: {json.dumps(result)}\n\n"
