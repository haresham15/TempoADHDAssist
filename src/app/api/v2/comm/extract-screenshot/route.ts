import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/rateLimit";
import { checkSharedRateLimit } from "@/lib/sharedRateLimit";
import { createPipelineTracer } from "@/lib/tracing";
import {
  ScreenshotExtractRequestSchema,
  ScreenshotExtractResponseSchema,
} from "@/lib/schemas/v5_1";
import { decodedBytes, OCR_SYSTEM_PROMPT, OCR_RESPONSE_JSON_SCHEMA } from "@/lib/ocr";

export const maxDuration = 30;

const MAX_DECODED_BYTES = 5 * 1024 * 1024;
const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent";

// LLM output only: traceId is added by the route. Bad enum -> "unknown";
// bad platformHint is dropped rather than failing the whole read.
const LlmOutputSchema = ScreenshotExtractResponseSchema.omit({ traceId: true }).extend({
  senderContext: ScreenshotExtractResponseSchema.shape.senderContext.catch("unknown"),
  platformHint: ScreenshotExtractResponseSchema.shape.platformHint.catch(undefined),
});

// This route never runs safety/injection logic or the RSD drafter: the
// extracted text is untrusted and is gated downstream in /api/rsd-buffer.
export async function POST(req: Request) {
  const tracer = createPipelineTracer(req);
  const traceHeaders = {
    "X-Tempo-Trace-Id": tracer.traceId,
    traceparent: tracer.getW3CTraceparent(),
  };

  const rl = await checkSharedRateLimit("ocr:" + getClientIp(req));
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please take a moment and try again later.", traceId: tracer.traceId },
      {
        status: 429,
        headers: { ...traceHeaders, "Retry-After": Math.ceil(rl.resetMs / 1000).toString() },
      }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = ScreenshotExtractRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_request", message: "Unsupported or missing screenshot.", traceId: tracer.traceId },
      { status: 400, headers: traceHeaders }
    );
  }
  const { imageBase64, mimeType } = parsed.data;
  if (decodedBytes(imageBase64) > MAX_DECODED_BYTES) {
    return NextResponse.json(
      { error: "payload_too_large", message: "Screenshot is over 5MB.", traceId: tracer.traceId },
      { status: 413, headers: traceHeaders }
    );
  }

  try {
    // Read env at request time, not module load.
    const apiKey = process.env.GEMINI_API_KEY_TEMPO ?? process.env.GEMINI_API_KEY;
    const out = await tracer.traceStage(
      "vision_ocr",
      async (span) => {
        if (!apiKey) throw new Error("ocr_no_key");
        const res = await fetch(GEMINI_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: AbortSignal.timeout(4000),
          body: JSON.stringify({
            system_instruction: { parts: [{ text: OCR_SYSTEM_PROMPT }] },
            contents: [
              {
                role: "user",
                parts: [
                  { text: "Transcribe the inbound message in this screenshot." },
                  { inlineData: { mimeType, data: imageBase64 } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseJsonSchema: OCR_RESPONSE_JSON_SCHEMA,
              thinkingConfig: { thinkingBudget: 0 },
            },
          }),
        });
        if (!res.ok) throw new Error(`ocr_upstream_${res.status}`);
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text !== "string") throw new Error("ocr_empty_response");
        // JSON.parse (not parseJsonFromLLM): that helper console.errors the full
        // content on failure, and extractedText must never be logged.
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          throw new Error("ocr_bad_json");
        }
        const checked = LlmOutputSchema.safeParse(raw);
        if (!checked.success) throw new Error("ocr_invalid_output");
        span.setAttribute("ocr.text_length", checked.data.extractedText.length);
        return checked.data;
      },
      { "ocr.model": "gemini-2.5-flash", "ocr.image_bytes": decodedBytes(imageBase64) }
    );

    return NextResponse.json(
      { ...out, traceId: tracer.traceId, trace: tracer.getTraceSummary() },
      { status: 200, headers: traceHeaders }
    );
  } catch {
    return NextResponse.json(
      {
        error: "ocr_unavailable",
        message: "Couldn't read that screenshot — paste the text instead.",
        traceId: tracer.traceId,
        trace: tracer.getTraceSummary(),
      },
      { status: 503, headers: traceHeaders }
    );
  }
}
