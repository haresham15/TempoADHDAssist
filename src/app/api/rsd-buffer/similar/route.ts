import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { 
  generateEmbedding, 
  cosineSimilarity, 
  generateDeterministicEmbedding,
  SAMPLE_HISTORICAL_REFLECTIONS,
  SimilarReflection 
} from "@/lib/embeddings";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const maxDuration = 30;

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Too many requests. Please take a moment and try again later." },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { message, limit = 3 } = body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return NextResponse.json({ similar: [] });
    }

    const query = message.trim();
    // 1. Compute 768-dimensional dense embedding
    const queryEmbedding = await generateEmbedding(query);

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // 2. Try Supabase pgvector RPC if user is authenticated
    if (user) {
      try {
        const { data, error } = await supabase.rpc("match_rsd_logs", {
          query_embedding: queryEmbedding,
          match_threshold: 0.45,
          match_count: limit,
          p_user_id: user.id,
        });

        if (!error && Array.isArray(data) && data.length > 0) {
          interface DbMatchRow {
            id: string;
            original_message: string;
            neutral_translation: string;
            relationship_category?: string;
            distortions?: { pattern?: string } | string;
            similarity: number;
          }

          const results: SimilarReflection[] = data.map((row: DbMatchRow) => {
            let pattern = "Thinking pattern";
            if (typeof row.distortions === "object" && row.distortions?.pattern) {
              pattern = row.distortions.pattern;
            } else if (typeof row.distortions === "string") {
              try {
                const parsed = JSON.parse(row.distortions);
                if (parsed.pattern) pattern = parsed.pattern;
              } catch {
                // ignore
              }
            }

            return {
              id: row.id,
              originalMessage: row.original_message,
              neutralTranslation: row.neutral_translation,
              relationshipCategory: row.relationship_category || "general",
              pattern,
              similarity: Math.round(row.similarity * 100) / 100,
            };
          });

          return NextResponse.json({ similar: results, source: "pgvector" });
        }
      } catch (dbErr) {
        console.warn("pgvector RPC match failed, using local semantic fallback:", dbErr);
      }
    }

    // 3. Guest / Offline Fallback: Compute cosine similarity against curated baseline reflections
    const rankedSamples: SimilarReflection[] = SAMPLE_HISTORICAL_REFLECTIONS.map((sample) => {
      const sampleVec = generateDeterministicEmbedding(sample.originalMessage);
      const queryVec = generateDeterministicEmbedding(query);
      const similarity = cosineSimilarity(queryVec, sampleVec);

      return {
        id: sample.id,
        originalMessage: sample.originalMessage,
        neutralTranslation: sample.neutralTranslation,
        relationshipCategory: sample.relationshipCategory,
        pattern: sample.pattern,
        similarity: Math.round(similarity * 100) / 100,
      };
    })
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);

    return NextResponse.json({ similar: rankedSamples, source: "semantic-heuristic" });
  } catch (err) {
    console.error("Similar reflections search error:", err);
    return NextResponse.json({ similar: [] });
  }
}
