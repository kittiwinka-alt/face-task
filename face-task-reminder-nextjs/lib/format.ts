const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** แสดงเวลาแบบเวลาท้องถิ่นของเครื่อง YYYY-MM-DD HH:mm */
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** แสดงเวลาแบบ HH:mm:ss ตามเวลาท้องถิ่น ใช้บนหน้าจอ kiosk */
export function formatScanTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--:--";
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** จำนวนวันตามปฏิทินจนถึงวันครบกำหนด: 0 คือวันนี้ ติดลบคือเลยกำหนดมาแล้ว */
export function daysLeftUntil(iso: string, now: Date = new Date()): number {
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return Number.POSITIVE_INFINITY;
  return Math.round((startOfLocalDay(due) - startOfLocalDay(now)) / DAY_MS);
}

/** งานที่ต้องแจ้งบนหน้าจอ kiosk: ยังไม่เสร็จและครบกำหนดภายใน 3 วัน (รวมงานเลยกำหนด) */
export function isUrgentTask(iso: string, now: Date = new Date()): boolean {
  return daysLeftUntil(iso, now) <= 3;
}

/** ป้ายสั้น ๆ บอกสถานะกำหนดส่ง เช่น "อีก 2 วัน", "ครบกำหนดวันนี้", "เกินกำหนด 1 วัน" */
export function formatDueBadge(iso: string, now: Date = new Date()): string {
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return "ไม่ระบุกำหนด";

  const days = daysLeftUntil(iso, now);
  if (due.getTime() < now.getTime()) {
    const overdueDays = -days;
    return overdueDays >= 1 ? `เกินกำหนด ${overdueDays} วัน` : "เกินกำหนดวันนี้";
  }

  if (days === 0) return "ครบกำหนดวันนี้";
  if (days === 1) return "พรุ่งนี้";
  return `อีก ${days} วัน`;
}

/** ข้อความเสียงพูดไทยบนหน้าจอ kiosk */
export function buildSpokenMessage(userName: string, dueWithin3DaysCount: number): string {
  const cleanName = userName.trim() || "ผู้ใช้งาน";
  if (dueWithin3DaysCount > 0) {
    return `สวัสดีค่ะ ${cleanName} คุณมีงานค้างที่ใกล้ถึงกำหนดส่งภายใน 3 วัน ${dueWithin3DaysCount} งานค่ะ งานอื่นสามารถเข้าไปดูได้ที่เว็บไซต์ผ่านคิวอาร์โค้ดค่ะ`;
  }
  return `สวัสดีค่ะ ${cleanName} คุณไม่มีงานค้างที่ใกล้ถึงกำหนดส่งภายใน 3 วันค่ะ สามารถเข้าไปดูงานทั้งหมดได้ที่เว็บไซต์ผ่านคิวอาร์โค้ดค่ะ`;
}

export const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
] as const;

export const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

export const THAI_WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."] as const;

/** คืนค่า YYYY-MM-DD ตามเวลาท้องถิ่น */
export function toLocalDateKey(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** เช่น "ธันวาคม 2569" */
export function formatThaiMonthYear(year: number, monthIndex: number): string {
  return `${THAI_MONTHS[monthIndex] || ""} ${year + 543}`;
}

/** เช่น "10 ธ.ค. 2569" */
export function formatThaiShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate()} ${THAI_MONTHS_SHORT[d.getMonth()] || ""} ${d.getFullYear() + 543}`;
}
