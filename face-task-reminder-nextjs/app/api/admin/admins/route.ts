import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireAdminUser } from "@/lib/auth-server";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAdminUser(req);
    if (!auth.ok) return auth.response;

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("admin_allowlist")
      .select("email, is_primary, added_by, created_at")
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ admins: data || [] });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdminUser(req);
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const cleanEmail = String(body?.email || "").trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "รูปแบบอีเมลไม่ถูกต้อง" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { error: insertErr } = await sb
      .from("admin_allowlist")
      .upsert(
        { email: cleanEmail, added_by: auth.ctx.userId },
        { onConflict: "email", ignoreDuplicates: false }
      );

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    await sb
      .from("profiles")
      .update({ role: "admin", updated_at: new Date().toISOString() })
      .ilike("email", cleanEmail);

    return NextResponse.json({ ok: true, email: cleanEmail });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAdminUser(req);
    if (!auth.ok) return auth.response;

    const cleanEmail = (req.nextUrl.searchParams.get("email") || "").trim().toLowerCase();
    if (!cleanEmail) {
      return NextResponse.json({ error: "ต้องระบุอีเมล" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data: target } = await sb
      .from("admin_allowlist")
      .select("email, is_primary")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (target?.is_primary) {
      return NextResponse.json({ error: "ไม่สามารถลบผู้ดูแลระบบหลักได้" }, { status: 400 });
    }

    const { error: delErr } = await sb
      .from("admin_allowlist")
      .delete()
      .ilike("email", cleanEmail);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    await sb
      .from("profiles")
      .update({ role: "user", updated_at: new Date().toISOString() })
      .ilike("email", cleanEmail);

    return NextResponse.json({ ok: true, email: cleanEmail });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
