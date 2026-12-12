import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

type LineEvent = {
  type: string;
  replyToken?: string;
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

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const supabase =
      supabaseUrl && supabaseKey
        ? createClient(supabaseUrl, supabaseKey)
        : null;

    for (const event of events) {
      const lineUserId = event.source?.userId;
      const replyToken = event.replyToken;

      if (!lineUserId) continue;

      if (
        supabase &&
        (event.type === "follow" || event.type === "message")
      ) {
        await supabase
          .from("line_subscribers")
          .upsert({ line_user_id: lineUserId }, { onConflict: "line_user_id" });
      }

      if (replyToken && event.type === "follow") {
        await replyLineMessage(
          replyToken,
          "สวัสดีครับ เพิ่มเพื่อนเลขาฟ้าใสเรียบร้อยแล้ว ระบบพร้อมส่งแจ้งเตือนงานให้ทางนี้ครับ",
          channelToken
        );
      } else if (replyToken && event.type === "message") {
        await replyLineMessage(
          replyToken,
          "",
          channelToken
        );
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