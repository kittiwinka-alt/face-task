export type PriorityLevel = "high" | "mid" | "low";
export type TaskStatus = "todo" | "doing" | "done";
export type FacePose = "front" | "left" | "right";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: "admin" | "user";
  face_registered: boolean;
  notify_voice?: boolean;
  notify_screen?: boolean;
  notify_email?: boolean;
  remind_3d?: boolean;
  remind_2d?: boolean;
  remind_due?: boolean;
  remind_time?: string;
}

export interface TaskItem {
  id: string | number;
  owner_id?: string;
  user?: string;
  assigned_by?: string | null;
  title: string;
  description?: string;
  due_at: string;
  priority: PriorityLevel;
  status: TaskStatus;
  evidence_path?: string | null;
  close_note?: string | null;
  closed_at?: string | null;
}

export interface ScanLogItem {
  id: number | string;
  user_id?: string | null;
  device_id?: string | null;
  result: "pending" | "clear" | "cooldown" | "unknown";
  pending_count: number;
  similarity_score?: number | null;
  scanned_at?: string;
}
