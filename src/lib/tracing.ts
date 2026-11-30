/**
 * OpenTelemetry Pipeline Tracing Engine
 * 
 * Provides W3C Trace Context and OpenTelemetry-compatible distributed tracing
 * for Tempo's cognitive execution pipeline.
 * 
 * Traces each stage of the pipeline as distinct spans:
 * 1. safety_gate (Tier 1 regex + Tier 2 classifier)
 * 2. injection_guard (Untrusted third-party text injection checks)
 * 3. retrieval (Safe-state RAG memory & pgvector semantic embedding search)
 * 4. generation (LLM inference across DeepSeek/Gemini dual-provider failover)
 * 5. validation (Zod schema validation & self-correction retry)
 */

import crypto from "crypto";

export type SpanAttributePrimitive = string | number | boolean | null | undefined;
export type SpanAttributes = Record<string, SpanAttributePrimitive>;

export interface SpanEvent {
  name: string;
  timeUnixMs: number;
  attributes?: SpanAttributes;
}

export interface OpenTelemetrySpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: "INTERNAL" | "SERVER" | "CLIENT";
  startTimeMs: number;
  endTimeMs: number;
  durationMs: number;
  attributes: SpanAttributes;
  status: {
    code: "UNSET" | "OK" | "ERROR";
    message?: string;
  };
  events: SpanEvent[];
}

export class Span {
  public readonly traceId: string;
  public readonly spanId: string;
  public readonly parentSpanId?: string;
  public readonly name: string;
  public readonly kind: "INTERNAL" | "SERVER" | "CLIENT";
  public readonly startTimeMs: number;
  public endTimeMs: number = 0;
  public durationMs: number = 0;
  public attributes: SpanAttributes = {};
  public status: { code: "UNSET" | "OK" | "ERROR"; message?: string } = { code: "OK" };
  public events: SpanEvent[] = [];

  constructor(traceId: string, name: string, parentSpanId?: string, kind: "INTERNAL" | "SERVER" | "CLIENT" = "INTERNAL") {
    this.traceId = traceId;
    this.spanId = crypto.randomBytes(8).toString("hex");
    this.parentSpanId = parentSpanId;
    this.name = name;
    this.kind = kind;
    this.startTimeMs = Date.now();
  }

  setAttribute(key: string, value: SpanAttributePrimitive): this {
    if (value !== undefined) {
      this.attributes[key] = value;
    }
    return this;
  }

  setAttributes(attrs: SpanAttributes): this {
    Object.entries(attrs).forEach(([k, v]) => this.setAttribute(k, v));
    return this;
  }

  addEvent(name: string, attributes?: SpanAttributes): this {
    this.events.push({
      name,
      timeUnixMs: Date.now(),
      attributes,
    });
    return this;
  }

  setStatus(code: "OK" | "ERROR", message?: string): this {
    this.status = { code, message };
    return this;
  }

  end(): OpenTelemetrySpan {
    this.endTimeMs = Date.now();
    this.durationMs = Math.max(0, this.endTimeMs - this.startTimeMs);
    return this.toJSON();
  }

  toJSON(): OpenTelemetrySpan {
    return {
      traceId: this.traceId,
      spanId: this.spanId,
      parentSpanId: this.parentSpanId,
      name: this.name,
      kind: this.kind,
      startTimeMs: this.startTimeMs,
      endTimeMs: this.endTimeMs || Date.now(),
      durationMs: this.durationMs || Math.max(0, Date.now() - this.startTimeMs),
      attributes: { ...this.attributes },
      status: { ...this.status },
      events: [...this.events],
    };
  }
}

export class PipelineTracer {
  public readonly traceId: string;
  public readonly rootSpanId: string;
  public readonly spans: OpenTelemetrySpan[] = [];

  constructor(existingTraceId?: string) {
    this.traceId = existingTraceId || crypto.randomBytes(16).toString("hex");
    this.rootSpanId = crypto.randomBytes(8).toString("hex");
  }

  /**
   * Generates a W3C Trace Context traceparent header value
   * Format: version-trace_id-parent_id-trace_flags (e.g. 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01)
   */
  getW3CTraceparent(): string {
    return `00-${this.traceId}-${this.rootSpanId}-01`;
  }

  /**
   * Starts a span, records execution, and automatically tracks duration and status.
   */
  async traceStage<T>(
    stageName: "safety_gate" | "injection_guard" | "retrieval" | "generation" | "validation" | string,
    operation: (span: Span) => Promise<T> | T,
    initialAttributes: SpanAttributes = {}
  ): Promise<T> {
    const span = new Span(this.traceId, stageName, this.rootSpanId, "INTERNAL");
    span.setAttributes(initialAttributes);

    try {
      const result = await operation(span);
      span.setStatus("OK");
      this.spans.push(span.end());
      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const errName = err instanceof Error ? err.name : "Error";
      span.setStatus("ERROR", msg);
      span.setAttribute("error.type", errName);
      span.setAttribute("error.message", msg);
      this.spans.push(span.end());
      throw err;
    }
  }

  /**
   * Exports full telemetry summary for observability.
   */
  getTraceSummary() {
    const totalDurationMs = this.spans.reduce((sum, s) => sum + s.durationMs, 0);
    return {
      traceId: this.traceId,
      rootSpanId: this.rootSpanId,
      traceparent: this.getW3CTraceparent(),
      spanCount: this.spans.length,
      totalDurationMs,
      spans: this.spans,
    };
  }
}

/**
 * Creates a new pipeline tracer for an incoming request.
 */
export function createPipelineTracer(req?: Request): PipelineTracer {
  let traceId: string | undefined;
  if (req) {
    const traceparent = req.headers.get("traceparent");
    if (traceparent) {
      const parts = traceparent.split("-");
      if (parts.length === 4 && parts[1]?.length === 32) {
        traceId = parts[1];
      }
    }
  }
  return new PipelineTracer(traceId);
}
