"use client";

import React, { useState, useEffect, useMemo } from "react";
import { EventFolder } from "@/lib/types";
import MediaSortMenu, {
  MediaSortMode,
  shuffleEventFolders,
  sortEventFolders,
} from "@/components/MediaSortMenu";
import { Shuffle } from "lucide-react";

export function useAlbumSort(events: EventFolder[]) {
  const [sortMode, setSortMode] = useState<MediaSortMode>("default");
  const [randomizedEvents, setRandomizedEvents] = useState<EventFolder[]>(() =>
    shuffleEventFolders(events)
  );

  // Sync randomized fallback when underlying filtered/loaded events change without discarding explicit sort mode
  useEffect(() => {
    setRandomizedEvents(shuffleEventFolders(events));
  }, [events]);

  const handleSelectSort = (mode: MediaSortMode) => {
    setSortMode(mode);
  };

  const handleReshuffle = () => {
    setSortMode("random");
    setRandomizedEvents(shuffleEventFolders(events));
  };

  const sortedEvents = useMemo(
    () => sortEventFolders(events, sortMode, randomizedEvents),
    [events, sortMode, randomizedEvents]
  );

  return {
    sortMode,
    sortedEvents,
    handleSelectSort,
    handleReshuffle,
  };
}

interface AlbumSortControlsProps {
  sortMode: MediaSortMode;
  onSelectSort: (mode: MediaSortMode) => void;
  onShuffle: () => void;
  count: number;
}

export default function AlbumSortControls({
  sortMode,
  onSelectSort,
  onShuffle,
  count,
}: AlbumSortControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
      {count > 1 && (
        <>
          <MediaSortMenu
            sortMode={sortMode}
            onSelectSort={onSelectSort}
            itemTypeLabel="Albums"
          />

          <button
            type="button"
            onClick={onShuffle}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium border transition-[background-color,border-color,color] duration-150 cursor-pointer ${
              sortMode === "random"
                ? "bg-amber-500/15 hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/35"
                : "bg-white/90 hover:bg-white text-[#111317] border-zinc-900/12 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#fafaf9] dark:border-white/14"
            }`}
            title="Shuffle album order"
          >
            <Shuffle className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <span className="hidden sm:inline">Shuffle</span>
          </button>
        </>
      )}

      <span className="text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums pl-1">
        {count} {count === 1 ? "album" : "albums"}
      </span>
    </div>
  );
}