import { NextRequest, NextResponse } from "next/server";
import { normalizeHypotheses } from "@/lib/missingData";

export async function POST(req: NextRequest) {
  const t0 = performance.now();
  try {
    const body = await req.json();
    const inbound = body.inbound_text || "";
    const relationship = typeof body.relationship === "string" ? body.relationship : "colleague";

    // 1. Attempt proxy to FastAPI backend
    try {
      const fastApiResponse = await fetch("http://127.0.0.1:8000/api/v2/comm/speculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(3000)
      });
      if (fastApiResponse.ok) {
        const data = await fastApiResponse.json();
        return NextResponse.json({
          ...data,
          missingDataHypotheses: normalizeHypotheses(data?.missing_data_hypotheses ?? data?.missingDataHypotheses),
        });
      }
    } catch {
      // Backend not running, proceed to local generation
    }

    // 2. Local Fallback Speculative Drafter
    const snippet = inbound.slice(0, 50).trim();
    const result = {
      triage: {
        urgency: 3,
        cognitive_friction: 4,
        required_action: "status_update",
        emotional_trigger_diagnosis: `Perceived urgency in ${relationship} communication triggering fear of conflict.`
      },
      trajectories: {
        accept: {
          draft: `Hi, thanks for reaching out regarding '${snippet}'. I am actively working on this and will have it ready for you shortly.`,
          injected_dag_tasks: [
            {
              title: `Complete requested deliverable: ${snippet}`,
              estimated_mins: 20,
              cognitive_load: 3,
              context_tag: "communication"
            }
          ]
        },
        defer: {
          draft: `Hi, thank you for your note about '${snippet}'. I am currently focused on a critical deadline, but I can address this tomorrow by 2:00 PM. Let me know if that works.`,
          suggested_new_deadline: "Tomorrow by 2:00 PM"
        },
        clarify: {
          draft: `Thanks for the message. To make sure I provide exactly what you need, could you clarify the primary deliverable and preferred deadline?`
        }
      },
      missingDataHypotheses: normalizeHypotheses(undefined),
      cached: false,
      latency_ms: Math.round((performance.now() - t0) * 100) / 100
    };

    return NextResponse.json(result);
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to speculate communication" },
      { status: 500 }
    );
  }
}
