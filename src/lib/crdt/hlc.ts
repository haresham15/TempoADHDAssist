/**
 * Hybrid Logical Clock (HLC) Implementation in TypeScript.
 * Enforces monotonic causal ordering across distributed clients and the server:
 *   HLC = (physical_time_ms, logical_counter, client_node_id)
 * Serialized as '<epoch_ms>:<counter>:<node_id>'
 */

export class HLCTimestamp {
  readonly millis: number;
  readonly counter: number;
  readonly nodeId: string;

  constructor(millis: number, counter: number, nodeId: string) {
    this.millis = Math.floor(millis);
    this.counter = Math.floor(counter);
    this.nodeId = String(nodeId);
  }

  static parse(raw: string): HLCTimestamp {
    const parts = raw.split(":");
    if (parts.length !== 3) {
      throw new Error(`Invalid HLC timestamp: '${raw}'. Expected 'millis:counter:nodeId'`);
    }
    return new HLCTimestamp(parseInt(parts[0], 10), parseInt(parts[1], 10), parts[2]);
  }

  serialize(): string {
    return `${this.millis}:${this.counter}:${this.nodeId}`;
  }

  toString(): string {
    return this.serialize();
  }

  compareTo(other: HLCTimestamp): number {
    if (this.millis !== other.millis) {
      return this.millis < other.millis ? -1 : 1;
    }
    if (this.counter !== other.counter) {
      return this.counter < other.counter ? -1 : 1;
    }
    if (this.nodeId !== other.nodeId) {
      return this.nodeId < other.nodeId ? -1 : 1;
    }
    return 0;
  }

  isLessThan(other: HLCTimestamp): boolean {
    return this.compareTo(other) < 0;
  }

  isGreaterThan(other: HLCTimestamp): boolean {
    return this.compareTo(other) > 0;
  }

  equals(other: HLCTimestamp): boolean {
    return this.compareTo(other) === 0;
  }
}

export class HLCClock {
  readonly nodeId: string;
  private latestMillis: number;
  private counter: number;

  constructor(nodeId?: string) {
    this.nodeId = nodeId || (typeof window !== "undefined" && window.crypto?.randomUUID ? `web-${window.crypto.randomUUID().slice(0, 8)}` : `node-${Math.random().toString(36).substring(2, 9)}`);
    this.latestMillis = Date.now();
    this.counter = 0;
  }

  now(): HLCTimestamp {
    const physicalNow = Date.now();
    if (physicalNow > this.latestMillis) {
      this.latestMillis = physicalNow;
      this.counter = 0;
    } else {
      this.counter += 1;
    }
    return new HLCTimestamp(this.latestMillis, this.counter, this.nodeId);
  }

  update(remoteHlc: HLCTimestamp): HLCTimestamp {
    const physicalNow = Date.now();
    const maxMillis = Math.max(this.latestMillis, remoteHlc.millis, physicalNow);

    if (maxMillis === this.latestMillis && maxMillis === remoteHlc.millis) {
      this.counter = Math.max(this.counter, remoteHlc.counter) + 1;
    } else if (maxMillis === this.latestMillis) {
      this.counter += 1;
    } else if (maxMillis === remoteHlc.millis) {
      this.counter = remoteHlc.counter + 1;
    } else {
      this.counter = 0;
    }

    this.latestMillis = maxMillis;
    return new HLCTimestamp(this.latestMillis, this.counter, this.nodeId);
  }
}
