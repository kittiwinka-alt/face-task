"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, Upload, X, CheckCircle2, RefreshCw, AlertCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { FACE_POSES, FacePose } from "@/lib/types";

interface FaceEnrollModalProps {
  open: boolean;
  onClose: () => void;
  userId: string | null;
  mode: "live" | "demo";
  onSaved?: () => void;
}

const POSE_LABELS: Record<FacePose, { title: string; hint: string }> = {
  front: { title: "หน้าตรง", hint: "มองตรงเข้าหากล้อง แสงสว่างชัดเจน" },
  left: { title: "หันซ้ายเล็กน้อย", hint: "เอียงหน้าไปทางซ้ายประมาณ 15-20 องศา" },
  right: { title: "หันขวาเล็กน้อย", hint: "เอียงหน้าไปทางขวาประมาณ 15-20 องศา" },
};

function readFileAsJpegDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("อ่านไฟล์ภาพไม่สำเร็จ"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ"));
      img.onload = () => {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("ไม่สามารถเตรียมภาพได้"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.88));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

export default function FaceEnrollModal({
  open,
  onClose,
  userId,
  mode,
  onSaved,
}: FaceEnrollModalProps) {
  const [inputTab, setInputTab] = useState<"camera" | "upload">("camera");
  const [activePose, setActivePose] = useState<FacePose>("front");
  const [captures, setCaptures] = useState<Partial<Record<FacePose, string>>>({});
  const [cameraError, setCameraError] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!open || inputTab !== "camera") {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError("");

    const startCamera = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("เบราว์เซอร์นี้ไม่รองรับการเปิดกล้อง กรุณาเลือกแท็บอัปโหลดรูปภาพแทน");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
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
      } catch {
        if (!cancelled) {
          setCameraError("ไม่สามารถเปิดกล้องได้ กรุณาอนุญาตสิทธิ์กล้อง หรือใช้แท็บอัปโหลดรูปภาพแทน");
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, inputTab]);

  if (!open) return null;

  const capturedCount = FACE_POSES.filter((p) => Boolean(captures[p])).length;

  const handleCaptureFromCamera = () => {
    setErrorMsg("");
    setStatusMsg("");
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setErrorMsg("กล้องยังไม่พร้อม กรุณารอสักครู่แล้วลองใหม่");
      return;
    }
    const canvas = document.createElement("canvas");
    const maxDim = 640;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);

    setCaptures((prev) => ({ ...prev, [activePose]: dataUrl }));

    // เลื่อนไปมุมถัดไปที่ยังไม่ถ่ายอัตโนมัติ
    const nextMissing = FACE_POSES.find((p) => p !== activePose && !captures[p]);
    if (nextMissing) setActivePose(nextMissing);
  };

  const handleUploadFile = async (pose: FacePose, file: File | null) => {
    if (!file) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      const dataUrl = await readFileAsJpegDataUrl(file);
      setCaptures((prev) => ({ ...prev, [pose]: dataUrl }));
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "อ่านไฟล์ภาพไม่สำเร็จ");
    }
  };

  const handleSubmit = async () => {
    setErrorMsg("");
    setStatusMsg("");

    const posesToSend = FACE_POSES.filter((p) => Boolean(captures[p]));
    if (posesToSend.length === 0) {
      setErrorMsg("กรุณาถ่ายภาพหรือเลือกรูปใบหน้าอย่างน้อย 1 มุมมอง");
      return;
    }

    if (mode === "demo") {
      setStatusMsg("โหมดสาธิต: บันทึกภาพใบหน้าจำลองเรียบร้อยแล้ว");
      onSaved?.();
      return;
    }

    if (!supabase || !userId) {
      setErrorMsg("ไม่พบข้อมูลบัญชีผู้ใช้ กรุณาเข้าสู่ระบบใหม่");
      return;
    }

    setSaving(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        setErrorMsg("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง");
        return;
      }

      for (const pose of posesToSend) {
        const res = await fetch("/api/faces/captures", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            user_id: userId,
            pose,
            image: captures[pose],
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMsg(payload.error || `ส่งภาพมุม ${POSE_LABELS[pose].title} ไม่สำเร็จ`);
          return;
        }
      }

      setStatusMsg(
        `ส่งภาพใบหน้า ${posesToSend.length} มุมมองเข้าคิวประมวลผลแล้ว เครื่องสแกนจะสร้างรหัสใบหน้าให้อัตโนมัติ`
      );
      onSaved?.();
    } catch {
      setErrorMsg("เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl max-h-[92vh] flex flex-col">
        <div className="h-1.5 bg-gradient-to-r from-[#0f2952] to-orange-600 shrink-0" />

        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h3 className="text-base font-extrabold text-[#0f2952]">
              เก็บข้อมูลใบหน้าสำหรับจุดสแกน Kiosk
            </h3>
            <p className="text-xs text-slate-500">
              แนะนำให้เก็บครบ 3 มุมมอง (หน้าตรง ซ้าย ขวา) เพื่อความแม่นยำสูงสุด
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          {/* สลับโหมด กล้อง / อัปโหลดรูป */}
          <div className="inline-flex self-start rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => setInputTab("camera")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
                inputTab === "camera"
                  ? "bg-[#0f2952] text-white"
                  : "text-slate-600 hover:text-[#0f2952]"
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>เปิดกล้องสแกนใบหน้า</span>
            </button>
            <button
              type="button"
              onClick={() => setInputTab("upload")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg transition ${
                inputTab === "upload"
                  ? "bg-orange-600 text-white"
                  : "text-slate-600 hover:text-[#0f2952]"
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>เลือกรูปภาพจากเครื่อง</span>
            </button>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {inputTab === "camera" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {FACE_POSES.map((pose) => {
                  const done = Boolean(captures[pose]);
                  const active = activePose === pose;
                  return (
                    <button
                      key={pose}
                      type="button"
                      onClick={() => setActivePose(pose)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                        active
                          ? "bg-[#0f2952] text-white border-[#0f2952]"
                          : done
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      {done && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{POSE_LABELS[pose].title}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-video flex items-center justify-center border border-slate-200">
                {cameraError ? (
                  <p className="text-xs text-slate-300 px-6 text-center">{cameraError}</p>
                ) : (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                )}
                <div className="absolute bottom-3 left-3 right-3 bg-slate-950/75 text-white text-xs px-3 py-2 rounded-xl flex items-center justify-between gap-2">
                  <span>
                    <strong>{POSE_LABELS[activePose].title}:</strong> {POSE_LABELS[activePose].hint}
                  </span>
                  <button
                    type="button"
                    disabled={Boolean(cameraError)}
                    onClick={handleCaptureFromCamera}
                    className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shrink-0 disabled:opacity-50 transition"
                  >
                    ถ่ายภาพมุมนี้
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {FACE_POSES.map((pose) => (
                <label
                  key={pose}
                  className="border-2 border-dashed border-slate-200 hover:border-orange-400 rounded-2xl p-3 bg-slate-50/50 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition"
                >
                  {captures[pose] ? (
                    <img
                      src={captures[pose]}
                      alt={POSE_LABELS[pose].title}
                      className="w-full aspect-square object-cover rounded-xl border border-slate-200"
                    />
                  ) : (
                    <div className="w-full aspect-square rounded-xl bg-white border border-slate-200 flex flex-col items-center justify-center gap-1.5 text-slate-400">
                      <Upload className="w-5 h-5" />
                      <span className="text-[11px] font-semibold">เลือกรูปภาพ</span>
                    </div>
                  )}
                  <span className="text-xs font-bold text-[#0f2952]">{POSE_LABELS[pose].title}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleUploadFile(pose, e.target.files?.[0] || null)}
                  />
                </label>
              ))}
            </div>
          )}

          {/* พรีวิวภาพที่เก็บแล้ว */}
          <div className="grid grid-cols-3 gap-2.5">
            {FACE_POSES.map((pose) => (
              <div
                key={pose}
                className="rounded-xl border border-slate-200 p-2 bg-slate-50 flex items-center gap-2"
              >
                {captures[pose] ? (
                  <img
                    src={captures[pose]}
                    alt={POSE_LABELS[pose].title}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-slate-200/70 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0f2952] truncate">
                    {POSE_LABELS[pose].title}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {captures[pose] ? "พร้อมส่ง" : "ยังไม่ได้เก็บ"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCaptures({});
              setErrorMsg("");
              setStatusMsg("");
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-600 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>ล้างภาพทั้งหมด</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs sm:text-sm font-bold text-[#0f2952] transition"
            >
              ปิด
            </button>
            <button
              type="button"
              disabled={saving || capturedCount === 0}
              onClick={() => void handleSubmit()}
              className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-bold transition disabled:opacity-50"
            >
              {saving ? "กำลังส่งข้อมูล..." : `บันทึกข้อมูลใบหน้า (${capturedCount}/3)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
