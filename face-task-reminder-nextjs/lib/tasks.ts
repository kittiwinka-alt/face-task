import { PriorityLevel, TaskItem } from "./types";

export const PRIORITY_RANK: Record<PriorityLevel, number> = {
  high: 1,
  mid: 2,
  low: 3,
};

export const PRIORITY_LABEL: Record<PriorityLevel, string> = {
  high: "สำคัญมาก",
  mid: "ปานกลาง",
  low: "เล็กน้อย",
};

export const STATUS_LABEL: Record<string, string> = {
  todo: "รอดำเนินการ",
  doing: "กำลังดำเนินการ",
  done: "เสร็จสิ้น",
};

export function sortTasksByUrgency(list: TaskItem[]): TaskItem[] {
  return [...list].sort(
    (a, b) =>
      (a.due_at || "").localeCompare(b.due_at || "") ||
      (PRIORITY_RANK[a.priority] || 2) - (PRIORITY_RANK[b.priority] || 2)
  );
}

export const INITIAL_DEMO_TASKS: TaskItem[] = [
  {
    id: 1,
    user: "กาญต์สินี แดงแท้",
    title: "ส่งรายงานความก้าวหน้า",
    due_at: "2026-12-01T17:00",
    priority: "high",
    status: "todo",
    assigned_by: "admin",
    evidence_path: null,
  },
  {
    id: 2,
    user: "กาญต์สินี แดงแท้",
    title: "เตรียมสไลด์นำเสนอ",
    due_at: "2026-12-10T12:00",
    priority: "high",
    status: "doing",
    assigned_by: null,
    evidence_path: null,
  },
  {
    id: 3,
    user: "กาญต์สินี แดงแท้",
    title: "ทดสอบระบบแจ้งเตือน",
    due_at: "2026-12-10T12:00",
    priority: "mid",
    status: "todo",
    assigned_by: null,
    evidence_path: null,
  },
  {
    id: 4,
    user: "กาญต์สินี แดงแท้",
    title: "ส่งแบบฟอร์มฝึกงาน",
    due_at: "2026-12-20T09:00",
    priority: "low",
    status: "todo",
    assigned_by: null,
    evidence_path: null,
  },
  {
    id: 5,
    user: "กิตติวิน แก้วเพีย",
    title: "จัดทำเล่มโครงงาน",
    due_at: "2026-12-01T17:00",
    priority: "high",
    status: "done",
    assigned_by: "admin",
    evidence_path: "รูปภาพ.jpg",
  },
];

export const INITIAL_DEMO_USERS: Array<{
  id: string | number;
  full_name: string;
  email: string;
  face_registered: boolean;
}> = [
  { id: 1, full_name: "กาญต์สินี แดงแท้", email: "kansinee.da@rmuti.ac.th", face_registered: true },
  { id: 2, full_name: "กิตติวิน แก้วเพีย", email: "kittawin@rmuti.ac.th", face_registered: false },
];
