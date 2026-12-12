import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { sortTasksByUrgency } from "@/lib/tasks";
import { sendTaskEmail } from "@/lib/email";
import { TaskItem } from "@/lib/types";

export async function POST() {
  try {
    const sb = getSupabaseAdmin();
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

    const { data: profiles } = await sb.from("profiles").select("*").eq("notify_email", true);
    const { data: tasks } = await sb.from("tasks").select("*").neq("status", "done");

    const grouped = new Map<string, TaskItem[]>();
    for (const t of (tasks || []) as TaskItem[]) {
      if (!t.owner_id) continue;
      const arr = grouped.get(t.owner_id) || [];
      arr.push(t);
      grouped.set(t.owner_id, arr);
    }

    let sent = 0;
    for (const p of profiles || []) {
      if (!p.email) continue;
      const userTasks = grouped.get(p.id) || [];
      const dueSoon = userTasks.filter((t) => {
        const dt = new Date(t.due_at);
        if (Number.isNaN(dt.getTime())) return false;
        const dueUtc = Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
        const diffDays = Math.round((dueUtc - todayUtc) / (1000 * 60 * 60 * 24));
        return (
          (diffDays === 3 && p.remind_3d !== false) ||
          (diffDays === 2 && p.remind_2d !== false) ||
          (diffDays <= 0 && p.remind_due !== false)
        );
      });

      if (dueSoon.length > 0) {
        const sorted = sortTasksByUrgency(dueSoon);
        const ok = await sendTaskEmail(
          p.email,
          `แจ้งเตือนกำหนดส่งงาน (${sorted.length} รายการ)`,
          p.full_name || p.email,
          `แจ้งเตือนนับถอยหลังงานใกล้ครบกำหนด (${sorted.length} รายการ)`,
          sorted
        );
        if (ok) sent += 1;
      }
    }

    return NextResponse.json({ ok: true, emails_sent: sent });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
