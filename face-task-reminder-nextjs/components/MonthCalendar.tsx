"use client";

import React from "react";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Plus } from "lucide-react";
import {
  THAI_WEEKDAYS_SHORT,
  formatThaiMonthYear,
  toLocalDateKey,
} from "@/lib/format";

export interface CalendarEventItem {
  id: string;
  title: string;
  dueDateKey: string;
  status: "todo" | "doing" | "done";
}

interface MonthCalendarProps {
  title?: string;
  year: number;
  monthIndex: number; // 0..11
  selectedDateKey: string;
  events: CalendarEventItem[];
  addButtonLabel?: string;
  onSelectDate: (dateKey: string) => void;
  onChangeMonth: (nextYear: number, nextMonthIndex: number) => void;
  onJumpToday: () => void;
  onClickAdd?: () => void;
}

export default function MonthCalendar({
  title,
  year,
  monthIndex,
  selectedDateKey,
  events,
  addButtonLabel,
  onSelectDate,
  onChangeMonth,
  onJumpToday,
  onClickAdd,
}: MonthCalendarProps) {
  const firstDayOfMonth = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const todayKey = toLocalDateKey(new Date());

  const eventsByDate = React.useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of events) {
      if (!ev.dueDateKey) continue;
      const list = map.get(ev.dueDateKey) || [];
      list.push(ev);
      map.set(ev.dueDateKey, list);
    }
    return map;
  }, [events]);

  const handlePrev = () => {
    if (monthIndex === 0) onChangeMonth(year - 1, 11);
    else onChangeMonth(year, monthIndex - 1);
  };

  const handleNext = () => {
    if (monthIndex === 11) onChangeMonth(year + 1, 0);
    else onChangeMonth(year, monthIndex + 1);
  };

  const cells: Array<{ day: number | null; dateKey: string }> = [];
  for (let i = 0; i < firstDayOfMonth; i++) {
    cells.push({ day: null, dateKey: `empty-${i}` });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const key = toLocalDateKey(new Date(year, monthIndex, d));
    cells.push({ day: d, dateKey: key });
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-5 h-5 text-orange-600 shrink-0" />
          <h2 className="text-base sm:text-lg font-extrabold text-[#0f2952]">
            {title ? `${title} · ` : ""}
            {formatThaiMonthYear(year, monthIndex)}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrev}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0f2952] transition"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>เดือนก่อนหน้า</span>
          </button>
          <button
            type="button"
            onClick={onJumpToday}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0f2952] transition"
          >
            วันนี้
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#0f2952] transition"
          >
            <span>เดือนถัดไป</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          {addButtonLabel && onClickAdd && (
            <button
              type="button"
              onClick={onClickAdd}
              className="ml-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{addButtonLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* หัวตารางวันในสัปดาห์ */}
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {THAI_WEEKDAYS_SHORT.map((dayName) => (
          <div key={dayName} className="text-[11px] font-bold text-slate-500 py-1">
            {dayName}
          </div>
        ))}
      </div>

      {/* ช่องวันที่ */}
      <div className="grid grid-cols-7 gap-1.5">
        {cells.map((cell) => {
          if (cell.day === null) {
            return <div key={cell.dateKey} className="min-h-[72px] rounded-xl bg-slate-50/40" />;
          }

          const dayEvents = eventsByDate.get(cell.dateKey) || [];
          const pendingCount = dayEvents.filter((e) => e.status !== "done").length;
          const isSelected = cell.dateKey === selectedDateKey;
          const isToday = cell.dateKey === todayKey;

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDate(cell.dateKey)}
              className={`min-h-[76px] rounded-xl p-1.5 border text-left flex flex-col justify-between transition ${
                isSelected
                  ? "border-orange-500 bg-orange-50/40 ring-1 ring-orange-400/40"
                  : "border-slate-200 bg-white hover:border-blue-300"
              }`}
            >
              <div className="flex items-center justify-between gap-1 w-full">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                    isToday
                      ? "bg-orange-600 text-white"
                      : isSelected
                      ? "text-orange-700"
                      : "text-[#0f2952]"
                  }`}
                >
                  {cell.day}
                </span>
                {dayEvents.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      pendingCount > 0
                        ? "bg-orange-500 text-white"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {dayEvents.length} งาน
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-0.5 w-full mt-1">
                {dayEvents.slice(0, 2).map((ev) => (
                  <span
                    key={ev.id}
                    className={`block truncate px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      ev.status === "done"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-[#0f2952]"
                    }`}
                  >
                    {ev.title}
                  </span>
                ))}
                {dayEvents.length > 2 && (
                  <span className="text-[10px] text-slate-400 px-1">
                    +{dayEvents.length - 2} เพิ่มเติม
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
