import os
import time
import cv2
import requests
from insightface.app import FaceAnalysis

APP_URL = os.getenv("APP_URL", "http://localhost:3000")
DEVICE_ID = os.getenv("DEVICE_ID", "pi-01")
THRESHOLD = float(os.getenv("SIMILARITY_THRESHOLD", "0.45"))
DEVICE_API_KEY = os.getenv("DEVICE_API_KEY", "")
HEADERS = {"X-Device-Key": DEVICE_API_KEY} if DEVICE_API_KEY else {}

def main():
    app = FaceAnalysis(name="buffalo_sc", providers=["CPUExecutionProvider"])
    app.prepare(ctx_id=0, det_size=(320, 320))
    cap = cv2.VideoCapture(0)
    while True:
        ret, frame = cap.read()
        if not ret:
            time.sleep(0.2)
            continue
        faces = app.get(frame)
        if faces:
            emb = faces[0].normed_embedding.astype(float).tolist()
            try:
                res = requests.post(
                    f"{APP_URL}/api/kiosk/scan",
                    json={"device_id": DEVICE_ID, "embedding": emb, "threshold": THRESHOLD},
                    headers=HEADERS,
                    timeout=5,
                )
                print("Scan:", res.status_code, res.json())
            except Exception as exc:
                print("Error:", exc)
        time.sleep(1.0)

if __name__ == "__main__":
    main()
