"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Upload, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import type { PersonSummary } from "@/lib/face-types";
import { detectFacesInPhotoUrl } from "@/lib/browser-face-detector";
import PersonAvatar from "./PersonAvatar";

interface PersonFormModalProps {
  isOpen: boolean;
  person: PersonSummary | null; // null = create mode
  onClose: () => void;
  onSaved: (workspace: any, message: string) => void;
}

export default function PersonFormModal({
  isOpen,
  person,
  onClose,
  onSaved,
}: PersonFormModalProps) {
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [aliases, setAliases] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [extractedDescriptors, setExtractedDescriptors] = useState<number[][]>([]);
  const [previewAvatarUrl, setPreviewAvatarUrl] = useState<string | null>(null);
  const [sampleStatus, setSampleStatus] = useState<string | null>(null);
  const [scanningSample, setScanningSample] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(person?.name || "");
    setRelation(person?.relation || "");
    setAliases(
      person?.aliases
        ? person.aliases.filter((a) => a.toLowerCase() !== person.name.toLowerCase()).join(", ")
        : ""
    );
    setBirthDate(person?.birthDate || "");
    setExtractedDescriptors([]);
    setPreviewAvatarUrl(person?.avatarUrl || null);
    setSampleStatus(null);
    setError(null);
  }, [isOpen, person]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleReferencePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setError(null);
    setScanningSample(true);
    setSampleStatus("Loading face recognition model and reading sample photo...");

    const nextDescriptors: number[][] = [];
    let bestCrop: string | null = null;
    let totalFound = 0;

    try {
      for (const file of files.slice(0, 5)) {
        const objectUrl = URL.createObjectURL(file);
        try {
          const faces = await detectFacesInPhotoUrl(objectUrl, { minConfidence: 0.5 });
          if (faces.length > 0) {
            // Take the largest/most confident face in the reference portrait
            const sorted = [...faces].sort(
              (a, b) => b.box.width * b.box.height - a.box.width * a.box.height
            );
            nextDescriptors.push(sorted[0].descriptor);
            if (!bestCrop && sorted[0].cropDataUrl) {
              bestCrop = sorted[0].cropDataUrl;
            }
            totalFound++;
          }
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }

      if (totalFound === 0) {
        setSampleStatus(null);
        setError("No clear face was detected in the selected photo. Try a front-facing portrait.");
      } else {
        setExtractedDescriptors((prev) => [...prev, ...nextDescriptors]);
        if (bestCrop) setPreviewAvatarUrl(bestCrop);
        setSampleStatus(
          `Extracted ${totalFound} reference face ${totalFound === 1 ? "signature" : "signatures"} (stays private on your server).`
        );
      }
    } catch (err: any) {
      setSampleStatus(null);
      setError(err?.message || "Could not analyze reference photo.");
    } finally {
      setScanningSample(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Please enter the person's name.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const isEdit = Boolean(person);
      const res = await fetch("/api/faces/persons", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(
          isEdit
            ? {
                id: person!.id,
                name: cleanName,
                relation: relation.trim(),
                aliases,
                birthDate: birthDate.trim() || null,
                addDescriptors: extractedDescriptors,
                avatarDataUrl:
                  previewAvatarUrl && previewAvatarUrl.startsWith("data:image/")
                    ? previewAvatarUrl
                    : undefined,
              }
            : {
                name: cleanName,
                relation: relation.trim(),
                aliases,
                birthDate: birthDate.trim() || null,
                descriptors: extractedDescriptors,
                avatarDataUrl:
                  previewAvatarUrl && previewAvatarUrl.startsWith("data:image/")
                    ? previewAvatarUrl
                    : undefined,
              }
        ),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to save person.");
        return;
      }

      onSaved(
        data.workspace,
        isEdit
          ? `Updated ${cleanName}${extractedDescriptors.length > 0 ? ` (+${extractedDescriptors.length} face reference)` : ""}.`
          : `Added ${cleanName} to your People directory.`
      );
      onClose();
    } catch {
      setError("Network error while saving person.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="person-form-modal-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-4">
          <h2
            id="person-form-modal-title"
            className="font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            {person ? `Edit ${person.name}` : "Add Person"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close person dialog"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Reference Face Portrait Uploader */}
          <div className="flex items-start gap-4 pb-5 border-b border-slate-100 dark:border-white/10">
            <PersonAvatar
              name={name || person?.name || "New Person"}
              src={previewAvatarUrl}
              sizeClass="w-20 h-20"
            />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Reference Face Sample
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Optional: choose 1–5 clear portrait photos to enroll this person&apos;s face immediately for Phase 2 auto-tagging.
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleReferencePhotoSelect}
                  className="hidden"
                  id="person-reference-photo-input"
                />
                <button
                  type="button"
                  disabled={scanningSample}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {scanningSample ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{scanningSample ? "Analyzing face..." : "Add Reference Photo"}</span>
                </button>
                {person && person.referenceCount > 0 && (
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {person.referenceCount + extractedDescriptors.length} saved
                  </span>
                )}
              </div>
              {sampleStatus && (
                <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{sampleStatus}</span>
                </p>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="person-name-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Full Name
              </label>
              <input
                id="person-name-input"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Ruben, Nicole, Uncle Marc"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="person-relation-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Relation (optional)
                </label>
                <input
                  id="person-relation-input"
                  type="text"
                  value={relation}
                  onChange={(e) => setRelation(e.target.value)}
                  placeholder="e.g., Grandson, Sister, Friend"
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
                />
              </div>

              <div>
                <label
                  htmlFor="person-birthdate-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Birth Date (optional)
                </label>
                <input
                  id="person-birthdate-input"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/60"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="person-aliases-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Search Aliases / Nicknames (comma-separated)
              </label>
              <input
                id="person-aliases-input"
                type="text"
                value={aliases}
                onChange={(e) => setAliases(e.target.value)}
                placeholder="e.g., papy, grandpa, dad"
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white dark:bg-slate-950 border border-slate-300 dark:border-white/15 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Searching any alias in the search bar will automatically find photos of this person.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || scanningSample}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{person ? "Save Changes" : "Add Person"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
