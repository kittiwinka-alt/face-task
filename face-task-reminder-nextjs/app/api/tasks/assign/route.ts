import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireAdminUser } from "@/lib/auth-server";
import { sendTaskEmail } from "@/lib/email";
import { buildAssignedTaskLineMessage, pushLineMessage } from "@/lib/line";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdminUser(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const {
      owner_id,
      owner_ids,
      title,
      description,
      due_at,
      priority,
      send_line = true,
    } = body || {};

    const targets: string[] = Array.isArray(owner_ids)
      ? Array.from(new Set(owner_ids.map((id: unknown) => String(id).trim()).filter(Boolean)))
      : owner_id
      ? [String(owner_id).trim()]
      : [];

    if (targets.length === 0 || !String(title || "").trim() || !due_at) {
      return NextResponse.json({ error: "กรุณาระบุผู้รับงาน ชื่องาน และกำหนดส่งให้ครบ" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const batchId = crypto.randomUUID();
    const cleanTitle = String(title).trim();
    const cleanDesc = String(description || "").trim();
    const cleanPriority = priority === "high" || priority === "low" ? priority : "mid";

    const rows = targets.map((uid) => ({
      owner_id: uid,
      assigned_by: auth.ctx.userId,
      batch_id: batchId,
      title: cleanTitle,
      description: cleanDesc,
      due_at: String(due_at),
      priority: cleanPriority,
      status: "todo",
    }));

    const { data: inserted, error } = await sb.from("tasks").insert(rows).select();
    if (error || !inserted) {
      return NextResponse.json({ error: error?.message || "บันทึกงานไม่สำเร็จ" }, { status: 500 });
    }

    const { data: profiles } = await sb
      .from("profiles")
      .select("id, full_name, email, notify_email, notify_line, line_user_id")
      .in("id", targets);

    const profileById = new Map((profiles || []).map((p) => [p.id, p]));
    let lineSentCount = 0;

    await Promise.all(
      inserted.map(async (task) => {
        const prof = profileById.get(task.owner_id);
        if (!prof) return;

        const name = prof.full_name?.trim() || prof.email;
        if (prof.notify_email !== false && prof.email) {
          await sendTaskEmail(
            prof.email,
            `งานใหม่ที่ได้รับมอบหมาย: ${task.title}`,
            name,
            "ผู้ดูแลระบบได้มอบหมายงานใหม่ให้คุณ",
            [task]
          );
        }

        if (send_line && prof.notify_line !== false && prof.line_user_id) {
          const lineRes = await pushLineMessage(
            prof.line_user_id,
            buildAssignedTaskLineMessage(name, task.title, task.due_at, task.description)
          );
          if (lineRes.ok) lineSentCount += 1;
        }
      })
    );

    return NextResponse.json({
      ok: true,
      batch_id: batchId,
      count: inserted.length,
      line_sent_count: lineSentCount,
      task: inserted[0],
      tasks: inserted,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
