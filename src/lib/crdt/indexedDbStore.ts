/**
 * Local-First IndexedDB Store with LWW-Element-Set CRDT Resolution.
 * Eliminates network wait times on UI mutations (<5ms p99 locally).
 * Persists tasks, edges, and an asynchronous outgoing mutation queue.
 */

import { HLCTimestamp } from "./hlc";

export interface LocalTaskNode {
  id: string;
  user_id?: string;
  parent_goal_id?: string;
  title: string;
  status: "PENDING" | "ACTIVE" | "COMPLETED" | "DEFERRED";
  estimated_mins: number;
  cognitive_load: number; // 1 to 5
  context_tag: string;
  parent_dependencies?: string[];
  scheduled_start?: string;
  deadline?: string;
  deadline_mins?: number;
  hlc_timestamp: string;
  is_deleted?: boolean;
  updated_at?: string;
}

export interface LocalTaskEdge {
  from_node_id: string;
  to_node_id: string;
  hlc_timestamp: string;
  user_id?: string;
  is_deleted?: boolean;
}

export interface QueuedMutation {
  id: string;
  type: "TASK_NODE" | "TASK_EDGE";
  recordId: string;
  payload: LocalTaskNode | LocalTaskEdge;
  hlc_timestamp: string;
  queued_at: number;
}

const DB_NAME = "tempo_v2_local_first_db";
const DB_VERSION = 2;

class IndexedDBStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private async getDB(): Promise<IDBDatabase> {
    if (typeof window === "undefined") {
      throw new Error("IndexedDB is only accessible in browser runtime.");
    }
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        if (!db.objectStoreNames.contains("task_nodes")) {
          const nodeStore = db.createObjectStore("task_nodes", { keyPath: "id" });
          nodeStore.createIndex("status", "status", { unique: false });
          nodeStore.createIndex("hlc_timestamp", "hlc_timestamp", { unique: false });
        }

        if (!db.objectStoreNames.contains("task_edges")) {
          const edgeStore = db.createObjectStore("task_edges", { keyPath: ["from_node_id", "to_node_id"] });
          edgeStore.createIndex("from_node_id", "from_node_id", { unique: false });
        }

        if (!db.objectStoreNames.contains("mutation_queue")) {
          const queueStore = db.createObjectStore("mutation_queue", { keyPath: "id" });
          queueStore.createIndex("queued_at", "queued_at", { unique: false });
        }

        if (!db.objectStoreNames.contains("user_prefs")) {
          db.createObjectStore("user_prefs", { keyPath: "key" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    return this.dbPromise;
  }

  /**
   * Puts or updates a task node locally (<5ms) using LWW conflict resolution.
   */
  async putTaskNode(node: LocalTaskNode): Promise<{ applied: boolean; current: LocalTaskNode }> {
    const t0 = performance.now();
    const db = await this.getDB();

    return new Promise((resolve, reject) => {
      const tx = db.transaction(["task_nodes", "mutation_queue"], "readwrite");
      const nodeStore = tx.objectStore("task_nodes");
      const queueStore = tx.objectStore("mutation_queue");

      const getReq = nodeStore.get(node.id);

      getReq.onsuccess = () => {
        const existing = getReq.result as LocalTaskNode | undefined;
        let shouldApply = true;

        if (existing?.hlc_timestamp) {
          const existingHLC = HLCTimestamp.parse(existing.hlc_timestamp);
          const incomingHLC = HLCTimestamp.parse(node.hlc_timestamp);
          shouldApply = incomingHLC.isGreaterThan(existingHLC);
        }

        if (shouldApply) {
          nodeStore.put(node);
          // Queue mutation for asynchronous background sync
          const mutation: QueuedMutation = {
            id: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: "TASK_NODE",
            recordId: node.id,
            payload: node,
            hlc_timestamp: node.hlc_timestamp,
            queued_at: Date.now()
          };
          queueStore.put(mutation);
        }

        tx.oncomplete = () => {
          const duration = performance.now() - t0;
          if (duration > 15) {
            console.warn(`[LocalFirst] Slow IndexedDB put: ${duration.toFixed(2)}ms`);
          }
          resolve({
            applied: shouldApply,
            current: shouldApply ? node : (existing || node)
          });
        };

        tx.onerror = () => reject(tx.error);
      };

      getReq.onerror = () => reject(getReq.error);
    });
  }

  /**
   * Fetches all active non-deleted task nodes from IndexedDB.
   */
  async getAllTaskNodes(): Promise<LocalTaskNode[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("task_nodes", "readonly");
      const store = tx.objectStore("task_nodes");
      const request = store.getAll();

      request.onsuccess = () => {
        const nodes = (request.result as LocalTaskNode[]).filter(n => !n.is_deleted);
        resolve(nodes);
      };
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Puts a DAG dependency edge.
   */
  async putTaskEdge(edge: LocalTaskEdge): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["task_edges", "mutation_queue"], "readwrite");
      const edgeStore = tx.objectStore("task_edges");
      const queueStore = tx.objectStore("mutation_queue");

      edgeStore.put(edge);
      queueStore.put({
        id: `mut-edge-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: "TASK_EDGE",
        recordId: `${edge.from_node_id}->${edge.to_node_id}`,
        payload: edge,
        hlc_timestamp: edge.hlc_timestamp,
        queued_at: Date.now()
      });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Fetches all task edges.
   */
  async getAllTaskEdges(): Promise<LocalTaskEdge[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("task_edges", "readonly");
      const store = tx.objectStore("task_edges");
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result as LocalTaskEdge[]);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Retrieves pending queued mutations to sync to the server.
   */
  async getQueuedMutations(): Promise<QueuedMutation[]> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("mutation_queue", "readonly");
      const store = tx.objectStore("mutation_queue");
      const request = store.getAll();

      request.onsuccess = () => resolve(request.result as QueuedMutation[]);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Acknowledges and removes flushed mutations from the local queue.
   */
  async clearQueuedMutations(mutationIds: string[]): Promise<void> {
    if (mutationIds.length === 0) return;
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("mutation_queue", "readwrite");
      const store = tx.objectStore("mutation_queue");

      for (const id of mutationIds) {
        store.delete(id);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /** Reads a local preference (v5.1 user_prefs store). */
  async getPref<T>(key: string): Promise<T | undefined> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction("user_prefs", "readonly").objectStore("user_prefs").get(key);
      req.onsuccess = () => resolve((req.result as { key: string; value: T } | undefined)?.value);
      req.onerror = () => reject(req.error);
    });
  }

  /** Writes a local preference (v5.1 user_prefs store). */
  async putPref(key: string, value: unknown): Promise<void> {
    const db = await this.getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("user_prefs", "readwrite");
      tx.objectStore("user_prefs").put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

export const localStore = new IndexedDBStore();
