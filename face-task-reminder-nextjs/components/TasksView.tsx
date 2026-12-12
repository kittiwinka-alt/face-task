"use client";

import React, { useMemo, useState } from "react";
import {
  Briefcase,
  Calendar,
  Bell,
  Plus,
  Upload,
  CheckCircle2,
  UserPlus,
} from "lucide-react";

type PriorityLevel = "high" | "mid" | "low";
type TaskStatus = "todo" | "doing" | "done";

interface TaskRecord {
  id: string;
  title: string;
  dueLabel: string;
  dueDate: string;
  priority: PriorityLevel;
  status: TaskStatus;
  assignedByAdmin?: boolean;
  overdue?: boolean;
}

const INITIAL_TASKS: TaskRecord[] = [
  {
    id: "1",
    title: "ส่งรายงานความก้าวหน้า",
    dueLabel: "เกินกำหนด · 2026-12-01 17:00",
    dueDate: "2026-12-01 17:00",
    priority: "high",
    status: "todo",
    assignedByAdmin: true,
    overdue: true,
  },
  {
    id: "2",
    title: "เตรียมสไลด์นำเสนอ",
    dueLabel: "2026-12-10 12:00",
    dueDate: "2026-12-10 12:00",
    priority: "high",
    status: "todo",
  },
  {
    id: "3",
    title: "ทดสอบระบบแจ้งเตือน",
    dueLabel: "2026-12-10 12:00",
    dueDate: "2026-12-10 12:00",
    priority: "mid",
    status: "todo",
  },
  {
    id: "4",
    title: "ส่งแบบฟอร์มฝึกงาน",
    dueLabel: "2026-12-20 09:00",
    dueDate: "2026-12-20 09:00",
    priority: "low",
    status: "todo",
  },
];

export default function TasksView() {
  const [activeTab, setActiveTab] = useState<"tasks" | "calendar" | "settings">("tasks");
  const [tasks, setTasks] = useState<TaskRecord[]>(INITIAL_TASKS);
  const [selectedId, setSelectedId] = useState<string>("1");
  const [evidenceName, setEvidenceName] = useState<string>("");
  const [closeNote, setCloseNote] = useState<string>("");
  const [feedbackMsg, setFeedbackMsg] = useState<string>("");

  // ตั้งค่าแจ้งเตือน
  const [notifyVoice, setNotifyVoice] = useState(true);
  const [notifyScreen, setNotifyScreen] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [remind3d, setRemind3d] = useState(true);
  const [remind2d, setRemind2d] = useState(true);
  const [remindDue, setRemindDue] = useState(true);

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.status !== "done"),
    [tasks]
  );

  const selectedTask = useMemo(
    () =>
      pendingTasks.find((t) => t.id === selectedId) || pendingTasks[0] || null,
    [pendingTasks, selectedId]
  );

  const priorityBadge = (priority: PriorityLevel) => {
    if (priority === "high") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200">
          สำคัญมาก
        </span>
      );
    }
    if (priority === "mid") {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
          ปานกลาง
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
        เล็กน้อย
      </span>
    );
  };

  const handleAddQuickTask = () => {
    const newId = String(Date.now());
    const nextTask: TaskRecord = {
      id: newId,
      title: `งานใหม่ #${tasks.length + 1}`,
      dueLabel: "2026-12-12 16:00",
      dueDate: "2026-12-12 16:00",
      priority: "mid",
      status: "todo",
    };
    setTasks((prev) => [...prev, nextTask]);
    setSelectedId(newId);
    setFeedbackMsg("เพิ่มรายการงานใหม่เรียบร้อยแล้ว");
  };

  const handleConfirmCloseTask = () => {
    if (!selectedTask) return;
    if (!evidenceName && !closeNote.trim()) {
      setFeedbackMsg("กรุณาแนบไฟล์หลักฐาน หรือกรอกหมายเหตุก่อนยืนยันปิดงาน");
      return;
    }

    const updated = tasks.map((item) =>
      item.id === selectedTask.id ? { ...item, status: "done" as TaskStatus } : item
    );
    setTasks(updated);
    const remaining = updated.filter((t) => t.status !== "done");
    setSelectedId(remaining[0]?.id || "");
    setEvidenceName("");
    setCloseNote("");
    setFeedbackMsg(`ปิดงาน "${selectedTask.title}" เรียบร้อยแล้ว`);
  };

  return (
    <main className="min-h-screen w-full bg-blue-50/30 text-blue-950 flex flex-col">
      {/* ส่วนหัว: ตรามหาวิทยาลัย + ชื่อเต็ม + คำอธิบาย / ด้านขวามีเฉพาะปุ่ม "ลงทะเบียน" */}
      <header className="w-full bg-white border-b border-blue-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <img
            src="/images/Logo_rmuti.png"
            alt="ตรามหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น"
            className="w-12 h-12 sm:w-14 sm:h-14 object-contain shrink-0"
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
            <p className="text-lg sm:text-xl xl:text-2xl font-extrabold text-blue-950 truncate leading-tight">
              มหาวิทยาลัยเทคโนโลยีราชมงคลอีสาน วิทยาเขตขอนแก่น
            </p>
            <p className="text-xs sm:text-sm text-blue-700 font-medium truncate mt-0.5">
              ระบบจัดการและแจ้งเตือนงานผ่านการสแกนใบหน้า
            </p>
          </div>
        </div>

        <a
          href="/auth"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>ลงทะเบียน</span>
        </a>
      </header>

      {/* เนื้อหาหลัก */}
      <div className="w-full max-w-7xl mx-auto flex-1 px-4 sm:px-6 py-5 flex flex-col gap-5">
        {/* แถบเมนูย่อย + ปุ่มเพิ่มงาน */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1.5 bg-white border border-blue-200 rounded-2xl p-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("tasks")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                activeTab === "tasks"
                  ? "bg-blue-900 text-white"
                  : "text-blue-900 hover:bg-blue-50"
              }`}
            >
              <Briefcase className="w-4 h-4" />
              <span>งานของฉัน</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                activeTab === "calendar"
                  ? "bg-blue-900 text-white"
                  : "text-blue-900 hover:bg-blue-50"
              }`}
            >
              <Calendar className="w-4 h-4" />
              <span>ปฏิทิน</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("settings")}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition ${
                activeTab === "settings"
                  ? "bg-blue-900 text-white"
                  : "text-blue-900 hover:bg-blue-50"
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>ตั้งค่าแจ้งเตือน</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleAddQuickTask}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มงาน</span>
          </button>
        </div>

        {feedbackMsg && (
          <div className="bg-orange-50 border border-orange-200 text-orange-900 text-sm font-medium px-4 py-2.5 rounded-xl flex items-center justify-between">
            <span>{feedbackMsg}</span>
            <button
              type="button"
              onClick={() => setFeedbackMsg("")}
              className="text-xs font-bold text-orange-700 hover:underline"
            >
              ปิด
            </button>
          </div>
        )}

        {activeTab === "tasks" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* คอลัมน์ซ้าย: รายการงานค้าง */}
            <section className="lg:col-span-7 bg-white border border-blue-200 rounded-2xl p-5 flex flex-col gap-4">
              <div>
                <h1 className="text-xl font-extrabold text-blue-950">
                  งานค้าง {pendingTasks.length} รายการ
                </h1>
                <p className="text-xs sm:text-sm text-blue-700/80 mt-0.5">
                  เรียงตามกำหนดส่งใกล้สุดก่อน (งานเกินกำหนดอยู่บนสุด) หากตรงกันเรียงตามความสำคัญ
                </p>
              </div>

              <div className="flex flex-col gap-3">
                {pendingTasks.map((task, idx) => {
                  const isSelected = selectedTask?.id === task.id;
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => setSelectedId(task.id)}
                      className={`w-full text-left rounded-2xl p-4 border transition flex items-center justify-between gap-3 ${
                        isSelected
                          ? "bg-orange-50/40 border-orange-500 ring-1 ring-orange-500/30"
                          : "bg-white border-blue-200 hover:border-blue-400"
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                            isSelected
                              ? "bg-orange-600 text-white"
                              : "bg-blue-950 text-white"
                          }`}
                        >
                          {idx + 1}
                        </span>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-base text-blue-950">
                              {task.title}
                            </span>
                            {task.assignedByAdmin && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-100 text-blue-800">
                                แอดมินมอบหมาย
                              </span>
                            )}
                          </div>
                          <p
                            className={`text-xs mt-1 font-medium ${
                              task.overdue ? "text-orange-600 font-semibold" : "text-blue-700/80"
                            }`}
                          >
                            {task.dueLabel}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0">{priorityBadge(task.priority)}</div>
                    </button>
                  );
                })}

                {pendingTasks.length === 0 && (
                  <div className="py-10 text-center text-blue-700 font-medium">
                    ไม่มีงานค้างในระบบแล้วครับ
                  </div>
                )}
              </div>
            </section>

            {/* คอลัมน์ขวา: รายละเอียดและยืนยันปิดงาน */}
            <section className="lg:col-span-5 bg-white border border-blue-200 rounded-2xl p-5 flex flex-col gap-4">
              {selectedTask ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    {priorityBadge(selectedTask.priority)}
                    <span className="px-3 py-1 rounded-full text-xs font-bold bg-orange-50 text-orange-700 border border-orange-200">
                      รอดำเนินการ
                    </span>
                  </div>

                  <div>
                    <h2 className="text-xl font-extrabold text-blue-950">
                      {selectedTask.title}
                    </h2>
                    <p className="text-xs text-blue-700/80 mt-1">
                      กำหนดส่ง: {selectedTask.dueDate}
                    </p>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-bold text-blue-950">
                      หลักฐานการทำงาน (ภาพถ่ายหรือเอกสาร)
                    </label>
                    <label className="border-2 border-dashed border-blue-200 hover:border-orange-400 rounded-2xl p-6 bg-blue-50/30 flex flex-col items-center justify-center text-center cursor-pointer transition">
                      <Upload className="w-6 h-6 text-blue-800 mb-2" />
                      <span className="text-sm font-semibold text-blue-900">
                        {evidenceName ? evidenceName : "ลากไฟล์มาวาง หรือ เลือกไฟล์"}
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) setEvidenceName(file.name);
                        }}
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-sm font-bold text-blue-950">
                      หมายเหตุ (กรณีฉุกเฉินที่แนบหลักฐานไม่ได้)
                    </label>
                    <textarea
                      rows={3}
                      value={closeNote}
                      onChange={(e) => setCloseNote(e.target.value)}
                      placeholder="ระบุรายละเอียดหรือเหตุผลเพิ่มเติม..."
                      className="w-full rounded-xl border border-blue-200 focus:border-orange-500 focus:outline-none p-3 text-sm text-blue-950 bg-white"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmCloseTask}
                    className="w-full py-3 rounded-xl bg-blue-900 hover:bg-blue-950 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition"
                  >
                    <CheckCircle2 className="w-4 h-4 text-orange-400" />
                    <span>ยืนยันและปิดงาน</span>
                  </button>
                </>
              ) : (
                <div className="py-12 text-center text-blue-700">
                  เลือกรายการงานทางซ้ายเพื่อดูรายละเอียด
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "calendar" && (
          <section className="bg-white border border-blue-200 rounded-2xl p-5 flex flex-col gap-3">
            <h2 className="text-lg font-extrabold text-blue-950">กำหนดส่งงาน</h2>
            <div className="divide-y divide-blue-100">
              {pendingTasks.map((t) => (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <span className="font-semibold text-blue-950">{t.title}</span>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
                    {t.dueLabel}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === "settings" && (
          <section className="bg-white border border-blue-200 rounded-2xl p-5 flex flex-col gap-4 max-w-2xl">
            <h2 className="text-lg font-extrabold text-blue-950">ตั้งค่าการแจ้งเตือน</h2>
            <div className="flex flex-col gap-2.5 text-sm font-medium text-blue-950">
              <label className="flex items-center justify-between p-3 rounded-xl border border-blue-200 bg-blue-50/30">
                <span>แจ้งเตือนด้วยเสียงพูด (TTS) เมื่อสแกนใบหน้า</span>
                <input
                  type="checkbox"
                  checked={notifyVoice}
                  onChange={(e) => setNotifyVoice(e.target.checked)}
                  className="w-4 h-4 accent-orange-600"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-blue-200 bg-blue-50/30">
                <span>แสดงผลบนหน้าจอมอนิเตอร์</span>
                <input
                  type="checkbox"
                  checked={notifyScreen}
                  onChange={(e) => setNotifyScreen(e.target.checked)}
                  className="w-4 h-4 accent-orange-600"
                />
              </label>
              <label className="flex items-center justify-between p-3 rounded-xl border border-blue-200 bg-blue-50/30">
                <span>แจ้งเตือนทางอีเมล</span>
                <input
                  type="checkbox"
                  checked={notifyEmail}
                  onChange={(e) => setNotifyEmail(e.target.checked)}
                  className="w-4 h-4 accent-orange-600"
                />
              </label>
              <div className="pt-2 border-t border-blue-100 flex flex-wrap gap-4">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={remind3d}
                    onChange={(e) => setRemind3d(e.target.checked)}
                    className="w-4 h-4 accent-orange-600"
                  />
                  <span>เตือนล่วงหน้า 3 วัน</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={remind2d}
                    onChange={(e) => setRemind2d(e.target.checked)}
                    className="w-4 h-4 accent-orange-600"
                  />
                  <span>เตือนล่วงหน้า 2 วัน</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={remindDue}
                    onChange={(e) => setRemindDue(e.target.checked)}
                    className="w-4 h-4 accent-orange-600"
                  />
                  <span>เตือนวันครบกำหนด</span>
                </label>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}