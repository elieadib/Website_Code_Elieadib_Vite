"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router";
import { Users, Check, Plus, Loader2, X, ExternalLink } from "lucide-react";
import { usePortfolio } from "@/components/PortfolioProvider";

interface LightboxPeopleTaggingProps {
  photoFilename: string;
  onTagsSaved?: (names: string[]) => void;
}

export default function LightboxPeopleTagging({
  photoFilename,
  onTagsSaved,
}: LightboxPeopleTaggingProps) {
  const { bumpSearchVersion } = usePortfolio();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [allPersonNames, setAllPersonNames] = useState<string[]>([]);
  const [taggedNames, setTaggedNames] = useState<string[]>([]);
  const [newName, setNewName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const loadTags = useCallback(async () => {
    if (!photoFilename) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/faces", { credentials: "same-origin" });
      if (!res.ok) return;
      const data = await res.json();
      const names: string[] = (data.persons || []).map((p: any) => p.name);
      const assigned: string[] = Array.isArray(data.photoAssignments?.[photoFilename])
        ? data.photoAssignments[photoFilename]
        : [];
      setAllPersonNames(names);
      setTaggedNames(assigned);
    } catch {
      setError("Could not load tags.");
    } finally {
      setLoading(false);
    }
  }, [photoFilename]);

  useEffect(() => {
    if (open) {
      loadTags();
    }
  }, [open, loadTags]);

  const persistNames = async (nextNames: string[]) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/faces/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "set_photo_persons",
          photoFilename,
          personNames: nextNames,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed saving tags.");
        return;
      }
      const saved: string[] = data.personNames || nextNames;
      setTaggedNames(saved);
      if (data.workspace?.persons) {
        setAllPersonNames(data.workspace.persons.map((p: any) => p.name));
      }
      bumpSearchVersion();
      onTagsSaved?.(saved);
    } catch {
      setError("Network error saving tags.");
    } finally {
      setSaving(false);
    }
  };

  const toggleName = (name: string) => {
    const exists = taggedNames.includes(name);
    const next = exists
      ? taggedNames.filter((n) => n !== name)
      : [...taggedNames, name];
    persistNames(next);
  };

  const handleAddNew = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    setNewName("");
    if (!taggedNames.includes(clean)) {
      persistNames([...taggedNames, clean]);
    }
  };

  return (
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Tag people in this photo"
        aria-label="Tag people in this photo"
        aria-expanded={open}
        className={`flex items-center gap-1.5 px-2.5 h-9 rounded-full text-xs font-medium transition-colors cursor-pointer ${
          open || taggedNames.length > 0
            ? "bg-amber-500/25 text-amber-200 border border-amber-400/40"
            : "bg-white/10 hover:bg-white/20 text-white/90 border border-white/15"
        }`}
      >
        <Users className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">People</span>
        {taggedNames.length > 0 && (
          <span className="text-[10px] font-bold tabular-nums">{taggedNames.length}</span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Tag people in this photo"
          className="absolute right-0 top-full mt-2 w-72 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-4 text-white z-50 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">People in this photo</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close people tagging popover"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {loading ? (
            <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading people...</span>
            </div>
          ) : (
            <>
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                {allPersonNames.map((name) => {
                  const checked = taggedNames.includes(name);
                  return (
                    <button
                      key={name}
                      type="button"
                      disabled={saving}
                      onClick={() => toggleName(name)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                        checked
                          ? "bg-amber-500/20 text-amber-200 font-semibold"
                          : "text-slate-300 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <span className="truncate">{name}</span>
                      {checked && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleAddNew} className="flex items-center gap-1.5 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Add new person..."
                  aria-label="Add new person to photo"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-black/40 border border-white/15 text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-400"
                />
                <button
                  type="submit"
                  disabled={saving || !newName.trim()}
                  aria-label="Save new person tag"
                  className="p-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer disabled:opacity-40"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                </button>
              </form>

              {error && <p className="text-[11px] text-rose-400">{error}</p>}

              <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                <Link
                  to="/people"
                  className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200 transition-colors"
                >
                  <span>Open People &amp; Faces Manager</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
