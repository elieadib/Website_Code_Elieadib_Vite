"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  Search,
  Users,
  ScanFace,
  Wand2,
  Loader2,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import MusicToggle from "@/components/MusicToggle";
import SystemControlsMenu from "@/components/SystemControlsMenu";
import { usePortfolio } from "@/components/PortfolioProvider";
import type { FaceWorkspaceResponse, PersonSummary } from "@/lib/face-types";
import PersonDirectoryGrid from "./PersonDirectoryGrid";
import PersonFormModal from "./PersonFormModal";
import PhotoFaceScanner from "./PhotoFaceScanner";
import PhaseOneClusterReview from "./PhaseOneClusterReview";
import PhaseTwoAutoTagPanel from "./PhaseTwoAutoTagPanel";

type ActiveTab = "people" | "phase1" | "phase2";

export default function PeopleWorkspace() {
  const {
    data: portfolioData,
    isRefreshing,
    refreshPortfolio,
    openSearch,
    bumpSearchVersion,
  } = usePortfolio();

  const [workspace, setWorkspace] = useState<FaceWorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [reclustering, setReclustering] = useState(false);
  const [clusterThreshold, setClusterThreshold] = useState<number>(0.38);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("people");
  const [toast, setToast] = useState<string | null>(null);

  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<PersonSummary | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const fetchWorkspace = useCallback(async (threshold = 0.38, isRecluster = false) => {
    setLoadError(null);
    if (isRecluster) setReclustering(true);
    try {
      const res = await fetch(
        `/api/faces?clusterThreshold=${encodeURIComponent(threshold.toFixed(2))}`,
        { credentials: "same-origin" }
      );
      if (res.status === 401) {
        window.location.href = "/login?from=%2Fpeople";
        return;
      }
      if (!res.ok) throw new Error(`Failed to load people workspace (${res.status})`);
      const json: FaceWorkspaceResponse = await res.json();
      setWorkspace(json);
    } catch (err: any) {
      setLoadError(err?.message || "Could not load People & Faces data.");
    } finally {
      setLoading(false);
      setReclustering(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkspace(0.38, false);
  }, [fetchWorkspace]);

  const handleClusterThresholdChange = useCallback(
    (nextThreshold: number) => {
      if (Math.abs(nextThreshold - clusterThreshold) < 0.001) return;
      setClusterThreshold(nextThreshold);
      fetchWorkspace(nextThreshold, true);
    },
    [clusterThreshold, fetchWorkspace]
  );

  const handleWorkspaceUpdated = useCallback(
    (next: FaceWorkspaceResponse, message?: string) => {
      setWorkspace(next);
      bumpSearchVersion();
      if (message) showToast(message);
    },
    [bumpSearchVersion, showToast]
  );

  const handleDeletePerson = async (person: PersonSummary) => {
    const res = await fetch(`/api/faces/persons?id=${encodeURIComponent(person.id)}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    const json = await res.json();
    if (res.ok && json.workspace) {
      handleWorkspaceUpdated(json.workspace, `Removed ${person.name} from People.`);
    } else {
      setLoadError(json?.error || "Failed to delete person.");
    }
  };

  const handleSearchPerson = (personName: string) => {
    openSearch(personName);
  };

  return (
    <div className="min-h-dvh bg-[#FAF9F7] dark:bg-[#0b0d13] text-slate-900 dark:text-white flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-white/10 bg-[#FAF9F7]/90 dark:bg-[#0b0d13]/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Collections</span>
            </Link>
            <span className="text-slate-300 dark:text-white/15" aria-hidden="true">
              /
            </span>
            <BrandLogo isHero={false} />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openSearch()}
              className="flex items-center gap-2 px-3.5 py-1.5 min-h-[36px] rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/20 text-slate-700 dark:text-white text-xs font-semibold transition-colors border border-slate-200 dark:border-white/15 cursor-pointer whitespace-nowrap"
              title="Search photos by person name or description (⌘K)"
            >
              <Search className="w-3.5 h-3.5 text-amber-500" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono rounded bg-white dark:bg-black/30 border border-slate-200 dark:border-white/20 text-slate-500 dark:text-white/80">
                ⌘K
              </kbd>
            </button>

            <MusicToggle variant="adaptive" />

            <SystemControlsMenu
              variant="adaptive"
              isRefreshing={isRefreshing}
              onSync={() => refreshPortfolio(true)}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Editorial Hero Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-slate-200 dark:border-white/10">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              Photo Face Recognition · Photos Only
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              People &amp; Faces
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Identify family and friends once in Phase 1, then automatically tag matching photos in Phase 2 so you can search any person by name or nickname.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("phase1")}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ScanFace className="w-4 h-4" />
              <span>Scan &amp; Identify Faces</span>
            </button>
          </div>
        </div>

        {/* Clean Unboxed Tabular Metrics Row */}
        {workspace && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-2">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">People Registered</div>
              <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {workspace.stats.totalRegisteredPersons}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {workspace.stats.enrolledPersonsCount} with trained face samples
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Photos Tagged</div>
              <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {workspace.stats.totalTaggedPhotos}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Searchable by person name
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Phase 1 Queue</div>
              <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {workspace.stats.pendingClustersCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Face groups awaiting names
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Phase 2 Reviews</div>
              <div className="font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {workspace.stats.borderlineSuggestionsCount}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {workspace.stats.scannedPhotosCount} photos scanned locally
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-xs font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {loadError && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Workflow Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Face recognition workflow steps"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/5 border border-slate-200/80 dark:border-white/10"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "people"}
            onClick={() => setActiveTab("people")}
            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "people"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>People Directory</span>
            {workspace && (
              <span className="text-[11px] opacity-70 tabular-nums">
                ({workspace.stats.totalRegisteredPersons})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "phase1"}
            onClick={() => setActiveTab("phase1")}
            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "phase1"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <ScanFace className="w-3.5 h-3.5" />
            <span>Phase 1: Identify Faces</span>
            {workspace && workspace.stats.pendingClustersCount > 0 && (
              <span className="text-[11px] text-amber-700 dark:text-amber-300 font-bold tabular-nums">
                ({workspace.stats.pendingClustersCount})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "phase2"}
            onClick={() => setActiveTab("phase2")}
            className={`inline-flex items-center gap-2 px-4 py-2 min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === "phase2"
                ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Phase 2: Auto-Tag</span>
            {workspace && workspace.stats.borderlineSuggestionsCount > 0 && (
              <span className="text-[11px] text-amber-700 dark:text-amber-300 font-bold tabular-nums">
                ({workspace.stats.borderlineSuggestionsCount})
              </span>
            )}
          </button>
        </div>

        {/* Active Tab Content */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center text-slate-500 dark:text-slate-400 gap-3">
            <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
            <span className="text-sm">Loading people and face profiles...</span>
          </div>
        ) : workspace ? (
          <div className="space-y-8">
            {activeTab === "people" && (
              <PersonDirectoryGrid
                persons={workspace.persons}
                onSearchPerson={handleSearchPerson}
                onAddPerson={() => {
                  setEditingPerson(null);
                  setPersonModalOpen(true);
                }}
                onEditPerson={(p) => {
                  setEditingPerson(p);
                  setPersonModalOpen(true);
                }}
                onDeletePerson={handleDeletePerson}
              />
            )}

            {activeTab === "phase1" && (
              <div className="space-y-8">
                <PhotoFaceScanner
                  portfolioData={portfolioData}
                  scannedPhotoKeys={workspace.scannedPhotoKeys}
                  onWorkspaceUpdated={handleWorkspaceUpdated}
                />
                <PhaseOneClusterReview
                  clusters={workspace.clusters}
                  persons={workspace.persons}
                  clusterThreshold={clusterThreshold}
                  isReclustering={reclustering}
                  onClusterThresholdChange={handleClusterThresholdChange}
                  onWorkspaceUpdated={handleWorkspaceUpdated}
                />
              </div>
            )}

            {activeTab === "phase2" && (
              <PhaseTwoAutoTagPanel
                stats={workspace.stats}
                borderlineReviews={workspace.borderlineReviews}
                onWorkspaceUpdated={handleWorkspaceUpdated}
              />
            )}
          </div>
        ) : null}
      </main>

      {/* Add / Edit Person Modal */}
      <PersonFormModal
        isOpen={personModalOpen}
        person={editingPerson}
        onClose={() => setPersonModalOpen(false)}
        onSaved={(nextWorkspace, msg) => handleWorkspaceUpdated(nextWorkspace, msg)}
      />
    </div>
  );
}
