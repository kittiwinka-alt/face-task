"use client";

import React, { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ScanFace,
  Volume2,
  CheckCircle2,
  AlertCircle,
  QrCode,
  Clock,
  Camera,
} from "lucide-react";
import {
  buildSpokenMessage,
  daysLeftUntil,
  formatDueBadge,
  formatScanTime,
  isUrgentTask,
} from "@/lib/format";

type StatusLight = "idle" | "red" | "green";
type ConnectionState = "checking" | "live" | "demo" | "error";

interface TaskItem {
  id: string;
  title: string;
  dueLabel: string;
  daysLeft: number;
}

interface ScanResultState {
  statusLight: StatusLight;
  userName: string;
  roleLabel: string;
  scannedAt: string;
  urgentTasks: TaskItem[];
  spokenText: string;
}

interface KioskTaskDto {
  id: string;
  title: string;
  due_at: string;
  priority: "high" | "mid" | "low";
  status: "todo" | "doing" | "done";
}

interface KioskScanDto {
  id: number;
  result: "pending" | "clear" | "cooldown" | "unknown";
  scanned_at: string;
  display_allowed: boolean;
  speak_allowed: boolean;
  user: { id: string; full_name: string; role: "admin" | "user" } | null;
  tasks: KioskTaskDto[];
}

interface KioskStateResponse {
  configured: boolean;
  scan: KioskScanDto | null;
  error?: string;
}

const POLL_INTERVAL_MS = 2000;
const INITIAL_SCAN_FRESH_MS = 60 * 1000;

function QrCodeBox({ value, label = "MY TASKS" }: { value: string; label?: string }) {
  return (
    <div className="bg-white border border-blue-200 rounded-xl p-2.5 flex flex-col items-center justify-center shrink-0">
      <QRCodeSVG
        value={value}
        size={88}
        level="M"
        marginSize={0}
        bgColor="#ffffff"
        fgColor="#172554"
        className="w-20 h-20 xl:w-24 xl:h-24"
        aria-label={`QR Code สำหรับ ${value}`}
      />
      <span className="mt-1 text-[10px] font-bold tracking-wider text-blue-900 uppercase">
        {label}
      </span>
    </div>
  );
}

export default function KioskView() {
  const [tasksUrl, setTasksUrl] = useState("http://localhost:3000/tasks");
  const [cameraStreamUrl, setCameraStreamUrl] = useState<string>("");
  const [cameraConnected, setCameraConnected] = useState<boolean>(false);
  const utteranceQueueRef = useRef<SpeechSynthesisUtterance[]>([]);
  const lastScanIdRef = useRef<number | null>(null);
  const [connection, setConnection] = useState<ConnectionState>("checking");
  const [connectionError, setConnectionError] = useState<string>("");
  const [scanData, setScanData] = useState<ScanResultState>({
    statusLight: "idle",
    userName: "รอการสแกนใบหน้า",
    roleLabel: "เดินผ่านกล้องเพื่อตรวจสอบงาน",
    scannedAt: "--:--:--",
    urgentTasks: [],
    spokenText:
      "สวัสดีค่ะ ระบบพร้อมตรวจสอบงานที่ใกล้ถึงกำหนดส่งภายใน 3 วันทันทีเมื่อสแกนใบหน้า",
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      setTasksUrl(`${window.location.origin}/tasks`);

      const envStreamUrl = process.env.NEXT_PUBLIC_CAMERA_STREAM_URL || "";
      if (envStreamUrl) {
        setCameraStreamUrl(envStreamUrl);
      }

      if ("speechSynthesis" in window) {
        window.speechSynthesis.getVoices();
        window.speechSynthesis.onvoiceschanged = () => {
          window.speechSynthesis.getVoices();
        };
      }
    }
  }, []);

  const findThaiVoice = (): SpeechSynthesisVoice | null => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return null;
    }
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return null;

    return (
      voices.find((v) => v.lang.toLowerCase().startsWith("th")) ||
      voices.find((v) => v.name.toLowerCase().includes("thai")) ||
      null
    );
  };

  const speakThai = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      utteranceQueueRef.current = [];

      const thaiVoice = findThaiVoice();
      const parts = text
        .split(/(?<=ค่ะ|คะ|ครับ|ค่ะ\s|คะ\s|ครับ\s)/)
        .map((s) => s.trim())
        .filter(Boolean);

      const chunks = parts.length > 0 ? parts : [text];

      chunks.forEach((chunk) => {
        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.lang = "th-TH";
        utterance.rate = 0.98;
        utterance.pitch = 1.0;
        if (thaiVoice) {
          utterance.voice = thaiVoice;
        }
        utteranceQueueRef.current.push(utterance);
        synth.speak(utterance);
      });
    } catch {
      // เครื่องที่ไม่มีเสียงพูดหรือเบราว์เซอร์ไม่อนุญาต: หน้าจอยังแสดงผลตามปกติ
    }
  };

  const applyScan = (scan: KioskScanDto, announce: boolean) => {
    if (!scan.user) return;
    if (scan.result !== "pending" && scan.result !== "clear") return;

    const timeStr = formatScanTime(scan.scanned_at);

    // ผู้ใช้ปิดการแสดงผลบนหน้าจอไว้: แจ้งเพียงว่าตรวจพบผู้ใช้งาน ไม่เปิดเผยชื่องานหรือเสียง
    if (!scan.display_allowed) {
      if (announce) {
        setScanData({
          statusLight: "idle",
          userName: "ตรวจพบผู้ใช้งาน",
          roleLabel: `ปิดการแสดงผลบนหน้าจอไว้ · สแกนเวลา ${timeStr}`,
          scannedAt: timeStr,
          urgentTasks: [],
          spokenText: "ผู้ใช้นี้ปิดการแสดงผลบนหน้าจอไว้",
        });
      }
      return;
    }

    const urgentTasks: TaskItem[] = scan.tasks
      .filter((t) => isUrgentTask(t.due_at))
      .map((t) => ({
        id: t.id,
        title: t.title,
        dueLabel: formatDueBadge(t.due_at),
        daysLeft: daysLeftUntil(t.due_at),
      }));

    const dueCount = urgentTasks.length;
    const spoken = buildSpokenMessage(scan.user.full_name, dueCount);

    setScanData({
      statusLight: dueCount > 0 ? "red" : "green",
      userName: scan.user.full_name,
      roleLabel: `${scan.user.role === "admin" ? "ผู้ดูแลระบบ" : "ผู้ใช้งานระบบ"} · สแกนเวลา ${timeStr}`,
      scannedAt: timeStr,
      urgentTasks,
      spokenText: spoken,
    });

    if (announce && scan.speak_allowed) {
      speakThai(spoken);
    }
  };

  const handleSetCameraStream = (url: string) => {
    setCameraStreamUrl(url.trim());
    if (!url.trim()) {
      setCameraConnected(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      (
        window as unknown as {
          setCameraStream?: (url: string) => void;
        }
      ).setCameraStream = handleSetCameraStream;
    }
  });

  // ดึงผลสแกนล่าสุดจากอุปกรณ์เป็นระยะ แล้วพูด/อัปเดตหน้าจอเมื่อมีรายการสแกนใหม่เท่านั้น
  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    const poll = async () => {
      try {
        const res = await fetch("/api/kiosk/state", { cache: "no-store" });
        const data = (await res.json()) as KioskStateResponse;
        if (cancelled) return;

        if (!res.ok || data.error) {
          setConnection("error");
          setConnectionError(data.error || `เซิร์ฟเวอร์ตอบกลับ ${res.status}`);
          return;
        }
        setConnectionError("");

        if (!data.configured) {
          setConnection("demo");
          return;
        }
        setConnection("live");

        const scan = data.scan;
        if (!scan) return;

        if (lastScanIdRef.current === null) {
          // รอบแรกหลังเปิดหน้าจอ: แสดงผลสแกนล่าสุดเฉพาะที่เพิ่งเกิดขึ้น ไม่พูดซ้ำ
          lastScanIdRef.current = scan.id;
          const ageMs = Date.now() - new Date(scan.scanned_at).getTime();
          if (ageMs >= 0 && ageMs <= INITIAL_SCAN_FRESH_MS) {
            applyScan(scan, false);
          }
          return;
        }

        if (scan.id !== lastScanIdRef.current) {
          lastScanIdRef.current = scan.id;
          applyScan(scan, true);
        }
      } catch {
        if (!cancelled) {
          setConnection("error");
          setConnectionError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
        }
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
        }
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const initials = scanData.userName.replace(/^คุณ/, "").trim().slice(0, 2);
  const dueWithin3DaysTasks = scanData.urgentTasks.length;

  return (
    <main className="h-screen overflow-hidden w-full bg-white text-slate-800 flex flex-col justify-between p-3 sm:p-4 lg:p-5 gap-3">
      {/* แถบด้านบน: ปรับขนาดตัวอักษรและโลโก้ให้กระชับเหมือนหน้าเดิม */}
      <header className="w-full bg-white px-1 py-0.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/images/Logo_rmuti.png"
            alt="ตรามหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น"
            className="w-9 h-9 sm:w-10 sm:h-10 object-contain shrink-0"
            onError={(e) => {
              e.currentTarget.style.display = "none";
              const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
              if (fallback) fallback.style.display = "inline-flex";
            }}
          />
          <span className="hidden items-center justify-center text-xs font-bold text-orange-600 shrink-0">
            RMUTI
          </span>

          <div className="min-w-0 text-left">
            <p className="text-sm sm:text-base font-bold text-blue-950 truncate leading-tight">
              มหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น
            </p>
            <p className="text-xs text-blue-700 font-medium truncate">
              ระบบจัดการและแจ้งเตือนงานผ่านการสแกนใบหน้า
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            title={connection === "error" ? connectionError : undefined}
            className={`flex items-center gap-2 px-3 py-1 rounded-full border ${
              connection === "live"
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : connection === "demo"
                ? "bg-orange-50 border-orange-200 text-orange-700"
                : connection === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-slate-50 border-slate-200 text-slate-600"
            }`}
          >
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                connection === "live"
                  ? "bg-emerald-500"
                  : connection === "demo"
                  ? "bg-orange-500"
                  : connection === "error"
                  ? "bg-red-500"
                  : "bg-slate-400 animate-pulse"
              }`}
            />
            <span className="text-[11px] sm:text-xs font-semibold whitespace-nowrap">
              {connection === "live"
                ? "ออนไลน์ · รับผลสแกนจริง"
                : connection === "demo"
                ? "โหมดสาธิต · ยังไม่เชื่อมต่อ Supabase"
                : connection === "error"
                ? `ขาดการเชื่อมต่อ${connectionError ? `: ${connectionError}` : ""}`
                : "กำลังตรวจสอบการเชื่อมต่อ..."}
            </span>
          </div>

          <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-orange-50 border border-orange-200">
            <span className="inline-block w-2 h-2 rounded-full bg-orange-500" />
            <span className="text-xs font-semibold text-orange-700">มทร.อีสาน วขก.</span>
          </div>
        </div>
      </header>

      {/* เนื้อหาหลัก: สัดส่วน 60 : 40 (ซ้าย 60% กล้องสแกนหน้า + TTS / ขวา 40% มอนิเตอร์ + QR Code) */}
      <div className="w-full flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-4 lg:gap-5 items-stretch">
        {/* ฝั่งซ้าย (60%): กรอบสแกนใบหน้าดึงภาพสดจากกล้อง/Raspberry Pi + การ์ดเสียงพูดอัตโนมัติ (TTS) */}
        <div className="flex flex-col justify-between gap-3 min-h-0">
          <div className="w-full flex-1 min-h-[200px] bg-blue-50/40 border border-blue-200 rounded-xl flex flex-col justify-between p-3.5 gap-2.5 overflow-hidden">
            {/* แถบสถานะด้านบนในกรอบสแกนใบหน้า */}
            <div className="w-full flex items-center justify-between gap-2 bg-white/95 border border-blue-200 rounded-xl px-3.5 py-2 z-10 shrink-0">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-blue-800 shrink-0" />
                <span className="text-xs font-bold text-blue-950">
                  {cameraConnected ? "ภาพสดจากกล้อง / Raspberry Pi" : "สถานะการแจ้งเตือน"}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-2.5 py-1 rounded-lg border ${
                    scanData.statusLight === "red"
                      ? "bg-red-50 text-red-700 border-red-300"
                      : "bg-white text-red-700/80 border-red-200"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full border-2 ${
                      scanData.statusLight === "red"
                        ? "bg-red-600 border-red-700 shadow-[0_0_12px_rgba(220,38,38,0.85)]"
                        : "bg-red-200/80 border-red-300"
                    }`}
                  />
                  มีงานค้าง
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold px-2.5 py-1 rounded-lg border ${
                    scanData.statusLight === "green"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                      : "bg-white text-emerald-700/80 border-emerald-200"
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full border-2 ${
                      scanData.statusLight === "green"
                        ? "bg-emerald-500 border-emerald-600 shadow-[0_0_12px_rgba(16,185,129,0.85)]"
                        : "bg-emerald-200/80 border-emerald-300"
                    }`}
                  />
                  ไม่มีงานค้าง
                </span>
              </div>
            </div>

            {/* พื้นที่แสดงภาพสดจากกล้อง / Raspberry Pi */}
            <div className="relative flex-1 min-h-0 w-full rounded-xl overflow-hidden bg-slate-950/5 border border-blue-200/70 flex items-center justify-center">
              {cameraStreamUrl ? (
                <img
                  src={cameraStreamUrl}
                  alt="ภาพสดจากกล้องสแกนใบหน้า"
                  className="w-full h-full object-cover"
                  onLoad={() => setCameraConnected(true)}
                  onError={() => setCameraConnected(false)}
                />
              ) : null}

              {!cameraConnected && (
                <div className="flex flex-col items-center justify-center text-center px-4 py-2">
                  <ScanFace className="w-12 h-12 xl:w-14 xl:h-14 text-blue-300 mb-2" />
                  <p className="text-sm xl:text-base font-semibold text-blue-900">
                    พื้นที่แสดงภาพสดจากกล้องสแกนใบหน้า
                  </p>
                  <p className="text-xs text-blue-600/80 mt-0.5">
                    ตั้งค่า NEXT_PUBLIC_CAMERA_STREAM_URL หรือเรียก window.setCameraStream(url) เพื่อดึงภาพสดจาก Raspberry Pi
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* การ์ดเสียงพูดอัตโนมัติ (TTS) ใต้กรอบกล้อง */}
          <div className="bg-white border border-blue-200 rounded-xl px-4 py-3 flex items-center gap-3.5 shrink-0">
            <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
              <Volume2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-blue-950">
                  เสียงพูดอัตโนมัติ (TTS)
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                  เปิดเสียงอยู่
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 italic mt-0.5 line-clamp-2">
                “{scanData.spokenText}”
              </p>
            </div>
          </div>
        </div>

        {/* ฝั่งขวา (40%): หน้าจอมอนิเตอร์จุดสแกน + สรุปจำนวนงานใน 3 วัน + QR Code */}
        <div className="flex flex-col min-h-0">
          <div className="bg-white border border-blue-200 rounded-xl p-4 flex-1 min-h-0 flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-blue-100 pb-2">
                <div className="flex items-center gap-2">
                  {scanData.statusLight === "red" ? (
                    <AlertCircle className="w-4 h-4 text-red-600" />
                  ) : scanData.statusLight === "green" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Clock className="w-4 h-4 text-blue-700" />
                  )}
                  <span className="text-sm font-bold text-blue-950">
                    หน้าจอมอนิเตอร์จุดสแกน (ใกล้ครบกำหนด ≤ 3 วัน)
                  </span>
                </div>
                <span className="text-xs font-mono text-blue-700">
                  {scanData.scannedAt}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-base text-white shrink-0 ${
                      scanData.statusLight === "red"
                        ? "bg-red-600"
                        : scanData.statusLight === "green"
                        ? "bg-blue-700"
                        : "bg-orange-500"
                    }`}
                  >
                    {initials || "กต"}
                  </div>
                  <div>
                    <h2 className="text-lg xl:text-xl font-bold text-blue-950">
                      {scanData.statusLight === "idle"
                        ? scanData.userName
                        : `สวัสดีค่ะ ${scanData.userName}`}
                    </h2>
                    <p className="text-xs text-blue-700/80">
                      {scanData.roleLabel}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-start sm:self-center">
                  <div className="text-right hidden sm:block">
                    <div className="inline-flex items-center gap-1 text-xs font-bold text-blue-950">
                      <QrCode className="w-3.5 h-3.5 text-orange-600" />
                      <span>ดูงานทั้งหมดที่เว็บ</span>
                    </div>
                    <p className="text-[11px] text-blue-600/80">
                      สแกนคิวอาร์โค้ดเพื่อเปิดเว็บ
                    </p>
                  </div>
                  <QrCodeBox value={tasksUrl} label="MY TASKS" />
                </div>
              </div>

              {scanData.statusLight !== "idle" && (
                <div className="px-3.5 py-2.5 rounded-xl bg-orange-50 border border-orange-200 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold text-orange-900">
                    งานที่ต้องส่งภายใน 3 วัน
                  </span>
                  <span className="text-sm sm:text-base font-bold text-orange-600">
                    {dueWithin3DaysTasks} งาน
                  </span>
                </div>
              )}
            </div>

            {scanData.urgentTasks.length > 0 && (
              <div className="flex flex-col gap-2 overflow-hidden">
                {scanData.urgentTasks.map((task, index) => (
                  <div
                    key={task.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-blue-50/50 border border-blue-200"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-bold text-sm text-orange-600 shrink-0">
                        {index + 1}.
                      </span>
                      <span className="text-xs sm:text-sm font-medium text-blue-950 truncate">
                        {task.title}
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-800 text-xs font-semibold shrink-0">
                      {task.dueLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}