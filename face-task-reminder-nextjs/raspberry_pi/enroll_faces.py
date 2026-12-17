"""ตัวช่วยลงทะเบียนใบหน้าฝั่ง Raspberry Pi

หน้าเว็บไม่สามารถรัน InsightFace ได้ จึงส่งภาพ 3 มุมมอง (front/left/right) ขึ้น Supabase Storage
สคริปต์นี้จะดึงภาพที่สถานะ pending มาคำนวณ embedding 512 มิติด้วยโมเดล buffalo_sc
แล้วส่งไปบันทึกที่ /api/faces/enroll ซึ่งจะอัปเดต face_registered ให้อัตโนมัติเมื่อครบ 3 มุมมอง

ใช้งาน:
    python enroll_faces.py            # ทำงานต่อเนื่อง ดึงภาพใหม่ทุก 3 วินาที
    python enroll_faces.py --once     # ประมวลผลภาพที่ค้างอยู่รอบเดียวแล้วออก
"""

import argparse
import os
import time

import cv2
import numpy as np
import requests
from insightface.app import FaceAnalysis

APP_URL = os.getenv("APP_URL", "http://localhost:3000").rstrip("/")
MODEL_NAME = os.getenv("INSIGHTFACE_MODEL", "buffalo_sc")
DET_SIZE = int(os.getenv("INSIGHTFACE_DET_SIZE", "640"))
DEVICE_API_KEY = os.getenv("DEVICE_API_KEY", "")
HEADERS = {"X-Device-Key": DEVICE_API_KEY} if DEVICE_API_KEY else {}


def create_analyzer() -> FaceAnalysis:
    app = FaceAnalysis(name=MODEL_NAME, providers=["CPUExecutionProvider"])
    app.prepare(ctx_id=-1, det_size=(DET_SIZE, DET_SIZE))
    return app


def pick_largest_face(faces):
    return max(faces, key=lambda f: float((f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1])))


def mark_failed(user_id: str, pose: str, reason: str) -> None:
    try:
        requests.patch(
            f"{APP_URL}/api/faces/captures",
            json={"user_id": user_id, "pose": pose, "status": "failed", "error": reason},
            headers=HEADERS,
            timeout=10,
        )
    except requests.RequestException as exc:
        print(f"[warn] แจ้งสถานะ failed ไม่สำเร็จ: {exc}")


def process_capture(app: FaceAnalysis, capture: dict) -> bool:
    user_id = capture["user_id"]
    pose = capture["pose"]
    label = f"{user_id[:8]}…/{pose}"

    try:
        img_res = requests.get(capture["image_url"], timeout=15)
        img_res.raise_for_status()
    except requests.RequestException as exc:
        print(f"[{label}] ดาวน์โหลดภาพไม่สำเร็จ: {exc}")
        return False

    img = cv2.imdecode(np.frombuffer(img_res.content, dtype=np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        print(f"[{label}] อ่านไฟล์ภาพไม่ได้")
        mark_failed(user_id, pose, "อ่านไฟล์ภาพไม่ได้")
        return True

    faces = app.get(img)
    if not faces:
        print(f"[{label}] ไม่พบใบหน้าในภาพ")
        mark_failed(user_id, pose, "ไม่พบใบหน้าในภาพ กรุณาถ่ายใหม่ให้เห็นใบหน้าชัดเจน")
        return True

    face = pick_largest_face(faces)
    embedding = face.normed_embedding.astype(float).tolist()
    if len(embedding) != 512:
        print(f"[{label}] ขนาด embedding ไม่ถูกต้อง: {len(embedding)}")
        return False

    try:
        res = requests.post(
            f"{APP_URL}/api/faces/enroll",
            json={"user_id": user_id, "pose": pose, "embedding": embedding},
            headers=HEADERS,
            timeout=15,
        )
    except requests.RequestException as exc:
        print(f"[{label}] ส่งผลไปเซิร์ฟเวอร์ไม่สำเร็จ: {exc}")
        return False

    if res.status_code != 200:
        print(f"[{label}] เซิร์ฟเวอร์ปฏิเสธ: {res.status_code} {res.text[:200]}")
        return False

    data = res.json()
    print(f"[{label}] บันทึกสำเร็จ face_registered={data.get('face_registered')}")
    return True


def poll_once(app: FaceAnalysis) -> int:
    try:
        res = requests.get(f"{APP_URL}/api/faces/captures", params={"status": "pending", "limit": 20}, headers=HEADERS, timeout=15)
        res.raise_for_status()
        captures = res.json().get("captures", [])
    except (requests.RequestException, ValueError) as exc:
        print(f"[warn] ดึงรายการภาพรอประมวลผลไม่สำเร็จ: {exc}")
        return 0

    for capture in captures:
        process_capture(app, capture)
    return len(captures)


def main() -> None:
    parser = argparse.ArgumentParser(description="ประมวลผลภาพลงทะเบียนใบหน้าบน Raspberry Pi")
    parser.add_argument("--once", action="store_true", help="ประมวลผลรอบเดียวแล้วออก")
    parser.add_argument("--interval", type=float, default=float(os.getenv("ENROLL_POLL_INTERVAL", "3")), help="ระยะเวลารอระหว่างรอบ (วินาที)")
    args = parser.parse_args()

    app = create_analyzer()
    print(f"พร้อมประมวลผลใบหน้า (โมเดล {MODEL_NAME}) จาก {APP_URL}")

    while True:
        count = poll_once(app)
        if args.once:
            break
        if count == 0:
            time.sleep(args.interval)
        else:
            print(f"รอบนี้ประมวลผล {count} ภาพ")


if __name__ == "__main__":
    main()
