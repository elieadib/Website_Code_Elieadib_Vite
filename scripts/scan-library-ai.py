#!/usr/bin/env python3
"""
Universal AI Vision & Face Recognition Library Scanner
Scans all photos in public/assets, matches faces against saved biometric signatures
in public/data/family-face-signatures.json, detects visual objects via NanoDet,
and updates person-registry.json and ai-vision-tags.json.
"""

import os
import sys
import json
import cv2 as cv
import numpy as np
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "models"
DATA_DIR = ROOT_DIR / "public" / "data"
ASSETS_DIR = ROOT_DIR / "public" / "assets"

SIGNATURES_FILE = DATA_DIR / "family-face-signatures.json"
REGISTRY_FILE = DATA_DIR / "person-registry.json"
TAGS_FILE = DATA_DIR / "ai-vision-tags.json"

YUNET_PATH = MODELS_DIR / "face_detection_yunet_2023mar.onnx"
SFACE_PATH = MODELS_DIR / "face_recognition_sface_2021dec.onnx"
NANODET_PATH = MODELS_DIR / "object_detection_nanodet_2022nov.onnx"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic"}

COCO_CLASSES = (
    'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus',
    'train', 'truck', 'boat', 'traffic light', 'fire hydrant',
    'stop sign', 'parking meter', 'bench', 'bird', 'cat', 'dog',
    'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe',
    'backpack', 'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee',
    'skis', 'snowboard', 'sports ball', 'kite', 'baseball bat',
    'baseball glove', 'skateboard', 'surfboard', 'tennis racket',
    'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl',
    'banana', 'apple', 'sandwich', 'orange', 'broccoli', 'carrot',
    'hot dog', 'pizza', 'donut', 'cake', 'chair', 'couch',
    'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop',
    'mouse', 'remote', 'keyboard', 'cell phone', 'microwave',
    'oven', 'toaster', 'sink', 'refrigerator', 'book', 'clock',
    'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush'
)

class NanoDetDetector:
    def __init__(self, model_path, prob_threshold=0.32, iou_threshold=0.5):
        self.strides = (8, 16, 32)
        self.image_shape = (416, 416)
        self.reg_max = 7
        self.prob_threshold = prob_threshold
        self.iou_threshold = iou_threshold
        self.project = np.arange(self.reg_max + 1)
        self.mean = np.array([103.53, 116.28, 123.675], dtype=np.float32).reshape(1, 1, 3)
        self.std = np.array([57.375, 57.12, 58.395], dtype=np.float32).reshape(1, 1, 3)
        self.net = cv.dnn.readNet(str(model_path))

        self.anchors_mlvl = []
        for stride in self.strides:
            feat_h = int(self.image_shape[0] / stride)
            feat_w = int(self.image_shape[1] / stride)
            shift_x = np.arange(0, feat_w) * stride
            shift_y = np.arange(0, feat_h) * stride
            xv, yv = np.meshgrid(shift_x, shift_y)
            cx = xv.flatten() + 0.5 * (stride - 1)
            cy = yv.flatten() + 0.5 * (stride - 1)
            self.anchors_mlvl.append(np.column_stack((cx, cy)))

    def detect_objects(self, img):
        if img is None:
            return []
        h, w = img.shape[:2]
        resized = cv.resize(img, self.image_shape)
        input_data = (resized.astype(np.float32) - self.mean) / self.std
        blob = cv.dnn.blobFromImage(input_data)
        self.net.setInput(blob)
        outs = self.net.forward(self.net.getUnconnectedOutLayersNames())
        cls_scores = outs[:3]
        bbox_preds = outs[3:]

        bboxes_all = []
        scores_all = []
        class_ids_all = []

        for stride, cls_score, bbox_pred, anchors in zip(self.strides, cls_scores, bbox_preds, self.anchors_mlvl):
            cls_score = cls_score.squeeze(0)
            bbox_pred = bbox_pred.squeeze(0)

            x_exp = np.exp(bbox_pred.reshape(-1, self.reg_max + 1))
            bbox_pred = np.dot(x_exp / np.sum(x_exp, axis=1, keepdims=True), self.project).reshape(-1, 4) * stride

            max_scores = np.max(cls_score, axis=1)
            class_ids = np.argmax(cls_score, axis=1)
            mask = max_scores > self.prob_threshold

            if np.any(mask):
                pts = anchors[mask]
                dis = bbox_pred[mask]
                scs = max_scores[mask]
                cids = class_ids[mask]

                x1 = pts[:, 0] - dis[:, 0]
                y1 = pts[:, 1] - dis[:, 1]
                x2 = pts[:, 0] + dis[:, 2]
                y2 = pts[:, 1] + dis[:, 3]

                for bx1, by1, bx2, by2, s, cid in zip(x1, y1, x2, y2, scs, cids):
                    bboxes_all.append([int(bx1 * w / 416), int(by1 * h / 416), int((bx2 - bx1) * w / 416), int((by2 - by1) * h / 416)])
                    scores_all.append(float(s))
                    class_ids_all.append(int(cid))

        indices = cv.dnn.NMSBoxes(bboxes_all, scores_all, self.prob_threshold, self.iou_threshold)
        detected_labels = set()
        if len(indices) > 0:
            for idx in indices.flatten():
                label = COCO_CLASSES[class_ids_all[idx]]
                if label != 'person':
                    detected_labels.add(label)
        return sorted(list(detected_labels))

def main():
    print("=== Universal AI Vision & Face Scanner ===")

    # 1. Load Biometric Signatures
    if not SIGNATURES_FILE.exists():
        print(f"Error: {SIGNATURES_FILE} not found!")
        sys.exit(1)

    with open(SIGNATURES_FILE) as f:
        signatures = json.load(f)

    print(f"Loaded {len(signatures)} confirmed family face signatures:")
    for pid in signatures:
        print(f"  • {signatures[pid]['name']}")

    # 2. Initialize Models
    detector = cv.FaceDetectorYN.create(
        model=str(YUNET_PATH),
        config="",
        input_size=(320, 320),
        score_threshold=0.65,
        nms_threshold=0.3,
        top_k=5000
    )
    recognizer = cv.FaceRecognizerSF.create(model=str(SFACE_PATH), config="")
    object_detector = NanoDetDetector(NANODET_PATH, prob_threshold=0.30)

    # 3. Collect Images
    image_paths = []
    for root, _, files in os.walk(ASSETS_DIR):
        if any(t in root.lower() for t in ["thumbs", "video_thumbs", "photo_thumbs"]):
            continue
        for file in files:
            ext = os.path.splitext(file)[1].lower()
            if ext in IMAGE_EXTENSIONS:
                image_paths.append(os.path.join(root, file))

    print(f"\nScanning {len(image_paths)} photos across library...")

    photo_to_persons = {}
    photo_to_objects = {}
    person_counts = {pid: 0 for pid in signatures}

    # Similarity threshold: cosine sim >= 0.38 (OpenCV SFace standard is 0.363)
    SIM_THRESHOLD = 0.38

    for idx, img_path in enumerate(image_paths):
        fname = os.path.basename(img_path)
        img = cv.imread(img_path)
        if img is None:
            continue

        h, w = img.shape[:2]

        # Object Detection
        objs = object_detector.detect_objects(img)
        if objs:
            photo_to_objects[fname] = objs

        # Face Detection
        max_dim = 1280
        scale = 1.0
        if max(h, w) > max_dim:
            scale = max_dim / float(max(h, w))
            inter_w = int(w * scale)
            inter_h = int(h * scale)
            resized_img = cv.resize(img, (inter_w, inter_h), interpolation=cv.INTER_AREA)
        else:
            resized_img = img
            inter_w, inter_h = w, h

        detector.setInputSize((inter_w, inter_h))
        _, faces = detector.detect(resized_img)

        if faces is not None:
            matched_people_for_photo = set()
            for face in faces:
                score = float(face[-1])
                if score < 0.65:
                    continue

                orig_face = face.copy()
                if scale != 1.0:
                    orig_face[:14] = orig_face[:14] / scale

                aligned = recognizer.alignCrop(img, orig_face)
                feat = recognizer.feature(aligned)
                norm_feat = (feat / np.linalg.norm(feat)).flatten()

                # Compare with family signatures
                best_sim = -1.0
                best_person = None

                for pid, pdata in signatures.items():
                    target_emb = np.array(pdata["embedding"])
                    sim = float(np.dot(norm_feat, target_emb))
                    if sim > best_sim:
                        best_sim = sim
                        best_person = pdata["name"]

                if best_sim >= SIM_THRESHOLD and best_person:
                    matched_people_for_photo.add(best_person)

            if matched_people_for_photo:
                photo_to_persons[fname] = sorted(list(matched_people_for_photo))
                for p in matched_people_for_photo:
                    pid_lower = p.lower()
                    if pid_lower in person_counts:
                        person_counts[pid_lower] += 1

    print("\n--- Family Recognition Results ---")
    for pid, count in person_counts.items():
        name = signatures[pid]["name"]
        print(f"  • {name}: recognized in {count} photos")

    print(f"\nObjects detected in {len(photo_to_objects)} photos!")

    # 4. Update person-registry.json
    existing_registry = {}
    if REGISTRY_FILE.exists():
        with open(REGISTRY_FILE) as f:
            existing_registry = json.load(f)

    existing_registry["updatedAt"] = str(np.datetime64('now'))
    existing_registry["photoAssignments"] = photo_to_persons

    with open(REGISTRY_FILE, "w") as f:
        json.dump(existing_registry, f, indent=2)
    print(f"Updated {REGISTRY_FILE} with {len(photo_to_persons)} photo assignments!")

    # 5. Save ai-vision-tags.json
    vision_payload = {
        "version": "1.0",
        "objects": photo_to_objects,
        "persons": photo_to_persons
    }
    with open(TAGS_FILE, "w") as f:
        json.dump(vision_payload, f, indent=2)
    print(f"Saved vision tags to {TAGS_FILE}")

if __name__ == "__main__":
    main()
