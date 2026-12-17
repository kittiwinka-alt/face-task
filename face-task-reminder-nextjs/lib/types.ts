export type PriorityLevel = "high" | "mid" | "low";
export type TaskStatus = "todo" | "doing" | "done";
export type FacePose = "front" | "left" | "right";
export const FACE_POSES: FacePose[] = ["front", "left", "right"];

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  student_id?: string;
  avatar_url?: string | null;
  status_text?: string;
  role: "admin" | "user";
  face_registered: boolean;
  notify_voice?: boolean;
  notify_screen?: boolean;
  notify_email?: boolean;
  notify_line?: boolean;
  line_user_id?: string | null;
  line_link_code?: string | null;
  remind_3d?: boolean;
  remind_2d?: boolean;
  remind_due?: boolean;
  remind_time?: string;
  created_at?: string;
  updated_at?: string;
}

export interface TaskItem {
  id: string | number;
  owner_id?: string;
  user?: string;
  assigned_by?: string | null;
  batch_id?: string | null;
  title: string;
  description?: string;
  due_at: string;
  priority: PriorityLevel;
  status: TaskStatus;
  evidence_path?: string | null;
  close_note?: string | null;
  closed_at?: string | null;
  created_at?: string;
  updated_at?: string;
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

export interface AdminAllowlistItem {
  email: string;
  is_primary: boolean;
  added_by?: string | null;
  created_at: string;
}
