#!/usr/bin/env python3
"""
Applies verified family face recognition and NanoDet object detection
across the media library, updates person-registry.json, and generates search index.
"""

import os
import sys
import json
import cv2 as cv
import numpy as np
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"
MODELS_DIR = ROOT_DIR / "models"
ASSETS_DIR = ROOT_DIR / "public" / "assets"

CLUSTERS_FILE = DATA_DIR / "face-clusters.json"
REGISTRY_FILE = DATA_DIR / "person-registry.json"
TAGS_FILE = DATA_DIR / "ai-vision-tags.json"
NANODET_MODEL = MODELS_DIR / "object_detection_nanodet_2022nov.onnx"

CONFIRMED_FAMILY = {
    "ruben": {
        "name": "Ruben",
        "aliases": ["ruben", "bibi", "baby", "bebe", "boy", "grandson"],
        "relation": "Grandson",
        "birthDate": "2024-03-01",
        "isPrimary": True,
        "clusterIds": [1, 13]
    },
    "thomas": {
        "name": "Thomas",
        "aliases": ["thomas", "dad", "daddy", "papa", "father"],
        "relation": "Father",
        "birthDate": None,
        "clusterIds": [0]
    },
    "melissa": {
        "name": "Melissa",
        "aliases": ["melissa", "mom", "mommy", "maman", "mother"],
        "relation": "Mother / Daughter",
        "birthDate": None,
        "clusterIds": [2]
    },
    "nicole": {
        "name": "Nicole",
        "aliases": ["nicole", "grandma", "mamie", "grandmother"],
        "relation": "Grandmother / Wife",
        "birthDate": None,
        "clusterIds": [4]
    },
    "alicia": {
        "name": "Alicia",
        "aliases": ["alicia", "cousin"],
        "relation": "Cousin",
        "birthDate": None,
        "clusterIds": [8]
    },
    "eva": {
        "name": "Eva",
        "aliases": ["eva", "cousin"],
        "relation": "Cousin",
        "birthDate": None,
        "clusterIds": [5]
    },
    "lino": {
        "name": "Lino",
        "aliases": ["lino", "grandpa", "papy", "grandfather"],
        "relation": "Grandfather (Thomas side)",
        "birthDate": None,
        "clusterIds": [20]
    },
    "elie": {
        "name": "Elie",
        "aliases": ["elie", "grandpa", "papy", "grand-pere", "dad"],
        "relation": "Grandfather",
        "birthDate": None,
        "clusterIds": [17, 39]
    }
}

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
                if label != 'person':  # Persons handled by face recognition
                    detected_labels.add(label)
        return sorted(list(detected_labels))

def main():
    print("=== Step 1: Loading Face Clusters & Building Centroids ===")
    if not CLUSTERS_FILE.exists():
        print("Clusters file not found! Run ai-vision-scanner.py first.")
        sys.exit(1)

    with open(CLUSTERS_FILE) as f:
        cluster_data = json.load(f)

    cluster_map = {c["clusterId"]: c for c in cluster_data["clusters"]}

    # Read all detected faces and their feature vectors
    # We will gather all photos and assign persons based on confirmed cluster memberships
    photo_to_persons = {}
    person_photo_counts = {p: set() for p in CONFIRMED_FAMILY}

    for person_id, info in CONFIRMED_FAMILY.items():
        for cid in info["clusterIds"]:
            if cid in cluster_map:
                c = cluster_map[cid]
                for p_path in c["allPhotos"]:
                    fname = os.path.basename(p_path)
                    if fname not in photo_to_persons:
                        photo_to_persons[fname] = set()
                    photo_to_persons[fname].add(info["name"])
                    person_photo_counts[person_id].add(fname)


    print("--- Family Photo Counts Identified ---")
    for pid, info in CONFIRMED_FAMILY.items():
        count = len(person_photo_counts[pid])
        print(f"  • {info['name']} ({info['relation']}): {count} photos")

    print("\n=== Step 2: Running NanoDet Object Detection ===")
    object_detector = NanoDetDetector(NANODET_MODEL, prob_threshold=0.30)
    photo_to_objects = {}

    image_paths = []
    for root, _, files in os.walk(ASSETS_DIR):
        if "thumbs" in root.lower() or "video_thumbs" in root.lower() or "photo_thumbs" in root.lower():
            continue
        for file in files:
            ext = os.path.splitext(file)[1].lower()
            if ext in {".jpg", ".jpeg", ".png", ".webp"}:
                image_paths.append(os.path.join(root, file))

    print(f"Scanning {len(image_paths)} photos for objects (cake, bicycle, bench, etc.)...")
    detected_obj_count = 0
    for img_path in image_paths:
        fname = os.path.basename(img_path)
        img = cv.imread(img_path)
        objs = object_detector.detect_objects(img)
        if objs:
            photo_to_objects[fname] = objs
            detected_obj_count += 1

    print(f"Objects detected in {detected_obj_count} photos!")

    print("\n=== Step 3: Updating person-registry.json ===")
    formatted_persons = []
    for pid, info in CONFIRMED_FAMILY.items():
        formatted_persons.append({
            "id": pid,
            "name": info["name"],
            "aliases": info["aliases"],
            "birthDate": info["birthDate"],
            "isPrimary": info.get("isPrimary", False),
            "relation": info["relation"]
        })

    # Prepare photo assignments
    final_assignments = {}
    for fname, persons in photo_to_persons.items():
        final_assignments[fname] = sorted(list(persons))

    registry_payload = {
        "version": "2.0",
        "updatedAt": str(np.datetime64('now')),
        "persons": formatted_persons,
        "photoAssignments": final_assignments
    }

    with open(REGISTRY_FILE, "w") as f:
        json.dump(registry_payload, f, indent=2)

    print(f"Updated {REGISTRY_FILE} with {len(final_assignments)} photo assignments!")

    print("\n=== Step 4: Saving Vision Tags ===")
    vision_payload = {
        "version": "1.0",
        "objects": photo_to_objects,
        "persons": final_assignments
    }
    with open(TAGS_FILE, "w") as f:
        json.dump(vision_payload, f, indent=2)

    print(f"Saved vision tags to {TAGS_FILE}")

if __name__ == "__main__":
    main()
