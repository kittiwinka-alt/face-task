"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Calendar,
  History,
  Bell,
  UserCircle2,
  Plus,
  Upload,
  CheckCircle2,
  Play,
  RefreshCw,
  MessageCircle,
  ScanFace,
  Camera,
  FileText,
  ExternalLink,
  Search,
  Save,
  ShieldCheck,
} from "lucide-react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { sortTasksByUrgency } from "@/lib/tasks";
import { Profile, TaskItem } from "@/lib/types";
import { formatDateTime, formatThaiShortDate, toLocalDateKey } from "@/lib/format";
import UniversityHeader from "@/components/UniversityHeader";
import MonthCalendar, { CalendarEventItem } from "@/components/MonthCalendar";
import LineLinkModal from "@/components/LineLinkModal";
import FaceEnrollModal from "@/components/FaceEnrollModal";

type PriorityLevel = "high" | "mid" | "low";
type TaskStatus = "todo" | "doing" | "done";
type ViewMode = "loading" | "live" | "demo" | "signed-out" | "error";
type TabKey = "tasks" | "calendar" | "history" | "settings" | "profile";
type SettingField =
  | "notify_voice"
  | "notify_screen"
  | "notify_email"
  | "notify_line"
  | "remind_3d"
  | "remind_2d"
  | "remind_due";

interface TaskRecord {
  id: string;
  title: string;
  description: string;
  dueLabel: string;
  dueDate: string;
  dueDateKey: string;
  dueAtIso: string;
  priority: PriorityLevel;
  status: TaskStatus;
  assignedByAdmin?: boolean;
  evidencePath?: string | null;
  closeNote?: string | null;
  closedAt?: string | null;
}

const PRIORITY_RANK: Record<PriorityLevel, number> = { high: 1, mid: 2, low: 3 };

const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "รอดำเนินการ",
  doing: "กำลังดำเนินการ",
  done: "เสร็จสิ้น",
};

const STATUS_BADGE_CLASS: Record<TaskStatus, string> = {
  todo: "bg-orange-50 text-orange-700 border-orange-200",
  doing: "bg-blue-50 text-blue-800 border-blue-200",
  done: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function toDatetimeLocalValue(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function toRecord(task: TaskItem, now: Date): TaskRecord {
  const dueDate = formatDateTime(task.due_at);
  const dueObj = new Date(task.due_at);
  const overdue = task.status !== "done" && !Number.isNaN(dueObj.getTime()) && dueObj.getTime() < now.getTime();
  return {
    id: String(task.id),
    title: task.title,
    description: task.description || "",
    dueLabel: overdue ? `เกินกำหนด · ${dueDate}` : dueDate,
    dueDate,
    dueDateKey: Number.isNaN(dueObj.getTime()) ? "" : toLocalDateKey(dueObj),
    dueAtIso: task.due_at,
    priority: task.priority,
    status: task.status,
    assignedByAdmin: Boolean(task.assigned_by),
    evidencePath: task.evidence_path || null,
    closeNote: task.close_note || null,
    closedAt: task.closed_at || null,
  };
}

function sortRecords(list: TaskRecord[]): TaskRecord[] {
  return [...list].sort(
    (a, b) =>
      (a.dueAtIso || "").localeCompare(b.dueAtIso || "") ||
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
  );
}

const INITIAL_TASKS: TaskRecord[] = [
  {
    id: "1",
    title: "ส่งรายงานความก้าวหน้าโครงงาน",
    description: "อัปเดตผลการทดสอบระบบจดจำใบหน้าและสรุปผลในเล่มรายงาน",
    dueLabel: "เกินกำหนด · 2026-12-01 17:00",
    dueDate: "2026-12-01 17:00",
    dueDateKey: "2026-12-01",
    dueAtIso: "2026-12-01T17:00:00.000Z",
    priority: "high",
    status: "todo",
    assignedByAdmin: true,
  },
  {
    id: "2",
    title: "เตรียมสไลด์นำเสนอคณะกรรมการ",
    description: "",
    dueLabel: "2026-12-18 12:00",
    dueDate: "2026-12-18 12:00",
    dueDateKey: "2026-12-18",
    dueAtIso: "2026-12-18T12:00:00.000Z",
    priority: "high",
    status: "doing",
  },
  {
    id: "3",
    title: "ส่งแบบฟอร์มฝึกงานภาคการศึกษา",
    description: "",
    dueLabel: "2026-12-10 09:00",
    dueDate: "2026-12-10 09:00",
    dueDateKey: "2026-12-10",
    dueAtIso: "2026-12-10T09:00:00.000Z",
    priority: "low",
    status: "done",
    closeNote: "ส่งเอกสารฉบับจริงที่ห้องภาควิชาเรียบร้อยแล้ว",
    closedAt: "2026-12-09T10:30:00.000Z",
  },
];

export default function TasksView() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("tasks");
  const [mode, setMode] = useState<ViewMode>("loading");
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [evidenceName, setEvidenceName] = useState<string>("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState<number>(0);
  const [closeNote, setCloseNote] = useState<string>("");
  const [feedbackMsg, setFeedbackMsg] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  // ฟอร์มเพิ่มงาน
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newDesc, setNewDesc] = useState<string>("");
  const [newDue, setNewDue] = useState<string>("");
  const [newPriority, setNewPriority] = useState<PriorityLevel>("mid");

  // ปฏิทิน
  const todayObj = useMemo(() => new Date(), []);
  const [calYear, setCalYear] = useState<number>(todayObj.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(todayObj.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(toLocalDateKey(todayObj));

  // ประวัติการส่งงาน
  const [historyQuery, setHistoryQuery] = useState<string>("");

  // ตั้งค่าแจ้งเตือน
  const [notifyVoice, setNotifyVoice] = useState(true);
  const [notifyScreen, setNotifyScreen] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifyLine, setNotifyLine] = useState(true);
  const [remind3d, setRemind3d] = useState(true);
  const [remind2d, setRemind2d] = useState(true);
  const [remindDue, setRemindDue] = useState(true);

  // โปรไฟล์
  const [editFullName, setEditFullName] = useState<string>("");
  const [editStudentId, setEditStudentId] = useState<string>("");
  const [editStatusText, setEditStatusText] = useState<string>("");
  const [avatarUploading, setAvatarUploading] = useState<boolean>(false);
  const [lineModalOpen, setLineModalOpen] = useState<boolean>(false);
  const [faceModalOpen, setFaceModalOpen] = useState<boolean>(false);

  const applyProfileState = (p: Profile) => {
    setProfile(p);
    setEditFullName(p.full_name || "");
    setEditStudentId(p.student_id || "");
    setEditStatusText(p.status_text || "");
    setNotifyVoice(p.notify_voice !== false);
    setNotifyScreen(p.notify_screen !== false);
    setNotifyEmail(p.notify_email !== false);
    setNotifyLine(p.notify_line !== false);
    setRemind3d(p.remind_3d !== false);
    setRemind2d(p.remind_2d !== false);
    setRemindDue(p.remind_due !== false);
  };

  const refreshLive = async (uid: string, cancelled: boolean = false) => {
    if (!supabase) return;
    const [profileRes, tasksRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", uid).maybeSingle(),
      supabase.from("tasks").select("*").eq("owner_id", uid),
    ]);
    if (cancelled) return;

    if (tasksRes.error) {
      setMode("error");
      setFeedbackMsg(`โหลดรายการงานไม่สำเร็จ: ${tasksRes.error.message}`);
      return;
    }

    const now = new Date();
    const sorted = sortTasksByUrgency((tasksRes.data || []) as TaskItem[]);
    setTasks(sorted.map((t) => toRecord(t, now)));

    const loadedProfile = profileRes.data as Profile | null;
    if (loadedProfile) {
      applyProfileState(loadedProfile);
    }
    setMode("live");
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (!cancelled) {
          setTasks(INITIAL_TASKS);
          applyProfileState({
            id: "demo-user",
            full_name: "นักศึกษาทดสอบ มทร.อีสาน",
            email: "student@rmuti.ac.th",
            student_id: "66322110001-0",
            status_text: "กำลังทำโครงงานจบการศึกษา",
            role: "user",
            face_registered: false,
            line_link_code: "482910",
            notify_voice: true,
            notify_screen: true,
            notify_email: true,
            notify_line: true,
            remind_3d: true,
            remind_2d: true,
            remind_due: true,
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
      setUserId(user.id);
      await refreshLive(user.id, cancelled);
    };

    void load();

    const sub = supabase?.auth.onAuthStateChange((_event, session) => {
      if (!isSupabaseConfigured || !supabase) return;
      if (!session?.user) {
        setUserId(null);
        setTasks([]);
        setProfile(null);
        setMode("signed-out");
        return;
      }
      setUserId(session.user.id);
      void refreshLive(session.user.id);
    });

    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingTasks = useMemo(
    () => sortRecords(tasks.filter((t) => t.status !== "done")),
    [tasks]
  );

  const completedTasks = useMemo(
    () =>
      [...tasks.filter((t) => t.status === "done")].sort((a, b) =>
        (b.closedAt || b.dueAtIso || "").localeCompare(a.closedAt || a.dueAtIso || "")
      ),
    [tasks]
  );

  const filteredCompletedTasks = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return completedTasks;
    return completedTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.closeNote || "").toLowerCase().includes(q)
    );
  }, [completedTasks, historyQuery]);

  const selectedTask = useMemo(
    () => pendingTasks.find((t) => t.id === selectedId) || pendingTasks[0] || null,
    [pendingTasks, selectedId]
  );

  const calendarEvents: CalendarEventItem[] = useMemo(
    () =>
      tasks.map((t) => ({
        id: t.id,
        title: t.title,
        dueDateKey: t.dueDateKey,
        status: t.status,
      })),
    [tasks]
  );

  const selectedDateTasks = useMemo(
    () => tasks.filter((t) => t.dueDateKey === selectedDateKey),
    [tasks, selectedDateKey]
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

  const openAddForm = (presetDateKey?: string) => {
    let targetDate: Date;
    if (presetDateKey && /^\d{4}-\d{2}-\d{2}$/.test(presetDateKey)) {
      const [y, m, d] = presetDateKey.split("-").map(Number);
      targetDate = new Date(y, m - 1, d, 17, 0, 0, 0);
    } else {
      targetDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
      targetDate.setMinutes(0, 0, 0);
    }
    setNewDue(toDatetimeLocalValue(targetDate));
    setNewPriority("mid");
    setNewTitle("");
    setNewDesc("");
    setShowAddForm(true);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) {
      setFeedbackMsg("กรุณากรอกชื่องานก่อนเพิ่ม");
      return;
    }
    if (!newDue) {
      setFeedbackMsg("กรุณาเลือกวันและเวลาครบกำหนด");
      return;
    }
    const dueDateObj = new Date(newDue);
    if (Number.isNaN(dueDateObj.getTime())) {
      setFeedbackMsg("วันและเวลาครบกำหนดไม่ถูกต้อง");
      return;
    }
    const dueIso = dueDateObj.toISOString();

    if (mode === "live" && supabase && userId) {
      setBusy(true);
      const { data, error } = await supabase
        .from("tasks")
        .insert({
          owner_id: userId,
          assigned_by: null,
          title,
          description: newDesc.trim(),
          due_at: dueIso,
          priority: newPriority,
          status: "todo",
        })
        .select()
        .single();
      setBusy(false);
      if (error || !data) {
        setFeedbackMsg(`เพิ่มงานไม่สำเร็จ: ${error?.message || "ไม่ทราบสาเหตุ"}`);
        return;
      }
      const record = toRecord(data as TaskItem, new Date());
      setTasks((prev) => sortRecords([...prev, record]));
      setSelectedId(record.id);
    } else if (mode === "demo") {
      const record = toRecord(
        {
          id: `local-${Date.now()}`,
          title,
          description: newDesc.trim(),
          due_at: dueIso,
          priority: newPriority,
          status: "todo",
        } as TaskItem,
        new Date()
      );
      setTasks((prev) => sortRecords([...prev, record]));
      setSelectedId(record.id);
    } else {
      return;
    }

    setShowAddForm(false);
    setNewTitle("");
    setNewDesc("");
    setFeedbackMsg(`เพิ่มงาน "${title}" เรียบร้อยแล้ว`);
  };

  const handleStartTask = async () => {
    if (!selectedTask || busy) return;
    const taskId = selectedTask.id;

    if (mode === "live" && supabase && userId) {
      setBusy(true);
      const { error } = await supabase
        .from("tasks")
        .update({ status: "doing" })
        .eq("id", taskId)
        .eq("owner_id", userId);
      setBusy(false);
      if (error) {
        setFeedbackMsg(`อัปเดตสถานะไม่สำเร็จ: ${error.message}`);
        return;
      }
    } else if (mode !== "demo") {
      return;
    }

    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: "doing" } : t)));
    setFeedbackMsg(`เริ่มดำเนินการ "${selectedTask.title}" แล้ว`);
  };

  const resetCloseForm = () => {
    setEvidenceName("");
    setEvidenceFile(null);
    setCloseNote("");
    setFileInputKey((k) => k + 1);
  };

  const handleConfirmCloseTask = async () => {
    if (!selectedTask || busy) return;
    if (!evidenceFile && !closeNote.trim()) {
      setFeedbackMsg("กรุณาแนบไฟล์หลักฐาน หรือกรอกหมายเหตุก่อนยืนยันปิดงาน");
      return;
    }

    const taskId = selectedTask.id;
    const taskTitle = selectedTask.title;
    const closedAtIso = new Date().toISOString();
    let evidencePath: string | null = null;

    if (mode === "live" && supabase && userId) {
      setBusy(true);
      try {
        if (evidenceFile) {
          const safeName = evidenceFile.name.replace(/[^A-Za-z0-9._-]/g, "_");
          const path = `${userId}/${Date.now()}-${safeName}`;
          const { error: uploadErr } = await supabase.storage
            .from("evidence")
            .upload(path, evidenceFile, { upsert: false });
          if (uploadErr) {
            setFeedbackMsg(`อัปโหลดหลักฐานไม่สำเร็จ: ${uploadErr.message}`);
            return;
          }
          evidencePath = path;
        }

        const { error } = await supabase
          .from("tasks")
          .update({
            status: "done",
            evidence_path: evidencePath,
            close_note: closeNote.trim() || null,
            closed_at: closedAtIso,
          })
          .eq("id", taskId)
          .eq("owner_id", userId);

        if (error) {
          setFeedbackMsg(`ปิดงานไม่สำเร็จ: ${error.message}`);
          return;
        }
      } finally {
        setBusy(false);
      }
    } else if (mode !== "demo") {
      return;
    }

    setTasks((prev) =>
      prev.map((item) =>
        item.id === taskId
          ? {
              ...item,
              status: "done",
              evidencePath,
              closeNote: closeNote.trim() || null,
              closedAt: closedAtIso,
            }
          : item
      )
    );
    resetCloseForm();
    setFeedbackMsg(`ปิดงาน "${taskTitle}" เรียบร้อยแล้ว ระบบจะหยุดแจ้งเตือนงานนี้`);
  };

  const handleOpenEvidence = async (path: string) => {
    if (mode !== "live" || !supabase) {
      setFeedbackMsg("โหมดสาธิต: ไม่สามารถเปิดไฟล์หลักฐานจาก Storage ได้");
      return;
    }
    const { data, error } = await supabase.storage.from("evidence").createSignedUrl(path, 300);
    if (error || !data?.signedUrl) {
      setFeedbackMsg(`เปิดไฟล์หลักฐานไม่สำเร็จ: ${error?.message || "ไม่พบไฟล์"}`);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const updateSetting = async (
    field: SettingField,
    value: boolean,
    setter: (v: boolean) => void
  ) => {
    const previous = !value;
    setter(value);

    if (mode === "demo") {
      setFeedbackMsg("โหมดสาธิต: การตั้งค่าจะมีผลเฉพาะหน้านี้ ยังไม่ได้บันทึกลงฐานข้อมูล");
      return;
    }
    if (mode !== "live" || !supabase || !userId) return;

    const { error } = await supabase.from("profiles").update({ [field]: value }).eq("id", userId);
    if (error) {
      setter(previous);
      setFeedbackMsg(`บันทึกการตั้งค่าไม่สำเร็จ: ${error.message}`);
      return;
    }
    setFeedbackMsg("บันทึกการตั้งค่าแจ้งเตือนแล้ว");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = editFullName.trim();
    if (!cleanName) {
      setFeedbackMsg("กรุณากรอกชื่อ-นามสกุล");
      return;
    }

    if (mode === "demo") {
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              full_name: cleanName,
              student_id: editStudentId.trim(),
              status_text: editStatusText.trim(),
            }
          : prev
      );
      setFeedbackMsg("โหมดสาธิต: อัปเดตข้อมูลโปรไฟล์บนหน้านี้แล้ว");
      return;
    }

    if (!supabase || !userId) return;
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: cleanName,
        student_id: editStudentId.trim(),
        status_text: editStatusText.trim(),
      })
      .eq("id", userId);
    setBusy(false);

    if (error) {
      setFeedbackMsg(`บันทึกโปรไฟล์ไม่สำเร็จ: ${error.message}`);
      return;
    }

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            full_name: cleanName,
            student_id: editStudentId.trim(),
            status_text: editStatusText.trim(),
          }
        : prev
    );
    setFeedbackMsg("บันทึกข้อมูลโปรไฟล์เรียบร้อยแล้ว");
  };

  const handleAvatarChange = async (file: File | null) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFeedbackMsg("รูปโปรไฟล์ต้องมีขนาดไม่เกิน 2 MB");
      return;
    }

    if (mode === "demo") {
      const url = URL.createObjectURL(file);
      setProfile((prev) => (prev ? { ...prev, avatar_url: url } : prev));
      setFeedbackMsg("โหมดสาธิต: เปลี่ยนรูปโปรไฟล์ตัวอย่างแล้ว");
      return;
    }

    if (!supabase || !userId) return;
    setAvatarUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${userId}/avatar.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type || "image/jpeg" });
      if (uploadErr) {
        setFeedbackMsg(`อัปโหลดรูปโปรไฟล์ไม่สำเร็จ: ${uploadErr.message}`);
        return;
      }

      const { data: pubData } = supabase.storage.from("avatars").getPublicUrl(path);
      const avatarUrl = `${pubData.publicUrl}?t=${Date.now()}`;

      const { error: updateErr } = await supabase
        .from("profiles")
        .update({ avatar_url: avatarUrl })
        .eq("id", userId);
      if (updateErr) {
        setFeedbackMsg(`บันทึกลิงก์รูปโปรไฟล์ไม่สำเร็จ: ${updateErr.message}`);
        return;
      }

      setProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : prev));
      setFeedbackMsg("อัปเดตรูปโปรไฟล์เรียบร้อยแล้ว");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRefresh = async () => {
    if (mode !== "live" || !userId) return;
    await refreshLive(userId);
    setFeedbackMsg("อัปเดตข้อมูลล่าสุดแล้ว");
  };

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.push("/auth");
  };

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode; badge?: number }> = [
    { key: "tasks", label: "งานของฉัน", icon: <Briefcase className="w-4 h-4" />, badge: pendingTasks.length },
    { key: "calendar", label: "ปฏิทิน", icon: <Calendar className="w-4 h-4" /> },
    { key: "history", label: "ประวัติการส่งงาน", icon: <History className="w-4 h-4" />, badge: completedTasks.length },
    { key: "settings", label: "ตั้งค่าแจ้งเตือน", icon: <Bell className="w-4 h-4" /> },
    { key: "profile", label: "โปรไฟล์ของฉัน", icon: <UserCircle2 className="w-4 h-4" /> },
  ];

  return (
    <main className="min-h-screen w-full bg-slate-50 text-[#0f2952] flex flex-col">
      <UniversityHeader
        portalBadge="พอร์ทัลนักศึกษา"
        userLabel={profile?.full_name || undefined}
        studentId={profile?.student_id || undefined}
        avatarUrl={profile?.avatar_url}
        isAdmin={profile?.role === "admin"}
        onLogout={mode === "live" ? () => void handleLogout() : undefined}
        loginHref={mode !== "live" ? "/auth" : undefined}
      />

      <div className="w-full max-w-7xl mx-auto flex-1 px-4 sm:px-6 py-5 flex flex-col gap-4">
        {mode === "loading" && (
          <div className="bg-white border border-slate-200 text-[#0f2952] text-sm font-medium px-4 py-8 rounded-2xl text-center">
            กำลังโหลดข้อมูลพอร์ทัลงานของคุณ...
          </div>
        )}

        {mode === "signed-out" && (
          <section className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col items-center gap-3 text-center max-w-lg mx-auto mt-8">
            <h1 className="text-lg font-extrabold text-[#0f2952]">กรุณาเข้าสู่ระบบก่อนดูงานของคุณ</h1>
            <p className="text-sm text-slate-600">
              หน้าจัดการงานแสดงเฉพาะงานของบัญชีที่เข้าสู่ระบบเท่านั้น
            </p>
            <a
              href="/auth"
              className="mt-1 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition"
            >
              ไปหน้าเข้าสู่ระบบ
            </a>
          </section>
        )}

        {mode === "demo" && (
          <div className="bg-orange-50 border border-orange-200 text-orange-900 text-xs sm:text-sm font-medium px-4 py-2.5 rounded-xl">
            โหมดสาธิต: ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase จึงแสดงข้อมูลตัวอย่าง การเปลี่ยนแปลงจะไม่ถูกบันทึกลงฐานข้อมูล
          </div>
        )}

        {mode === "error" && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-sm font-medium px-4 py-2.5 rounded-xl">
            {feedbackMsg || "โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าเว็บอีกครั้ง"}
          </div>
        )}

        {(mode === "live" || mode === "demo") && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* เมนูข้างซ้าย 5 ช่อง */}
            <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-3 flex flex-col gap-3 lg:sticky lg:top-4">
              {/* การ์ดข้อมูลนักศึกษาแบบย่อ */}
              <div className="p-3 rounded-xl bg-gradient-to-br from-[#0f2952] to-[#1d4486] text-white flex items-center gap-3">
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name}
                    className="w-11 h-11 rounded-full object-cover border-2 border-orange-400 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-white/15 border border-white/30 flex items-center justify-center text-sm font-extrabold shrink-0">
                    {(profile?.full_name || "U").slice(0, 1)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold truncate">{profile?.full_name || "ผู้ใช้งาน"}</p>
                  <p className="text-[11px] text-blue-100 truncate">
                    {profile?.student_id ? `รหัส ${profile.student_id}` : profile?.email}
                  </p>
                </div>
              </div>

              <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
                {navItems.map((item) => {
                  const active = activeTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setActiveTab(item.key)}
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
                            active
                              ? "bg-orange-500 text-white"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => (showAddForm ? setShowAddForm(false) : openAddForm())}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มงานใหม่</span>
                </button>
                {mode === "live" && (
                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0f2952] text-xs font-bold transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>รีเฟรชข้อมูล</span>
                  </button>
                )}
              </div>
            </aside>

            {/* พื้นที่เนื้อหาหลักทางขวา */}
            <div className="lg:col-span-9 flex flex-col gap-4">
              {showAddForm && (
                <form
                  onSubmit={(e) => void handleCreateTask(e)}
                  className="bg-white border border-orange-200 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 shadow-xs"
                >
                  <h2 className="text-sm font-extrabold text-[#0f2952]">เพิ่มงานใหม่ของฉัน</h2>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-5 flex flex-col gap-1">
                      <label className="text-xs font-semibold text-[#0f2952]">ชื่องาน</label>
                      <input
                        type="text"
                        value={newTitle}
                        onChange={(e) => setNewTitle(e.target.value)}
                        placeholder="เช่น ส่งรายงานความก้าวหน้า"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/40 focus:bg-white transition"
                      />
                    </div>
                    <div className="md:col-span-4 flex flex-col gap-1">
                      <label className="text-xs font-semibold text-[#0f2952]">กำหนดส่ง</label>
                      <input
                        type="datetime-local"
                        value={newDue}
                        onChange={(e) => setNewDue(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/40 focus:bg-white transition"
                      />
                    </div>
                    <div className="md:col-span-3 flex flex-col gap-1">
                      <label className="text-xs font-semibold text-[#0f2952]">ความสำคัญ</label>
                      <select
                        value={newPriority}
                        onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/40 focus:bg-white transition"
                      >
                        <option value="high">สำคัญมาก</option>
                        <option value="mid">ปานกลาง</option>
                        <option value="low">เล็กน้อย</option>
                      </select>
                    </div>
                    <div className="md:col-span-12 flex flex-col gap-1">
                      <label className="text-xs font-semibold text-[#0f2952]">รายละเอียดเพิ่มเติม (ไม่บังคับ)</label>
                      <input
                        type="text"
                        value={newDesc}
                        onChange={(e) => setNewDesc(e.target.value)}
                        placeholder="ระบุรายละเอียดหรือสถานที่ส่งงาน..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952] bg-slate-50/40 focus:bg-white transition"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddForm(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-[#0f2952] hover:bg-slate-50 text-sm font-semibold transition"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition disabled:opacity-60"
                    >
                      {busy ? "กำลังบันทึก..." : "บันทึกงาน"}
                    </button>
                  </div>
                </form>
              )}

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

              {/* แท็บ 1: งานของฉัน */}
              {activeTab === "tasks" && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
                    <div>
                      <h1 className="text-lg sm:text-xl font-extrabold text-[#0f2952]">
                        งานค้าง {pendingTasks.length} รายการ
                      </h1>
                      <p className="text-xs text-slate-500 mt-0.5">
                        เรียงตามกำหนดส่งใกล้สุดก่อน (งานเกินกำหนดอยู่บนสุด) หากตรงกันเรียงตามความสำคัญ
                      </p>
                    </div>

                    <div className="flex flex-col gap-3">
                      {pendingTasks.map((task, idx) => {
                        const isSelected = selectedTask?.id === task.id;
                        const overdue = task.dueLabel.startsWith("เกินกำหนด");
                        return (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => setSelectedId(task.id)}
                            className={`w-full text-left rounded-2xl p-4 border transition flex items-center justify-between gap-3 ${
                              isSelected
                                ? "bg-orange-50/40 border-orange-500 ring-1 ring-orange-500/30"
                                : "bg-white border-slate-200 hover:border-blue-300"
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span
                                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                                  isSelected
                                    ? "bg-orange-600 text-white"
                                    : "bg-[#0f2952] text-white"
                                }`}
                              >
                                {idx + 1}
                              </span>

                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-sm sm:text-base text-[#0f2952]">
                                    {task.title}
                                  </span>
                                  {task.assignedByAdmin && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800">
                                      อาจารย์/แอดมินสั่ง
                                    </span>
                                  )}
                                  {task.status === "doing" && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                      กำลังดำเนินการ
                                    </span>
                                  )}
                                </div>
                                <p
                                  className={`text-xs mt-1 font-medium ${
                                    overdue ? "text-orange-600 font-semibold" : "text-slate-500"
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
                        <div className="py-10 text-center text-slate-500 font-medium text-sm">
                          ไม่มีงานค้างในระบบแล้วครับ
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
                    {selectedTask ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          {priorityBadge(selectedTask.priority)}
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-bold border ${STATUS_BADGE_CLASS[selectedTask.status]}`}
                          >
                            {STATUS_LABEL[selectedTask.status]}
                          </span>
                        </div>

                        <div>
                          <h2 className="text-lg font-extrabold text-[#0f2952]">
                            {selectedTask.title}
                          </h2>
                          <p className="text-xs text-slate-500 mt-1">
                            กำหนดส่ง: {selectedTask.dueDate}
                          </p>
                          {selectedTask.description && (
                            <p className="text-xs text-slate-600 mt-2 bg-slate-50 border border-slate-100 rounded-xl p-2.5">
                              {selectedTask.description}
                            </p>
                          )}
                        </div>

                        {selectedTask.status === "todo" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStartTask()}
                            className="w-full py-2.5 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-50 text-[#0f2952] font-bold text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
                          >
                            <Play className="w-4 h-4" />
                            <span>เริ่มดำเนินการ</span>
                          </button>
                        )}

                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-bold text-[#0f2952]">
                            หลักฐานการทำงาน (ภาพถ่ายหรือเอกสาร)
                          </label>
                          <label className="border-2 border-dashed border-slate-200 hover:border-orange-400 rounded-2xl p-5 bg-slate-50/50 flex flex-col items-center justify-center text-center cursor-pointer transition">
                            <Upload className="w-5 h-5 text-[#0f2952] mb-1.5" />
                            <span className="text-xs font-semibold text-[#0f2952]">
                              {evidenceName ? evidenceName : "ลากไฟล์มาวาง หรือ คลิกเลือกไฟล์"}
                            </span>
                            <input
                              key={fileInputKey}
                              type="file"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0] || null;
                                setEvidenceFile(file);
                                setEvidenceName(file ? file.name : "");
                              }}
                            />
                          </label>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs font-bold text-[#0f2952]">
                            หมายเหตุ (กรณีแนบหลักฐานไม่ได้ หรือต้องการอธิบายเพิ่ม)
                          </label>
                          <textarea
                            rows={3}
                            value={closeNote}
                            onChange={(e) => setCloseNote(e.target.value)}
                            placeholder="ระบุรายละเอียดหรือเหตุผลเพิ่มเติม..."
                            className="w-full rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none p-3 text-sm text-[#0f2952] bg-white"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmCloseTask()}
                          className="w-full py-3 rounded-xl bg-[#0f2952] hover:bg-[#173b75] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4 text-orange-400" />
                          <span>{busy ? "กำลังบันทึก..." : "ยืนยันและปิดงาน"}</span>
                        </button>
                        <p className="text-[11px] text-slate-500 text-center -mt-2">
                          ปิดงานแล้วระบบจะหยุดแจ้งเตือนงานนี้ทันที
                        </p>
                      </>
                    ) : (
                      <div className="py-12 text-center text-slate-500 text-sm">
                        เลือกรายการงานทางซ้ายเพื่อดูรายละเอียดและส่งงาน
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* แท็บ 2: ปฏิทิน */}
              {activeTab === "calendar" && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  <div className="xl:col-span-8">
                    <MonthCalendar
                      title="ปฏิทินงานของฉัน"
                      year={calYear}
                      monthIndex={calMonth}
                      selectedDateKey={selectedDateKey}
                      events={calendarEvents}
                      addButtonLabel="ลงงานวันนี้"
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
                      onClickAdd={() => openAddForm(selectedDateKey)}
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
                        onClick={() => openAddForm(selectedDateKey)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>เพิ่ม</span>
                      </button>
                    </div>

                    {selectedDateTasks.length === 0 ? (
                      <p className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-xl border border-slate-100">
                        ไม่มีงานครบกำหนดในวันที่เลือก
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {selectedDateTasks.map((t) => (
                          <div
                            key={t.id}
                            className="p-3 rounded-xl border border-slate-200 bg-slate-50/40 flex flex-col gap-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[#0f2952]">{t.title}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_BADGE_CLASS[t.status]}`}
                              >
                                {STATUS_LABEL[t.status]}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span>{t.dueDate}</span>
                              {t.status !== "done" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedId(t.id);
                                    setActiveTab("tasks");
                                  }}
                                  className="font-bold text-orange-600 hover:underline"
                                >
                                  ไปส่งงาน
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* แท็บ 3: ประวัติการส่งงาน */}
              {activeTab === "history" && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-[#0f2952]">
                        ประวัติการส่งงาน ({completedTasks.length})
                      </h2>
                      <p className="text-xs text-slate-500">
                        รายการงานที่คุณปิดงานเรียบร้อยแล้ว พร้อมหลักฐานและหมายเหตุการส่ง
                      </p>
                    </div>
                    <div className="relative w-full sm:w-64">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={historyQuery}
                        onChange={(e) => setHistoryQuery(e.target.value)}
                        placeholder="ค้นหาชื่องานหรือหมายเหตุ..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-xs text-[#0f2952]"
                      />
                    </div>
                  </div>

                  {filteredCompletedTasks.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 text-sm bg-slate-50 rounded-xl border border-slate-100">
                      {completedTasks.length === 0
                        ? "ยังไม่มีประวัติการส่งงาน"
                        : "ไม่พบรายการที่ตรงกับคำค้นหา"}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {filteredCompletedTasks.map((task) => (
                        <div
                          key={task.id}
                          className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span className="font-bold text-sm sm:text-base text-[#0f2952]">
                                {task.title}
                              </span>
                              {task.assignedByAdmin && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800">
                                  อาจารย์/แอดมินสั่ง
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500">
                              กำหนดส่ง: {task.dueDate}
                              {task.closedAt ? ` · ส่งเมื่อ: ${formatDateTime(task.closedAt)}` : ""}
                            </p>
                            {task.closeNote && (
                              <p className="text-xs text-slate-700 mt-1 flex items-start gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                                <span>{task.closeNote}</span>
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {task.evidencePath && (
                              <button
                                type="button"
                                onClick={() => void handleOpenEvidence(task.evidencePath!)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 bg-white hover:bg-blue-50 text-[#0f2952] text-xs font-bold transition"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>ดูหลักฐาน</span>
                              </button>
                            )}
                            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              ส่งแล้ว
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* แท็บ 4: ตั้งค่าแจ้งเตือน */}
              {activeTab === "settings" && (
                <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4 max-w-2xl">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#0f2952]">ตั้งค่าการแจ้งเตือน</h2>
                    <p className="text-xs text-slate-500">
                      เลือกช่องทางและระยะเวลาที่คุณต้องการให้ระบบแจ้งเตือนงานค้าง
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 text-sm font-medium text-[#0f2952]">
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
                      <span>แจ้งเตือนด้วยเสียงพูด (TTS) เมื่อสแกนใบหน้า</span>
                      <input
                        type="checkbox"
                        checked={notifyVoice}
                        onChange={(e) =>
                          void updateSetting("notify_voice", e.target.checked, setNotifyVoice)
                        }
                        className="w-4 h-4 accent-orange-600"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
                      <span>แสดงผลบนหน้าจอมอนิเตอร์จุดสแกน</span>
                      <input
                        type="checkbox"
                        checked={notifyScreen}
                        onChange={(e) =>
                          void updateSetting("notify_screen", e.target.checked, setNotifyScreen)
                        }
                        className="w-4 h-4 accent-orange-600"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50/40">
                      <span>แจ้งเตือนทางอีเมล ({profile?.email || "-"})</span>
                      <input
                        type="checkbox"
                        checked={notifyEmail}
                        onChange={(e) =>
                          void updateSetting("notify_email", e.target.checked, setNotifyEmail)
                        }
                        className="w-4 h-4 accent-orange-600"
                      />
                    </label>
                    <div className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 gap-3">
                      <div className="flex flex-col">
                        <span className="font-bold text-[#0f2952]">แจ้งเตือนผ่าน LINE</span>
                        <span className="text-xs text-slate-600">
                          {profile?.line_user_id
                            ? "เชื่อมต่อบัญชี LINE แล้ว"
                            : "ยังไม่ได้เชื่อมต่อบัญชี LINE"}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setLineModalOpen(true)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                        >
                          {profile?.line_user_id ? "ดู QR" : "เชื่อมต่อ LINE"}
                        </button>
                        <input
                          type="checkbox"
                          checked={notifyLine}
                          onChange={(e) =>
                            void updateSetting("notify_line", e.target.checked, setNotifyLine)
                          }
                          className="w-4 h-4 accent-emerald-600"
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-4">
                      <label className="inline-flex items-center gap-2 text-xs sm:text-sm">
                        <input
                          type="checkbox"
                          checked={remind3d}
                          onChange={(e) =>
                            void updateSetting("remind_3d", e.target.checked, setRemind3d)
                          }
                          className="w-4 h-4 accent-orange-600"
                        />
                        <span>เตือนล่วงหน้า 3 วัน</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs sm:text-sm">
                        <input
                          type="checkbox"
                          checked={remind2d}
                          onChange={(e) =>
                            void updateSetting("remind_2d", e.target.checked, setRemind2d)
                          }
                          className="w-4 h-4 accent-orange-600"
                        />
                        <span>เตือนล่วงหน้า 2 วัน</span>
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs sm:text-sm">
                        <input
                          type="checkbox"
                          checked={remindDue}
                          onChange={(e) =>
                            void updateSetting("remind_due", e.target.checked, setRemindDue)
                          }
                          className="w-4 h-4 accent-orange-600"
                        />
                        <span>เตือนวันครบกำหนด</span>
                      </label>
                    </div>
                  </div>
                </section>
              )}

              {/* แท็บ 5: โปรไฟล์ของฉัน */}
              {activeTab === "profile" && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  {/* ฟอร์มแก้ไขข้อมูลส่วนตัว */}
                  <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
                    <div className="flex items-center gap-4">
                      <div className="relative">
                        {profile?.avatar_url ? (
                          <img
                            src={profile.avatar_url}
                            alt={profile.full_name}
                            className="w-16 h-16 rounded-2xl object-cover border-2 border-orange-500"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-2xl bg-[#0f2952] text-white flex items-center justify-center text-xl font-extrabold">
                            {(profile?.full_name || "U").slice(0, 1)}
                          </div>
                        )}
                        <label
                          title="เปลี่ยนรูปโปรไฟล์"
                          className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-center cursor-pointer shadow-sm transition"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={avatarUploading}
                            className="hidden"
                            onChange={(e) => void handleAvatarChange(e.target.files?.[0] || null)}
                          />
                        </label>
                      </div>
                      <div>
                        <h2 className="text-lg font-extrabold text-[#0f2952]">โปรไฟล์ของฉัน</h2>
                        <p className="text-xs text-slate-500">
                          {avatarUploading
                            ? "กำลังอัปโหลดรูปโปรไฟล์..."
                            : "คลิกไอคอนกล้องเพื่อเปลี่ยนรูปโปรไฟล์ (ไม่เกิน 2 MB)"}
                        </p>
                      </div>
                    </div>

                    <form onSubmit={(e) => void handleSaveProfile(e)} className="flex flex-col gap-3.5">
                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-bold text-[#0f2952]">ชื่อ-นามสกุล</label>
                        <input
                          type="text"
                          value={editFullName}
                          onChange={(e) => setEditFullName(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1">
                          <label className="text-xs font-bold text-[#0f2952]">รหัสนักศึกษา / บุคลากร</label>
                          <input
                            type="text"
                            value={editStudentId}
                            onChange={(e) => setEditStudentId(e.target.value)}
                            placeholder="เช่น 66322110001-0"
                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <label className="text-xs font-bold text-[#0f2952]">อีเมลบัญชี</label>
                          <input
                            type="text"
                            value={profile?.email || ""}
                            disabled
                            className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-sm text-slate-500"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="text-xs font-bold text-[#0f2952]">ข้อความสถานะ (Status)</label>
                        <input
                          type="text"
                          value={editStatusText}
                          onChange={(e) => setEditStatusText(e.target.value)}
                          placeholder="เช่น กำลังทำโครงงานจบ, พร้อมรับงาน"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-200 focus:border-orange-500 focus:outline-none text-sm text-[#0f2952]"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                          <ShieldCheck className="w-4 h-4 text-[#0f2952]" />
                          <span>สิทธิ์การใช้งาน: {profile?.role === "admin" ? "ผู้ดูแลระบบ" : "ผู้ใช้งานทั่วไป"}</span>
                        </span>
                        <button
                          type="submit"
                          disabled={busy}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0f2952] hover:bg-[#173b75] text-white text-sm font-bold transition disabled:opacity-60"
                        >
                          <Save className="w-4 h-4" />
                          <span>{busy ? "กำลังบันทึก..." : "บันทึกข้อมูล"}</span>
                        </button>
                      </div>
                    </form>
                  </section>

                  {/* คอลัมน์ขวา: เชื่อมต่อ LINE และเก็บข้อมูลใบหน้า */}
                  <div className="xl:col-span-5 flex flex-col gap-4">
                    <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                            <MessageCircle className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-[#0f2952]">เชื่อมต่อ LINE</h3>
                            <p className="text-[11px] text-slate-500">รับแจ้งเตือนงานใหม่และงานใกล้ครบกำหนด</p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            profile?.line_user_id
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {profile?.line_user_id ? "เชื่อมต่อแล้ว" : "ยังไม่เชื่อมต่อ"}
                        </span>
                      </div>

                      {profile?.line_link_code && (
                        <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                          <span className="text-slate-600">รหัสผูกบัญชีของคุณ</span>
                          <span className="font-mono font-extrabold text-[#0f2952] tracking-wider">
                            {profile.line_link_code}
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setLineModalOpen(true)}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition"
                      >
                        เปิด QR Code เพิ่มเพื่อน LINE
                      </button>
                    </section>

                    <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-9 h-9 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
                            <ScanFace className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-extrabold text-[#0f2952]">ข้อมูลใบหน้า (Kiosk)</h3>
                            <p className="text-[11px] text-slate-500">ใช้ยืนยันตัวตนที่จุดสแกนหน้าห้อง</p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            profile?.face_registered
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-orange-50 text-orange-700 border-orange-200"
                          }`}
                        >
                          {profile?.face_registered ? "ลงทะเบียนแล้ว" : "ยังไม่ลงทะเบียน"}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600">
                        สามารถเปิดกล้องสแกนใบหน้า 3 มุมมอง หรืออัปโหลดรูปภาพหน้าตรง ซ้าย ขวา เพื่อให้ระบบนำไปประมวลผลได้ตลอดเวลา
                      </p>

                      <button
                        type="button"
                        onClick={() => setFaceModalOpen(true)}
                        className="w-full py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs sm:text-sm font-bold transition"
                      >
                        {profile?.face_registered ? "อัปเดตข้อมูลใบหน้าใหม่" : "สแกนหน้า / อัปโหลดรูปใบหน้า"}
                      </button>
                    </section>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <LineLinkModal
        open={lineModalOpen}
        onClose={() => setLineModalOpen(false)}
        linkCode={profile?.line_link_code}
        userEmail={profile?.email}
        isLinked={Boolean(profile?.line_user_id)}
      />

      <FaceEnrollModal
        open={faceModalOpen}
        onClose={() => setFaceModalOpen(false)}
        userId={userId}
        mode={mode === "live" ? "live" : "demo"}
        onSaved={() => {
          setFeedbackMsg("ส่งข้อมูลใบหน้าเรียบร้อยแล้ว ระบบจะประมวลผลให้อัตโนมัติ");
          if (mode === "live" && userId) {
            void refreshLive(userId);
          }
        }}
      />
    </main>
  );
}
