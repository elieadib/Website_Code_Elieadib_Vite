"use client";

import type { NormalizedFaceBox } from "./face-types";

export interface BrowserDetectedFace {
  box: NormalizedFaceBox;
  score: number;
  descriptor: number[];
  cropDataUrl: string;
}

type FaceApiModule = typeof import("@vladmandic/face-api");

let faceApiPromise: Promise<FaceApiModule> | null = null;
let modelsLoaded = false;
let modelsLoadingPromise: Promise<void> | null = null;

/**
 * Dynamically imports the browser ESM bundle of @vladmandic/face-api
 * so SSR and Node.js server bundles never touch TensorFlow/WebGL code.
 */
async function loadFaceApiModule(): Promise<FaceApiModule> {
  if (typeof window === "undefined") {
    throw new Error("Face detection can only run in the browser.");
  }
  if (!faceApiPromise) {
    faceApiPromise = import("@vladmandic/face-api/dist/face-api.esm.js") as unknown as Promise<FaceApiModule>;
  }
  return faceApiPromise;
}

/**
 * Loads SSD MobileNetV1, 68-point Tiny Face Landmarks, and ResNet-34 Face Recognition
 * weights from our self-hosted /api/faces/models endpoint (zero external CDN calls).
 */
export async function ensureFaceModelsLoaded(
  onProgress?: (stage: string) => void
): Promise<FaceApiModule> {
  const faceapi = await loadFaceApiModule();
  if (modelsLoaded) return faceapi;

  if (!modelsLoadingPromise) {
    modelsLoadingPromise = (async () => {
      const modelBaseUrl = "/api/faces/models";

      onProgress?.("Loading face detector model...");
      await faceapi.nets.ssdMobilenetv1.loadFromUri(modelBaseUrl);

      onProgress?.("Loading 68-point facial landmark aligner...");
      await faceapi.nets.faceLandmark68Net.loadFromUri(modelBaseUrl);

      onProgress?.("Loading 128-D face recognition model...");
      await faceapi.nets.faceRecognitionNet.loadFromUri(modelBaseUrl);

      modelsLoaded = true;
    })().catch((err) => {
      modelsLoadingPromise = null;
      throw err;
    });
  }

  await modelsLoadingPromise;
  return faceapi;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load photo: ${src}`));
    img.src = src;
  });
}

function drawOrientedCanvas(
  img: HTMLImageElement,
  rotation = 0,
  maxDim = 1024
): HTMLCanvasElement {
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  const normRot = ((rotation % 360) + 360) % 360;
  const rotated = normRot === 90 || normRot === 270;

  const targetW = rotated ? rawH : rawW;
  const targetH = rotated ? rawW : rawH;
  const scale = Math.min(1, maxDim / Math.max(targetW, targetH, 1));

  const outW = Math.max(1, Math.round(targetW * scale));
  const outH = Math.max(1, Math.round(targetH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  if (normRot !== 0) {
    ctx.rotate((normRot * Math.PI) / 180);
  }
  const drawW = Math.round(rawW * scale);
  const drawH = Math.round(rawH * scale);
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return canvas;
}

function cropFaceThumbnail(
  sourceCanvas: HTMLCanvasElement,
  box: { x: number; y: number; width: number; height: number }
): string {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;

  // Add 35% portrait padding around face box and make it square for crisp avatars
  const size = Math.max(box.width, box.height) * 1.55;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2 - box.height * 0.06;

  const sx = Math.max(0, Math.round(cx - size / 2));
  const sy = Math.max(0, Math.round(cy - size / 2));
  const sw = Math.max(1, Math.min(w - sx, Math.round(size)));
  const sh = Math.max(1, Math.min(h - sy, Math.round(size)));

  const outSize = 160;
  const cropCanvas = document.createElement("canvas");
  cropCanvas.width = outSize;
  cropCanvas.height = outSize;
  const ctx = cropCanvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, outSize, outSize);
  ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, outSize, outSize);
  return cropCanvas.toDataURL("image/jpeg", 0.82);
}

/**
 * Runs face detection + alignment + 128-D embedding extraction on a photo URL
 * (or object URL from a locally selected reference portrait).
 */
export async function detectFacesInPhotoUrl(
  imageUrl: string,
  options: { rotation?: number; minConfidence?: number; minFacePx?: number } = {}
): Promise<BrowserDetectedFace[]> {
  const faceapi = await ensureFaceModelsLoaded();
  const img = await loadImageElement(imageUrl);
  const canvas = drawOrientedCanvas(img, options.rotation || 0, 1280);

  const detectorOptions = new faceapi.SsdMobilenetv1Options({
    minConfidence: options.minConfidence ?? 0.70,
    maxResults: 20,
  });

  const detections = await faceapi
    .detectAllFaces(canvas, detectorOptions)
    .withFaceLandmarks(false)
    .withFaceDescriptors();

  const cw = Math.max(1, canvas.width);
  const ch = Math.max(1, canvas.height);
  const minFacePx = options.minFacePx ?? 38;

  const results: BrowserDetectedFace[] = [];

  for (const det of detections) {
    const { x, y, width, height } = det.detection.box;
    // Skip tiny/blurry background faces whose descriptors drift toward an average face
    if (width < minFacePx || height < minFacePx) continue;

    const rawDesc = Array.from(det.descriptor);
    let normSq = 0;
    for (let i = 0; i < rawDesc.length; i++) normSq += rawDesc[i] * rawDesc[i];
    const norm = Math.sqrt(normSq) || 1;
    const normalizedDescriptor = rawDesc.map((v) => Number((v / norm).toFixed(6)));

    const cropDataUrl = cropFaceThumbnail(canvas, { x, y, width, height });

    results.push({
      box: {
        x: Number(Math.max(0, x / cw).toFixed(4)),
        y: Number(Math.max(0, y / ch).toFixed(4)),
        width: Number(Math.min(1, width / cw).toFixed(4)),
        height: Number(Math.min(1, height / ch).toFixed(4)),
      },
      score: Number(det.detection.score.toFixed(4)),
      descriptor: normalizedDescriptor,
      cropDataUrl,
    });
  }

  return results;
}
