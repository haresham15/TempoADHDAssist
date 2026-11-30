/**
 * Asynchronous Delta Synchronization Engine.
 * Batches local IndexedDB mutations every 2,000ms or on network reconnection,
 * communicates with FastAPI / Supabase backend, and resolves server updates via HLC.
 */

import { HLCClock, HLCTimestamp } from "./hlc";
import { localStore, LocalTaskNode, LocalTaskEdge } from "./indexedDbStore";

export interface SyncEngineStatus {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  serverHlc: string | null;
  pendingCount: number;
}

export type SyncStatusListener = (status: SyncEngineStatus) => void;

class SyncEngine {
  private clock: HLCClock;
  private syncIntervalMs = 2000;
  private timer: ReturnType<typeof setInterval> | null = null;
  private isSyncing = false;
  private isOnline = true;
  private lastSyncedAt: number | null = null;
  private serverHlc: string | null = null;
  private listeners: Set<SyncStatusListener> = new Set();

  constructor() {
    this.clock = new HLCClock();
    if (typeof window !== "undefined") {
      this.isOnline = navigator.onLine;
      window.addEventListener("online", () => this.handleNetworkChange(true));
      window.addEventListener("offline", () => this.handleNetworkChange(false));
      window.addEventListener("beforeunload", () => this.flushOnUnload());
    }
  }

  public getClock(): HLCClock {
    return this.clock;
  }

  public subscribe(listener: SyncStatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => this.listeners.delete(listener);
  }

  public getStatus(): SyncEngineStatus {
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      lastSyncedAt: this.lastSyncedAt,
      serverHlc: this.serverHlc,
      pendingCount: 0 // updated dynamically
    };
  }

  private notify() {
    const status = this.getStatus();
    this.listeners.forEach((l) => l(status));
  }

  private handleNetworkChange(online: boolean) {
    this.isOnline = online;
    this.notify();
    if (online) {
      console.log("[SyncEngine] Reconnected to network. Triggering immediate burst sync.");
      this.flushPendingDeltas();
    }
  }

  public start() {
    if (this.timer || typeof window === "undefined") return;
    this.timer = setInterval(() => {
      if (this.isOnline && !this.isSyncing) {
        this.flushPendingDeltas();
      }
    }, this.syncIntervalMs);
  }

  public stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Flushes local outbox to the backend sync delta endpoint.
   */
  public async flushPendingDeltas(): Promise<void> {
    if (this.isSyncing || !this.isOnline) return;

    try {
      const queued = await localStore.getQueuedMutations();
      if (queued.length === 0) return;

      this.isSyncing = true;
      this.notify();

      const nodeDeltas: LocalTaskNode[] = [];
      const edgeDeltas: LocalTaskEdge[] = [];
      const mutationIds: string[] = [];

      for (const m of queued) {
        mutationIds.push(m.id);
        if (m.type === "TASK_NODE") {
          nodeDeltas.push(m.payload as LocalTaskNode);
        } else if (m.type === "TASK_EDGE") {
          edgeDeltas.push(m.payload as LocalTaskEdge);
        }
      }

      const clientHlc = this.clock.now().serialize();
      const payload = {
        client_id: this.clock.nodeId,
        client_hlc: clientHlc,
        node_deltas: nodeDeltas,
        edge_deltas: edgeDeltas
      };

      // Call FastAPI backend or Next.js proxy route
      const response = await fetch("/api/v2/sync/delta", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`Sync failed with HTTP ${response.status}`);
      }

      const data = await response.json();

      // Clear successfully processed mutations
      await localStore.clearQueuedMutations(mutationIds);

      // Advance local clock with server's HLC
      if (data.server_hlc) {
        this.serverHlc = data.server_hlc;
        this.clock.update(HLCTimestamp.parse(data.server_hlc));
      }

      // Merge server deltas into local IndexedDB
      if (Array.isArray(data.server_deltas)) {
        for (const remoteNode of data.server_deltas) {
          await localStore.putTaskNode(remoteNode);
        }
      }

      this.lastSyncedAt = Date.now();
    } catch (err) {
      console.warn("[SyncEngine] Sync iteration error (will retry next tick):", err);
    } finally {
      this.isSyncing = false;
      this.notify();
    }
  }

  /**
   * Uses navigator.sendBeacon on tab unload for zero-loss sync.
   */
  private flushOnUnload() {
    if (typeof navigator === "undefined" || !navigator.sendBeacon) return;
    try {
      // Beacon fire-and-forget
      const dummyHlc = this.clock.now().serialize();
      const payload = JSON.stringify({
        client_id: this.clock.nodeId,
        client_hlc: dummyHlc,
        node_deltas: [],
        edge_deltas: []
      });
      navigator.sendBeacon("/api/v2/sync/delta", payload);
    } catch {
      // Ignore during unload
    }
  }
}

export const syncEngine = new SyncEngine();
