import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({
        authenticated: false,
        rsdLogs: [],
        taskChunks: [],
        ventLogs: []
      });
    }

    const [initialRsdRes, taskRes, initialVentRes] = await Promise.all([
      supabase
        .from("rsd_logs")
        .select("id, created_at, original_message, neutral_translation, relationship_category, distortions, input_modality, missing_data_hypotheses")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("task_chunks")
        .select("id, created_at, original_task, steps")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("vent_logs")
        .select("id, created_at, transcript, ai_reply, session_mode, closure_went_well, closure_next_time, locked_until")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);

    let rsdRes = initialRsdRes;
    let ventRes = initialVentRes;

    let schemaDrift = false;

    // Graceful fallback if v5.1 migration columns are not yet applied in Postgres (42703)
    if (rsdRes.error?.code === "42703") {
      schemaDrift = true;
      console.warn("History API GET: rsd_logs missing v5.1 columns, falling back to base select");
      rsdRes = await supabase
        .from("rsd_logs")
        .select("id, created_at, original_message, neutral_translation, relationship_category, distortions")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }) as typeof rsdRes;
    }

    if (ventRes.error?.code === "42703") {
      schemaDrift = true;
      console.warn("History API GET: vent_logs missing v5.1 columns, falling back to base select");
      ventRes = await supabase
        .from("vent_logs")
        .select("id, created_at, transcript, ai_reply")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }) as typeof ventRes;
    }

    const queryErrors = [
      rsdRes.error ? `rsd_logs: ${rsdRes.error.message}` : null,
      taskRes.error ? `task_chunks: ${taskRes.error.message}` : null,
      ventRes.error ? `vent_logs: ${ventRes.error.message}` : null,
    ].filter(Boolean);

    if (queryErrors.length > 0) {
      console.warn("History API GET partial query errors:", queryErrors.join("; "));
    }

    return NextResponse.json({
      authenticated: true,
      rsdLogs: rsdRes.data || [],
      taskChunks: taskRes.data || [],
      ventLogs: ventRes.data || [],
      ...(queryErrors.length > 0 || schemaDrift ? { dbWarning: true } : {}),
    });
  } catch (err: unknown) {
    console.warn("History API GET unreachable or unconfigured:", err);
    return NextResponse.json({
      authenticated: false,
      rsdLogs: [],
      taskChunks: [],
      ventLogs: []
    });
  }
}

export async function DELETE(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const { id, table } = body;

    if (!id || !table || !["rsd_logs", "task_chunks", "vent_logs"].includes(table)) {
      return NextResponse.json({ error: "Invalid request parameters." }, { status: 400 });
    }

    const { error: delError } = await supabase
      .from(table)
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (delError) {
      console.error("History API DELETE error:", delError);
      return NextResponse.json({ error: "Failed to delete record." }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    console.error("History API DELETE error:", err);
    return NextResponse.json({ error: "Unexpected error during deletion." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const body = await req.json().catch(() => ({}));
    const { type, originalMessage, reframedMessage, emotion, pattern, relationshipCategory, userReframe } = body;

    if (type === "rsd" || originalMessage) {
      const allowedCategories = ["general", "boss_colleague", "partner", "friend", "family", "manager", "colleague"];
      const category = typeof relationshipCategory === "string" && allowedCategories.includes(relationshipCategory.toLowerCase())
        ? relationshipCategory.toLowerCase()
        : "general";

      const distortionsPayload: Record<string, string> = {
        emotion: emotion || "Reflected emotion",
        pattern: pattern || "Thinking pattern",
        relationship_category: category
      };

      if (userReframe) {
        distortionsPayload.user_reframe = userReframe.slice(0, 1000);
      }

      const { error: dbError } = await supabase
        .from("rsd_logs")
        .insert([
          {
            original_message: (originalMessage || "").slice(0, 3000),
            neutral_translation: (reframedMessage || "").slice(0, 3000),
            relationship_category: category,
            distortions: distortionsPayload,
            user_id: user?.id || null
          }
        ]);

      if (dbError) {
        console.warn("History POST db error:", dbError.message);
        return NextResponse.json({ success: true, offline: true });
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn("History POST fallback:", err);
    return NextResponse.json({ success: true, offline: true });
  }
}

