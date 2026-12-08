#!/usr/bin/env python3
"""
AI Vision & Face Clustering Scanner
Detects faces using YuNet, extracts 128D embeddings using SFace,
clusters faces across all photos, and exports representative thumbnails.
"""

import os
import sys
import json
import glob
import cv2
import numpy as np
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "models"
ASSETS_DIR = ROOT_DIR / "public" / "assets"
DATA_DIR = ROOT_DIR / "public" / "data"
FACES_DIR = DATA_DIR / "faces"

YUNET_PATH = MODELS_DIR / "face_detection_yunet_2023mar.onnx"
SFACE_PATH = MODELS_DIR / "face_recognition_sface_2021dec.onnx"
REGISTRY_PATH = DATA_DIR / "person-registry.json"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".heic"}

def initialize_models():
    if not YUNET_PATH.exists() or not SFACE_PATH.exists():
        print(f"Error: Models not found in {MODELS_DIR}")
        sys.exit(1)

    detector = cv2.FaceDetectorYN.create(
        model=str(YUNET_PATH),
        config="",
        input_size=(320, 320),
        score_threshold=0.65,
        nms_threshold=0.3,
        top_k=5000
    )

    recognizer = cv2.FaceRecognizerSF.create(
        model=str(SFACE_PATH),
        config=""
    )

    return detector, recognizer

def scan_all_faces(detector, recognizer):
    FACES_DIR.mkdir(parents=True, exist_ok=True)
    
    # Gather all image files
    all_images = []
    for root, _, files in os.walk(ASSETS_DIR):
        if "thumbs" in root.lower() or "video_thumbs" in root.lower() or "photo_thumbs" in root.lower():
            continue
        for file in files:
            ext = os.path.splitext(file)[1].lower()
            if ext in IMAGE_EXTENSIONS:
                all_images.append(os.path.join(root, file))

    print(f"Total photos found to scan: {len(all_images)}")

    detected_faces = []
    face_idx = 0

    for img_path in sorted(all_images):
        rel_path = os.path.relpath(img_path, ROOT_DIR / "public")
        img = cv2.imread(img_path)
        if img is None:
            continue

        h, w = img.shape[:2]
        # Resize large images for fast detection while keeping aspect ratio
        max_dim = 1280
        scale = 1.0
        if max(h, w) > max_dim:
            scale = max_dim / float(max(h, w))
            inter_w = int(w * scale)
            inter_h = int(h * scale)
            resized_img = cv2.resize(img, (inter_w, inter_h), interpolation=cv2.INTER_AREA)
        else:
            resized_img = img
            inter_w, inter_h = w, h

        detector.setInputSize((inter_w, inter_h))
        _, faces = detector.detect(resized_img)

        if faces is None:
            continue

        for face in faces:
            score = float(face[-1])
            if score < 0.70:
                continue

            # Scale box back to original coordinates
            orig_face = face.copy()
            if scale != 1.0:
                orig_face[:14] = orig_face[:14] / scale

            # Extract alignment & feature vector
            aligned = recognizer.alignCrop(img, orig_face)
            feature = recognizer.feature(aligned)
            norm_feat = feature / np.linalg.norm(feature)

            # Crop thumbnail with margin
            box = orig_face[:4].astype(int)
            bx, by, bw, bh = box
            margin_x = int(bw * 0.25)
            margin_y = int(bh * 0.25)
            crop_x1 = max(0, bx - margin_x)
            crop_y1 = max(0, by - margin_y)
            crop_x2 = min(w, bx + bw + margin_x)
            crop_y2 = min(h, by + bh + margin_y)

            crop = img[crop_y1:crop_y2, crop_x1:crop_x2]
            crop_filename = f"face_{face_idx:04d}.jpg"
            crop_path = FACES_DIR / crop_filename
            if crop.size > 0:
                cv2.imwrite(str(crop_path), crop)

            detected_faces.append({
                "faceIdx": face_idx,
                "photoPath": rel_path,
                "filename": os.path.basename(img_path),
                "score": score,
                "box": box.tolist(),
                "cropPath": f"/data/faces/{crop_filename}",
                "feature": norm_feat.flatten().tolist()
            })
            face_idx += 1

    print(f"Total faces detected: {len(detected_faces)}")
    return detected_faces

def cluster_faces(detected_faces, similarity_threshold=0.62):
    if not detected_faces:
        return []

    features = np.array([f["feature"] for f in detected_faces])
    n = len(features)
    
    # Compute cosine similarity matrix
    sim_matrix = np.dot(features, features.T)

    assigned = [-1] * n
    clusters = []
    cluster_id = 0

    # Sort faces by detection score and face size to pick the best anchors first
    scores = [f["score"] for f in detected_faces]
    order = np.argsort(scores)[::-1]

    for i in order:
        if assigned[i] != -1:
            continue

        current_cluster = [i]
        assigned[i] = cluster_id

        for j in range(n):
            if assigned[j] == -1 and sim_matrix[i, j] >= similarity_threshold:
                assigned[j] = cluster_id
                current_cluster.append(j)

        clusters.append({
            "clusterId": cluster_id,
            "faceIndices": current_cluster,
            "count": len(current_cluster),
            "uniquePhotos": len(set(detected_faces[idx]["photoPath"] for idx in current_cluster))
        })
        cluster_id += 1

    # Sort clusters by photo count descending
    clusters.sort(key=lambda c: c["uniquePhotos"], reverse=True)

    # For each cluster, find representative face crop
    cluster_summaries = []
    for c in clusters:
        c_faces = [detected_faces[idx] for idx in c["faceIndices"]]
        # Representative face: highest score
        rep_face = max(c_faces, key=lambda f: f["score"])
        
        # Save cluster representative image
        rep_filename = f"cluster_{c['clusterId']}_rep.jpg"
        rep_path = FACES_DIR / rep_filename
        src_crop = ROOT_DIR / "public" / rep_face["cropPath"].lstrip("/")
        if src_crop.exists():
            import shutil
            shutil.copy(str(src_crop), str(rep_path))

        unique_photos = sorted(list(set(f["photoPath"] for f in c_faces)))

        cluster_summaries.append({
            "clusterId": c["clusterId"],
            "photoCount": len(unique_photos),
            "faceCount": len(c_faces),
            "repCrop": f"/data/faces/{rep_filename}",
            "sampleFaceCrop": rep_face["cropPath"],
            "samplePhoto": rep_face["photoPath"],
            "sampleFilename": rep_face["filename"],
            "allPhotos": unique_photos,
            "faceIndices": c["faceIndices"]
        })

    return cluster_summaries

def default_json(o):
    if isinstance(o, (np.integer, np.int64, np.int32)):
        return int(o)
    if isinstance(o, (np.floating, np.float32, np.float64)):
        return float(o)
    if isinstance(o, np.ndarray):
        return o.tolist()
    return str(o)

def main():
    print("=== Starting Local AI Face Scanner ===")
    detector, recognizer = initialize_models()
    faces = scan_all_faces(detector, recognizer)
    
    print("\n=== Clustering Detected Faces ===")
    clusters = cluster_faces(faces)
    
    output_path = DATA_DIR / "face-clusters.json"
    with open(output_path, "w") as f:
        json.dump({
            "generatedAt": str(np.datetime64('now')),
            "totalDetectedFaces": len(faces),
            "clusterCount": len(clusters),
            "clusters": clusters
        }, f, indent=2, default=default_json)

    print(f"\nGenerated {len(clusters)} face clusters saved to {output_path}")
    print("\n--- Top Face Clusters Found ---")
    for idx, c in enumerate(clusters[:10]):
        print(f"Cluster {c['clusterId']}: {c['photoCount']} photos, sample: {c['sampleFilename']}, rep: {c['repCrop']}")

if __name__ == "__main__":
    main()

