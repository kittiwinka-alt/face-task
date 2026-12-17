import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { checkDeviceKey } from "@/lib/auth-server";
import { sortTasksByUrgency } from "@/lib/tasks";
import { sendTaskEmail } from "@/lib/email";
import { buildScanReminderLineMessage, pushLineMessage } from "@/lib/line";
import { TaskItem } from "@/lib/types";

const cooldownSec = Number(process.env.SCAN_COOLDOWN_SECONDS || "30");

export async function POST(req: NextRequest) {
  try {
    const devErr = checkDeviceKey(req);
    if (devErr) return devErr;

    const body = await req.json();
    const deviceId = String(body?.device_id || "pi-01");
    const embedding = body?.embedding;
    const threshold = Number(body?.threshold ?? 0.45);

    if (!Array.isArray(embedding) || embedding.length !== 512) {
      return NextResponse.json({ error: "embedding must be a 512-float array" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const now = new Date();

    await sb.from("devices").upsert(
      { id: deviceId, name: deviceId, last_seen: now.toISOString() },
      { onConflict: "id" }
    );

    const vecStr = "[" + embedding.map((x: number) => Number(x)).join(",") + "]";
    const { data: matches, error: rpcErr } = await sb.rpc("match_face", {
      query_embedding: vecStr,
      match_threshold: threshold,
    });

    if (rpcErr) {
      return NextResponse.json({ error: rpcErr.message }, { status: 500 });
    }

    if (!matches || matches.length === 0) {
      await sb.from("scan_logs").insert({
        user_id: null,
        device_id: deviceId,
        result: "unknown",
        pending_count: 0,
        similarity_score: 0,
      });
      return NextResponse.json({ result: "unknown", score: 0, profile: null, pending_tasks: [] });
    }

    const best = matches[0] as { user_id: string; similarity: number };
    const matchedUserId = best.user_id;
    const score = Number(best.similarity || 0);

    const cutoffIso = new Date(now.getTime() - cooldownSec * 1000).toISOString();
    const { data: recentLogs } = await sb
      .from("scan_logs")
      .select("id")
      .eq("user_id", matchedUserId)
      .neq("result", "cooldown")
      .gte("scanned_at", cutoffIso)
      .limit(1);

    if (recentLogs && recentLogs.length > 0) {
      await sb.from("scan_logs").insert({
        user_id: matchedUserId,
        device_id: deviceId,
        result: "cooldown",
        pending_count: 0,
        similarity_score: score,
      });
      return NextResponse.json({ result: "cooldown", score });
    }

    const { data: profile } = await sb.from("profiles").select("*").eq("id", matchedUserId).single();
    const { data: rawTasks } = await sb
      .from("tasks")
      .select("*")
      .eq("owner_id", matchedUserId)
      .neq("status", "done");

    const pendingTasks = sortTasksByUrgency((rawTasks || []) as TaskItem[]);
    const resultStatus = pendingTasks.length > 0 ? "pending" : "clear";

    await sb.from("scan_logs").insert({
      user_id: matchedUserId,
      device_id: deviceId,
      result: resultStatus,
      pending_count: pendingTasks.length,
      similarity_score: score,
    });

    if (resultStatus === "pending" && profile?.notify_email !== false && profile?.email) {
      await sendTaskEmail(
        profile.email,
        `แจ้งเตือนงานค้าง ${pendingTasks.length} รายการ`,
        profile.full_name || profile.email,
        `ตรวจพบการสแกนใบหน้าที่ ${deviceId} — คุณมีงานค้าง ${pendingTasks.length} รายการ`,
        pendingTasks
      );
    }

    if (resultStatus === "pending" && profile?.notify_line !== false && profile?.line_user_id) {
      await pushLineMessage(
        profile.line_user_id,
        buildScanReminderLineMessage(
          profile.full_name || profile.email || "ผู้ใช้งาน",
          deviceId,
          pendingTasks
        )
      );
    }

    return NextResponse.json({
      result: resultStatus,
      score,
      profile,
      pending_tasks: pendingTasks,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
