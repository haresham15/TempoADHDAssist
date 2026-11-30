import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const t0 = performance.now();
  try {
    const body = await req.json();
    const goal = body.goal || "";

    // 1. Attempt proxy to FastAPI backend
    try {
      const fastApiResponse = await fetch("http://127.0.0.1:8000/api/v2/tasks/compile-dag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000)
      });
      if (fastApiResponse.ok) {
        const data = await fastApiResponse.json();
        return NextResponse.json(data);
      }
    } catch {
      // Backend not running, proceed to local generation
    }

    // 2. Local Fallback DAG Generator
    const n1Id = `node-${Math.random().toString(36).slice(2, 8)}`;
    const n2Id = `node-${Math.random().toString(36).slice(2, 8)}`;
    const n3Id = `node-${Math.random().toString(36).slice(2, 8)}`;

    const dag = {
      goal_summary: goal.slice(0, 60),
      nodes: [
        {
          id: n1Id,
          title: `Setup environment & scope: ${goal.slice(0, 30)}`,
          estimated_mins: 15,
          cognitive_load: 2,
          context_tag: "admin",
          parent_dependencies: []
        },
        {
          id: n2Id,
          title: `Execute core deliverable for: ${goal.slice(0, 30)}`,
          estimated_mins: 25,
          cognitive_load: 4,
          context_tag: "deep_work",
          parent_dependencies: [n1Id]
        },
        {
          id: n3Id,
          title: `Review outputs and communicate status`,
          estimated_mins: 15,
          cognitive_load: 2,
          context_tag: "communication",
          parent_dependencies: [n2Id]
        }
      ],
      edges: [
        { from_node_id: n1Id, to_node_id: n2Id },
        { from_node_id: n2Id, to_node_id: n3Id }
      ]
    };

    const latencyMs = performance.now() - t0;
    return NextResponse.json({
      dag,
      cached: false,
      latency_ms: Math.round(latencyMs * 100) / 100
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to compile DAG" },
      { status: 500 }
    );
  }
}
