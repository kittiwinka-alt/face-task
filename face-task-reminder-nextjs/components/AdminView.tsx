"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Send,
  Calendar,
  History,
  Users,
  ShieldCheck,
  RefreshCw,
  Search,
  Pencil,
  Trash2,
  CheckCircle2,
  MessageCircle,
  ScanFace,
  UserPlus,
  Plus,
  X,
  AlertTriangle,
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { INITIAL_DEMO_TASKS, INITIAL_DEMO_USERS } from "@/lib/tasks";
import {
  AdminAllowlistItem,
  PriorityLevel,
  Profile,
  ScanLogItem,
  TaskItem,
  TaskStatus,
} from "@/lib/types";
import { formatDateTime, formatThaiShortDate, toLocalDateKey } from "@/lib/format";
import UniversityHeader from "@/components/UniversityHeader";
import MonthCalendar, { CalendarEventItem } from "@/components/MonthCalendar";

type AdminTab = "overview" | "assign" | "calendar" | "history" | "users" | "admins";
type ViewMode = "loading" | "live" | "demo" | "signed-out" | "forbidden";
type UserFilter = "all" | "pending" | "overdue" | "clear";

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "รอดำเนินการ",
  doing: "กำลังดำเนินการ",
  done: "เสร็จสิ้น",
};

const STATUS_CLASS: Record<TaskStatus, string> = {
  todo: "bg-orange-50 text-orange-700 border-orange-200",
  doing: "bg-blue-50 text-blue-800 border-blue-200",
  done: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

function pad2(v: number): string {
  return String(v).padStart(2, "0");
}

function toLocalDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export default function AdminView() {
  const router = useRouter();
  const [mode, setMode] = useState<ViewMode>("loading");
  const [tab, setTab] = useState<AdminTab>("overview");
  const [currentAdmin, setCurrentAdmin] = useState<Profile | null>(null);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [members, setMembers] = useState<Profile[]>([]);
  const [logs, setLogs] = useState<ScanLogItem[]>([]);
  const [admins, setAdmins] = useState<AdminAllowlistItem[]>([]);
  const [feedbackMsg, setFeedbackMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  // แท็บสั่งงานหลายคน
  const [selectedOwnerIds, setSelectedOwnerIds] = useState<string[]>([]);
  const [assignSearch, setAssignSearch] = useState<string>("");
  const [assignTitle, setAssignTitle] = useState<string>("");
  const [assignDesc, setAssignDesc] = useState<string>("");
  const [assignDate, setAssignDate] = useState<string>(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return toLocalDateInput(tomorrow);
  });
  const [assignTime, setAssignTime] = useState<string>("17:00");
  const [assignPriority, setAssignPriority] = useState<PriorityLevel>("mid");
  const [assignSendLine, setAssignSendLine] = useState<boolean>(true);

  // แท็บปฏิทิน
  const todayObj = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState<number>(todayObj.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(todayObj.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(toLocalDateKey(todayObj));

  // แท็บประวัติงาน (ค้นหา + แก้ไข)
  const [historyQuery, setHistoryQuery] = useState<string>("");
  const [historyStatus, setHistoryStatus] = useState<"all" | TaskStatus>("all");
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [editTitle, setEditTitle] = useState<string>("");
  const [editDesc, setEditDesc] = useState<string>("");
  const [editDue, setEditDue] = useState<string>("");
  const [editPriority, setEditPriority] = useState<PriorityLevel>("mid");
  const [editStatus, setEditStatus] = useState<"todo" | "doing">("todo");

  // แท็บจัดการผู้ใช้
  const [userQuery, setUserQuery] = useState<string>("");
  const [userFilter, setUserFilter] = useState<UserFilter>("all");

  // แท็บจัดการสิทธิ์แอดมิน
  const [newAdminEmail, setNewAdminEmail] = useState<string>("");

  const getToken = async (): Promise<string | null> => {
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token || null;
  };

  const refreshLive = async (cancelled: boolean = false) => {
    if (!supabase) return;
    const token = await getToken();
    const [tasksRes, profilesRes, logsRes, adminsRes] = await Promise.all([
      supabase.from("tasks").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("*").order("full_name", { ascending: true }),
      supabase.from("scan_logs").select("*").order("scanned_at", { ascending: false }).limit(15),
      token
        ? fetch("/api/admin/admins", {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : { admins: [] }))
            .catch(() => ({ admins: [] }))
        : Promise.resolve({ admins: [] }),
    ]);

    if (cancelled) return;
    if (tasksRes.data) setTasks(tasksRes.data as TaskItem[]);
    if (profilesRes.data) setMembers(profilesRes.data as Profile[]);
    if (logsRes.data) setLogs(logsRes.data as ScanLogItem[]);
    if (Array.isArray(adminsRes?.admins)) setAdmins(adminsRes.admins as AdminAllowlistItem[]);
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (!cancelled) {
          setTasks(INITIAL_DEMO_TASKS);
          setMembers(
            INITIAL_DEMO_USERS.map((u) => ({
              id: String(u.id),
              full_name: u.full_name,
              email: u.email,
              role: "user",
              face_registered: u.face_registered,
            }))
          );
          setAdmins([
            {
              email: "kansinee.da@rmuti.ac.th",
              is_primary: true,
              created_at: new Date().toISOString(),
            },
          ]);
          setCurrentAdmin({
            id: "demo-admin",
            full_name: "ผู้ดูแลระบบ (โหมดสาธิต)",
            email: "kansinee.da@rmuti.ac.th",
            role: "admin",
            face_registered: true,
          });
          setMode("demo");
        }
        return;
      }

      const { data: authData } = await supabase.auth.getUser();
      if (cancelled) return;
      const user = authData.user;
      if (!user) {
        setMode("signed-out");
        return;
      }

      const { data: prof } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;
      const profile = prof as Profile | null;
      if (!profile || profile.role !== "admin") {
        setCurrentAdmin(profile);
        setMode("forbidden");
        return;
      }

      setCurrentAdmin(profile);
      await refreshLive(cancelled);
      if (!cancelled) setMode("live");
    };

    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const memberById = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const getOwnerName = (task: TaskItem): string => {
    if (task.owner_id && memberById.has(task.owner_id)) {
      return memberById.get(task.owner_id)?.full_name || task.owner_id;
    }
    return task.user || "ไม่ระบุผู้รับ";
  };

  const nowMs = Date.now();

  const stats = useMemo(() => {
    const todo = tasks.filter((t) => t.status === "todo").length;
    const doing = tasks.filter((t) => t.status === "doing").length;
    const done = tasks.filter((t) => t.status === "done").length;
    const overdue = tasks.filter(
      (t) => t.status !== "done" && new Date(t.due_at).getTime() < nowMs
    ).length;
    const lineLinked = members.filter((m) => Boolean(m.line_user_id)).length;
    const faceReady = members.filter((m) => m.face_registered).length;
    return { todo, doing, done, overdue, lineLinked, faceReady };
  }, [tasks, members, nowMs]);

  const calendarEvents: CalendarEventItem[] = useMemo(
    () =>
      tasks.map((t) => ({
        id: String(t.id),
        title: `${t.title} (${getOwnerName(t)})`,
        dueDateKey: toLocalDateKey(t.due_at),
        status: t.status,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, memberById]
  );

  const selectedDateTasks = useMemo(
    () => tasks.filter((t) => toLocalDateKey(t.due_at) === selectedDateKey),
    [tasks, selectedDateKey]
  );

  const filteredHistoryTasks = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (historyStatus !== "all" && t.status !== historyStatus) return false;
      if (!q) return true;
      const ownerName = getOwnerName(t).toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        ownerName.includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, historyQuery, historyStatus, memberById]);

  const assignableMembers = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    return members.filter((m) => {
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.student_id || "").toLowerCase().includes(q)
      );
    });
  }, [members, assignSearch]);

  const userRows = useMemo(() => {
    const q = userQuery.trim().toLowerCase();
    return members
      .map((m) => {
        const myTasks = tasks.filter(
          (t) => t.owner_id === m.id || (!t.owner_id && t.user === m.full_name)
        );
        const pending = myTasks.filter((t) => t.status !== "done");
        const overdue = pending.filter((t) => new Date(t.due_at).getTime() < nowMs);
        const done = myTasks.filter((t) => t.status === "done");
        return { member: m, pendingCount: pending.length, overdueCount: overdue.length, doneCount: done.length };
      })
      .filter((row) => {
        if (userFilter === "pending" && row.pendingCount === 0) return false;
        if (userFilter === "overdue" && row.overdueCount === 0) return false;
        if (userFilter === "clear" && row.pendingCount > 0) return false;
        if (!q) return true;
        return (
          row.member.full_name.toLowerCase().includes(q) ||
          row.member.email.toLowerCase().includes(q) ||
          (row.member.student_id || "").toLowerCase().includes(q)
        );
      });
  }, [members, tasks, userQuery, userFilter, nowMs]);

  const toggleOwnerSelection = (id: string) => {
    setSelectedOwnerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedOwnerIds.length === 0) {
      setFeedbackMsg("กรุณาเลือกผู้รับงานอย่างน้อย 1 คน");
      return;
    }
    if (!assignTitle.trim()) {
      setFeedbackMsg("กรุณากรอกชื่องาน");
      return;
    }

    const dueIso = new Date(`${assignDate}T${assignTime}:00`).toISOString();

    if (mode === "live") {
      setBusy(true);
      try {
        const token = await getToken();
        const res = await fetch("/api/tasks/assign", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            owner_ids: selectedOwnerIds,
            title: assignTitle.trim(),
            description: assignDesc.trim(),
            due_at: dueIso,
            priority: assignPriority,
            send_line: assignSendLine,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedbackMsg(payload.error || "มอบหมายงานไม่สำเร็จ");
          return;
        }
        await refreshLive();
        setFeedbackMsg(
          `มอบหมายงาน "${assignTitle.trim()}" ให้ ${payload.count || selectedOwnerIds.length} คนแล้ว (ส่ง LINE สำเร็จ ${payload.line_sent_count || 0} คน)`
        );
      } finally {
        setBusy(false);
      }
    } else {
      const created: TaskItem[] = selectedOwnerIds.map((uid, i) => ({
        id: `demo-${Date.now()}-${i}`,
        owner_id: uid,
        user: memberById.get(uid)?.full_name || uid,
        assigned_by: "demo-admin",
        title: assignTitle.trim(),
        description: assignDesc.trim(),
        due_at: dueIso,
        priority: assignPriority,
        status: "todo",
      }));
      setTasks((prev) => [...created, ...prev]);
      setFeedbackMsg(`โหมดสาธิต: มอบหมายงานให้ ${created.length} คนเรียบร้อยแล้ว`);
    }

    setAssignTitle("");
    setAssignDesc("");
    setSelectedOwnerIds([]);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setEditTitle(task.title);
    setEditDesc(task.description || "");
    setEditDue(toDatetimeLocalValue(task.due_at));
    setEditPriority(task.priority);
    setEditStatus(task.status === "doing" ? "doing" : "todo");
  };

  const handleSaveEditTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    const dueIso = editDue ? new Date(editDue).toISOString() : editingTask.due_at;

    if (mode === "live") {
      setBusy(true);
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/tasks", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            id: editingTask.id,
            title: editTitle.trim(),
            description: editDesc.trim(),
            due_at: dueIso,
            priority: editPriority,
            status: editStatus,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedbackMsg(payload.error || "แก้ไขงานไม่สำเร็จ");
          return;
        }
        await refreshLive();
        setFeedbackMsg("บันทึกการแก้ไขงานเรียบร้อยแล้ว");
      } finally {
        setBusy(false);
      }
    } else {
      setTasks((prev) =>
        prev.map((t) =>
          t.id === editingTask.id
            ? {
                ...t,
                title: editTitle.trim(),
                description: editDesc.trim(),
                due_at: dueIso,
                priority: editPriority,
                status: editStatus,
              }
            : t
        )
      );
      setFeedbackMsg("โหมดสาธิต: แก้ไขงานเรียบร้อยแล้ว");
    }

    setEditingTask(null);
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!window.confirm(`ยืนยันลบงาน "${task.title}" ใช่หรือไม่?`)) return;

    if (mode === "live") {
      setBusy(true);
      try {
        const token = await getToken();
        const res = await fetch(`/api/admin/tasks?id=${encodeURIComponent(String(task.id))}`, {
          method: "DELETE",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedbackMsg(payload.error || "ลบงานไม่สำเร็จ");
          return;
        }
        await refreshLive();
        setFeedbackMsg(`ลบงาน "${task.title}" เรียบร้อยแล้ว`);
      } finally {
        setBusy(false);
      }
    } else {
      setTasks((prev) => prev.filter((t) => t.id !== task.id));
      setFeedbackMsg(`โหมดสาธิต: ลบงาน "${task.title}" แล้ว`);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newAdminEmail.trim().toLowerCase();
    if (!clean) return;

    if (mode === "live") {
      setBusy(true);
      try {
        const token = await getToken();
        const res = await fetch("/api/admin/admins", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ email: clean }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedbackMsg(payload.error || "เพิ่มสิทธิ์แอดมินไม่สำเร็จ");
          return;
        }
        await refreshLive();
        setFeedbackMsg(`เพิ่มสิทธิ์แอดมินให้ ${clean} เรียบร้อยแล้ว`);
      } finally {
        setBusy(false);
      }
    } else {
      setAdmins((prev) => [
        ...prev,
        { email: clean, is_primary: false, created_at: new Date().toISOString() },
      ]);
      setFeedbackMsg(`โหมดสาธิต: เพิ่ม ${clean} เป็นแอดมินแล้ว`);
    }
    setNewAdminEmail("");
  };

  const handleRemoveAdmin = async (email: string) => {
    if (!window.confirm(`ยืนยันถอนสิทธิ์แอดมินของ ${email} ใช่หรือไม่?`)) return;

    if (mode === "live") {
      setBusy(true);
      try {
        const token = await getToken();
        const res = await fetch(`/api/admin/admins?email=${encodeURIComponent(email)}`, {
          method: "DELETE",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setFeedbackMsg(payload.error || "ถอนสิทธิ์แอดมินไม่สำเร็จ");
          return;
        }
        await refreshLive();
        setFeedbackMsg(`ถอนสิทธิ์แอดมินของ ${email} เรียบร้อยแล้ว`);
      } finally {
        setBusy(false);
      }
    } else {
      setAdmins((prev) => prev.filter((a) => a.email !== email));
      setFeedbackMsg(`โหมดสาธิต: ถอนสิทธิ์ ${email} แล้ว`);
    }
  };

  const handleLogout = async () => {
    if (supabase) await supabase.auth.signOut();
    router.push("/auth");
  };

  const navItems: Array<{ key: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { key: "overview", label: "ภาพรวมระบบ", icon: <LayoutDashboard className="w-4 h-4" /> },
    { key: "assign", label: "สั่งงานหลายคน", icon: <Send className="w-4 h-4" /> },
    { key: "calendar", label: "ปฏิทินงาน", icon: <Calendar className="w-4 h-4" /> },
    { key: "history", label: "ประวัติงานที่มอบหมาย", icon: <History className="w-4 h-4" />, badge: tasks.length },
    { key: "users", label: "จัดการผู้ใช้", icon: <Users className="w-4 h-4" />, badge: members.length },
    { key: "admins", label: "จัดการสิทธิ์แอดมิน", icon: <ShieldCheck className="w-4 h-4" />, badge: admins.length },
  ];

  return (
    <main className="min-h-screen w-full bg-slate-50 text-[#0f2952] flex flex-col">
      <UniversityHeader
        portalBadge="พอร์ทัลผู้ดูแลระบบ"
        userLabel={currentAdmin?.full_name || undefined}
        avatarUrl={currentAdmin?.avatar_url}
        isAdmin
        onLogout={mode === "live" ? () => void handleLogout() : undefined}
        loginHref={mode !== "live" ? "/auth" : undefined}
      />

      <div className="w-full max-w-7xl mx-auto flex-1 px-4 sm:px-6 py-5 flex flex-col gap-4">
        {mode === "loading" && (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm font-medium text-[#0f2952]">
            กำลังตรวจสอบสิทธิ์และโหลดข้อมูลระบบ...
          </div>
        )}

        {mode === "signed-out" && (
          <section className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md mx-auto mt-8 text-center flex flex-col items-center gap-3">
            <h1 className="text-lg font-extrabold text-[#0f2952]">กรุณาเข้าสู่ระบบผู้ดูแล</h1>
            <p className="text-sm text-slate-600">หน้านี้จำกัดสิทธิ์เฉพาะบัญชีผู้ดูแลระบบเท่านั้น</p>
            <a
              href="/auth"
              className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition"
            >
              ไปหน้าเข้าสู่ระบบ
            </a>
          </section>
        )}

        {mode === "forbidden" && (
          <section className="bg-white border border-red-200 rounded-2xl p-8 max-w-md mx-auto mt-8 text-center flex flex-col items-center gap-3">
            <AlertTriangle className="w-10 h-10 text-red-500" />
            <h1 className="text-lg font-extrabold text-[#0f2952]">ไม่มีสิทธิ์เข้าถึงหน้าผู้ดูแลระบบ</h1>
            <p className="text-sm text-slate-600">
              บัญชีของคุณ ({currentAdmin?.email || "-"}) มีสิทธิ์เป็นผู้ใช้งานทั่วไป
            </p>
            <a
              href="/tasks"
              className="px-5 py-2.5 rounded-xl bg-[#0f2952] hover:bg-[#173b75] text-white text-sm font-bold transition"
            >
              กลับไปหน้างานของฉัน
            </a>
          </section>
        )}

        {mode === "demo" && (
          <div className="bg-orange-50 border border-orange-200 text-orange-900 text-xs sm:text-sm font-medium px-4 py-2.5 rounded-xl">
            โหมดสาธิต: ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase การแก้ไขจะมีผลเฉพาะหน้าจอนี้
          </div>
        )}

        {(mode === "live" || mode === "demo") && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* เมนูข้างซ้าย 6 ช่อง */}
            <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-3 flex flex-col gap-3 lg:sticky lg:top-4">
              <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
                {navItems.map((item) => {
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTab(item.key)}
                      className={`shrink-0 lg:w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-bold transition ${
                        active
                          ? "bg-[#0f2952] text-white"
                          : "text-slate-700 hover:bg-slate-100 hover:text-[#0f2952]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2.5">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {typeof item.badge === "number" && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            active ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {mode === "live" && (
                <button
                  type="button"
                  onClick={() => void refreshLive()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0f2952] text-xs font-bold transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>รีเฟรชข้อมูลทั้งหมด</span>
                </button>
              )}
            </aside>

            {/* พื้นที่เนื้อหาหลัก */}
            <div className="lg:col-span-9 flex flex-col gap-4">
              {feedbackMsg && (
                <div className="bg-orange-50 border border-orange-200 text-orange-900 text-sm font-medium px-4 py-2.5 rounded-xl flex items-center justify-between gap-3">
                  <span>{feedbackMsg}</span>
                  <button
                    type="button"
                    onClick={() => setFeedbackMsg("")}
                    className="text-xs font-bold text-orange-700 hover:underline shrink-0"
                  >
                    ปิด
                  </button>
                </div>
              )}

              {/* แท็บ 1: ภาพรวมระบบ */}
              {tab === "overview" && (
                <div className="flex flex-col gap-5">
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500">ผู้ใช้ทั้งหมด</p>
                      <p className="text-2xl font-extrabold text-[#0f2952] mt-1">{members.length}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500">รอดำเนินการ</p>
                      <p className="text-2xl font-extrabold text-orange-600 mt-1">{stats.todo}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500">เกินกำหนด</p>
                      <p className="text-2xl font-extrabold text-red-600 mt-1">{stats.overdue}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500">เสร็จสิ้นแล้ว</p>
                      <p className="text-2xl font-extrabold text-emerald-600 mt-1">{stats.done}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500">เชื่อม LINE แล้ว</p>
                      <p className="text-2xl font-extrabold text-emerald-700 mt-1">{stats.lineLinked}</p>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-500">ลงทะเบียนใบหน้า</p>
                      <p className="text-2xl font-extrabold text-blue-700 mt-1">{stats.faceReady}</p>
                    </div>
                  </div>

                  <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
                    <h2 className="text-base font-extrabold text-[#0f2952]">ประวัติการสแกนใบหน้าล่าสุด (Kiosk)</h2>
                    {logs.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-xl">
                        ยังไม่มีบันทึกการสแกนใบหน้าในระบบ
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {logs.map((log) => (
                          <div key={log.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[#0f2952]">
                                {log.user_id ? memberById.get(log.user_id)?.full_name || log.user_id : "ไม่พบในระบบ"}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                {log.result}
                              </span>
                            </div>
                            <span className="text-slate-500">
                              งานค้าง {log.pending_count} · {log.scanned_at ? formatDateTime(log.scanned_at) : "-"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* แท็บ 2: สั่งงานหลายคนพร้อมส่ง LINE */}
              {tab === "assign" && (
                <form
                  onSubmit={(e) => void handleAssignSubmit(e)}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4"
                >
                  <div>
                    <h2 className="text-lg font-extrabold text-[#0f2952]">มอบหมายงานหลายคนพร้อมกัน</h2>
                    <p className="text-xs text-slate-500">
                      เลือกผู้รับงานได้หลายคนในครั้งเดียว ระบบจะส่งแจ้งเตือนผ่านอีเมลและ LINE ให้อัตโนมัติ
                    </p>
                  </div>

                  {/* เลือกผู้รับงาน */}
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-[#0f2952]">
                        เลือกผู้รับงาน ({selectedOwnerIds.length} คน)
                      </label>
                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setSelectedOwnerIds(assignableMembers.map((m) => m.id))}
                          className="font-bold text-[#0f2952] hover:text-orange-600"
                        >
                          เลือกทั้งหมด
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setSelectedOwnerIds([])}
                          className="font-bold text-slate-500 hover:text-red-600"
                        >
                          ล้างการเลือก
                        </button>
                      </div>
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={assignSearch}
                        onChange={(e) => setAssignSearch(e.target.value)}
                        placeholder="ค้นหาชื่อ อีเมล หรือรหัสนักศึกษา..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-xs text-[#0f2952]"
                      />
                    </div>

                    <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50/50">
                      {assignableMembers.map((m) => {
                        const checked = selectedOwnerIds.includes(m.id);
                        return (
                          <label
                            key={m.id}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border cursor-pointer transition ${
                              checked
                                ? "bg-orange-50/70 border-orange-400"
                                : "bg-white border-slate-200 hover:border-blue-300"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleOwnerSelection(m.id)}
                                className="w-4 h-4 accent-orange-600 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#0f2952] truncate">{m.full_name}</p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {m.student_id || m.email}
                                </p>
                              </div>
                            </div>
                            {m.line_user_id && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold shrink-0">
                                LINE
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-6 flex flex-col gap-1">
                      <label className="text-xs font-bold text-[#0f2952]">ชื่องาน</label>
                      <input
                        type="text"
                        required
                        value={assignTitle}
                        onChange={(e) => setAssignTitle(e.target.value)}
                        placeholder="เช่น ส่งเอกสารโครงงานบทที่ 1-3"
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                      />
                    </div>
                    <div className="md:col-span-3 flex flex-col gap-1">
                      <label className="text-xs font-bold text-[#0f2952]">วันที่ครบกำหนด</label>
                      <input
                        type="date"
                        required
                        value={assignDate}
                        onChange={(e) => setAssignDate(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                      />
                    </div>
                    <div className="md:col-span-3 flex flex-col gap-1">
                      <label className="text-xs font-bold text-[#0f2952]">เวลา</label>
                      <input
                        type="time"
                        required
                        value={assignTime}
                        onChange={(e) => setAssignTime(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                      />
                    </div>
                    <div className="md:col-span-8 flex flex-col gap-1">
                      <label className="text-xs font-bold text-[#0f2952]">รายละเอียดเพิ่มเติม</label>
                      <input
                        type="text"
                        value={assignDesc}
                        onChange={(e) => setAssignDesc(e.target.value)}
                        placeholder="ระบุรายละเอียดหรือเงื่อนไขการส่งงาน..."
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                      />
                    </div>
                    <div className="md:col-span-4 flex flex-col gap-1">
                      <label className="text-xs font-bold text-[#0f2952]">ระดับความสำคัญ</label>
                      <select
                        value={assignPriority}
                        onChange={(e) => setAssignPriority(e.target.value as PriorityLevel)}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                      >
                        <option value="high">สำคัญมาก</option>
                        <option value="mid">ปานกลาง</option>
                        <option value="low">เล็กน้อย</option>
                      </select>
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0f2952]">
                    <input
                      type="checkbox"
                      checked={assignSendLine}
                      onChange={(e) => setAssignSendLine(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>ส่งแจ้งเตือนเข้า LINE ทันทีสำหรับผู้ที่เชื่อมต่อบัญชีไว้</span>
                  </label>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy || selectedOwnerIds.length === 0}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>{busy ? "กำลังส่งงาน..." : `มอบหมายงาน (${selectedOwnerIds.length} คน)`}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* แท็บ 3: ปฏิทินงาน */}
              {tab === "calendar" && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  <div className="xl:col-span-8">
                    <MonthCalendar
                      title="ปฏิทินงานทั้งหมด"
                      year={calYear}
                      monthIndex={calMonth}
                      selectedDateKey={selectedDateKey}
                      events={calendarEvents}
                      addButtonLabel="สั่งงานวันนี้"
                      onSelectDate={(key) => setSelectedDateKey(key)}
                      onChangeMonth={(y, m) => {
                        setCalYear(y);
                        setCalMonth(m);
                      }}
                      onJumpToday={() => {
                        const now = new Date();
                        setCalYear(now.getFullYear());
                        setCalMonth(now.getMonth());
                        setSelectedDateKey(toLocalDateKey(now));
                      }}
                      onClickAdd={() => {
                        setAssignDate(selectedDateKey);
                        setTab("assign");
                      }}
                    />
                  </div>

                  <section className="xl:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold text-[#0f2952]">งานในวันที่เลือก</h3>
                        <p className="text-xs text-slate-500">{formatThaiShortDate(selectedDateKey)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAssignDate(selectedDateKey);
                          setTab("assign");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>สั่งงาน</span>
                      </button>
                    </div>

                    {selectedDateTasks.length === 0 ? (
                      <p className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-xl">
                        ไม่มีงานครบกำหนดในวันที่เลือก
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {selectedDateTasks.map((t) => (
                          <div
                            key={t.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col gap-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#0f2952]">{t.title}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_CLASS[t.status]}`}
                              >
                                {STATUS_LABEL[t.status]}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">ผู้รับ: {getOwnerName(t)}</p>
                            <p className="text-[10px] text-slate-400">{formatDateTime(t.due_at)}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* แท็บ 4: ประวัติงานที่มอบหมาย (แก้ไข/ลบได้) */}
              {tab === "history" && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-[#0f2952]">
                        ประวัติงานที่มอบหมาย ({filteredHistoryTasks.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        แก้ไขรายละเอียด กำหนดส่ง หรือลบงานที่ไม่ต้องการได้จากรายการนี้
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={historyQuery}
                          onChange={(e) => setHistoryQuery(e.target.value)}
                          placeholder="ค้นหาชื่องานหรือผู้รับ..."
                          className="pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-xs text-[#0f2952]"
                        />
                      </div>
                      <select
                        value={historyStatus}
                        onChange={(e) => setHistoryStatus(e.target.value as "all" | TaskStatus)}
                        className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#0f2952]"
                      >
                        <option value="all">ทุกสถานะ</option>
                        <option value="todo">รอดำเนินการ</option>
                        <option value="doing">กำลังดำเนินการ</option>
                        <option value="done">เสร็จสิ้น</option>
                      </select>
                    </div>
                  </div>

                  {filteredHistoryTasks.length === 0 ? (
                    <p className="text-xs text-slate-500 py-10 text-center bg-slate-50 rounded-xl">
                      ไม่พบรายการงานที่ตรงกับเงื่อนไข
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2.5">
                      {filteredHistoryTasks.map((task) => (
                        <div
                          key={task.id}
                          className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-[#0f2952]">{task.title}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_CLASS[task.status]}`}
                              >
                                {STATUS_LABEL[task.status]}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-1">
                              ผู้รับงาน: <strong>{getOwnerName(task)}</strong> · กำหนดส่ง: {formatDateTime(task.due_at)}
                            </p>
                            {task.description && (
                              <p className="text-xs text-slate-500 mt-0.5">{task.description}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditTask(task)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-blue-50 text-[#0f2952] text-xs font-bold transition"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>แก้ไข</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTask(task)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>ลบ</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* แท็บ 5: จัดการผู้ใช้ */}
              {tab === "users" && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-[#0f2952]">
                        จัดการผู้ใช้ ({userRows.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        ตรวจสอบสถานะงานค้าง การผูกบัญชี LINE และการลงทะเบียนใบหน้าของแต่ละคน
                      </p>
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userQuery}
                        onChange={(e) => setUserQuery(e.target.value)}
                        placeholder="ค้นหาชื่อ อีเมล รหัสนักศึกษา..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-xs text-[#0f2952]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { key: "all", label: "ทั้งหมด" },
                        { key: "pending", label: "มีงานค้างส่ง" },
                        { key: "overdue", label: "เกินกำหนด" },
                        { key: "clear", label: "ส่งครบแล้ว" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setUserFilter(f.key)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                          userFilter === f.key
                            ? "bg-[#0f2952] text-white border-[#0f2952]"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {userRows.map(({ member, pendingCount, overdueCount, doneCount }) => (
                      <div
                        key={member.id}
                        className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-[#0f2952] truncate">{member.full_name}</p>
                            <p className="text-xs text-slate-500 truncate">
                              {member.student_id ? `${member.student_id} · ` : ""}
                              {member.email}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                              overdueCount > 0
                                ? "bg-red-50 text-red-700 border-red-200"
                                : pendingCount > 0
                                ? "bg-orange-50 text-orange-700 border-orange-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {overdueCount > 0
                              ? `เกินกำหนด ${overdueCount}`
                              : pendingCount > 0
                              ? `ค้างส่ง ${pendingCount}`
                              : "ครบแล้ว"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold ${
                              member.line_user_id
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <MessageCircle className="w-3 h-3" />
                            <span>{member.line_user_id ? "ผูก LINE แล้ว" : "ยังไม่ผูก LINE"}</span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg font-semibold ${
                              member.face_registered
                                ? "bg-blue-50 text-blue-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            <ScanFace className="w-3 h-3" />
                            <span>{member.face_registered ? "ลงทะเบียนหน้าแล้ว" : "ยังไม่เก็บหน้า"}</span>
                          </span>
                          <span className="text-slate-500 ml-auto">เสร็จสิ้น {doneCount} งาน</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* แท็บ 6: จัดการสิทธิ์แอดมิน */}
              {tab === "admins" && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4 max-w-2xl">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#0f2952]">จัดการสิทธิ์ผู้ดูแลระบบ</h2>
                    <p className="text-xs text-slate-500">
                      เพิ่มอีเมลเพื่อให้สิทธิ์แอดมินทันที (หากยังไม่สมัคร ระบบจะตั้งเป็นแอดมินให้อัตโนมัติเมื่อสมัคร)
                    </p>
                  </div>

                  <form onSubmit={(e) => void handleAddAdmin(e)} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      required
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder="กรอกอีเมลผู้ดูแลระบบ เช่น teacher@rmuti.ac.th"
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0f2952] hover:bg-[#173b75] text-white text-sm font-bold transition disabled:opacity-50"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>เพิ่มแอดมิน</span>
                    </button>
                  </form>

                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {admins.map((a) => (
                      <div
                        key={a.email}
                        className="px-4 py-3 bg-white flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="text-sm font-bold text-[#0f2952] truncate">{a.email}</span>
                          {a.is_primary && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200 shrink-0">
                              ผู้ดูแลหลัก
                            </span>
                          )}
                        </div>
                        {!a.is_primary && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveAdmin(a.email)}
                            className="px-3 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition"
                          >
                            ถอนสิทธิ์
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal แก้ไขงาน */}
      {editingTask && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveEditTask(e)}
            className="w-full max-w-md bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xl"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#0f2952]">แก้ไขงานที่มอบหมาย</h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-[#0f2952]">ชื่องาน</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-[#0f2952]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-[#0f2952]">รายละเอียด</label>
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-[#0f2952]"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-bold text-[#0f2952]">กำหนดส่ง</label>
                <input
                  type="datetime-local"
                  value={editDue}
                  onChange={(e) => setEditDue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-[#0f2952]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-[#0f2952]">ความสำคัญ</label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as PriorityLevel)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-[#0f2952]"
                  >
                    <option value="high">สำคัญมาก</option>
                    <option value="mid">ปานกลาง</option>
                    <option value="low">เล็กน้อย</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-bold text-[#0f2952]">สถานะ</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as "todo" | "doing")}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm text-[#0f2952]"
                  >
                    <option value="todo">รอดำเนินการ</option>
                    <option value="doing">กำลังดำเนินการ</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0f2952]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {busy ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
