# Face Task Reminder (Next.js App Router + Supabase)

โครงสร้างโปรเจกต์จัดตามสไตล์ Next.js App Router + TypeScript:
- `app/` — หน้าแต่ละเส้นทาง (`/kiosk`, `/auth`, `/tasks`, `/admin`) และ Route Handlers (`app/api/.../route.ts`)
- `components/` — คอมโพเนนต์หน้าจอและ UI
- `lib/` — `supabase.ts`, `tasks.ts`, `email.ts`, `types.ts`
- `supabase/schema.sql` — สคริปต์สร้างตาราง, `pgvector`, ฟังก์ชัน `match_face`, RLS และ Storage bucket

## วิธีรันใน VS Code
```bash
cp .env.example .env.local
npm install
npm run dev
```
