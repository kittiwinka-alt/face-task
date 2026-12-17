"use client";

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { X, Copy, Check, MessageCircle, ExternalLink } from "lucide-react";

interface LineLinkModalProps {
  open: boolean;
  onClose: () => void;
  linkCode?: string | null;
  userEmail?: string;
  isLinked?: boolean;
}

export default function LineLinkModal({
  open,
  onClose,
  linkCode,
  userEmail,
  isLinked = false,
}: LineLinkModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const lineOaUrl =
    process.env.NEXT_PUBLIC_LINE_OA_URL || "https://line.me/R/ti/p/@rmuti-facetask";
  const lineOaId = process.env.NEXT_PUBLIC_LINE_OA_ID || "@rmuti-facetask";
  const displayCode = linkCode || userEmail || "-";

  const handleCopy = async () => {
    if (!displayCode || displayCode === "-") return;
    try {
      await navigator.clipboard.writeText(displayCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ข้ามหากเบราว์เซอร์ไม่อนุญาต clipboard
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl">
        <div className="h-1.5 bg-gradient-to-r from-[#0f2952] via-emerald-600 to-orange-500" />
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <MessageCircle className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#0f2952]">เชื่อมต่อแจ้งเตือนผ่าน LINE</h3>
              <p className="text-[11px] text-slate-500">LINE Official Account ({lineOaId})</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4 text-center">
          {isLinked && (
            <div className="w-full px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              บัญชีนี้เชื่อมต่อกับ LINE เรียบร้อยแล้ว สามารถส่งรหัสใหม่เพื่อเปลี่ยนบัญชี LINE ได้
            </div>
          )}

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 inline-flex flex-col items-center gap-2">
            <QRCodeSVG value={lineOaUrl} size={172} level="M" includeMargin={false} />
            <a
              href={lineOaUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
            >
              <span>เปิดลิงก์เพิ่มเพื่อน LINE</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="w-full text-left bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col gap-2">
            <p className="text-xs font-bold text-[#0f2952]">ขั้นตอนการผูกบัญชี</p>
            <ol className="text-xs text-slate-600 list-decimal list-inside space-y-1">
              <li>สแกน QR Code ด้านบนเพื่อเพิ่มเพื่อน LINE Official Account</li>
              <li>คัดลอกรหัสยืนยันด้านล่างแล้วส่งเข้าแชต LINE</li>
              <li>ระบบจะตอบกลับยืนยันและเริ่มส่งแจ้งเตือนงานให้อัตโนมัติ</li>
            </ol>

            <div className="mt-1 flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2">
              <span className="font-mono text-base font-extrabold tracking-widest text-[#0f2952]">
                {displayCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0f2952] hover:bg-[#173b75] text-white text-xs font-bold transition"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? "คัดลอกแล้ว" : "คัดลอก"}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-bold text-[#0f2952] transition"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
}
