"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Mail, User, Eye, EyeOff, GraduationCap } from "lucide-react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import UniversityHeader from "@/components/UniversityHeader";

const PRIMARY_ADMIN_EMAILS = ["kansinee.da@rmuti.ac.th"];
const REMEMBER_STORAGE_KEY = "rmuti_kiosk_remember_auth";

export default function AuthView() {
  const router = useRouter();
  const [mode, setMode] = useState<"register" | "login" | "forgot">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(REMEMBER_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          email?: string;
          password?: string;
          remember?: boolean;
        };
        if (parsed.remember) {
          setRememberMe(true);
          if (parsed.email) setEmail(parsed.email);
          if (parsed.password) setPassword(parsed.password);
        }
      }
    } catch {
      // ข้ามหากอ่าน storage ไม่ได้
    }
  }, []);

  const applyRememberPreference = (targetEmail: string, targetPassword: string) => {
    if (typeof window === "undefined") return;
    try {
      if (rememberMe) {
        localStorage.setItem(
          REMEMBER_STORAGE_KEY,
          JSON.stringify({
            email: targetEmail.trim(),
            password: targetPassword,
            remember: true,
          })
        );
      } else {
        localStorage.removeItem(REMEMBER_STORAGE_KEY);
      }
    } catch {
      // ข้ามหากเขียน storage ไม่ได้
    }
  };

  const redirectByRole = async (userEmail: string, userId?: string) => {
    const normalizedEmail = userEmail.trim().toLowerCase();
    const isPrimaryAdmin = PRIMARY_ADMIN_EMAILS.includes(normalizedEmail);

    if (isSupabaseConfigured && supabase && userId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (profile?.role === "admin" || isPrimaryAdmin) {
        router.push("/admin");
        router.refresh();
        return;
      }
    } else if (isPrimaryAdmin) {
      router.push("/admin");
      router.refresh();
      return;
    }

    router.push("/tasks");
    router.refresh();
  };

  const switchMode = (next: "register" | "login" | "forgot") => {
    setMode(next);
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    const cleanEmail = email.trim();

    if (mode === "forgot") {
      if (!cleanEmail) {
        setErrorMsg("กรุณากรอกอีเมลเพื่อรับลิงก์รีเซ็ตรหัสผ่าน");
        return;
      }

      setLoading(true);
      try {
        if (isSupabaseConfigured && supabase) {
          const redirectTo =
            typeof window !== "undefined" ? `${window.location.origin}/auth` : undefined;
          const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
            redirectTo,
          });
          if (error) {
            setErrorMsg(error.message);
            return;
          }
        }
        setSuccessMsg("ส่งลิงก์รีเซ็ตรหัสผ่านไปยังอีเมลแล้ว");
      } catch {
        setErrorMsg("เกิดข้อผิดพลาดในการส่งคำขอรีเซ็ตรหัสผ่าน");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!cleanEmail || !password.trim()) {
      setErrorMsg("กรุณากรอกอีเมลและรหัสผ่านให้ครบถ้วน");
      return;
    }

    if (mode === "register" && !fullName.trim()) {
      setErrorMsg("กรุณากรอกชื่อ-นามสกุล");
      return;
    }

    setLoading(true);
    try {
      applyRememberPreference(cleanEmail, password);

      if (isSupabaseConfigured && supabase) {
        if (mode === "register") {
          const { data, error } = await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: {
              data: { full_name: fullName.trim() },
            },
          });
          if (error) {
            setErrorMsg(error.message);
            return;
          }

          if (!data.user || !data.session) {
            setMode("login");
            setSuccessMsg("สมัครใช้งานสำเร็จ กรุณายืนยันอีเมลแล้วเข้าสู่ระบบ");
            return;
          }

          setSuccessMsg("สมัครใช้งานสำเร็จ กำลังเข้าสู่พอร์ทัลงานของคุณ...");
          await redirectByRole(cleanEmail, data.user.id);
          return;
        }

        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) {
          setErrorMsg(error.message);
          return;
        }

        if (!data.user) {
          setErrorMsg("ไม่พบบัญชีผู้ใช้ กรุณาลองใหม่อีกครั้ง");
          return;
        }

        setSuccessMsg("เข้าสู่ระบบสำเร็จ กำลังพาไปหน้าใช้งาน...");
        await redirectByRole(cleanEmail, data.user.id);
      } else {
        document.cookie = "kiosk_authenticated=1; path=/; max-age=86400";
        setSuccessMsg("เข้าสู่ระบบสำเร็จ กำลังพาไปหน้าใช้งาน...");
        await redirectByRole(cleanEmail);
      }
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการเชื่อมต่อระบบ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen w-full bg-slate-50 text-[#0f2952] flex flex-col">
      <UniversityHeader portalBadge="พอร์ทัลนักศึกษาและบุคลากร" />

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="h-1.5 bg-gradient-to-r from-[#0f2952] to-orange-600" />

          <div className="p-6 sm:p-7 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#0f2952] border border-blue-200 mb-2">
                  <GraduationCap className="w-3.5 h-3.5 text-orange-600" />
                  <span>RMUTI Khon Kaen</span>
                </span>
                <h1 className="text-xl font-extrabold text-[#0f2952]">
                  {mode === "register"
                    ? "สมัครใช้งาน"
                    : mode === "login"
                    ? "เข้าสู่ระบบ"
                    : "ลืมรหัสผ่าน"}
                </h1>
              </div>

              {mode !== "forgot" && (
                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      mode === "login"
                        ? "bg-[#0f2952] text-white"
                        : "text-slate-600 hover:text-[#0f2952]"
                    }`}
                  >
                    เข้าสู่ระบบ
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className={`px-3 py-1.5 rounded-lg transition ${
                      mode === "register"
                        ? "bg-orange-600 text-white"
                        : "text-slate-600 hover:text-[#0f2952]"
                    }`}
                  >
                    สมัครใช้งาน
                  </button>
                </div>
              )}
            </div>

            {errorMsg && (
              <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div className="px-3.5 py-2.5 rounded-xl bg-orange-50 border border-orange-200 text-orange-800 text-xs font-medium">
                {successMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              {mode === "register" && (
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-[#0f2952]">ชื่อ-นามสกุล</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="กรอกชื่อ-นามสกุล"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/50 focus:bg-white transition"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-[#0f2952]">อีเมล</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@rmuti.ac.th"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/50 focus:bg-white transition"
                  />
                </div>
              </div>

              {mode !== "forgot" && (
                <>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-[#0f2952]">รหัสผ่าน</label>
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-[11px] font-semibold text-orange-600 hover:text-orange-700 transition"
                      >
                        ลืมรหัสผ่าน?
                      </button>
                    </div>

                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="อย่างน้อย 6 ตัวอักษร"
                        className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/50 focus:bg-white transition"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
                        className="text-slate-400 hover:text-[#0f2952] absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300 accent-orange-600"
                    />
                    <span>จดจำการเข้าสู่ระบบ</span>
                  </label>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className={`mt-1 w-full py-2.5 rounded-xl text-white text-sm font-bold transition disabled:opacity-60 ${
                  mode === "login"
                    ? "bg-[#0f2952] hover:bg-[#173b75]"
                    : "bg-orange-600 hover:bg-orange-700"
                }`}
              >
                {loading
                  ? "กำลังดำเนินการ..."
                  : mode === "register"
                  ? "สมัครใช้งาน"
                  : mode === "login"
                  ? "เข้าสู่ระบบ"
                  : "ส่งลิงก์รีเซ็ตรหัสผ่าน"}
              </button>
            </form>

            {mode === "register" && (
              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-center">
                หลังเข้าสู่ระบบ สามารถเก็บข้อมูลใบหน้าและเชื่อม LINE ได้ที่เมนู <strong className="text-[#0f2952]">โปรไฟล์ของฉัน</strong>
              </p>
            )}

            <div className="pt-1 text-center text-xs text-slate-500">
              {mode === "forgot" ? (
                <button
                  type="button"
                  onClick={() => switchMode("login")}
                  className="font-bold text-[#0f2952] hover:text-orange-600 transition"
                >
                  กลับไปเข้าสู่ระบบ
                </button>
              ) : mode === "login" ? (
                <p>
                  ยังไม่มีบัญชี?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("register")}
                    className="font-bold text-orange-600 hover:text-orange-700 transition"
                  >
                    สมัครใช้งาน
                  </button>
                </p>
              ) : (
                <p>
                  มีบัญชีอยู่แล้ว?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="font-bold text-[#0f2952] hover:text-orange-600 transition"
                  >
                    เข้าสู่ระบบ
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
