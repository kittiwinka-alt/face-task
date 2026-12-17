import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { checkDeviceKey, requireAuthUser } from "@/lib/auth-server";
import { FacePose, FACE_POSES } from "@/lib/types";

const BUCKET = "face-captures";
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const STATUSES = ["pending", "processed", "failed"] as const;
type CaptureStatus = (typeof STATUSES)[number];

function isFacePose(value: unknown): value is FacePose {
  return typeof value === "string" && (FACE_POSES as string[]).includes(value);
}

function parseImageDataUrl(image: unknown): { buffer: Buffer; contentType: string } | null {
  if (typeof image !== "string") return null;
  const match = /^data:image\/(jpeg|jpg|png);base64,([A-Za-z0-9+/=\s]+)$/.exec(image);
  if (!match) return null;
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) return null;
  return { buffer, contentType: match[1] === "png" ? "image/png" : "image/jpeg" };
}

/**
 * POST: หน้าเว็บส่งภาพใบหน้าของผู้ใช้ (1 ภาพต่อ 1 มุมมอง) เข้ามาเก็บรอประมวลผล
 * ภาพถูกเก็บใน bucket ส่วนตัว แล้วให้ raspberry_pi/enroll_faces.py คำนวณ embedding จริง
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuthUser(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const { user_id, pose, image } = body || {};

    if (typeof user_id !== "string" || !user_id.trim() || !isFacePose(pose)) {
      return NextResponse.json({ error: "ต้องระบุ user_id และ pose (front/left/right)" }, { status: 400 });
    }
    if (auth.ctx.userId !== user_id && auth.ctx.profile.role !== "admin") {
      return NextResponse.json({ error: "ไม่มีสิทธิ์ส่งภาพใบหน้าให้บัญชีอื่น" }, { status: 403 });
    }

    const parsed = parseImageDataUrl(image);
    if (!parsed) {
      return NextResponse.json(
        { error: "ภาพต้องเป็น JPEG หรือ PNG ขนาดไม่เกิน 2 MB" },
        { status: 400 }
      );
    }

    const sb = getSupabaseAdmin();

    const { data: profile, error: profileErr } = await sb
      .from("profiles")
      .select("id")
      .eq("id", user_id)
      .maybeSingle();

    if (profileErr) {
      return NextResponse.json({ error: profileErr.message }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: "ไม่พบผู้ใช้นี้ในระบบ" }, { status: 404 });
    }

    const ext = parsed.contentType === "image/png" ? "png" : "jpg";
    const imagePath = `${user_id}/${pose}.${ext}`;

    const { error: uploadErr } = await sb.storage.from(BUCKET).upload(imagePath, parsed.buffer, {
      contentType: parsed.contentType,
      upsert: true,
    });
    if (uploadErr) {
      return NextResponse.json({ error: uploadErr.message }, { status: 500 });
    }

    const { error: rowErr } = await sb.from("face_captures").upsert(
      {
        user_id,
        pose,
        image_path: imagePath,
        status: "pending",
        error: null,
        created_at: new Date().toISOString(),
        processed_at: null,
      },
      { onConflict: "user_id,pose" }
    );
    if (rowErr) {
      return NextResponse.json({ error: rowErr.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, status: "pending" });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * GET: ให้ enroll_faces.py ดึงรายการภาพที่รอประมวลผล พร้อม signed URL อายุ 5 นาที
 */
export async function GET(req: NextRequest) {
  try {
    const devErr = checkDeviceKey(req);
    if (devErr) return devErr;

    const statusParam = req.nextUrl.searchParams.get("status") || "pending";
    if (!(STATUSES as readonly string[]).includes(statusParam)) {
      return NextResponse.json({ error: "status ไม่ถูกต้อง" }, { status: 400 });
    }
    const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get("limit") || "10") || 10, 1), 50);

    const sb = getSupabaseAdmin();
    const { data: rows, error } = await sb
      .from("face_captures")
      .select("user_id, pose, image_path, created_at, status")
      .eq("status", statusParam as CaptureStatus)
      .order("created_at", { ascending: true })
      .limit(limit);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const captures = [];
    for (const row of rows || []) {
      const { data: signed, error: signErr } = await sb.storage
        .from(BUCKET)
        .createSignedUrl(row.image_path, 300);
      if (signErr || !signed?.signedUrl) continue;
      captures.push({
        user_id: row.user_id,
        pose: row.pose,
        image_url: signed.signedUrl,
        created_at: row.created_at,
      });
    }

    return NextResponse.json({ captures });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

/**
 * PATCH: ให้ enroll_faces.py แจ้งว่าไม่พบใบหน้าในภาพ หรือสั่งลองใหม่
 */
export async function PATCH(req: NextRequest) {
  try {
    const devErr = checkDeviceKey(req);
    if (devErr) return devErr;

    const body = await req.json();
    const { user_id, pose, status, error: reason } = body || {};

    if (typeof user_id !== "string" || !user_id.trim() || !isFacePose(pose)) {
      return NextResponse.json({ error: "ต้องระบุ user_id และ pose" }, { status: 400 });
    }
    if (status !== "failed" && status !== "pending") {
      return NextResponse.json({ error: "status ต้องเป็น failed หรือ pending" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { error } = await sb
      .from("face_captures")
      .update({
        status,
        error: status === "failed" ? String(reason || "ไม่พบใบหน้าในภาพ").slice(0, 500) : null,
        processed_at: null,
      })
      .eq("user_id", user_id)
      .eq("pose", pose);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
