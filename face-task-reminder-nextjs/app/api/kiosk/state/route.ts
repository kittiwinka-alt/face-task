import { NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase";
import { sortTasksByUrgency } from "@/lib/tasks";
import { TaskItem } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;
// Next.js อาจแคชคำตอบ GET ของ supabase-js ไว้ใน data cache ถ้าไม่ปิดไว้ หน้าจอจะเห็นผลสแกนเก่าค้าง
export const fetchCache = "force-no-store";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET: สถานะล่าสุดสำหรับหน้าจอ kiosk
 * อ่านผ่าน service role เพราะหน้าจอ kiosk ไม่ได้ล็อกอิน (RLS อนุญาตให้แอดมินอ่าน scan_logs เท่านั้น)
 */
export async function GET() {
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ configured: false, scan: null }, { headers: NO_STORE });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data: logs, error: logErr } = await sb
      .from("scan_logs")
      .select("id, user_id, device_id, result, pending_count, similarity_score, scanned_at")
      .order("scanned_at", { ascending: false })
      .limit(1);

    if (logErr) {
      return NextResponse.json(
        { configured: true, scan: null, error: logErr.message },
        { status: 500, headers: NO_STORE }
      );
    }

    const log = logs?.[0];
    if (!log) {
      return NextResponse.json({ configured: true, scan: null }, { headers: NO_STORE });
    }

    // ไม่รู้จักใบหน้า หรืออยู่ในช่วงเว้นระยะแจ้งซ้ำ: ส่งรหัสผลไปให้หน้าจอข้ามรอบนี้
    if (!log.user_id || (log.result !== "pending" && log.result !== "clear")) {
      return NextResponse.json(
        {
          configured: true,
          scan: {
            id: log.id,
            result: log.result,
            scanned_at: log.scanned_at,
            user: null,
            display_allowed: false,
            speak_allowed: false,
            tasks: [],
          },
        },
        { headers: NO_STORE }
      );
    }

    const { data: profile } = await sb
      .from("profiles")
      .select("id, full_name, role, notify_voice, notify_screen")
      .eq("id", log.user_id)
      .maybeSingle();

    const displayAllowed = profile?.notify_screen !== false;
    let tasks: TaskItem[] = [];

    if (displayAllowed) {
      const { data: rawTasks } = await sb
        .from("tasks")
        .select("id, owner_id, title, due_at, priority, status, assigned_by")
        .eq("owner_id", log.user_id)
        .neq("status", "done");
      tasks = sortTasksByUrgency((rawTasks || []) as TaskItem[]);
    }

    return NextResponse.json(
      {
        configured: true,
        scan: {
          id: log.id,
          result: log.result,
          scanned_at: log.scanned_at,
          similarity_score: log.similarity_score ?? null,
          display_allowed: displayAllowed,
          speak_allowed: profile?.notify_voice !== false,
          user: {
            id: log.user_id,
            full_name: profile?.full_name?.trim() || "ผู้ใช้งาน",
            role: profile?.role || "user",
          },
          tasks: tasks.map((t) => ({
            id: String(t.id),
            title: t.title,
            due_at: t.due_at,
            priority: t.priority,
            status: t.status,
          })),
        },
      },
      { headers: NO_STORE }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ configured: true, scan: null, error: msg }, { status: 500, headers: NO_STORE });
  }
}
