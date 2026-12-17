import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase";
import { checkDeviceKey, requireAdminUser } from "@/lib/auth-server";
import { isLineConfigured, pushLineMessage } from "@/lib/line";

export async function POST(req: NextRequest) {
  try {
    // อนุญาตเฉพาะแอดมินหรืออุปกรณ์ที่มี DEVICE_API_KEY
    const hasDeviceHeader = Boolean(req.headers.get("x-device-key"));
    if (hasDeviceHeader) {
      const devErr = checkDeviceKey(req);
      if (devErr) return devErr;
    } else {
      const auth = await requireAdminUser(req);
      if (!auth.ok) return auth.response;
    }

    const body = (await req.json()) as {
      lineUserId?: string;
      message?: string;
    };

    if (!isLineConfigured()) {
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
    } else if (isSupabaseAdminConfigured()) {
      const sb = getSupabaseAdmin();
      const { data } = await sb
        .from("line_subscribers")
        .select("line_user_id");

      targets = (data ?? [])
        .map((row) => row.line_user_id)
        .filter((id): id is string => Boolean(id));
    }

    if (targets.length === 0) {
      return NextResponse.json(
        { error: "ยังไม่มีผู้รับที่แอดเพื่อนเลขาฟ้าใสในระบบ" },
        { status: 400 }
      );
    }

    const results = await Promise.all(
      targets.map(async (to) => {
        const res = await pushLineMessage(to, message);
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
