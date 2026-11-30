import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

const VALID_OUTCOMES = new Set(["upset", "worse", "fine", "unsure"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ authenticated: false, predictions: [] });
    }

    const { data, error } = await supabase
      .from("predictions")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("Predictions GET error:", error.message);
      return NextResponse.json({ authenticated: true, predictions: [] });
    }

    return NextResponse.json({ authenticated: true, predictions: data || [] });
  } catch (err) {
    console.warn("Predictions GET offline fallback:", err);
    return NextResponse.json({ authenticated: false, predictions: [] });
  }
}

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
    const {
      id,
      relationshipCategory,
      messageSnippet,
      reframedSnippet,
      pattern,
      predictedOutcome,
    } = body;

    if (!predictedOutcome || typeof predictedOutcome !== "string" || !VALID_OUTCOMES.has(predictedOutcome)) {
      return NextResponse.json(
        { error: "Valid predicted outcome is required." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const payload = {
      client_id: typeof id === "string" ? id.slice(0, 128) : null,
      user_id: user?.id || null,
      relationship_category: typeof relationshipCategory === "string" ? relationshipCategory.slice(0, 64) : "general",
      message_snippet: (typeof messageSnippet === "string" ? messageSnippet : "").slice(0, 500),
      reframed_snippet: typeof reframedSnippet === "string" ? reframedSnippet.slice(0, 500) : null,
      pattern: typeof pattern === "string" ? pattern.slice(0, 200) : null,
      predicted_outcome: predictedOutcome,
    };

    const { error: dbError } = await supabase
      .from("predictions")
      .insert([payload]);

    if (dbError) {
      console.warn("Predictions insert error / table not ready:", dbError.message);
      return NextResponse.json({ success: true, offline: true });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn("Predictions POST offline fallback:", err);
    return NextResponse.json({ success: true, offline: true });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { id, actualOutcome } = body;

    if (!id || typeof id !== "string" || !actualOutcome || typeof actualOutcome !== "string" || !VALID_OUTCOMES.has(actualOutcome)) {
      return NextResponse.json(
        { error: "Valid prediction ID and actual outcome are required." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // If user is logged in, update matching record using typed column filter (avoid UUID cast error on client_id)
    if (user) {
      const query = supabase
        .from("predictions")
        .update({
          actual_outcome: actualOutcome,
          resolved_at: new Date().toISOString(),
        })
        .eq("user_id", user.id);

      const { error: dbError } = UUID_REGEX.test(id)
        ? await query.eq("id", id)
        : await query.eq("client_id", id);

      if (dbError) {
        console.warn("Predictions PATCH error:", dbError.message);
        return NextResponse.json({ success: true, offline: true });
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn("Predictions PATCH offline fallback:", err);
    return NextResponse.json({ success: true, offline: true });
  }
}
