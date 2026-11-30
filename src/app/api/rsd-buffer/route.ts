import { NextResponse } from "next/server";
import { parseJsonFromLLM } from "@/lib/utils";
import { getClientIp } from "@/lib/rateLimit";
import { checkSharedRateLimit } from "@/lib/sharedRateLimit";
import { evaluateSafetyEnsemble } from "@/lib/safetyClassifier";
import { checkPromptInjection } from "@/lib/injectionGuard";
import { createPipelineTracer } from "@/lib/tracing";
import { RsdOutputSchema } from "@/lib/schemas";
import { RsdBufferRequestV51Schema, DEFAULT_MISSING_DATA_HYPOTHESES } from "@/lib/schemas/v5_1";
import { normalizeHypotheses } from "@/lib/missingData";

export const maxDuration = 60; // Allow up to 60s for Vercel Serverless Function

const MAX_INPUT_LENGTH = 4000;

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const tracer = createPipelineTracer(req);

  // Distributed Shared Rate Limiting (WS3)
  const rateLimitResult = await checkSharedRateLimit(ip);
  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      {
        error: "Too many requests. Please take a moment and try again later.",
        rateLimit: {
          remaining: rateLimitResult.remaining,
          resetMs: rateLimitResult.resetMs,
          source: rateLimitResult.source,
        },
      },
      {
        status: 429,
        headers: {
          "X-Tempo-Trace-Id": tracer.traceId,
          "traceparent": tracer.getW3CTraceparent(),
          "Retry-After": Math.ceil(rateLimitResult.resetMs / 1000).toString(),
        },
      }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawMessage = body?.message;

    // 1. Validation: check presence and length
    if (!rawMessage || typeof rawMessage !== "string" || !rawMessage.trim()) {
      return NextResponse.json(
        { error: "Please enter a message to review." },
        { status: 400 }
      );
    }

    const message = rawMessage.trim();
    const inputModality = RsdBufferRequestV51Schema.shape.inputModality.catch("text").parse(body?.inputModality);
    if (message.length > MAX_INPUT_LENGTH) {
      return NextResponse.json(
        { error: `Message exceeds the ${MAX_INPUT_LENGTH.toLocaleString()} character limit.` },
        { status: 400 }
      );
    }

    // ------------------------------------------------------------------------
    // SPAN 1: safety_gate (Tier 1 Deterministic Regex + Tier 2 Classifier)
    // ------------------------------------------------------------------------
    const safety = await tracer.traceStage("safety_gate", async (span) => {
      const ensemble = evaluateSafetyEnsemble(message);
      span.setAttribute("input.modality", inputModality);
      span.setAttribute("safety.is_crisis", ensemble.isCrisis);
      span.setAttribute("safety.method", ensemble.method);
      span.setAttribute("safety.risk_score", ensemble.riskScore);
      span.setAttribute("safety.tier1_regex", ensemble.regexFlag);
      span.setAttribute("safety.tier2_classifier", ensemble.classifierFlag);
      return ensemble;
    });

    if (safety.isCrisis) {
      return NextResponse.json(
        {
          isCrisis: true,
          trace: tracer.getTraceSummary(),
        },
        {
          headers: {
            "X-Tempo-Trace-Id": tracer.traceId,
            "traceparent": tracer.getW3CTraceparent(),
          },
        }
      );
    }

    // ------------------------------------------------------------------------
    // SPAN 2: injection_guard (Untrusted Third-Party Prompt Injection Defense)
    // ------------------------------------------------------------------------
    const injectionCheck = await tracer.traceStage("injection_guard", async (span) => {
      const check = checkPromptInjection(message);
      span.setAttribute("injection.is_malicious", check.isMalicious);
      span.setAttribute("injection.risk_score", check.riskScore);
      if (check.threatType) span.setAttribute("injection.threat_type", check.threatType);
      if (check.reason) span.setAttribute("injection.reason", check.reason);
      return check;
    });

    if (injectionCheck.isMalicious) {
      return NextResponse.json(
        {
          error: "Security Alert: Untrusted prompt injection or system override detected in input text.",
          isMalicious: true,
          threatType: injectionCheck.threatType,
          reason: injectionCheck.reason,
          trace: tracer.getTraceSummary(),
        },
        {
          status: 400,
          headers: {
            "X-Tempo-Trace-Id": tracer.traceId,
            "traceparent": tracer.getW3CTraceparent(),
          },
        }
      );
    }

    // ------------------------------------------------------------------------
    // SPAN 3: retrieval (Safe-State RAG Memory Context & Anchor Retrieval)
    // ------------------------------------------------------------------------
    const { memoryContextPrompt, defaultAnchor } = await tracer.traceStage(
      "retrieval",
      async (span) => {
        const relationshipContext = body?.relationshipContext;
        let memPrompt = "";
        let anchor = "";

        if (
          relationshipContext &&
          typeof relationshipContext === "string" &&
          relationshipContext.toLowerCase() !== "general"
        ) {
          const relKey = relationshipContext.toLowerCase().replace(/\s+/g, "_");
          const relationshipDefaults: Record<string, string> = {
            manager:
              "In manager communications, brevity almost always reflects rushing between meetings or context-switching, not dissatisfaction with your work.",
            colleague:
              "In workplace communications, short replies usually mean a tight deadline or high message volume, not criticism of you.",
            boss_colleague:
              "In workplace communications, brevity almost always reflects rushing between meetings, not criticism or dissatisfaction with your work.",
            partner:
              "In close relationships, distracted or terse replies are usually signs of fatigue or external stress, not a withdrawal of affection.",
            friend:
              "Friends often go quiet or send short replies when overwhelmed by their own obligations, not because they are pulling away from you.",
            family:
              "Family members often communicate in blunt shorthand habits without polish, without intending harm or rejection.",
          };

          anchor =
            relationshipDefaults[relKey] ||
            "Remember that brevity or delayed replies are usually about the other person's bandwidth, not their feelings toward you.";
          memPrompt = `\nRELATIONSHIP CONTEXT MEMORY:
The communication is with someone in the category: "${relationshipContext}".
Grounded historical truth: "${anchor}"
Include a 1-sentence "relationshipAnchor" in your JSON output grounded in this objective context to dismantle worst-case assumptions.`;
        }

        span.setAttribute("retrieval.category", relationshipContext || "general");
        span.setAttribute("retrieval.has_anchor", Boolean(anchor));
        span.setAttribute("retrieval.prompt_injected_length", memPrompt.length);

        return { memoryContextPrompt: memPrompt, defaultAnchor: anchor };
      }
    );

    // ------------------------------------------------------------------------
    // SPAN 4: generation (LLM Inference across Dual Providers with Failover)
    // ------------------------------------------------------------------------
    const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY_TEMPO || process.env.GEMINI_API_KEY;

    const { rawCompletion, providerUsed } = await tracer.traceStage(
      "generation",
      async (span) => {
        let completionText = "";
        let used = "heuristic-fallback";

        const deepseekSystemPrompt = `You are an empathetic communication coach. The user is experiencing Rejection Sensitive Dysphoria (RSD) after reading or drafting a high-emotion message.${memoryContextPrompt}
Respond in JSON format with:
1. "emotion": A warm, validating, one-line reflection of the feeling the user is experiencing. Do not use clinical, diagnostic, or therapeutic jargon.
2. "pattern": A concise (under 10 words), plain-language name for the thinking pattern at work. (e.g., "Your brain jumped to the worst-case version")
3. "translation": A calmer, clearer, editable rewording of the message that communicates effectively while maintaining calm boundaries.
4. "relationshipAnchor": A 1-sentence objective grounding reminder based on the relationship history to dismantle catastrophic fear (or null if no relationship context was given).
5. "missingDataHypotheses": An array of exactly 3 brief (one sentence, 10 to 220 characters), grounded, non-patronizing alternative explanations for the sender's brevity or tone that do not mean the user did something wrong. Use only what the message and relationship context support. Phrase each as a possibility to hold lightly (ACT defusion), never as a certainty or a reassurance about the user's feelings.`;

        // 1. Try DeepSeek Primary
        if (DEEPSEEK_API_KEY) {
          try {
            const startDs = Date.now();
            const response = await fetch("https://api.deepseek.com/chat/completions", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
              },
              body: JSON.stringify({
                model: "deepseek-chat",
                messages: [
                  { role: "system", content: deepseekSystemPrompt },
                  { role: "user", content: message },
                ],
                response_format: { type: "json_object" },
                max_tokens: 600,
                temperature: 0.3,
              }),
              signal: AbortSignal.timeout(4000),
            });

            span.setAttribute("generation.deepseek_latency_ms", Date.now() - startDs);

            if (response.ok) {
              const data = await response.json();
              completionText = data.choices?.[0]?.message?.content || "{}";
              used = "deepseek-chat";
            } else {
              span.addEvent("deepseek_failover_trigger", { status: response.status });
            }
          } catch (err: unknown) {
            span.addEvent("deepseek_network_error", { message: err instanceof Error ? err.message : String(err) });
          }
        }

        // 2. Try Gemini Fallback
        if (!completionText && GEMINI_API_KEY) {
          try {
            const startG = Date.now();
            const geminiPrompt = `You are an empathetic communication coach for someone experiencing ADHD Rejection Sensitive Dysphoria.${memoryContextPrompt}
Analyze this message: "${message}"

Output ONLY a JSON object with this exact schema:
{
  "emotion": "A warm, validating, one-line reflection of what they might be feeling without clinical jargon",
  "pattern": "A concise under-10-word name for the thinking pattern at work (e.g. Your brain jumped to the worst-case version)",
  "translation": "A calmer, clearer rewording that preserves calm boundaries",
  "relationshipAnchor": "A 1-sentence objective grounding reminder based on relationship history, or null",
  "missingDataHypotheses": ["Exactly 3 brief (10-220 chars), grounded, non-patronizing alternative explanations for the sender's brevity or tone that do not imply the user did something wrong; each framed as a possibility to hold lightly (ACT defusion), not a certainty", "second", "third"]
}`;

            const geminiRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [{ parts: [{ text: geminiPrompt }] }],
                  generationConfig: {
                    temperature: 0.3,
                    maxOutputTokens: 600,
                    responseMimeType: "application/json",
                    thinkingConfig: { thinkingBudget: 0 },
                  },
                }),
                signal: AbortSignal.timeout(4000),
              }
            );

            span.setAttribute("generation.gemini_latency_ms", Date.now() - startG);

            if (geminiRes.ok) {
              const geminiData = await geminiRes.json();
              completionText = geminiData.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
              used = "gemini-2.5-flash";
            } else {
              span.addEvent("gemini_failover_trigger", { status: geminiRes.status });
            }
          } catch (gErr: unknown) {
            span.addEvent("gemini_network_error", { message: gErr instanceof Error ? gErr.message : String(gErr) });
          }
        }

        // 3. Heuristic Fallback if both LLMs are unreachable
        if (!completionText) {
          completionText = JSON.stringify({
            emotion: "It makes complete sense that this feels sharp, unsettling, and difficult to process right now.",
            pattern: "Your brain jumped to the worst-case version",
            translation: "I received your note and want to make sure I understand where you're coming from. Could we touch base briefly when you have a moment?",
            relationshipAnchor: defaultAnchor || null,
            missingDataHypotheses: DEFAULT_MISSING_DATA_HYPOTHESES,
          });
          used = "clinical-heuristic-safety-fallback";
        }

        span.setAttribute("generation.provider", used);
        span.setAttribute("generation.completion_length", completionText.length);

        return { rawCompletion: completionText, providerUsed: used };
      }
    );

    // ------------------------------------------------------------------------
    // SPAN 5: validation (Zod Schema Validation & Self-Correction Feedback Loop)
    // ------------------------------------------------------------------------
    const validatedData = await tracer.traceStage("validation", async (span) => {
      let parsed = parseJsonFromLLM(rawCompletion);
      // Normalize before zod so bad hypotheses never fail the whole payload.
      if (parsed && typeof parsed === "object") {
        parsed.missingDataHypotheses = normalizeHypotheses(parsed.missingDataHypotheses);
      }
      const zodCheck = RsdOutputSchema.safeParse(parsed);

      span.setAttribute("validation.initial_pass", zodCheck.success);

      if (!zodCheck.success) {
        const issues = zodCheck.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; ");
        span.addEvent("zod_validation_failed", { issues });

        // Self-correction attempt via fallback repair
        parsed = {
          emotion: parsed?.emotion || "It makes complete sense that this feels sharp and unsettling right now.",
          pattern: parsed?.pattern || "Your brain jumped to the worst-case version",
          translation: parsed?.translation || "I received your message and would like to sync briefly to clarify next steps.",
          relationshipAnchor: parsed?.relationshipAnchor || defaultAnchor || null,
          missingDataHypotheses: normalizeHypotheses(parsed?.missingDataHypotheses),
        };
        span.setAttribute("validation.self_corrected", true);
      } else {
        span.setAttribute("validation.self_corrected", false);
      }

      if (defaultAnchor && !parsed.relationshipAnchor) {
        parsed.relationshipAnchor = defaultAnchor;
      }

      return parsed;
    });

    const traceSummary = tracer.getTraceSummary();

    return NextResponse.json(
      {
        isCrisis: false,
        emotion: validatedData.emotion,
        pattern: validatedData.pattern,
        translation: validatedData.translation,
        relationshipAnchor: validatedData.relationshipAnchor || null,
        missingDataHypotheses: normalizeHypotheses(validatedData.missingDataHypotheses),
        inputModality,
        providerUsed,
        trace: traceSummary,
      },
      {
        headers: {
          "X-Tempo-Trace-Id": tracer.traceId,
          "traceparent": tracer.getW3CTraceparent(),
        },
      }
    );
  } catch (err: unknown) {
    console.error("RSD Buffer error:", err);
    return NextResponse.json(
      {
        error: "We encountered a hiccup processing that. Please try again.",
        trace: tracer.getTraceSummary(),
      },
      {
        status: 500,
        headers: {
          "X-Tempo-Trace-Id": tracer.traceId,
          "traceparent": tracer.getW3CTraceparent(),
        },
      }
    );
  }
}
