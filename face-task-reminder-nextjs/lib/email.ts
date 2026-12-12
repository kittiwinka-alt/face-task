import nodemailer from "nodemailer";
import { TaskItem } from "./types";
import { PRIORITY_LABEL } from "./tasks";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

export async function sendTaskEmail(to: string, subject: string, fullName: string, heading: string, tasks: TaskItem[]) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;
  const port = Number(process.env.SMTP_PORT || "587");
  const from = process.env.SMTP_FROM || user || "noreply@example.com";

  if (!to || !host || !user || !pass) {
    console.log(`[Email Preview] To: ${to} | Subject: ${subject}`);
    return false;
  }

  const listHtml = tasks
    .map((t, idx) => {
      const due = (t.due_at || "").slice(0, 16).replace("T", " ");
      const prio = PRIORITY_LABEL[t.priority] || "ปานกลาง";
      return `<li><strong>${idx + 1}. ${t.title}</strong> — กำหนดส่ง: ${due} (${prio})</li>`;
    })
    .join("");

  const html = `
    <div style="font-family: sans-serif; line-height: 1.6; color: #1e293b;">
      <h2 style="color: #0f766e;">สวัสดีคุณ ${fullName}</h2>
      <p><strong>${heading}</strong></p>
      <ul>${listHtml}</ul>
      <p><a href="${appUrl}" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;text-decoration:none;border-radius:8px;">เปิดระบบจัดการงาน</a></p>
    </div>
  `;

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transporter.sendMail({ from, to, subject, html });
    return true;
  } catch (err) {
    console.error("[Email Send Error]", err);
    return false;
  }
}
