import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const t0 = performance.now();
  try {
    const body = await req.json();

    // 1. Attempt proxy to FastAPI backend
    try {
      const fastApiResponse = await fetch("http://127.0.0.1:8000/api/v2/sync/delta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(1500)
      });
      if (fastApiResponse.ok) {
        const data = await fastApiResponse.json();
        return NextResponse.json(data);
      }
    } catch {
      // Backend not running, proceed to local Next.js HLC resolver
    }

    // 2. Local Fallback Resolver
    const clientHlc = body.client_hlc || `${Date.now()}:0:unknown`;
    const parts = clientHlc.split(":");
    const clientMillis = parseInt(parts[0], 10) || Date.now();
    const serverMillis = Math.max(Date.now(), clientMillis);
    const serverHlc = `${serverMillis}:1:tempo-nextjs-edge`;

    const appliedNodes = ((body.node_deltas || []) as Array<{ id: string }>).map((n) => n.id);
    const appliedEdges = ((body.edge_deltas || []) as Array<{ from_node_id: string; to_node_id: string }>).map(
      (e) => `${e.from_node_id}->${e.to_node_id}`
    );

    const latencyMs = performance.now() - t0;

    return NextResponse.json({
      server_hlc: serverHlc,
      applied_node_ids: appliedNodes,
      rejected_node_ids: [],
      applied_edge_ids: appliedEdges,
      server_deltas: body.node_deltas || [],
      sync_latency_ms: Math.round(latencyMs * 100) / 100
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Sync failure" },
      { status: 500 }
    );
  }
}
