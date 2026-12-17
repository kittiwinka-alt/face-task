import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireAdminUser } from "@/lib/auth-server";

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAdminUser(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const { id, batch_id, title, description, due_at, priority, status } = body || {};

    if (!id && !batch_id) {
      return NextResponse.json({ error: "ต้องระบุ id หรือ batch_id ของงาน" }, { status: 400 });
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof title === "string" && title.trim()) updates.title = title.trim();
    if (typeof description === "string") updates.description = description.trim();
    if (typeof due_at === "string" && due_at.trim()) updates.due_at = due_at.trim();
    if (priority === "high" || priority === "mid" || priority === "low") updates.priority = priority;
    if (status === "todo" || status === "doing") updates.status = status;

    const sb = getSupabaseAdmin();
    let query = sb.from("tasks").update(updates);
    if (batch_id) {
      query = query.eq("batch_id", String(batch_id));
    } else {
      query = query.eq("id", String(id));
    }

    const { data, error } = await query.select();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, tasks: data || [] });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAdminUser(req);
    if (!auth.ok) return auth.response;

    const id = req.nextUrl.searchParams.get("id");
    const batchId = req.nextUrl.searchParams.get("batch_id");
    if (!id && !batchId) {
      return NextResponse.json({ error: "ต้องระบุ id หรือ batch_id ของงาน" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    let query = sb.from("tasks").delete();
    if (batchId) {
      query = query.eq("batch_id", batchId);
    } else {
      query = query.eq("id", id!);
    }

    const { error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
