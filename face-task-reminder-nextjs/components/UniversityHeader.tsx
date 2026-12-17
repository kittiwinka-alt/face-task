"use client";

import React from "react";
import Link from "next/link";
import { LogOut, User, ShieldCheck, LogIn } from "lucide-react";

export interface UniversityHeaderProps {
  subtitle?: string;
  portalBadge?: string;
  userLabel?: string;
  studentId?: string;
  avatarUrl?: string | null;
  isAdmin?: boolean;
  onLogout?: () => void;
  loginHref?: string;
}

export default function UniversityHeader({
  subtitle = "ระบบจัดการและแจ้งเตือนงานผ่านการสแกนใบหน้า",
  portalBadge,
  userLabel,
  studentId,
  avatarUrl,
  isAdmin = false,
  onLogout,
  loginHref,
}: UniversityHeaderProps) {
  return (
    <header className="w-full bg-white border-b border-slate-200 shrink-0">
      {/* แถบสีเอกลักษณ์ มทร.อีสาน (กรมท่า - ส้มอิฐ) */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#0f2952] via-[#1d4486] to-[#ea580c]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-slate-50 border border-slate-200 p-1 flex items-center justify-center shrink-0">
            <img
              src="/images/Logo_rmuti.png"
              alt="ตรามหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น"
              className="w-full h-full object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                const fallback = e.currentTarget.nextElementSibling as HTMLElement | null;
                if (fallback) fallback.style.display = "inline-flex";
              }}
            />
            <span className="hidden items-center justify-center text-[11px] font-extrabold text-[#0f2952]">
              RMUTI
            </span>
          </div>

          <div className="min-w-0 text-left">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm sm:text-base font-extrabold text-[#0f2952] truncate leading-tight">
                มหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น
              </p>
              {portalBadge && (
                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
                  {portalBadge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 font-medium truncate mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>

        {(userLabel || onLogout || loginHref) && (
          <div className="flex items-center gap-2.5 shrink-0">
            {userLabel && (
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0f2952] text-white text-xs font-semibold">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={userLabel}
                    className="w-5 h-5 rounded-full object-cover border border-white/40"
                  />
                ) : isAdmin ? (
                  <ShieldCheck className="w-4 h-4 text-orange-300 shrink-0" />
                ) : (
                  <User className="w-4 h-4 text-orange-300 shrink-0" />
                )}
                <span className="max-w-[180px] truncate">{userLabel}</span>
                {studentId && (
                  <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-mono text-orange-200">
                    {studentId}
                  </span>
                )}
              </div>
            )}

            {onLogout ? (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-bold transition"
              >
                <LogOut className="w-4 h-4" />
                <span>ออกจากระบบ</span>
              </button>
            ) : loginHref ? (
              <Link
                href={loginHref}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-bold transition"
              >
                <LogIn className="w-4 h-4" />
                <span>เข้าสู่ระบบ</span>
              </Link>
            ) : null}
          </div>
        )}
      </div>
    </header>
  );
}
