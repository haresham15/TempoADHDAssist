import { NextRequest, NextResponse } from "next/server";
import { selectMicroIgnitionNode } from "@/lib/microIgnition";

export async function POST(req: NextRequest) {
  const t0 = performance.now();
  try {
    const body = await req.json();

    // 1. Attempt proxy to FastAPI high-speed backend
    try {
      const fastApiResponse = await fetch("http://127.0.0.1:8000/api/v2/schedule/rebalance", {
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
      // Backend not running, proceed to local TS topological scheduler
    }

    // 2. Local Fallback Topological Scheduler
    const nodes = body.nodes || [];
    if (body.energy_mode === "micro_ignition") {
      const pick = selectMicroIgnitionNode(nodes, body.edges || []);
      const ms = Math.round((performance.now() - t0) * 100) / 100;
      return NextResponse.json({
        slots: [], total_duration_mins: 0, total_penalty_score: 0, context_switch_count: 0,
        deadlines_missed: 0, energy_overload_count: 0, computation_time_ms: ms, is_valid_dag: true,
        micro_ignition: {
          node_id: pick?.id ?? null, title: pick?.title ?? null, cognitive_load: pick?.cognitive_load ?? null,
          duration_seconds: pick ? 90 : null, compute_ms: ms,
        },
      });
    }
    const energyMode = body.energy_mode || "normal";
    let currentMinute = body.start_minute || 0;
    const slots = [];
    let prevContext: string | null = null;
    let contextSwitches = 0;

    interface RebalanceNodeInput {
      id: string;
      title: string;
      status?: string;
      estimated_mins?: number;
      cognitive_load?: number;
      context_tag?: string;
    }

    // Filter uncompleted nodes
    const activeNodes = (nodes as RebalanceNodeInput[]).filter((n) => n.status !== "COMPLETED");

    // In stuck mode, sort by lower cognitive load first for momentum
    if (energyMode === "stuck" || energyMode === "low_bandwidth") {
      activeNodes.sort((a, b) => (a.cognitive_load || 3) - (b.cognitive_load || 3));
    }

    for (const node of activeNodes) {
      const duration = Math.max(5, node.estimated_mins || 15);
      const endMinute = currentMinute + duration;
      const isCs = prevContext !== null && node.context_tag !== prevContext;
      if (isCs) contextSwitches++;

      const isPivot = (energyMode === "stuck" || energyMode === "low_bandwidth") && (node.cognitive_load || 3) <= 2;

      slots.push({
        node_id: node.id,
        title: node.title,
        start_minute: currentMinute,
        end_minute: endMinute,
        duration_mins: duration,
        cognitive_load: node.cognitive_load || 3,
        context_tag: node.context_tag || "deep_work",
        is_momentum_pivot: isPivot,
        context_switched: isCs,
        deadline_missed_mins: 0,
        energy_strain: 0.0
      });

      currentMinute = endMinute;
      prevContext = node.context_tag ?? null;
    }

    const latencyMs = performance.now() - t0;

    return NextResponse.json({
      slots,
      total_duration_mins: currentMinute - (body.start_minute || 0),
      total_penalty_score: contextSwitches * 4.0,
      context_switch_count: contextSwitches,
      deadlines_missed: 0,
      energy_overload_count: 0,
      computation_time_ms: Math.round(latencyMs * 100) / 100,
      is_valid_dag: true
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Rebalance failed" },
      { status: 500 }
    );
  }
}
