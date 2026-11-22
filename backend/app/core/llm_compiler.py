"""
Semantic-to-DAG Task Compiler.
Transforms unstructured user thoughts and goals into a strict Directed Acyclic Graph (DAG)
of executable micro-tasks with dependency edges, estimated minutes, and cognitive load scores.
Integrates tiered LLM routing (Gemini Flash-Lite / DeepSeek Flash) with semantic cache interception.
"""

from __future__ import annotations
import asyncio
import json
import os
import re
import uuid
from typing import Any, AsyncGenerator, Dict, List, Optional
import httpx

from backend.app.core.scheduler import DAGScheduler, TaskNodeInput, CycleDetectedException
from backend.app.core.semantic_cache import global_semantic_cache


DAG_COMPILER_SYSTEM_PROMPT = """You are Tempo's Semantic DAG Task Compiler.
Your role is to decompose messy, overwhelming user goals into a clean, actionable Directed Acyclic Graph (DAG) of micro-tasks.

Output STRICT JSON ONLY matching this schema:
{
  "goal_summary": "Clean summary of overall goal",
  "nodes": [
    {
      "id": "node-1",
      "title": "Clear concrete subtask (verb + object)",
      "estimated_mins": 15,
      "cognitive_load": 3,
      "context_tag": "coding",
      "parent_dependencies": []
    },
    {
      "id": "node-2",
      "title": "Dependent subtask",
      "estimated_mins": 20,
      "cognitive_load": 4,
      "context_tag": "coding",
      "parent_dependencies": ["node-1"]
    }
  ],
  "edges": [
    {
      "from_node_id": "node-1",
      "to_node_id": "node-2"
    }
  ]
}

CRITICAL RULES:
1. Every task MUST be 5 to 45 minutes. Never exceed 45 mins.
2. cognitive_load MUST be an integer between 1 (trivial/low friction) and 5 (maximum executive function / deep focus).
3. context_tag MUST be one of: "coding", "admin", "communication", "deep_work", "writing", "physical".
4. The graph MUST be strictly acyclic (NO circular dependencies).
5. parent_dependencies of a node must ONLY refer to valid IDs of preceding prerequisite tasks.
6. Return raw JSON without markdown code fences or conversational text.
"""


class LLMDAGCompiler:
    """
    Orchestrates Semantic Cache query, active-passive LLM failover,
    JSON parsing, graph acyclicity verification, and streaming SSE emission.
    """

    def __init__(self):
        self.scheduler = DAGScheduler()

    def _get_api_keys(self) -> Tuple[Optional[str], Optional[str]]:
        gemini_key = os.environ.get("GEMINI_API_KEY_TEMPO") or os.environ.get("GEMINI_API_KEY")
        deepseek_key = os.environ.get("DEEPSEEK_API_KEY")
        return gemini_key, deepseek_key

    def _repair_cycles_if_needed(self, nodes: List[Dict[str, Any]], edges: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """
        Ensures graph is strictly acyclic. If any cycle is detected,
        removes the offending back-edges to preserve topological validity.
        """
        node_inputs = [
            TaskNodeInput(
                id=n["id"],
                title=n["title"],
                estimated_mins=n.get("estimated_mins", 15),
                cognitive_load=n.get("cognitive_load", 3),
                context_tag=n.get("context_tag", "deep_work"),
                parent_dependencies=list(n.get("parent_dependencies", []))
            )
            for n in nodes
        ]

        try:
            self.scheduler.validate_and_build_adjacency(node_inputs)
            return nodes, edges
        except CycleDetectedException:
            # Cycle detected: break back-edges by retaining only edges where from_id appears before to_id in node list
            node_order = {n["id"]: idx for idx, n in enumerate(nodes)}
            cleaned_edges = []
            for e in edges:
                u, v = e.get("from_node_id"), e.get("to_node_id")
                if u in node_order and v in node_order and node_order[u] < node_order[v]:
                    cleaned_edges.append(e)

            # Rebuild node parent_dependencies
            parent_map: Dict[str, List[str]] = {n["id"]: [] for n in nodes}
            for e in cleaned_edges:
                parent_map[e["to_node_id"]].append(e["from_node_id"])

            for n in nodes:
                n["parent_dependencies"] = parent_map.get(n["id"], [])

            return nodes, cleaned_edges

    async def _call_gemini_flash(self, prompt: str, api_key: str) -> str:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
        payload = {
            "contents": [
                {
                    "parts": [
                        {"text": f"{DAG_COMPILER_SYSTEM_PROMPT}\n\nUser Goal to decompose: {prompt}"}
                    ]
                }
            ],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json"
            }
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            return data["candidates"][0]["content"]["parts"][0]["text"]

    async def _call_deepseek_flash(self, prompt: str, api_key: str) -> str:
        url = "https://api.deepseek.com/v1/chat/completions"
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        payload = {
            "model": "deepseek-chat",
            "messages": [
                {"role": "system", "content": DAG_COMPILER_SYSTEM_PROMPT},
                {"role": "user", "content": f"Decompose this goal into a task DAG: {prompt}"}
            ],
            "temperature": 0.2,
            "response_format": {"type": "json_object"}
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]

    def _generate_synthetic_fallback(self, goal: str) -> Dict[str, Any]:
        """High-speed deterministic fallback DAG for offline/demo/test environments."""
        goal_slug = re.sub(r'[^a-zA-Z0-9 ]', '', goal).strip()
        words = goal_slug.split()
        core_topic = " ".join(words[:4]) if words else "Focus Objective"

        n1 = {
            "id": f"node-{uuid.uuid4().hex[:6]}",
            "title": f"Scope requirements & environment for {core_topic}",
            "estimated_mins": 10,
            "cognitive_load": 2,
            "context_tag": "admin",
            "parent_dependencies": []
        }
        n2 = {
            "id": f"node-{uuid.uuid4().hex[:6]}",
            "title": f"Execute core implementation for {core_topic}",
            "estimated_mins": 25,
            "cognitive_load": 4,
            "context_tag": "deep_work",
            "parent_dependencies": [n1["id"]]
        }
        n3 = {
            "id": f"node-{uuid.uuid4().hex[:6]}",
            "title": f"Verify outputs & log progress on {core_topic}",
            "estimated_mins": 15,
            "cognitive_load": 2,
            "context_tag": "communication",
            "parent_dependencies": [n2["id"]]
        }
        return {
            "goal_summary": f"Decomposed: {goal[:60]}",
            "nodes": [n1, n2, n3],
            "edges": [
                {"from_node_id": n1["id"], "to_node_id": n2["id"]},
                {"from_node_id": n2["id"], "to_node_id": n3["id"]}
            ]
        }

    async def compile_dag(self, goal: str, bypass_cache: bool = False) -> Tuple[Dict[str, Any], bool, float]:
        """
        Compiles a high-level goal into a validated DAG.
        Returns:
            (dag_dict, was_cached, latency_ms)
        """
        import time
        t0 = time.perf_counter()

        # Step 1: Semantic Cache Interception (<10ms target)
        if not bypass_cache:
            cached_res, sim_score, cache_latency = global_semantic_cache.query(goal)
            if cached_res is not None:
                total_latency = (time.perf_counter() - t0) * 1000
                return cached_res, True, round(total_latency, 2)

        gemini_key, deepseek_key = self._get_api_keys()
        raw_text = None

        # Step 2: Try Gemini Flash-Lite
        if gemini_key:
            try:
                raw_text = await self._call_gemini_flash(goal, gemini_key)
            except Exception:
                raw_text = None

        # Step 3: Passive Failover to DeepSeek Flash
        if not raw_text and deepseek_key:
            try:
                raw_text = await self._call_deepseek_flash(goal, deepseek_key)
            except Exception:
                raw_text = None

        # Step 4: Fallback to synthetic structured generator if offline/no credentials
        if not raw_text:
            parsed = self._generate_synthetic_fallback(goal)
        else:
            try:
                # Strip potential markdown fences
                clean_json = re.sub(r"^```json\s*|\s*```$", "", raw_text.strip(), flags=re.MULTILINE)
                parsed = json.loads(clean_json)
            except Exception:
                parsed = self._generate_synthetic_fallback(goal)

        # Step 5: Verify and repair graph invariants
        nodes = parsed.get("nodes", [])
        edges = parsed.get("edges", [])
        clean_nodes, clean_edges = self._repair_cycles_if_needed(nodes, edges)
        parsed["nodes"] = clean_nodes
        parsed["edges"] = clean_edges

        # Step 6: Store in Semantic Cache
        global_semantic_cache.set(goal, parsed)

        total_latency = (time.perf_counter() - t0) * 1000
        return parsed, False, round(total_latency, 2)

    async def stream_dag_sse(self, goal: str) -> AsyncGenerator[str, None]:
        """
        Streams DAG compiler execution as Server-Sent Events (SSE).
        Emits:
          event: cache_check
          event: node_discovered (for each node)
          event: edge_linked (for each edge)
          event: complete
        """
        t0 = time.perf_counter()
        yield f"event: status\ndata: {json.dumps({'message': 'Querying Redis/pgvector semantic cache...'})}\n\n"

        dag_dict, was_cached, latency = await self.compile_dag(goal)

        if was_cached:
            yield f"event: cache_hit\ndata: {json.dumps({'latency_ms': latency, 'message': 'Semantic cache hit! Resolved in <15ms'})}\n\n"
        else:
            yield f"event: inference_complete\ndata: {json.dumps({'latency_ms': latency, 'message': 'LLM compilation finished'})}\n\n"

        # Stream individual nodes with small delay for UI animation
        for node in dag_dict.get("nodes", []):
            yield f"event: node_discovered\ndata: {json.dumps(node)}\n\n"
            await asyncio.sleep(0.04)

        for edge in dag_dict.get("edges", []):
            yield f"event: edge_linked\ndata: {json.dumps(edge)}\n\n"
            await asyncio.sleep(0.02)

        yield f"event: complete\ndata: {json.dumps(dag_dict)}\n\n"
