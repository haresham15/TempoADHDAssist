import { MicroIgnitionResponseSchema } from "@/lib/schemas/v5_1";
import type { z } from "zod";

export type MicroIgnitionResponse = z.infer<typeof MicroIgnitionResponseSchema>;

const LRU_MAX = 500;
const TTL_SECONDS = 604800;
const lru = new Map<string, MicroIgnitionResponse>();

export function normalizeIgnitionKey(task: string): string {
  return (
    "ignition:v1:" +
    task
      .toLowerCase()
      .normalize("NFKC")
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300)
  );
}

function lruSet(key: string, value: MicroIgnitionResponse) {
  lru.delete(key);
  lru.set(key, value);
  if (lru.size > LRU_MAX) {
    const oldest = lru.keys().next().value;
    if (oldest !== undefined) lru.delete(oldest);
  }
}

function upstash(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export async function getIgnition(key: string): Promise<MicroIgnitionResponse | null> {
  const local = lru.get(key);
  if (local) return local;
  const cfg = upstash();
  if (!cfg) return null;
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["GET", key]),
      signal: AbortSignal.timeout(300),
    });
    if (!res.ok) return null;
    const { result } = (await res.json()) as { result?: unknown };
    if (typeof result !== "string") return null;
    const parsed = MicroIgnitionResponseSchema.safeParse(JSON.parse(result));
    if (!parsed.success) return null;
    lruSet(key, parsed.data);
    return parsed.data;
  } catch {
    return null;
  }
}

export async function setIgnition(key: string, value: MicroIgnitionResponse): Promise<void> {
  lruSet(key, value);
  const cfg = upstash();
  if (!cfg) return;
  try {
    // Fire-and-forget: the caller never waits on Redis.
    void fetch(cfg.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["SET", key, JSON.stringify(value), "EX", TTL_SECONDS]),
      signal: AbortSignal.timeout(300),
    }).catch(() => {});
  } catch {
    /* swallowed */
  }
}

export const IGNITION_PERMISSION_TO_STOP = "Stopping at 90 seconds still counts. You started.";

export function fallbackIgnition(task: string): MicroIgnitionResponse {
  return {
    granularity: "micro_ignition",
    ignitionAction: `Open what you need for "${task.slice(0, 60)}" and do the clumsiest possible first step until the chime.`,
    permissionToStop: IGNITION_PERMISSION_TO_STOP,
    durationSeconds: 90,
    recommendedSide: "brown_noise",
  };
}
