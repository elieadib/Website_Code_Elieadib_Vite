"use client";

import React, { useState, useMemo } from "react";
import {
  Check,
  EyeOff,
  Loader2,
  UserPlus,
  Users,
  Sparkles,
  Image as ImageIcon,
  X,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type {
  FaceClusterSummary,
  FaceWorkspaceResponse,
  PersonSummary,
} from "@/lib/face-types";

export const CLUSTER_STRICTNESS_PRESETS = [
  { label: "Very Strict", value: 0.33, hint: "Purest groups, smaller batches" },
  { label: "Strict", value: 0.38, hint: "Recommended default" },
  { label: "Balanced", value: 0.43, hint: "Groups wider angles together" },
] as const;

interface PhaseOneClusterReviewProps {
  clusters: FaceClusterSummary[];
  persons: PersonSummary[];
  clusterThreshold: number;
  isReclustering?: boolean;
  onClusterThresholdChange: (threshold: number) => void;
  onWorkspaceUpdated: (workspace: FaceWorkspaceResponse, message: string) => void;
}

function ClusterCard({
  cluster,
  index,
  persons,
  clusterThreshold,
  onWorkspaceUpdated,
}: {
  cluster: FaceClusterSummary;
  index: number;
  persons: PersonSummary[];
  clusterThreshold: number;
  onWorkspaceUpdated: (workspace: FaceWorkspaceResponse, message: string) => void;
}) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [selectedPersonId, setSelectedPersonId] = useState<string>(
    cluster.suggestedPersonId || persons[0]?.id || ""
  );
  const [newPersonName, setNewPersonName] = useState("");
  const [newPersonRelation, setNewPersonRelation] = useState("");
  const [excludedFaceIds, setExcludedFaceIds] = useState<Set<string>>(() => new Set());
  const [showAllFaces, setShowAllFaces] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const labelTitle =
    cluster.source === "legacy-import"
      ? `Archive Group #${cluster.clusterId.replace("legacy-", "")}`
      : `Face Group #${index + 1}`;

  const memberFaces = useMemo(
    () =>
      cluster.faces && cluster.faces.length > 0
        ? cluster.faces
        : cluster.sampleCropUrls.map((url, idx) => ({
            faceId: cluster.faceIds[idx] || `${cluster.clusterId}-${idx}`,
            cropUrl: url,
            photoFilename: cluster.photoFilenames[idx] || "",
            score: 1,
          })),
    [cluster]
  );

  const includedFaceIds = useMemo(() => {
    if (cluster.source === "legacy-import") return [];
    return cluster.faceIds.filter((id) => !excludedFaceIds.has(id));
  }, [cluster, excludedFaceIds]);

  const includedPhotoCount = useMemo(() => {
    if (cluster.source === "legacy-import") return cluster.photoCount;
    const photos = new Set<string>();
    for (const f of memberFaces) {
      if (!excludedFaceIds.has(f.faceId) && f.photoFilename) {
        photos.add(f.photoFilename);
      }
    }
    return photos.size || includedFaceIds.length;
  }, [cluster, memberFaces, excludedFaceIds, includedFaceIds.length]);

  const toggleExcludeFace = (faceId: string) => {
    setExcludedFaceIds((prev) => {
      const next = new Set(prev);
      if (next.has(faceId)) next.delete(faceId);
      else next.add(faceId);
      return next;
    });
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (cluster.source === "live-scan" && includedFaceIds.length === 0) {
      setError("Keep at least one face selected, or click Ignore for this group.");
      return;
    }
    if (mode === "existing" && !selectedPersonId) {
      setError("Choose a person from the list or switch to New Person.");
      return;
    }
    if (mode === "new" && !newPersonName.trim()) {
      setError("Enter a name for this person.");
      return;
    }

    const includedPhotoFilenames =
      cluster.source === "legacy-import"
        ? cluster.photoFilenames
        : Array.from(
            new Set(
              memberFaces
                .filter((f) => !excludedFaceIds.has(f.faceId) && f.photoFilename)
                .map((f) => f.photoFilename)
            )
          );

    setBusy(true);
    try {
      const res = await fetch("/api/faces/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "assign_cluster",
          faceIds: includedFaceIds,
          legacyClusterId: cluster.source === "legacy-import" ? cluster.clusterId : undefined,
          photoFilenames: includedPhotoFilenames,
          personId: mode === "existing" ? selectedPersonId : undefined,
          newPersonName: mode === "new" ? newPersonName.trim() : undefined,
          newPersonRelation: mode === "new" ? newPersonRelation.trim() : undefined,
          clusterThreshold,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Could not assign face group.");
        return;
      }

      const assignedName = data.assignedPerson?.name || newPersonName.trim();
      const skippedNote =
        excludedFaceIds.size > 0
          ? ` (${excludedFaceIds.size} excluded ${excludedFaceIds.size === 1 ? "face stays" : "faces stay"} unassigned)`
          : "";

      onWorkspaceUpdated(
        data.workspace,
        `Identified ${labelTitle} as ${assignedName} (${includedPhotoCount} ${includedPhotoCount === 1 ? "photo" : "photos"} tagged & searchable)${skippedNote}.`
      );
    } catch {
      setError("Network error while saving identification.");
    } finally {
      setBusy(false);
    }
  };

  const handleIgnore = async () => {
    setBusy(true);
    setError(null);
    try {
      const targetFaceIds =
        cluster.source === "live-scan" && includedFaceIds.length > 0
          ? includedFaceIds
          : cluster.faceIds;

      const res = await fetch("/api/faces/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "ignore_cluster",
          faceIds: targetFaceIds,
          legacyClusterId: cluster.source === "legacy-import" ? cluster.clusterId : undefined,
          clusterThreshold,
        }),
      });
      const data = await res.json();
      if (res.ok && data.workspace) {
        onWorkspaceUpdated(data.workspace, `Ignored ${labelTitle}.`);
      } else {
        setError(data?.error || "Failed to ignore face group.");
      }
    } catch {
      setError("Network error while ignoring group.");
    } finally {
      setBusy(false);
    }
  };

  const visibleFaces = showAllFaces ? memberFaces : memberFaces.slice(0, 6);

  return (
    <article className="rounded-2xl p-5 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 flex flex-col justify-between gap-4">
      <div className="space-y-3.5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {labelTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {cluster.source === "live-scan" ? includedFaceIds.length : cluster.faceCount}{" "}
              {(cluster.source === "live-scan" ? includedFaceIds.length : cluster.faceCount) === 1
                ? "face"
                : "faces"}{" "}
              · {includedPhotoCount} {includedPhotoCount === 1 ? "photo" : "photos"}
              {cluster.albums.length > 0 ? ` · ${cluster.albums.slice(0, 2).join(", ")}` : ""}
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleIgnore}
            aria-label={`Ignore ${labelTitle}`}
            title="Ignore strangers or background faces"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <EyeOff className="w-3.5 h-3.5" />
            <span>Ignore</span>
          </button>
        </div>

        {/* Face Crops Strip (Live Scan) or Sample Photo Previews (Legacy Import) */}
        {memberFaces.length > 0 ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              {visibleFaces.map((mf, idx) => {
                const isExcluded = excludedFaceIds.has(mf.faceId);
                return (
                  <div
                    key={`${cluster.clusterId}-${mf.faceId}-${idx}`}
                    className={`group relative aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border transition-all ${
                      isExcluded
                        ? "border-rose-400/70 opacity-40 grayscale"
                        : "border-slate-200/70 dark:border-white/10"
                    }`}
                  >
                    {mf.cropUrl ? (
                      <img
                        src={mf.cropUrl}
                        alt={`${labelTitle} face ${idx + 1} from ${mf.photoFilename}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                        ?
                      </div>
                    )}

                    {/* Per-face exclude/restore toggle so stray faces can be removed before assigning */}
                    {cluster.source === "live-scan" && (
                      <button
                        type="button"
                        onClick={() => toggleExcludeFace(mf.faceId)}
                        title={
                          isExcluded
                            ? "Include this face again"
                            : "Not this person? Exclude from this group"
                        }
                        aria-label={
                          isExcluded
                            ? `Restore face from ${mf.photoFilename}`
                            : `Exclude face from ${mf.photoFilename}`
                        }
                        className={`absolute top-1 right-1 w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                          isExcluded
                            ? "bg-slate-900/90 text-white opacity-100"
                            : "bg-black/65 hover:bg-rose-600 text-white opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                        }`}
                      >
                        {isExcluded ? (
                          <RotateCcw className="w-3 h-3" />
                        ) : (
                          <X className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {memberFaces.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllFaces((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
              >
                {showAllFaces ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>Show fewer faces</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Inspect all {memberFaces.length} faces in this group</span>
                  </>
                )}
              </button>
            )}

            {excludedFaceIds.size > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                {excludedFaceIds.size} stray {excludedFaceIds.size === 1 ? "face" : "faces"} excluded — will stay unassigned so you can label them separately.
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-xl p-3.5 bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/10 space-y-2">
            <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-slate-400" />
              <span>Appears in sample photos</span>
            </div>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {cluster.samplePhotos.slice(0, 3).map((sp) => (
                <li key={sp.filename} className="truncate font-mono text-[11px]">
                  {sp.filename}
                  {sp.albumTitle ? (
                    <span className="font-sans text-slate-400 dark:text-slate-500">
                      {" "}
                      — {sp.albumTitle}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Helpful AI Suggestion Hint when centroid is close to an enrolled person */}
        {cluster.suggestedPersonName && cluster.suggestedConfidence && (
          <div className="text-xs text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>
              Looks like <strong>{cluster.suggestedPersonName}</strong> ({cluster.suggestedConfidence}% similarity)
            </span>
          </div>
        )}
      </div>

      {/* Phase 1 Assignment Form */}
      <form
        onSubmit={handleAssign}
        className="pt-3.5 border-t border-slate-100 dark:border-white/10 space-y-3"
      >
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-white/5 w-fit">
          <button
            type="button"
            onClick={() => setMode("existing")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === "existing"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            Existing Person
          </button>
          <button
            type="button"
            onClick={() => setMode("new")}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              mode === "new"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            New Person
          </button>
        </div>

        {mode === "existing" ? (
          <div className="flex items-center gap-2">
            <label htmlFor={`select-person-${cluster.clusterId}`} className="sr-only">
              Select person for {labelTitle}
            </label>
            <select
              id={`select-person-${cluster.clusterId}`}
              value={selectedPersonId}
              onChange={(e) => setSelectedPersonId(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
            >
              <option value="">Choose person...</option>
              {persons.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.relation ? ` (${p.relation})` : ""}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={busy || !selectedPersonId}
              aria-label={`Assign ${labelTitle}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Assign</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={newPersonName}
                onChange={(e) => setNewPersonName(e.target.value)}
                placeholder="Person name..."
                aria-label={`New person name for ${labelTitle}`}
                className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
              <input
                type="text"
                value={newPersonRelation}
                onChange={(e) => setNewPersonRelation(e.target.value)}
                placeholder="Relation (optional)"
                aria-label={`Relation for ${labelTitle}`}
                className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !newPersonName.trim()}
              aria-label={`Create person and assign ${labelTitle}`}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              <span>Create &amp; Assign</span>
            </button>
          </div>
        )}

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
      </form>
    </article>
  );
}

export default function PhaseOneClusterReview({
  clusters,
  persons,
  clusterThreshold,
  isReclustering = false,
  onClusterThresholdChange,
  onWorkspaceUpdated,
}: PhaseOneClusterReviewProps) {
  if (clusters.length === 0) {
    return (
      <div className="py-16 px-6 text-center rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/60 dark:bg-white/[0.02]">
        <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
          No Unidentified Face Groups Pending
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
          All detected face groups have been identified or ignored. Scan newly added photos above whenever you add albums, or run Phase 2 Auto-Tagging.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Phase 1 Unidentified Face Groups" className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Unidentified Face Groups ({clusters.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Click × on any stray face to keep it out of a group before assigning. You can assign multiple groups to the same person.
          </p>
        </div>

        {/* Instant Re-Clustering Strictness Control (no re-scan required) */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Grouping strictness:
          </span>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-white/5 border border-slate-200/80 dark:border-white/10">
            {CLUSTER_STRICTNESS_PRESETS.map((preset) => {
              const active = Math.abs(clusterThreshold - preset.value) < 0.005;
              return (
                <button
                  key={preset.label}
                  type="button"
                  disabled={isReclustering}
                  title={preset.hint}
                  onClick={() => onClusterThresholdChange(preset.value)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    active
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          {isReclustering && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500 shrink-0" />}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {clusters.map((cluster, idx) => (
          <ClusterCard
            key={`${cluster.clusterId}-${clusterThreshold}`}
            cluster={cluster}
            index={idx}
            persons={persons}
            clusterThreshold={clusterThreshold}
            onWorkspaceUpdated={onWorkspaceUpdated}
          />
        ))}
      </div>
    </section>
  );
}
