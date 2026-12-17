import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase";

type LineEvent = {
  type: string;
  replyToken?: string;
  message?: {
    type?: string;
    text?: string;
  };
  source?: {
    type?: string;
    userId?: string;
  };
};

function verifyLineSignature(
  rawBody: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature || !secret) return false;
  const hash = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  const sigBuf = Buffer.from(signature);
  const hashBuf = Buffer.from(hash);
  if (sigBuf.length !== hashBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, hashBuf);
}

async function replyLineMessage(
  replyToken: string,
  text: string,
  token: string
) {
  await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      replyToken,
      messages: [{ type: "text", text }],
    }),
  });
}

export async function POST(req: NextRequest) {
  try {
    const channelSecret = process.env.LINE_CHANNEL_SECRET;
    const channelToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;

    if (!channelSecret || !channelToken) {
      return NextResponse.json(
        {
          error:
            "ยังไม่ได้ตั้งค่า LINE_CHANNEL_SECRET หรือ LINE_CHANNEL_ACCESS_TOKEN",
        },
        { status: 500 }
      );
    }

    const rawBody = await req.text();
    const signature = req.headers.get("x-line-signature");

    if (!verifyLineSignature(rawBody, signature, channelSecret)) {
      return NextResponse.json(
        { error: "ลายเซ็น Webhook ไม่ถูกต้อง" },
        { status: 401 }
      );
    }

    const payload = JSON.parse(rawBody) as { events?: LineEvent[] };
    const events = payload.events ?? [];
    const sb = isSupabaseAdminConfigured() ? getSupabaseAdmin() : null;

    for (const event of events) {
      const lineUserId = event.source?.userId;
      const replyToken = event.replyToken;
      if (!lineUserId) continue;

      if (sb && (event.type === "follow" || event.type === "message")) {
        await sb
          .from("line_subscribers")
          .upsert({ line_user_id: lineUserId }, { onConflict: "line_user_id" });
      }

      if (replyToken && event.type === "follow") {
        await replyLineMessage(
          replyToken,
          "สวัสดีค่ะ เพิ่มเพื่อน LINE เลขาฟ้าใสเรียบร้อยแล้ว กรุณาส่งรหัสเชื่อมบัญชี (6 หลัก) หรืออีเมลที่ใช้สมัครในระบบเพื่อผูกบัญชีรับแจ้งเตือนงานค่ะ",
          channelToken
        );
        continue;
      }

      if (replyToken && event.type === "message") {
        const text = (event.message?.text || "").trim();
        let replyText =
          "หากต้องการเชื่อมบัญชีรับแจ้งเตือนงาน กรุณาส่งรหัสเชื่อมบัญชี (6 หลัก) จากหน้าโปรไฟล์ของฉัน หรืออีเมลที่ใช้สมัครในระบบค่ะ";

        if (sb && text) {
          const upperCode = text.toUpperCase();
          const lowerEmail = text.toLowerCase();

          let matchedProfile: { id: string; full_name: string; email: string } | null = null;
          if (/^[A-Z0-9]{6}$/.test(upperCode)) {
            const { data } = await sb
              .from("profiles")
              .select("id, full_name, email")
              .eq("line_link_code", upperCode)
              .maybeSingle();
            matchedProfile = data;
          } else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lowerEmail)) {
            const { data } = await sb
              .from("profiles")
              .select("id, full_name, email")
              .ilike("email", lowerEmail)
              .maybeSingle();
            matchedProfile = data;
          }

          if (matchedProfile) {
            await sb
              .from("profiles")
              .update({
                line_user_id: lineUserId,
                notify_line: true,
                updated_at: new Date().toISOString(),
              })
              .eq("id", matchedProfile.id);

            const displayName = matchedProfile.full_name?.trim() || matchedProfile.email;
            replyText = `เชื่อมบัญชีกับคุณ ${displayName} (${matchedProfile.email}) สำเร็จแล้วค่ะ ระบบจะแจ้งเตือนงานผ่านช่องทางนี้ให้ทันที`;
          } else if (/^[A-Z0-9]{6}$/.test(upperCode) || text.includes("@")) {
            replyText =
              "ไม่พบรหัสเชื่อมบัญชีหรืออีเมลนี้ในระบบ กรุณาตรวจสอบจากหน้าโปรไฟล์ของฉันอีกครั้งค่ะ";
          }
        }

        await replyLineMessage(replyToken, replyText, channelToken);
      }
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดในการประมวลผล Webhook" },
      { status: 500 }
    );
  }
}
