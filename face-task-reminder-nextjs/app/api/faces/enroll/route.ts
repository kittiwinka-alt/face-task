import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { user_id, pose, embedding } = body || {};

    if (!user_id || !["front", "left", "right"].includes(pose) || !Array.isArray(embedding) || embedding.length !== 512) {
      return NextResponse.json({ error: "Invalid enroll payload" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const vecStr = "[" + embedding.map((x: number) => Number(x)).join(",") + "]";

    const { error: upsertErr } = await sb
      .from("face_encodings")
      .upsert({ user_id, pose, embedding: vecStr }, { onConflict: "user_id,pose" });

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }

    const { data: posesRows } = await sb
      .from("face_encodings")
      .select("pose")
      .eq("user_id", user_id);

    const registered = new Set((posesRows || []).map((r: { pose: string }) => r.pose));
    const faceRegistered = registered.has("front") && registered.has("left") && registered.has("right");

    await sb.from("profiles").update({ face_registered: faceRegistered }).eq("id", user_id);

    return NextResponse.json({
      ok: true,
      user_id,
      pose,
      registered_poses: Array.from(registered).sort(),
      face_registered: faceRegistered,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
