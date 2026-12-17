import { formatDateTime } from "@/lib/format";

export function isLineConfigured(): boolean {
  return Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim());
}

/**
 * ส่งข้อความ Push ผ่าน LINE Messaging API ไปยัง lineUserId ที่ระบุ
 */
export async function pushLineMessage(
  lineUserId: string,
  text: string
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (!token || !lineUserId.trim()) {
    return { ok: false, skipped: true };
  }

  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: lineUserId.trim(),
        messages: [{ type: "text", text }],
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("[line] push failed:", res.status, detail.slice(0, 200));
      return { ok: false, error: `LINE API ${res.status}` };
    }
    return { ok: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Network error";
    console.error("[line] push error:", msg);
    return { ok: false, error: msg };
  }
}

export function buildAssignedTaskLineMessage(
  recipientName: string,
  taskTitle: string,
  dueAt: string,
  description?: string
): string {
  const lines = [
    `📌 มีงานใหม่มอบหมายให้คุณ ${recipientName}`,
    `• งาน: ${taskTitle}`,
    `• กำหนดส่ง: ${formatDateTime(dueAt)}`,
  ];
  if (description?.trim()) {
    lines.push(`• รายละเอียด: ${description.trim()}`);
  }
  return lines.join("\n");
}

export function buildScanReminderLineMessage(
  recipientName: string,
  deviceId: string,
  tasks: Array<{ title: string; due_at: string }>
): string {
  const preview = tasks
    .slice(0, 5)
    .map((t, i) => `${i + 1}. ${t.title} (ส่ง ${formatDateTime(t.due_at)})`)
    .join("\n");
  const extra = tasks.length > 5 ? `\n...และอีก ${tasks.length - 5} รายการ` : "";
  return [
    `👋 สวัสดีคุณ ${recipientName}`,
    `ตรวจพบการสแกนใบหน้าที่จุด ${deviceId}`,
    `คุณมีงานค้าง ${tasks.length} รายการ:`,
    preview + extra,
  ].join("\n");
}
