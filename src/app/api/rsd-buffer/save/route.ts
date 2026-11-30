import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { buildRsdInsertPayload } from "@/lib/rsdSavePayload";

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
    const { originalMessage, translation, pattern, emotion, userReframe, relationshipCategory, inputModality, missingDataHypotheses } = body;

    if (!originalMessage || typeof originalMessage !== "string" || !originalMessage.trim()) {
      return NextResponse.json({ error: "Original message is required." }, { status: 400 });
    }

    if (!translation || typeof translation !== "string" || !translation.trim()) {
      return NextResponse.json({ error: "Translation is required." }, { status: 400 });
    }

    const trimmedOriginal = originalMessage.trim();
    const trimmedTranslation = translation.trim();

    if (trimmedOriginal.length > 4000 || trimmedTranslation.length > 3000) {
      return NextResponse.json({ error: "Content exceeds maximum length." }, { status: 400 });
    }

    const allowedCategories = ["general", "boss_colleague", "partner", "friend", "family", "manager", "colleague"];
    const category = typeof relationshipCategory === "string" && allowedCategories.includes(relationshipCategory.toLowerCase())
      ? relationshipCategory.toLowerCase()
      : "general";

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Generate 768-dimensional dense embedding for pgvector semantic search
    let embeddingVector: number[] | null = null;
    try {
      const { generateEmbedding } = await import("@/lib/embeddings");
      embeddingVector = await generateEmbedding(trimmedOriginal);
    } catch {
      // non-blocking
    }

    const insertPayload = buildRsdInsertPayload({
      originalMessage: trimmedOriginal,
      translation: trimmedTranslation,
      category,
      userId: user?.id || null,
      emotion,
      pattern,
      userReframe,
      inputModality,
      missingDataHypotheses,
    });

    if (embeddingVector && embeddingVector.length === 768) {
      insertPayload.embedding = embeddingVector;
    }

    let { error: dbError } = await supabase
      .from("rsd_logs")
      .insert([insertPayload]);

    // Graceful fallback if v5.1 columns (input_modality, missing_data_hypotheses) are not yet migrated
    if (dbError?.code === "42703") {
      console.warn("rsd_logs missing v5.1 columns, retrying base insert");
      const basePayload = { ...insertPayload };
      delete basePayload.input_modality;
      delete basePayload.missing_data_hypotheses;
      const retry = await supabase.from("rsd_logs").insert([basePayload]);
      dbError = retry.error;
    }

    if (dbError) {
      console.warn("Supabase unreachable or unconfigured:", dbError.message || dbError);
      return NextResponse.json({ success: true, offline: true });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.warn("Save endpoint offline fallback:", err);
    return NextResponse.json({ success: true, offline: true });
  }
}
