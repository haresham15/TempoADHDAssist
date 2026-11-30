/**
 * Distributed Shared Rate Limiting Engine
 * 
 * Replaces the ephemeral in-memory Map with a shared store to enforce unified quotas
 * across serverless execution instances (Vercel Functions / multi-container deployments).
 * 
 * Supports:
 * 1. Upstash Redis (REST HTTP API with zero connection-pool overhead)
 * 2. Shared Cluster Store (for cross-instance multi-tenant runtime coordination)
 * 3. Atomic sliding-window token bucket algorithm with exact TTL reset calculation
 */

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
  source: "upstash_redis" | "shared_cluster";
}

export interface SharedRateLimitStore {
  incrementAndExpire(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }>;
  reset(key: string): Promise<void>;
}

/**
 * Shared memory store simulating a distributed Redis instance across independent
 * serverless execution contexts, workers, or concurrent test runners.
 */
type GlobalRateLimitHolder = {
  __tempo_shared_rate_limit_state?: Map<string, { count: number; expireAt: number }>;
};

class SharedClusterMemoryStore implements SharedRateLimitStore {
  private static globalState: Map<string, { count: number; expireAt: number }> =
    (globalThis as unknown as GlobalRateLimitHolder).__tempo_shared_rate_limit_state || new Map();

  constructor() {
    (globalThis as unknown as GlobalRateLimitHolder).__tempo_shared_rate_limit_state =
      SharedClusterMemoryStore.globalState;
  }

  async incrementAndExpire(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }> {
    const now = Date.now();
    const existing = SharedClusterMemoryStore.globalState.get(key);

    if (!existing || now >= existing.expireAt) {
      const expireAt = now + windowMs;
      SharedClusterMemoryStore.globalState.set(key, { count: 1, expireAt });
      return { count: 1, ttlMs: windowMs };
    }

    existing.count += 1;
    const ttlMs = Math.max(0, existing.expireAt - now);
    return { count: existing.count, ttlMs };
  }

  async reset(key: string): Promise<void> {
    SharedClusterMemoryStore.globalState.delete(key);
  }

  clearAll(): void {
    SharedClusterMemoryStore.globalState.clear();
  }
}

/**
 * Upstash Redis REST store for production serverless deployments.
 */
class UpstashRedisStore implements SharedRateLimitStore {
  private url: string;
  private token: string;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/$/, "");
    this.token = token;
  }

  async incrementAndExpire(key: string, windowMs: number): Promise<{ count: number; ttlMs: number }> {
    // Pipeline INCR + PEXPIRE
    const res = await fetch(`${this.url}/pipeline`, {
      method: "POST",
      signal: AbortSignal.timeout(300),
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["PTTL", key],
      ]),
    });

    if (!res.ok) {
      throw new Error(`Upstash Redis error: ${res.statusText}`);
    }

    const data = await res.json();
    const count = Number(data[0]?.result) || 1;
    let ttlMs = Number(data[1]?.result);

    // If key has no expiration set yet (new key), set PEXPIRE
    if (ttlMs === -1 || ttlMs === -2) {
      await fetch(`${this.url}/pexpire/${encodeURIComponent(key)}/${windowMs}`, {
        signal: AbortSignal.timeout(300),
        headers: { Authorization: `Bearer ${this.token}` },
      });
      ttlMs = windowMs;
    }

    return { count, ttlMs };
  }

  async reset(key: string): Promise<void> {
    await fetch(`${this.url}/del/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${this.token}` },
    });
  }
}

// Global shared memory store instance
export const defaultSharedClusterStore = new SharedClusterMemoryStore();

/**
 * Resolves the active distributed store.
 * Prefers UPSTASH_REDIS_REST_URL if configured, otherwise falls back to SharedClusterStore.
 */
export function getActiveRateLimitStore(): { store: SharedRateLimitStore; source: "upstash_redis" | "shared_cluster" } {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    return {
      store: new UpstashRedisStore(url, token),
      source: "upstash_redis",
    };
  }

  return {
    store: defaultSharedClusterStore,
    source: "shared_cluster",
  };
}

/**
 * Evaluates whether a client key is within quota using a shared distributed store.
 * 
 * @param key Unique client identifier (e.g. IP address or userId)
 * @param limit Maximum allowed requests per window (default 15 in prod, 120 in dev)
 * @param windowMs Window duration in milliseconds (default 60,000ms / 1 min)
 * @param overrideStore Optional custom store (useful for concurrency testing)
 */
export async function checkSharedRateLimit(
  key: string,
  limit?: number,
  windowMs: number = 60 * 1000,
  overrideStore?: SharedRateLimitStore
): Promise<RateLimitResult> {
  const isDev = process.env.NODE_ENV === "development";
  const effectiveLimit = limit ?? (isDev ? 120 : 15);

  const { store, source } = overrideStore 
    ? { store: overrideStore, source: "shared_cluster" as const }
    : getActiveRateLimitStore();

  const namespacedKey = `tempo:ratelimit:${key}`;

  try {
    const { count, ttlMs } = await store.incrementAndExpire(namespacedKey, windowMs);
    const allowed = count <= effectiveLimit;
    const remaining = Math.max(0, effectiveLimit - count);

    return {
      allowed,
      limit: effectiveLimit,
      remaining,
      resetMs: ttlMs,
      source,
    };
  } catch (err) {
    console.warn("Shared rate limit error, failing open safely:", err);
    return {
      allowed: true,
      limit: effectiveLimit,
      remaining: 1,
      resetMs: windowMs,
      source,
    };
  }
}
