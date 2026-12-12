import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      lineUserId?: string;
      message?: string;
    };

    const channelToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    if (!channelToken) {
      return NextResponse.json(
        { error: "ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN" },
        { status: 500 }
      );
    }

    const message = body.message?.trim();
    if (!message) {
      return NextResponse.json(
        { error: "ต้องระบุข้อความแจ้งเตือน" },
        { status: 400 }
      );
    }

    let targets: string[] = [];

    if (body.lineUserId?.trim()) {
      targets = [body.lineUserId.trim()];
    } else {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey =
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      if (supabaseUrl && supabaseKey) {
        const supabase = createClient(supabaseUrl, supabaseKey);
        const { data } = await supabase
          .from("line_subscribers")
          .select("line_user_id");

        targets = (data ?? [])
          .map((row) => row.line_user_id)
          .filter((id): id is string => Boolean(id));
      }
    }

    if (targets.length === 0) {
      return NextResponse.json(
        { error: "ยังไม่มีผู้รับที่แอดเพื่อนเลขาฟ้าใสในระบบ" },
        { status: 400 }
      );
    }

    const results = await Promise.all(
      targets.map(async (to) => {
        const res = await fetch("https://api.line.me/v2/bot/message/push", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${channelToken}`,
          },
          body: JSON.stringify({
            to,
            messages: [{ type: "text", text: message }],
          }),
        });
        return res.ok;
      })
    );

    if (results.every((ok) => !ok)) {
      return NextResponse.json(
        { error: "ส่งข้อความแจ้งเตือนทาง LINE ไม่สำเร็จ" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      sentCount: results.filter(Boolean).length,
    });
  } catch {
    return NextResponse.json(
      { error: "เกิดข้อผิดพลาดระหว่างส่งแจ้งเตือนทาง LINE" },
      { status: 500 }
    );
  }
}