"use client";

import React, { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { INITIAL_DEMO_TASKS, INITIAL_DEMO_USERS } from "@/lib/tasks";
import { PriorityLevel, ScanLogItem, TaskItem } from "@/lib/types";

export default function AdminView() {
  const [tab, setTab] = useState<"overview" | "assign" | "members">("overview");
  const [tasks, setTasks] = useState<TaskItem[]>(INITIAL_DEMO_TASKS);
  const [members, setMembers] = useState(INITIAL_DEMO_USERS);
  const [logs, setLogs] = useState<ScanLogItem[]>([]);
  const [form, setForm] = useState({
    ownerId: "1",
    title: "",
    description: "",
    date: "2026-12-12",
    time: "17:00",
    priority: "mid" as PriorityLevel,
  });

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    supabase.from("tasks").select("*").then(({ data }) => {
      if (data) setTasks(data as TaskItem[]);
    });
    supabase.from("profiles").select("*").then(({ data }) => {
      if (data && data.length > 0) {
        setMembers(data);
        setForm((prev) => ({ ...prev, ownerId: data[0].id }));
      }
    });
    supabase.from("scan_logs").select("*").order("scanned_at", { ascending: false }).limit(10).then(({ data }) => {
      if (data) setLogs(data as ScanLogItem[]);
    });
  }, []);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    const dueIso = new Date(`${form.date}T${form.time}:00`).toISOString();

    if (isSupabaseConfigured) {
      await fetch("/api/tasks/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner_id: form.ownerId,
          title: form.title,
          description: form.description,
          due_at: dueIso,
          priority: form.priority,
        }),
      });
      if (supabase) {
        const { data } = await supabase.from("tasks").select("*");
        if (data) setTasks(data as TaskItem[]);
      }
    } else {
      const target = members.find((m) => String(m.id) === String(form.ownerId)) || members[0];
      setTasks((prev) => [
        ...prev,
        {
          id: Date.now(),
          user: target.full_name,
          title: form.title,
          due_at: `${form.date}T${form.time}`,
          priority: form.priority,
          status: "todo",
          assigned_by: "admin",
        },
      ]);
    }

    setForm((prev) => ({ ...prev, title: "", description: "" }));
    setTab("overview");
  };

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 space-y-6">
      <div className="flex gap-2 bg-white p-1.5 rounded-xl border border-slate-200 w-fit">
        <button
          onClick={() => setTab("overview")}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === "overview" ? "bg-teal-700 text-white" : "text-slate-600"}`}
        >
          ภาพรวม
        </button>
        <button
          onClick={() => setTab("assign")}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === "assign" ? "bg-teal-700 text-white" : "text-slate-600"}`}
        >
          มอบหมายงาน
        </button>
        <button
          onClick={() => setTab("members")}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${tab === "members" ? "bg-teal-700 text-white" : "text-slate-600"}`}
        >
          สมาชิกและใบหน้า
        </button>
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">อุปกรณ์สแกนใบหน้า</div>
              <div className="text-lg font-bold text-emerald-600 mt-1">• ออนไลน์</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">รอดำเนินการ</div>
              <div className="text-3xl font-bold text-red-600 mt-1">{tasks.filter((t) => t.status === "todo").length}</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">กำลังดำเนินการ</div>
              <div className="text-3xl font-bold text-amber-600 mt-1">{tasks.filter((t) => t.status === "doing").length}</div>
            </div>
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">เสร็จสิ้น</div>
              <div className="text-3xl font-bold text-emerald-600 mt-1">{tasks.filter((t) => t.status === "done").length}</div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200">
            <h3 className="font-bold text-base mb-3">ประวัติการสแกนล่าสุด</h3>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-500">ยังไม่มีประวัติการสแกนจากฐานข้อมูล</p>
            ) : (
              <div className="space-y-2 text-xs">
                {logs.map((l) => (
                  <div key={l.id} className="flex justify-between py-2 border-b">
                    <span>อุปกรณ์: {l.device_id || "pi-01"}</span>
                    <span className="font-semibold">{l.result} (งานค้าง {l.pending_count})</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "assign" && (
        <form onSubmit={handleAssign} className="max-w-xl mx-auto bg-white p-8 rounded-2xl border border-slate-200 space-y-4">
          <h2 className="text-2xl font-bold">มอบหมายงานให้สมาชิก</h2>
          <div>
            <label className="block text-sm font-medium mb-1">มอบหมายให้</label>
            <select
              value={form.ownerId}
              onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-4 py-2.5"
            >
              {members.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">ชื่องาน</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full border border-slate-300 rounded-xl px-4 py-2.5"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <input
              type="date"
              required
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="border border-slate-300 rounded-xl px-4 py-2.5"
            />
            <input
              type="time"
              required
              value={form.time}
              onChange={(e) => setForm({ ...form, time: e.target.value })}
              className="border border-slate-300 rounded-xl px-4 py-2.5"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">ความสำคัญ</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value as PriorityLevel })}
              className="w-full border border-slate-300 rounded-xl px-4 py-2.5"
            >
              <option value="high">สำคัญมาก</option>
              <option value="mid">ปานกลาง</option>
              <option value="low">เล็กน้อย</option>
            </select>
          </div>
          <button type="submit" className="w-full bg-teal-700 text-white py-3 rounded-xl font-semibold">
            มอบหมายงาน
          </button>
        </form>
      )}

      {tab === "members" && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200">
          <h2 className="text-xl font-bold mb-4">สมาชิกทั้งหมด</h2>
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2">ชื่อ</th>
                <th className="py-2">อีเมล</th>
                <th className="py-2">ใบหน้า</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-b">
                  <td className="py-3">{m.full_name}</td>
                  <td className="py-3 text-slate-500">{m.email}</td>
                  <td className="py-3">{m.face_registered ? "ลงทะเบียนแล้ว" : "ยังไม่สแกนใบหน้า"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
