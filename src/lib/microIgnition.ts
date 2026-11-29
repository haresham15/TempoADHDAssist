/**
 * Deterministic 90-second "Ugh Wall" ignition pick: the lowest-load unlocked DAG root.
 * O(V+E), zero LLM calls. Mirrors backend `select_micro_ignition` in scheduler.py.
 * Order: min of (cognitive_load, estimated_mins, deadline_mins ?? +Inf, id).
 */
import type { LocalTaskNode, LocalTaskEdge } from "@/lib/crdt/indexedDbStore";

export function selectMicroIgnitionNode(
  nodes: LocalTaskNode[],
  edges: LocalTaskEdge[],
): LocalTaskNode | null {
  const live = new Map<string, LocalTaskNode>();
  for (const n of nodes) if (!n.is_deleted) live.set(n.id, n);

  const blocked = new Set<string>();
  for (const e of edges) {
    if (e.is_deleted) continue;
    const src = live.get(e.from_node_id);
    if (src && src.status !== "COMPLETED") blocked.add(e.to_node_id);
  }

  let best: LocalTaskNode | null = null;
  let bk: [number, number, number, string] | null = null;
  for (const n of live.values()) {
    if ((n.status !== "PENDING" && n.status !== "ACTIVE") || blocked.has(n.id)) continue;
    if ((n.parent_dependencies ?? []).some((p) => {
      const d = live.get(p);
      return d !== undefined && d.status !== "COMPLETED";
    })) continue;
    const k: [number, number, number, string] = [
      n.cognitive_load, n.estimated_mins, n.deadline_mins ?? Infinity, n.id,
    ];
    if (bk === null || less(k, bk)) { best = n; bk = k; }
  }
  return best;
}

function less(a: [number, number, number, string], b: [number, number, number, string]): boolean {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] as number) < (b[i] as number);
  }
  return a[3] < b[3];
}
