"use client";

import React, { useState, useRef, useMemo } from "react";
import {
  ScanFace,
  Square,
  RotateCcw,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Image as ImageIcon,
} from "lucide-react";
import type { MediaItem, PortfolioData } from "@/lib/types";
import type { FaceWorkspaceResponse } from "@/lib/face-types";
import {
  detectFacesInPhotoUrl,
  ensureFaceModelsLoaded,
} from "@/lib/browser-face-detector";

interface PhotoFaceScannerProps {
  portfolioData: PortfolioData | null;
  scannedPhotoKeys: string[];
  onWorkspaceUpdated: (workspace: FaceWorkspaceResponse, message?: string) => void;
}

export default function PhotoFaceScanner({
  portfolioData,
  scannedPhotoKeys,
  onWorkspaceUpdated,
}: PhotoFaceScannerProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [skipScanned, setSkipScanned] = useState(true);
  const [stageMessage, setStageMessage] = useState<string>("");
  const [processedCount, setProcessedCount] = useState(0);
  const [totalToScan, setTotalToScan] = useState(0);
  const [facesFoundThisRun, setFacesFoundThisRun] = useState(0);
  const [autoMatchedThisRun, setAutoMatchedThisRun] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const stopRequestedRef = useRef(false);

  // Gather ONLY photos across all categories (videos intentionally excluded in v1)
  const allLibraryPhotos = useMemo<MediaItem[]>(() => {
    if (!portfolioData) return [];
    const seen = new Set<string>();
    const photos: MediaItem[] = [];
    for (const cat of portfolioData.categories || []) {
      for (const ev of cat.events || []) {
        for (const item of ev.items || []) {
          if (item.type !== "photo") continue;
          const key = item.filename || item.id;
          if (seen.has(key)) continue;
          seen.add(key);
          photos.push(item);
        }
      }
    }
    return photos;
  }, [portfolioData]);

  const scannedSet = useMemo(() => new Set(scannedPhotoKeys), [scannedPhotoKeys]);

  const unscannedCount = useMemo(
    () =>
      allLibraryPhotos.filter(
        (p) => !scannedSet.has(p.filename) && !scannedSet.has(p.id)
      ).length,
    [allLibraryPhotos, scannedSet]
  );

  const startScan = async () => {
    const queue = skipScanned
      ? allLibraryPhotos.filter(
          (p) => !scannedSet.has(p.filename) && !scannedSet.has(p.id)
        )
      : allLibraryPhotos;

    if (queue.length === 0) {
      setDoneMessage(
        allLibraryPhotos.length === 0
          ? "No mounted photo files found in your library yet. Mount your photos folder (ASSETS_PATH) or add reference portraits in the People Directory."
          : "All photos in your library have already been scanned. Uncheck 'Skip already scanned' to run a fresh scan."
      );
      return;
    }

    stopRequestedRef.current = false;
    setIsScanning(true);
    setErrorMessage(null);
    setDoneMessage(null);
    setProcessedCount(0);
    setTotalToScan(queue.length);
    setFacesFoundThisRun(0);
    setAutoMatchedThisRun(0);

    try {
      await ensureFaceModelsLoaded((msg) => setStageMessage(msg));

      const BATCH_SIZE = 4;
      let batch: any[] = [];
      let totalFaces = 0;
      let totalAutoMatched = 0;
      let processed = 0;
      let latestWorkspace: FaceWorkspaceResponse | null = null;

      const flushBatch = async () => {
        if (batch.length === 0) return;
        const payload = batch;
        batch = [];

        const res = await fetch("/api/faces/detections", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ items: payload }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData?.error || `Failed saving batch (${res.status})`);
        }

        const data = await res.json();
        totalAutoMatched += data.autoMatchedCount || 0;
        setAutoMatchedThisRun(totalAutoMatched);
        if (data.workspace) {
          latestWorkspace = data.workspace;
          onWorkspaceUpdated(data.workspace);
        }
      };

      for (const photo of queue) {
        if (stopRequestedRef.current) break;

        setStageMessage(`Scanning ${photo.filename} (${photo.eventTitle || photo.categoryName})...`);
        const scanUrl =
          photo.src && photo.src.startsWith("/assets/")
            ? `${photo.src}${photo.src.includes("?") ? "&" : "?"}w=1280`
            : photo.thumbSrc || photo.src;

        try {
          const faces = await detectFacesInPhotoUrl(scanUrl, {
            rotation: photo.rotation || 0,
            minConfidence: 0.70,
            minFacePx: 38,
          });
          totalFaces += faces.length;
          setFacesFoundThisRun(totalFaces);

          batch.push({
            photoId: photo.id,
            photoFilename: photo.filename,
            photoSrc: photo.src,
            photoThumbSrc: photo.thumbSrc,
            albumTitle: photo.eventTitle || "",
            categorySlug: photo.categorySlug || "",
            faces,
          });
        } catch (photoErr) {
          // Skip unreadable individual photo without aborting the entire scan
          console.warn(`[PhotoFaceScanner] Skipped ${photo.filename}:`, photoErr);
          batch.push({
            photoId: photo.id,
            photoFilename: photo.filename,
            photoSrc: photo.src,
            photoThumbSrc: photo.thumbSrc,
            albumTitle: photo.eventTitle || "",
            categorySlug: photo.categorySlug || "",
            faces: [],
          });
        }

        processed++;
        setProcessedCount(processed);

        if (batch.length >= BATCH_SIZE) {
          await flushBatch();
        }
      }

      await flushBatch();

      const summaryText = stopRequestedRef.current
        ? `Scan paused after ${processed} of ${queue.length} photos (${totalFaces} faces detected${totalAutoMatched > 0 ? `, ${totalAutoMatched} auto-matched` : ""}).`
        : `Finished scanning ${processed} photos — detected ${totalFaces} faces${totalAutoMatched > 0 ? ` and auto-matched ${totalAutoMatched}` : ""}.`;

      setDoneMessage(summaryText);
      if (latestWorkspace) {
        onWorkspaceUpdated(latestWorkspace, summaryText);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Face scan encountered an error.");
    } finally {
      setIsScanning(false);
      setStageMessage("");
    }
  };

  const handleStop = () => {
    stopRequestedRef.current = true;
    setStageMessage("Stopping after current photo...");
  };

  const handleResetScanHistory = async () => {
    setResetting(true);
    setErrorMessage(null);
    setDoneMessage(null);
    try {
      const res = await fetch("/api/faces/detections", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (res.ok && data.workspace) {
        onWorkspaceUpdated(
          data.workspace,
          "Cleared photo scan history. Your saved people and reference face profiles were kept."
        );
      } else {
        setErrorMessage(data?.error || "Failed to reset scan history.");
      }
    } catch {
      setErrorMessage("Network error while resetting scan history.");
    } finally {
      setResetting(false);
    }
  };

  const progressPercent =
    totalToScan > 0 ? Math.min(100, Math.round((processedCount / totalToScan) * 100)) : 0;

  return (
    <div className="rounded-2xl p-5 sm:p-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
            <ScanFace className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Local Photo Face Scanner</span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
            Detects faces across your photo albums directly in your browser using self-hosted models (photos only; videos are skipped). Photos never leave your server.
          </p>
          <div className="pt-1 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
              <span>{allLibraryPhotos.length} mounted library photos</span>
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
            <span>{unscannedCount} waiting to scan</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none mr-1">
            <input
              type="checkbox"
              checked={skipScanned}
              disabled={isScanning}
              onChange={(e) => setSkipScanned(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/20 text-amber-500 focus:ring-amber-500"
            />
            <span>Skip already scanned</span>
          </label>

          {!isScanning ? (
            <>
              <button
                type="button"
                onClick={startScan}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ScanFace className="w-4 h-4" />
                <span>
                  {unscannedCount > 0 && skipScanned
                    ? `Scan ${unscannedCount} New Photos`
                    : "Scan Photos for Faces"}
                </span>
              </button>

              {scannedPhotoKeys.length > 0 && (
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleResetScanHistory}
                  title="Clear scanned photo cache while keeping your enrolled people"
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
                  <span>Reset Scan Cache</span>
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Pause Scan</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Scan Progress Bar */}
      {isScanning && (
        <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-700 dark:text-slate-200 flex items-center gap-2 truncate">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500 shrink-0" />
              <span className="truncate">{stageMessage || "Scanning photos..."}</span>
            </span>
            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 ml-3">
              {processedCount}/{totalToScan} ({progressPercent}%)
            </span>
          </div>

          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-transform duration-200 origin-left"
              style={{ transform: `scaleX(${Math.max(0.02, progressPercent / 100)})` }}
            />
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {facesFoundThisRun} faces detected this run
            {autoMatchedThisRun > 0 ? ` · ${autoMatchedThisRun} auto-matched to known people` : ""}
          </div>
        </div>
      )}

      {doneMessage && !isScanning && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{doneMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
