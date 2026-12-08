"use client";

import React, { useState, useEffect, useRef } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import {
  ArrowUpDown,
  Calendar,
  HardDrive,
  ArrowDownAZ,
  ArrowUpZA,
  Check,
  ChevronDown,
} from "lucide-react";

export type MediaSortMode =
  | "default"
  | "random"
  | "date-asc"
  | "date-desc"
  | "size-desc"
  | "size-asc"
  | "alpha-asc"
  | "alpha-desc";

interface SortOption {
  mode: Exclude<MediaSortMode, "random" | "default">;
  label: string;
  shortLabel: string;
  sublabel: string;
  albumSublabel: string;
  group: "Date" | "Size" | "Alphabetical";
  icon: React.ComponentType<{ className?: string }>;
}

const SORT_OPTIONS: SortOption[] = [
  {
    mode: "date-asc",
    label: "Date: Oldest → Newest",
    shortLabel: "Date ↑",
    sublabel: "Chronological capture metadata",
    albumSublabel: "Oldest album date first",
    group: "Date",
    icon: Calendar,
  },
  {
    mode: "date-desc",
    label: "Date: Newest → Oldest",
    shortLabel: "Date ↓",
    sublabel: "Most recent capture first",
    albumSublabel: "Most recent album first",
    group: "Date",
    icon: Calendar,
  },
  {
    mode: "size-desc",
    label: "Size: Largest → Smallest",
    shortLabel: "Size ↓",
    sublabel: "Highest file size first",
    albumSublabel: "Largest total album size first",
    group: "Size",
    icon: HardDrive,
  },
  {
    mode: "size-asc",
    label: "Size: Smallest → Largest",
    shortLabel: "Size ↑",
    sublabel: "Lowest file size first",
    albumSublabel: "Smallest total album size first",
    group: "Size",
    icon: HardDrive,
  },
  {
    mode: "alpha-asc",
    label: "Alphabetical: A → Z",
    shortLabel: "A → Z",
    sublabel: "Natural filename order",
    albumSublabel: "Natural album name order",
    group: "Alphabetical",
    icon: ArrowDownAZ,
  },
  {
    mode: "alpha-desc",
    label: "Alphabetical: Z → A",
    shortLabel: "Z → A",
    sublabel: "Reverse filename order",
    albumSublabel: "Reverse album name order",
    group: "Alphabetical",
    icon: ArrowUpZA,
  },
];

// Generic Fisher-Yates shuffle algorithm
export function shuffleItems<T>(items: T[]): T[] {
  if (!items || items.length <= 1) return items ? [...items] : [];
  const array = [...items];
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export function shuffleMediaItems(items: MediaItem[]): MediaItem[] {
  return shuffleItems(items);
}

export function shuffleEventFolders(events: EventFolder[]): EventFolder[] {
  return shuffleItems(events);
}

export function formatAlbumPrimaryTitle(event: EventFolder): string {
  if (event.monthNumber !== undefined && event.monthNumber > 0) {
    const m = event.monthNumber;
    if (m < 12) {
      return `${m} ${m === 1 ? "Month" : "Months"}`;
    }
    const years = Math.floor(m / 12);
    const remainingMonths = m % 12;
    const yLabel = years === 1 ? "1 Year" : `${years} Years`;
    if (remainingMonths === 0) {
      return yLabel;
    }
    const mLabel = remainingMonths === 1 ? "1 Month" : `${remainingMonths} Months`;
    return `${yLabel} & ${mLabel}`;
  }

  if (event.displayAge) {
    return event.displayAge.replace(/\s+Old$/i, "").trim();
  }

  return event.title;
}

export function getAlbumTotalBytes(event: EventFolder): number {
  let total = 0;
  for (const item of event.items || []) {
    if (typeof item.sizeBytes === "number" && item.sizeBytes > 0) {
      total += item.sizeBytes;
    }
  }
  return total;
}

function getMediaTimestamp(item: MediaItem): number {
  if (typeof item.timestamp === "number" && Number.isFinite(item.timestamp) && item.timestamp > 0) {
    return item.timestamp;
  }
  if (item.date) {
    const parsed = Date.parse(item.date);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function getAlbumTimestamp(event: EventFolder): number {
  if (event.rawDate && event.formattedDate !== "Recent") {
    const parsed = Date.parse(event.rawDate);
    if (!Number.isNaN(parsed)) return parsed;
  }
  let best = 0;
  for (const item of event.items || []) {
    const ts = getMediaTimestamp(item);
    if (ts > 0 && (best === 0 || ts < best)) {
      best = ts;
    }
  }
  return best;
}

function compareFilenamesNatural(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function sortMediaItems(
  items: MediaItem[],
  mode: MediaSortMode,
  randomizedFallback: MediaItem[]
): MediaItem[] {
  if (mode === "default") {
    return items;
  }
  if (mode === "random") {
    return randomizedFallback;
  }

  const copy = [...items];
  switch (mode) {
    case "date-asc":
      return copy.sort((a, b) => {
        const diff = getMediaTimestamp(a) - getMediaTimestamp(b);
        return diff !== 0 ? diff : compareFilenamesNatural(a.filename, b.filename);
      });
    case "date-desc":
      return copy.sort((a, b) => {
        const diff = getMediaTimestamp(b) - getMediaTimestamp(a);
        return diff !== 0 ? diff : compareFilenamesNatural(b.filename, a.filename);
      });
    case "size-desc":
      return copy.sort((a, b) => {
        const diff = (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0);
        return diff !== 0 ? diff : compareFilenamesNatural(a.filename, b.filename);
      });
    case "size-asc":
      return copy.sort((a, b) => {
        const diff = (a.sizeBytes ?? 0) - (b.sizeBytes ?? 0);
        return diff !== 0 ? diff : compareFilenamesNatural(b.filename, a.filename);
      });
    case "alpha-asc":
      return copy.sort((a, b) => compareFilenamesNatural(a.filename, b.filename));
    case "alpha-desc":
      return copy.sort((a, b) => compareFilenamesNatural(b.filename, a.filename));
    default:
      return copy;
  }
}

export function sortEventFolders(
  events: EventFolder[],
  mode: MediaSortMode,
  randomizedFallback: EventFolder[]
): EventFolder[] {
  if (mode === "default") {
    return events;
  }
  if (mode === "random") {
    return randomizedFallback;
  }

  const copy = [...events];
  const compareAlbumTitles = (a: EventFolder, b: EventFolder) =>
    compareFilenamesNatural(formatAlbumPrimaryTitle(a), formatAlbumPrimaryTitle(b));

  switch (mode) {
    case "date-asc":
      return copy.sort((a, b) => {
        const diff = getAlbumTimestamp(a) - getAlbumTimestamp(b);
        if (diff !== 0) return diff;
        if (a.monthNumber !== undefined && b.monthNumber !== undefined && a.monthNumber !== b.monthNumber) {
          return a.monthNumber - b.monthNumber;
        }
        return compareAlbumTitles(a, b);
      });
    case "date-desc":
      return copy.sort((a, b) => {
        const diff = getAlbumTimestamp(b) - getAlbumTimestamp(a);
        if (diff !== 0) return diff;
        if (a.monthNumber !== undefined && b.monthNumber !== undefined && a.monthNumber !== b.monthNumber) {
          return b.monthNumber - a.monthNumber;
        }
        return compareAlbumTitles(b, a);
      });
    case "size-desc":
      return copy.sort((a, b) => {
        const diff = getAlbumTotalBytes(b) - getAlbumTotalBytes(a);
        if (diff !== 0) return diff;
        const countDiff = (b.items?.length ?? 0) - (a.items?.length ?? 0);
        return countDiff !== 0 ? countDiff : compareAlbumTitles(a, b);
      });
    case "size-asc":
      return copy.sort((a, b) => {
        const diff = getAlbumTotalBytes(a) - getAlbumTotalBytes(b);
        if (diff !== 0) return diff;
        const countDiff = (a.items?.length ?? 0) - (b.items?.length ?? 0);
        return countDiff !== 0 ? countDiff : compareAlbumTitles(b, a);
      });
    case "alpha-asc":
      return copy.sort(compareAlbumTitles);
    case "alpha-desc":
      return copy.sort((a, b) => compareAlbumTitles(b, a));
    default:
      return copy;
  }
}

export function formatMediaFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface MediaSortMenuProps {
  sortMode: MediaSortMode;
  onSelectSort: (mode: MediaSortMode) => void;
  itemTypeLabel?: "Media" | "Albums";
}

export default function MediaSortMenu({
  sortMode,
  onSelectSort,
  itemTypeLabel = "Media",
}: MediaSortMenuProps) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const isAlbums = itemTypeLabel === "Albums";
  const activeOption = SORT_OPTIONS.find((opt) => opt.mode === sortMode);
  const ActiveIcon = activeOption ? activeOption.icon : ArrowUpDown;

  const toggleMenu = () => {
    if (!open && buttonRef.current && typeof window !== "undefined") {
      const rect = buttonRef.current.getBoundingClientRect();
      const dropdownWidth = 248;
      setAlignRight(rect.left + dropdownWidth > window.innerWidth - 16 && rect.right >= dropdownWidth);
    }
    setOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        onClick={toggleMenu}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium border transition-[background-color,border-color,color] duration-150 cursor-pointer ${
          activeOption
            ? "bg-amber-500/15 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/35"
            : "bg-white/90 hover:bg-white text-[#111317] border-zinc-900/12 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#fafaf9] dark:border-white/14"
        }`}
        title={
          isAlbums
            ? "Sort albums by date, total size, or alphabetical order"
            : "Sort photos and videos by date metadata, file size, or alphabetical order"
        }
      >
        <ActiveIcon className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
        <span>{activeOption ? activeOption.shortLabel : "Sort"}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          className={`absolute top-full mt-2 z-50 w-64 max-w-[calc(100vw-2rem)] rounded-2xl bg-white/96 dark:bg-[#121216]/96 backdrop-blur-2xl border border-zinc-900/12 dark:border-white/14 shadow-2xl p-1.5 animate-in fade-in zoom-in-95 ${
            alignRight ? "right-0" : "left-0"
          }`}
        >
          <div className="px-3 py-1.5 text-[13px] font-medium text-[#525866] dark:text-[#a8a29e]">
            Sort {itemTypeLabel.toLowerCase()} by
          </div>

          <div className="space-y-0.5">
            {SORT_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = sortMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => {
                    onSelectSort(opt.mode);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors duration-150 cursor-pointer ${
                    isSelected
                      ? "bg-amber-500/12 text-amber-800 dark:text-amber-300"
                      : "text-[#111317] dark:text-[#fafaf9] hover:bg-zinc-900/5 dark:hover:bg-white/10"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? "bg-amber-500 text-zinc-950"
                          : "bg-zinc-900/[0.06] dark:bg-white/10 text-[#525866] dark:text-[#a8a29e]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{opt.label}</div>
                      <div className="text-[12px] text-[#525866] dark:text-[#a8a29e] truncate">
                        {isAlbums ? opt.albumSublabel : opt.sublabel}
                      </div>
                    </div>
                  </div>

                  {isSelected && <Check className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
