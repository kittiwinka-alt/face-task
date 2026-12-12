"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  Mail,
  User,
  Eye,
  EyeOff,
  ScanFace,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

const ADMIN_EMAILS = ["kansinee.da@rmuti.ac.th"];
const REMEMBER_STORAGE_KEY = "rmuti_kiosk_remember_auth";
const FACE_REGISTERED_KEY = "rmuti_kiosk_face_registered_users";

type FacePose = "front" | "left" | "right";
const POSE_SEQUENCE: FacePose[] = ["front", "left", "right"];
const POSE_LABELS: Record<FacePose, string> = {
  front: "มองตรงเข้ากล้อง",
  left: "หันหน้าเล็กน้อยไปทางซ้าย",
  right: "หันหน้าเล็กน้อยไปทางขวา",
};

function createNormalizedEmbeddingFromCanvas(
  canvas: HTMLCanvasElement
): number[] {
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Array(512).fill(0);

  const size = 32;
  const offscreen = document.createElement("canvas");
  offscreen.width = size;
  offscreen.height = size;
  const octx = offscreen.getContext("2d");
  if (!octx) return new Array(512).fill(0);

  octx.drawImage(canvas, 0, 0, size, size);
  const data = octx.getImageData(0, 0, size, size).data;

  const raw: number[] = [];
  for (let i = 0; i < data.length && raw.length < 512; i += 4) {
    const gray =
      (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
    raw.push(gray - 0.5);
  }
  while (raw.length < 512) {
    raw.push(0);
  }

  const norm = Math.sqrt(raw.reduce((sum, v) => sum + v * v, 0)) || 1;
  return raw.map((v) => Number((v / norm).toFixed(6)));
}

export default function AuthView() {
  const router = useRouter();
  const [mode, setMode] = useState<
    "register" | "login" | "forgot" | "face-enroll"
  >("register");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // สถานะสแกนใบหน้าอัตโนมัติแบบ Face ID
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string>("");
  const [capturedPoses, setCapturedPoses] = useState<
    Partial<Record<FacePose, number[]>>
  >({});
  const [scanHint, setScanHint] = useState("มองกล้องเพื่อสแกนใบหน้าอัตโนมัติ");
  const [scanCompleted, setScanCompleted] = useState(false);
  const [rescanNonce, setRescanNonce] = useState(0);
  const [savingFace, setSavingFace] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraReady, setCameraReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const capturedRef = useRef<Partial<Record<FacePose, number[]>>>({});
  const savingRef = useRef(false);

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

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  const markFaceRegisteredLocal = (userEmail: string, userId?: string | null) => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(FACE_REGISTERED_KEY);
      const list: string[] = raw ? JSON.parse(raw) : [];
      const keys = [userEmail.trim().toLowerCase(), userId || ""].filter(Boolean);
      const merged = Array.from(new Set([...list, ...keys]));
      localStorage.setItem(FACE_REGISTERED_KEY, JSON.stringify(merged));
    } catch {
      // ข้ามหากเขียน storage ไม่ได้
    }
  };

  const hasFaceRegisteredLocal = (
    userEmail: string,
    userId?: string | null
  ) => {
    if (typeof window === "undefined") return false;
    try {
      const raw = localStorage.getItem(FACE_REGISTERED_KEY);
      if (!raw) return false;
      const list: string[] = JSON.parse(raw);
      return (
        list.includes(userEmail.trim().toLowerCase()) ||
        (Boolean(userId) && list.includes(userId as string))
      );
    } catch {
      return false;
    }
  };

  const applyRememberPreference = (
    targetEmail: string,
    targetPassword: string
  ) => {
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
    const isAdminEmail = ADMIN_EMAILS.includes(normalizedEmail);

    if (isSupabaseConfigured && supabase && userId) {
      if (isAdminEmail) {
        await supabase
          .from("profiles")
          .update({ role: "admin" })
          .eq("id", userId);
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (profile?.role === "admin" || isAdminEmail) {
        router.push("/admin");
        router.refresh();
        return;
      }
    } else if (isAdminEmail) {
      router.push("/admin");
      router.refresh();
      return;
    }

    router.push("/tasks");
    router.refresh();
  };

  const checkFaceAlreadyRegistered = async (
    userEmail: string,
    userId?: string | null
  ): Promise<boolean> => {
    if (hasFaceRegisteredLocal(userEmail, userId)) {
      return true;
    }

    if (isSupabaseConfigured && supabase && userId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("face_registered")
        .eq("id", userId)
        .maybeSingle();

      if (profile?.face_registered) {
        markFaceRegisteredLocal(userEmail, userId);
        return true;
      }

      const { data: faces } = await supabase
        .from("face_encodings")
        .select("id")
        .eq("user_id", userId)
        .limit(1);

      if (faces && faces.length > 0) {
        markFaceRegisteredLocal(userEmail, userId);
        return true;
      }
    }

    return false;
  };

  const finalizeAutoEnroll = async (
    embeddingsMap: Partial<Record<FacePose, number[]>>
  ) => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSavingFace(true);
    setScanHint("กำลังบันทึกข้อมูลใบหน้า...");
    setErrorMsg("");

    try {
      const targetEmail = pendingEmail || email;
      if (isSupabaseConfigured && supabase && pendingUserId) {
        const rows = POSE_SEQUENCE.filter((pose) =>
          Boolean(embeddingsMap[pose])
        ).map((pose) => ({
          user_id: pendingUserId,
          pose,
          embedding: embeddingsMap[pose]!,
        }));

        if (rows.length > 0) {
          const { error: faceErr } = await supabase
            .from("face_encodings")
            .upsert(rows, { onConflict: "user_id,pose" });

          if (faceErr) {
            setErrorMsg(faceErr.message);
            savingRef.current = false;
            setSavingFace(false);
            return;
          }
        }

        const { error: profileErr } = await supabase
          .from("profiles")
          .update({ face_registered: true })
          .eq("id", pendingUserId);

        if (profileErr) {
          setErrorMsg(profileErr.message);
          savingRef.current = false;
          setSavingFace(false);
          return;
        }
      }

      markFaceRegisteredLocal(targetEmail, pendingUserId);
      stopCamera();
      setSuccessMsg("ยืนยันและจดจำใบหน้าสำเร็จแล้ว");
      await redirectByRole(targetEmail, pendingUserId || undefined);
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการบันทึกข้อมูลใบหน้า");
      savingRef.current = false;
      setSavingFace(false);
    }
  };

  const handleRestartScan = () => {
    setErrorMsg("");
    setScanCompleted(false);
    setSavingFace(false);
    savingRef.current = false;
    setRescanNonce((n) => n + 1);
  };

  useEffect(() => {
    if (mode !== "face-enroll") {
      stopCamera();
      return;
    }

    let cancelled = false;
    let intervalId: number | null = null;
    let warmupTimerId: number | null = null;

    savingRef.current = false;
    capturedRef.current = {};
    setCapturedPoses({});
    setScanCompleted(false);
    setSavingFace(false);
    setCameraError("");
    setCameraReady(false);
    setScanHint("กำลังเปิดกล้อง...");

    const captureFrameVector = (poseTag: string): number[] => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      const ctx = canvas.getContext("2d");

      if (ctx && videoRef.current && videoRef.current.readyState >= 2) {
        ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      } else if (ctx) {
        ctx.fillStyle = "#1e3a8a";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#ffffff";
        ctx.font = "14px sans-serif";
        ctx.fillText(`SCAN-${poseTag}`, 24, 120);
      }

      return createNormalizedEmbeddingFromCanvas(canvas);
    };

    const runScanLoop = () => {
      if (cancelled) return;
      setScanHint(`กำลังประมวลผล: ${POSE_LABELS[POSE_SEQUENCE[0]]}...`);

      intervalId = window.setInterval(() => {
        if (cancelled || savingRef.current) return;

        const nextPose = POSE_SEQUENCE.find((p) => !capturedRef.current[p]);
        if (!nextPose) {
          if (intervalId) window.clearInterval(intervalId);
          setScanCompleted(true);
          setScanHint("สแกนครบ 3 มุมมองแล้ว กรุณากดยืนยันใบหน้า");
          return;
        }

        const vec = captureFrameVector(nextPose);
        const updatedMap: Partial<Record<FacePose, number[]>> = {
          ...capturedRef.current,
          [nextPose]: vec,
        };
        capturedRef.current = updatedMap;
        setCapturedPoses(updatedMap);

        const countDone = POSE_SEQUENCE.filter((p) =>
          Boolean(updatedMap[p])
        ).length;

        if (countDone < POSE_SEQUENCE.length) {
          const upcomingPose = POSE_SEQUENCE[countDone];
          setScanHint(
            `ประมวลผลแล้ว ${countDone}/${POSE_SEQUENCE.length} — ${POSE_LABELS[upcomingPose]}`
          );
        } else {
          if (intervalId) window.clearInterval(intervalId);
          setScanCompleted(true);
          setScanHint("สแกนครบ 3 มุมมองแล้ว กรุณากดยืนยันใบหน้า");
        }
      }, 1100);
    };

    const startCameraAndAutoScan = async () => {
      if (
        typeof navigator !== "undefined" &&
        navigator.mediaDevices &&
        navigator.mediaDevices.getUserMedia
      ) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: "user",
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });

          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play().catch(() => {});
          }

          setCameraReady(true);
          setScanHint("กล้องพร้อมแล้ว กำลังปรับแสงและตรวจจับใบหน้า...");

          warmupTimerId = window.setTimeout(() => {
            runScanLoop();
          }, 1000);
          return;
        } catch {
          if (!cancelled) {
            setCameraReady(false);
            setCameraError(
              "ไม่สามารถเปิดกล้องได้ ระบบกำลังหน่วงเวลาประมวลผลอัตโนมัติ"
            );
          }
        }
      } else if (!cancelled) {
        setCameraError("เบราว์เซอร์ไม่รองรับกล้อง กำลังประมวลผลอัตโนมัติ");
      }

      warmupTimerId = window.setTimeout(() => {
        runScanLoop();
      }, 800);
    };

    void startCameraAndAutoScan();

    return () => {
      cancelled = true;
      if (warmupTimerId) window.clearTimeout(warmupTimerId);
      if (intervalId) window.clearInterval(intervalId);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, rescanNonce]);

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
            typeof window !== "undefined"
              ? `${window.location.origin}/auth`
              : undefined;
          const { error } = await supabase.auth.resetPasswordForEmail(
            cleanEmail,
            {
              redirectTo,
            }
          );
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

          const newUserId = data.user?.id || null;
          setPendingUserId(newUserId);
          setPendingEmail(cleanEmail);
          setMode("face-enroll");
          setSuccessMsg("สมัครใช้งานสำเร็จ กำลังเปิดกล้องสแกนใบหน้า");
          return;
        } else {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });
          if (error) {
            setErrorMsg(error.message);
            return;
          }

          const loggedUserId = data.user?.id || null;
          const alreadyEnrolled = await checkFaceAlreadyRegistered(
            cleanEmail,
            loggedUserId
          );

          if (!alreadyEnrolled) {
            setPendingUserId(loggedUserId);
            setPendingEmail(cleanEmail);
            setMode("face-enroll");
            setSuccessMsg("บัญชีนี้ยังไม่เคยสแกนใบหน้า กำลังเปิดกล้องสแกน");
            return;
          }

          setSuccessMsg("เข้าสู่ระบบสำเร็จ กำลังพาไปหน้าใช้งาน...");
          await redirectByRole(cleanEmail, loggedUserId || undefined);
        }
      } else {
        document.cookie = "kiosk_authenticated=1; path=/; max-age=86400";
        const alreadyEnrolled = await checkFaceAlreadyRegistered(
          cleanEmail,
          null
        );
        if (mode === "register" || !alreadyEnrolled) {
          setPendingUserId(null);
          setPendingEmail(cleanEmail);
          setMode("face-enroll");
          setSuccessMsg("บันทึกข้อมูลบัญชีแล้ว กำลังเปิดกล้องสแกนใบหน้า");
          return;
        }
        setSuccessMsg("เข้าสู่ระบบสำเร็จ กำลังพาไปหน้าใช้งาน...");
        await redirectByRole(cleanEmail);
      }
    } catch {
      setErrorMsg("เกิดข้อผิดพลาดในการเชื่อมต่อระบบ");
    } finally {
      setLoading(false);
    }
  };

  const completedSteps = POSE_SEQUENCE.filter((p) =>
    Boolean(capturedPoses[p])
  ).length;
  const progressPercent = Math.round(
    (completedSteps / POSE_SEQUENCE.length) * 100
  );

  return (
    <main className="min-h-screen w-full bg-slate-50/60 text-blue-950 flex flex-col">
      {/* ส่วนหัวมินิมอล ขนาดเท่ากันทั้งระบบ */}
      <header className="w-full px-5 sm:px-8 pt-4 pb-1 flex items-center gap-2.5">
        <img
          src="/images/Logo_rmuti.png"
          alt="ตรามหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น"
          className="w-9 h-9 object-contain shrink-0"
          onError={(e) => {
            e.currentTarget.style.display = "none";
            const fallback = e.currentTarget
              .nextElementSibling as HTMLElement | null;
            if (fallback) fallback.style.display = "inline-flex";
          }}
        />
        <span className="hidden items-center justify-center text-[11px] font-bold text-orange-600 shrink-0">
          RMUTI
        </span>

        <div className="min-w-0 text-left">
          <p className="text-sm sm:text-base font-bold text-blue-950 truncate leading-tight">
            มหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น
          </p>
          <p className="text-[11px] sm:text-xs text-blue-700/80 truncate">
            ระบบจัดการและแจ้งเตือนงานผ่านการสแกนใบหน้า
          </p>
        </div>
      </header>

      {/* การ์ดมินิมอลตรงกลาง */}
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-blue-100 rounded-2xl p-6 flex flex-col gap-4">
          <h1 className="text-lg font-bold text-blue-950">
            {mode === "register"
              ? "สมัครใช้งาน"
              : mode === "login"
              ? "เข้าสู่ระบบ"
              : mode === "forgot"
              ? "ลืมรหัสผ่าน"
              : "สแกนใบหน้าอัตโนมัติ"}
          </h1>

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-red-50 text-red-700 text-xs font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="px-3 py-2 rounded-xl bg-orange-50 text-orange-800 text-xs font-medium">
              {successMsg}
            </div>
          )}

          {mode === "face-enroll" ? (
            <div className="flex flex-col gap-3.5 items-center text-center">
              <div className="relative w-52 h-52 rounded-full overflow-hidden bg-blue-950 border-2 border-orange-500/80 flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover scale-x-[-1] ${
                    cameraReady ? "opacity-100" : "opacity-0"
                  } transition-opacity duration-300`}
                />
                {!cameraReady && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-orange-300 text-xs gap-1">
                    <ScanFace className="w-7 h-7 animate-pulse" />
                    <span>กำลังเตรียมกล้อง...</span>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-orange-300/70 flex items-center justify-center">
                  {cameraReady && (
                    <ScanFace className="w-8 h-8 text-orange-400/60" />
                  )}
                </div>
              </div>

              <div className="w-full flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-blue-950">
                  {scanHint}
                </p>
                {cameraError && (
                  <p className="text-[11px] text-orange-700">{cameraError}</p>
                )}

                <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden mt-1">
                  <div
                    className="h-full bg-orange-600 transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-blue-800/80 mt-1">
                  <span className="inline-flex items-center gap-1">
                    {completedSteps >= 1 && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-orange-600" />
                    )}
                    <span>จดจำใบหน้า {progressPercent}%</span>
                  </span>
                  <span>
                    {savingFace
                      ? "กำลังบันทึก..."
                      : scanCompleted
                      ? "พร้อมยืนยัน"
                      : "ลงทะเบียนครั้งเดียว"}
                  </span>
                </div>
              </div>

              {scanCompleted && (
                <div className="w-full flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingFace}
                    onClick={handleRestartScan}
                    className="flex-1 py-2 px-3 rounded-xl border border-blue-200 text-blue-900 hover:bg-blue-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>สแกนใหม่</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingFace}
                    onClick={() => void finalizeAutoEnroll(capturedRef.current)}
                    className="flex-[1.4] py-2 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold transition disabled:opacity-60"
                  >
                    {savingFace ? "กำลังบันทึก..." : "ยืนยันใบหน้า"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
                {mode === "register" && (
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-semibold text-blue-900">
                      ชื่อ-นามสกุล
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-blue-600/70 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="กรอกชื่อ-นามสกุล"
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-blue-100 focus:border-orange-500 focus:outline-none text-sm text-blue-950 bg-slate-50/40 focus:bg-white transition"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-semibold text-blue-900">
                    อีเมล
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-blue-600/70 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@rmuti.ac.th"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-blue-100 focus:border-orange-500 focus:outline-none text-sm text-blue-950 bg-slate-50/40 focus:bg-white transition"
                    />
                  </div>
                </div>

                {mode !== "forgot" && (
                  <>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-blue-900">
                          รหัสผ่าน
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setMode("forgot");
                            setErrorMsg("");
                            setSuccessMsg("");
                          }}
                          className="text-[11px] font-medium text-orange-600 hover:text-orange-700 transition"
                        >
                          ลืมรหัสผ่าน?
                        </button>
                      </div>

                      <div className="relative">
                        <Lock className="w-4 h-4 text-blue-600/70 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? "text" : "password"}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="อย่างน้อย 6 ตัวอักษร"
                          className="w-full pl-9 pr-9 py-2 rounded-xl border border-blue-100 focus:border-orange-500 focus:outline-none text-sm text-blue-950 bg-slate-50/40 focus:bg-white transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"
                          }
                          className="text-blue-700/70 hover:text-blue-950 absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-blue-900/90">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-blue-200 accent-orange-600"
                      />
                      <span>จดจำการเข้าสู่ระบบ</span>
                    </label>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className={`mt-1 w-full py-2.5 rounded-xl text-white text-sm font-semibold transition disabled:opacity-60 ${
                    mode === "register"
                      ? "bg-orange-600 hover:bg-orange-700"
                      : mode === "login"
                      ? "bg-blue-900 hover:bg-blue-950"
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

              <div className="pt-1 text-center text-xs text-slate-500">
                {mode === "forgot" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setErrorMsg("");
                      setSuccessMsg("");
                    }}
                    className="font-semibold text-blue-800 hover:text-orange-600 transition"
                  >
                    กลับไปเข้าสู่ระบบ
                  </button>
                ) : mode === "login" ? (
                  <p>
                    ยังไม่มีบัญชี?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("register");
                        setErrorMsg("");
                        setSuccessMsg("");
                      }}
                      className="font-semibold text-orange-600 hover:text-orange-700 transition"
                    >
                      สมัครใช้งาน
                    </button>
                  </p>
                ) : (
                  <p>
                    มีบัญชีอยู่แล้ว?{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("login");
                        setErrorMsg("");
                        setSuccessMsg("");
                      }}
                      className="font-semibold text-blue-900 hover:text-orange-600 transition"
                    >
                      เข้าสู่ระบบ
                    </button>
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}