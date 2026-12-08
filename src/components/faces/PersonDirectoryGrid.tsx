"use client";

import React, { useState } from "react";
import { Search, Pencil, Trash2, UserPlus, Check, X } from "lucide-react";
import type { PersonSummary } from "@/lib/face-types";
import PersonAvatar from "./PersonAvatar";

interface PersonDirectoryGridProps {
  persons: PersonSummary[];
  onSearchPerson: (personName: string) => void;
  onAddPerson: () => void;
  onEditPerson: (person: PersonSummary) => void;
  onDeletePerson: (person: PersonSummary) => Promise<void>;
}

export default function PersonDirectoryGrid({
  persons,
  onSearchPerson,
  onAddPerson,
  onEditPerson,
  onDeletePerson,
}: PersonDirectoryGridProps) {
  const [filterText, setFilterText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const visiblePersons = persons.filter((p) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.relation || "").toLowerCase().includes(q) ||
      (p.aliases || []).some((a) => a.toLowerCase().includes(q))
    );
  });

  const handleConfirmDelete = async (person: PersonSummary) => {
    setDeletingId(person.id);
    try {
      await onDeletePerson(person);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section aria-label="People Directory" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter people by name or nickname..."
            aria-label="Filter people directory"
            className="w-full pl-10 pr-3.5 py-2 rounded-lg text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
          />
        </div>

        <button
          type="button"
          onClick={onAddPerson}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span>Add Person</span>
        </button>
      </div>

      {visiblePersons.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-white/60 dark:bg-white/[0.02]">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {filterText ? `No one matches "${filterText}"` : "No people registered yet"}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Add family members or scan your photo library in Phase 1 to identify faces.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visiblePersons.map((person) => {
            const displayAliases = (person.aliases || [])
              .filter((a) => a.toLowerCase() !== person.name.toLowerCase())
              .slice(0, 3);
            const isConfirming = confirmDeleteId === person.id;

            return (
              <article
                key={person.id}
                className="rounded-2xl p-5 bg-white dark:bg-slate-900/80 border border-slate-200/90 dark:border-white/10 flex flex-col justify-between gap-4 transition-colors hover:border-slate-300 dark:hover:border-white/20"
              >
                <div className="flex items-start gap-4">
                  <PersonAvatar name={person.name} src={person.avatarUrl} sizeClass="w-20 h-20" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                      {person.name}
                    </h3>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>{person.relation || "Family & Friends"}</span>
                      {displayAliases.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">aka {displayAliases.join(", ")}</span>
                        </>
                      )}
                    </div>

                    <div className="mt-3 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {person.photoCount} {person.photoCount === 1 ? "photo" : "photos"}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span
                        className={
                          person.referenceCount > 0
                            ? "text-emerald-700 dark:text-emerald-400 font-medium"
                            : "text-slate-500 dark:text-slate-400"
                        }
                      >
                        {person.referenceCount > 0
                          ? `${person.referenceCount} face ${person.referenceCount === 1 ? "sample" : "samples"} trained`
                          : "No face samples yet"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action bar */}
                <div className="pt-3.5 border-t border-slate-100 dark:border-white/10 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSearchPerson(person.name)}
                    aria-label={`Search photos of ${person.name}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Search Photos</span>
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                        Remove?
                      </span>
                      <button
                        type="button"
                        disabled={deletingId === person.id}
                        onClick={() => handleConfirmDelete(person)}
                        aria-label={`Confirm delete ${person.name}`}
                        className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        aria-label={`Cancel delete ${person.name}`}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/20 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditPerson(person)}
                        aria-label={`Edit ${person.name}`}
                        title="Edit profile or add reference face photo"
                        className="p-2 min-h-[36px] min-w-[36px] rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(person.id)}
                        aria-label={`Delete ${person.name}`}
                        title="Remove person"
                        className="p-2 min-h-[36px] min-w-[36px] rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
