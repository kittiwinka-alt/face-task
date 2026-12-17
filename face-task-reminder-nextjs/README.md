# Face Task Reminder (Next.js App Router + Supabase + InsightFace)

ระบบจัดการและแจ้งเตือนงานผ่านการจดจำใบหน้า: หน้าเว็บ Next.js, ฐานข้อมูล Supabase (PostgreSQL + pgvector), อุปกรณ์สแกน Raspberry Pi ที่ใช้ InsightFace `buffalo_sc` (เวกเตอร์ 512 มิติ) และแจ้งเตือนผ่านอีเมลกับ LINE

## โครงสร้างโปรเจกต์
- `app/` — หน้าแต่ละเส้นทาง (`/`, `/auth`, `/tasks`, `/admin`, `/kiosk`) และ Route Handlers (`app/api/.../route.ts`)
- `components/` — คอมโพเนนต์หน้าจอและ UI
- `lib/` — `supabase.ts`, `tasks.ts`, `email.ts`, `types.ts`
- `supabase/schema.sql` — ตาราง, `pgvector`, ฟังก์ชัน `match_face` (เกณฑ์ 0.45), RLS, bucket `evidence` และ `face-captures`
- `raspberry_pi/face_scanner.py` — สแกนกล้องต่อเนื่องแล้วส่ง embedding ไป `/api/kiosk/scan`
- `raspberry_pi/enroll_faces.py` — ดึงภาพลงทะเบียนที่รออยู่ไปคำนวณ embedding จริงแล้วบันทึกผ่าน `/api/faces/enroll`

## วิธีรันใน VS Code

ต้องมี Node.js 20 ขึ้นไป และบัญชี Supabase

```bash
cp .env.example .env.local   # แล้วเติมค่า URL และคีย์ต่าง ๆ
npm install
npm run dev
```

จากนั้นเปิด `http://localhost:3000`

1. นำ `supabase/schema.sql` ไปรันใน Supabase SQL Editor (รันซ้ำได้ ปลอดภัย)
2. สมัครบัญชีที่หน้าเว็บ ระบบจะขอถ่ายภาพใบหน้า 3 มุมมอง (ตรง, หันซ้าย, หันขวา)
3. หน้าเว็บอัปโหลดภาพขึ้น bucket ส่วนตัว `face-captures` แล้วรออุปกรณ์สแกนประมวลผล

## การลงทะเบียนใบหน้า (ทำงานร่วมกัน 2 ฝั่ง)

```
เบราว์เซอร์ถ่ายภาพ 3 มุม                     Raspberry Pi
   │ POST /api/faces/captures                   │
   ▼                                            │
face_captures (pending) + Storage               │
   │◄────── GET /api/faces/captures ────────────┤ enroll_faces.py ดึงภาพ
   │                                            │ InsightFace สร้างเวกเตอร์ 512 มิติ
   │◄────── POST /api/faces/enroll ─────────────┤ บันทึก face_encodings + face_registered
   ▼                                            │
ภาพถูกทำเครื่องหมาย processed                    │
```

- หน้าเว็บไม่คำนวณ embedding เอง เพราะรันโมเดล InsightFace ในเบราว์เซอร์ไม่ได้
- หากภาพใดไม่พบใบหน้า อุปกรณ์จะแจ้งสถานะ `failed` พร้อมเหตุผล ผู้ใช้เข้าสู่ระบบใหม่แล้วถ่ายใหม่ได้
- ต้องรัน `enroll_faces.py` ค้างไว้ตลอดเวลา มิฉะนั้นผู้ใช้จะยังถูกถามให้ลงทะเบียนใบหน้าซ้ำในการเข้าสู่ระบบครั้งถัดไป

### ตั้งค่าฝั่ง Raspberry Pi

```bash
pip install -r requirements.txt
export APP_URL="http://<IP ของเครื่องที่รัน Next.js>:3000"

python face_scanner.py        # ตัวสแกนกล้องต่อเนื่อง
python enroll_faces.py        # ตัวประมวลผลภาพลงทะเบียน (รันคู่กันได้)
```

## สถานะการเชื่อมต่อในโค้ดตอนนี้

| ส่วน | สถานะ |
|---|---|
| ลงทะเบียนใบหน้า | ต่อจริงแล้ว: ถ่ายภาพจริง ส่งเข้า Supabase และประมวลผลด้วย InsightFace บน Pi |
| สแกนและบันทึกผล | `/api/kiosk/scan` ใช้ได้จริงเมื่อมี Supabase (แจ้งเตือนอีเมล) |
| หน้า `/tasks` | ต่อจริงแล้วเมื่อมี Supabase: อ่านงานของบัญชีที่เข้าสู่ระบบ, เพิ่มงาน, เริ่มดำเนินการ, ปิดงานพร้อมอัปโหลดหลักฐาน, บันทึกการตั้งค่าแจ้งเตือน หากไม่มีเซสชันจะให้ไปเข้าสู่ระบบก่อน |
| หน้า `/kiosk` | ดึงผลสแกนล่าสุดจาก `/api/kiosk/state` ทุก 2 วินาที แสดงเฉพาะรายการสแกนใหม่และพูดเสียงผ่านเบราว์เซอร์ เคารพการตั้งค่าปิดเสียงและปิดการแสดงผลบนหน้าจอของผู้ใช้ |
| QR Code บนหน้า `/kiosk` | สร้างด้วยไลบรารี `qrcode.react` เป็น QR จริงที่สแกนเปิดหน้า `/tasks` ได้ |
| อีเมล | ใช้ `nodemailer` ส่งผ่าน SMTP หากไม่ได้ตั้งค่า SMTP จะพิมพ์เนื้อหาลง log |
| การแจ้งเตือน LINE | มี API ส่งข้อความและรับ webhook แล้ว แต่ `/api/kiosk/scan` ยังไม่ได้เรียกส่ง LINE |
| สิทธิ์การเรียก API | `/api/kiosk/scan`, `/api/kiosk/state`, `/api/faces/enroll` และ `/api/faces/captures` ยังไม่มีคีย์ป้องกันระดับ endpoint |
| หน้า `/admin` | อ่านงานและผู้ใช้จาก Supabase แต่ปุ่มจัดการบางส่วนยังเก็บสถานะในหน่วยความจำของหน้าเว็บ |
| โหมดสาธิต | ถ้าไม่ได้ตั้งค่า Supabase หน้า `/tasks` จะแสดงข้อมูลตัวอย่างและมีป้ายบอกชัดเจน ส่วน `/kiosk` จะแสดงสถานะโหมดสาธิตและไม่รับผลสแกน |
