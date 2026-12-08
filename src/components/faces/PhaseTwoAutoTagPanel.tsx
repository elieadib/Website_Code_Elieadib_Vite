"use client";

import React, { useState } from "react";
import {
  Wand2,
  Check,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  EyeOff,
} from "lucide-react";
import type {
  AutoTagResultSummary,
  BorderlineMatchReview,
  FaceWorkspaceResponse,
  FaceWorkspaceStats,
} from "@/lib/face-types";

interface PhaseTwoAutoTagPanelProps {
  stats: FaceWorkspaceStats;
  borderlineReviews: BorderlineMatchReview[];
  onWorkspaceUpdated: (workspace: FaceWorkspaceResponse, message?: string) => void;
}

const SENSITIVITY_PRESETS = [
  {
    id: "strict",
    label: "Strict",
    threshold: 0.33,
    description: "Highest precision, fewest false matches",
  },
  {
    id: "balanced",
    label: "Balanced",
    threshold: 0.38,
    description: "Recommended for multi-year family archives",
  },
  {
    id: "broad",
    label: "Broad",
    threshold: 0.43,
    description: "Catches harder angles and growing kids",
  },
] as const;

export default function PhaseTwoAutoTagPanel({
  stats,
  borderlineReviews,
  onWorkspaceUpdated,
}: PhaseTwoAutoTagPanelProps) {
  const [selectedThreshold, setSelectedThreshold] = useState<number>(0.38);
  const [reEvaluateAutoTags, setReEvaluateAutoTags] = useState(false);
  const [running, setRunning] = useState(false);
  const [lastSummary, setLastSummary] = useState<AutoTagResultSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyFaceId, setBusyFaceId] = useState<string | null>(null);

  const handleRunAutoTag = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/faces/auto-tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          autoThreshold: selectedThreshold,
          reEvaluateAutoTags,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Auto-tagging failed.");
        return;
      }

      setLastSummary(data.summary);
      if (data.workspace) {
        const msg =
          data.summary.autoTaggedFaces > 0
            ? `Auto-tagged ${data.summary.autoTaggedFaces} faces across ${data.summary.autoTaggedPhotos} photos. Search by name is updated.`
            : "Auto-tagging completed — no new unassigned faces matched above the selected threshold.";
        onWorkspaceUpdated(data.workspace, msg);
      }
    } catch {
      setError("Network error while running auto-tagger.");
    } finally {
      setRunning(false);
    }
  };

  const handleReviewAction = async (
    item: BorderlineMatchReview,
    decision: "confirm" | "reject" | "ignore"
  ) => {
    setBusyFaceId(item.faceId);
    setError(null);
    try {
      const res = await fetch("/api/faces/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          decision === "confirm"
            ? {
                action: "assign_face",
                faceId: item.faceId,
                personId: item.suggestedPersonId,
              }
            : decision === "reject"
              ? {
                  action: "assign_face",
                  faceId: item.faceId,
                  rejectSuggestion: true,
                }
              : {
                  action: "assign_face",
                  faceId: item.faceId,
                  ignore: true,
                }
        ),
      });
      const data = await res.json();
      if (res.ok && data.workspace) {
        onWorkspaceUpdated(
          data.workspace,
          decision === "confirm"
            ? `Confirmed ${item.suggestedPersonName} in ${item.photoFilename} and added face sample.`
            : decision === "reject"
              ? `Dismissed suggestion for ${item.photoFilename}.`
              : `Ignored face in ${item.photoFilename}.`
        );
      } else {
        setError(data?.error || "Could not save review decision.");
      }
    } catch {
      setError("Network error saving review.");
    } finally {
      setBusyFaceId(null);
    }
  };

  return (
    <section aria-label="Phase 2 Automatic Tagging" className="space-y-6">
      <div className="rounded-2xl p-6 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Automatic Photo Tagging (Phase 2)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl">
              Matches all unassigned faces across scanned photos against the multi-reference face profiles you confirmed in Phase 1. Every match updates your search index immediately so searching by person name works right away.
            </p>
            <div className="pt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-white">
                {stats.enrolledPersonsCount} of {stats.totalRegisteredPersons}
              </span>{" "}
              people have trained face signatures ready ·{" "}
              <span className="font-semibold text-slate-900 dark:text-white">
                {stats.detectedFacesCount}
              </span>{" "}
              total scanned faces
            </div>
          </div>

          <button
            type="button"
            disabled={running}
            onClick={handleRunAutoTag}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {running ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            <span>{running ? "Matching Faces..." : "Run Auto-Tag on Photos"}</span>
          </button>
        </div>

        {/* Match Sensitivity Selector */}
        <div className="pt-4 border-t border-slate-100 dark:border-white/10 space-y-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Match Sensitivity
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SENSITIVITY_PRESETS.map((preset) => {
              const isSelected = selectedThreshold === preset.threshold;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedThreshold(preset.threshold)}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-amber-50/80 dark:bg-amber-500/10 border-amber-400 dark:border-amber-400/60"
                      : "bg-slate-50/60 dark:bg-white/[0.02] border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {preset.label}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      d ≤ {preset.threshold.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={reEvaluateAutoTags}
              onChange={(e) => setReEvaluateAutoTags(e.target.checked)}
              className="rounded border-slate-300 dark:border-white/20 text-amber-500 focus:ring-amber-500"
            />
            <span>Re-evaluate previous automatic tags (manual identifications are never overwritten)</span>
          </label>
        </div>

        {lastSummary && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              <strong>{lastSummary.autoTaggedFaces}</strong> faces auto-tagged across{" "}
              <strong>{lastSummary.autoTaggedPhotos}</strong> photos
            </span>
            <span aria-hidden="true">·</span>
            <span>{lastSummary.borderlineSuggestions} borderline suggestions</span>
            <span aria-hidden="true">·</span>
            <span>{lastSummary.remainingUnknownFaces} unmatched faces</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Borderline Review Queue */}
      <div className="space-y-3">
        <div>
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Borderline Matches to Confirm ({borderlineReviews.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Medium-confidence matches paused for your confirmation. Confirming teaches the recognizer new angles and ages.
          </p>
        </div>

        {borderlineReviews.length === 0 ? (
          <div className="py-10 px-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/50 dark:bg-white/[0.02]">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No borderline matches waiting for confirmation right now.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {borderlineReviews.map((item) => {
              const isBusy = busyFaceId === item.faceId;
              return (
                <article
                  key={item.faceId}
                  className="rounded-xl p-4 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 flex items-center gap-3.5"
                >
                  <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-white/10">
                    {item.cropUrl ? (
                      <img
                        src={item.cropUrl}
                        alt={`Suggested match ${item.suggestedPersonName}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-semibold text-slate-500">
                        ?
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {item.suggestedPersonName}?
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {item.confidence}% match · {item.albumTitle || item.photoFilename}
                    </div>
                    <div className="flex items-center gap-1.5 mt-2.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReviewAction(item, "confirm")}
                        aria-label={`Confirm ${item.suggestedPersonName} in ${item.photoFilename}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3 h-3" />
                        <span>Confirm</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReviewAction(item, "reject")}
                        aria-label={`Reject ${item.suggestedPersonName} in ${item.photoFilename}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3 h-3" />
                        <span>No</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReviewAction(item, "ignore")}
                        aria-label={`Ignore face in ${item.photoFilename}`}
                        title="Ignore stranger"
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
