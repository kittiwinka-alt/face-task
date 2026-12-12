import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sendTaskEmail } from "@/lib/email";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { owner_id, assigned_by, title, description, due_at, priority } = body || {};

    if (!owner_id || !title || !due_at) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data: inserted, error } = await sb
      .from("tasks")
      .insert({
        owner_id,
        assigned_by: assigned_by || null,
        title: String(title),
        description: String(description || ""),
        due_at: String(due_at),
        priority: priority || "mid",
        status: "todo",
      })
      .select()
      .single();

    if (error || !inserted) {
      return NextResponse.json({ error: error?.message || "Insert failed" }, { status: 500 });
    }

    const { data: prof } = await sb
      .from("profiles")
      .select("full_name, email, notify_email")
      .eq("id", owner_id)
      .single();

    if (prof?.notify_email !== false && prof?.email) {
      await sendTaskEmail(
        prof.email,
        `งานใหม่ที่ได้รับมอบหมาย: ${inserted.title}`,
        prof.full_name || prof.email,
        "ผู้ดูแลระบบได้มอบหมายงานใหม่ให้คุณ",
        [inserted]
      );
    }

    return NextResponse.json({ ok: true, task: inserted });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
