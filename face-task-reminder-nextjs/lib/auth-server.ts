import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { Profile } from "@/lib/types";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  profile: Profile;
}

function getBearerToken(req: NextRequest): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1].trim() : null;
}

/**
 * ตรวจสอบโทเคนผู้ใช้จาก Supabase Auth และคืนข้อมูลโปรไฟล์
 */
export async function requireAuthUser(
  req: NextRequest
): Promise<{ ok: true; ctx: AuthenticatedContext } | { ok: false; response: NextResponse }> {
  const token = getBearerToken(req);
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json({ error: "กรุณาเข้าสู่ระบบก่อนดำเนินการ" }, { status: 401 }),
    };
  }

  const sb = getSupabaseAdmin();
  const { data: userData, error: userErr } = await sb.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "เซสชันไม่ถูกต้องหรือหมดอายุ" }, { status: 401 }),
    };
  }

  const { data: profile, error: profErr } = await sb
    .from("profiles")
    .select("*")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    return {
      ok: false,
      response: NextResponse.json({ error: "ไม่พบข้อมูลโปรไฟล์ผู้ใช้" }, { status: 403 }),
    };
  }

  return {
    ok: true,
    ctx: {
      userId: userData.user.id,
      email: userData.user.email || profile.email,
      profile: profile as Profile,
    },
  };
}

/**
 * ตรวจสอบสิทธิ์ผู้ดูแลระบบ (admin)
 */
export async function requireAdminUser(
  req: NextRequest
): Promise<{ ok: true; ctx: AuthenticatedContext } | { ok: false; response: NextResponse }> {
  const res = await requireAuthUser(req);
  if (!res.ok) return res;
  if (res.ctx.profile.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json({ error: "ต้องเป็นบัญชีผู้ดูแลระบบเท่านั้น" }, { status: 403 }),
    };
  }
  return res;
}

/**
 * ตรวจสอบคีย์อุปกรณ์ฝั่ง Raspberry Pi (บังคับใช้เมื่อตั้งค่า DEVICE_API_KEY ใน env)
 */
export function checkDeviceKey(req: NextRequest): NextResponse | null {
  const expected = process.env.DEVICE_API_KEY?.trim();
  if (!expected) return null;

  const headerKey = req.headers.get("x-device-key")?.trim() || getBearerToken(req) || "";
  const a = Buffer.from(headerKey);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: "รหัสยืนยันอุปกรณ์ไม่ถูกต้อง" }, { status: 401 });
  }
  return null;
}
