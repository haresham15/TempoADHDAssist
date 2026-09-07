import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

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

    if (!predictedOutcome) {
      return NextResponse.json(
        { error: "Predicted outcome is required." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const payload = {
      client_id: id || null,
      user_id: user?.id || null,
      relationship_category: relationshipCategory || "general",
      message_snippet: (messageSnippet || "").slice(0, 500),
      reframed_snippet: (reframedSnippet || "").slice(0, 500),
      pattern: (pattern || "").slice(0, 200),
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

    if (!id || !actualOutcome) {
      return NextResponse.json(
        { error: "Prediction ID and actual outcome are required." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    // If user is logged in, update matching record
    if (user) {
      const { error: dbError } = await supabase
        .from("predictions")
        .update({
          actual_outcome: actualOutcome,
          resolved_at: new Date().toISOString(),
        })
        .or(`id.eq.${id},client_id.eq.${id}`)
        .eq("user_id", user.id);

      if (dbError) {
        console.warn("Predictions PATCH error:", dbError.message);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.warn("Predictions PATCH offline fallback:", err);
    return NextResponse.json({ success: true, offline: true });
  }
}
