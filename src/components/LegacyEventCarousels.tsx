"use client";

import React, { useState, useEffect, useRef } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import EventCarousel from "./EventCarousel";
import AlbumSortControls, { useAlbumSort } from "@/components/AlbumSortControls";
import { FolderOpen } from "lucide-react";

interface LegacyEventCarouselsProps {
  events: EventFolder[];
  searchQuery: string;
  onClearSearch: () => void;
  onOpenMedia: (item: MediaItem, event: EventFolder) => void;
  onOpenFullEvent: (event: EventFolder) => void;
}

const CAROUSEL_BATCH_SIZE = 4;

export default function LegacyEventCarousels({
  events,
  searchQuery,
  onClearSearch,
  onOpenMedia,
  onOpenFullEvent,
}: LegacyEventCarouselsProps) {
  const { sortMode, sortedEvents, handleSelectSort, handleReshuffle } = useAlbumSort(events);
  const [visibleCount, setVisibleCount] = useState(CAROUSEL_BATCH_SIZE);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(CAROUSEL_BATCH_SIZE);
  }, [events, sortMode]);

  useEffect(() => {
    if (visibleCount >= sortedEvents.length) return;
    const target = loadMoreRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + CAROUSEL_BATCH_SIZE, sortedEvents.length));
        }
      },
      { rootMargin: "450px 0px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [visibleCount, sortedEvents.length]);

  if (events.length === 0) {
    return (
      <div className="p-12 text-center bg-white dark:bg-slate-900/80 rounded-3xl border border-slate-200 dark:border-white/10 shadow-sm max-w-md mx-auto my-8">
        <FolderOpen className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h3 className="font-display font-bold text-lg text-slate-800 dark:text-white">
          No matching albums found
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          {searchQuery
            ? `No albums match "${searchQuery}".`
            : "No albums are currently available in this collection."}
        </p>
        {searchQuery && (
          <button
            onClick={onClearSearch}
            className="mt-4 px-4 py-1.5 rounded-full bg-joy-500 text-white text-xs font-bold shadow-md hover:bg-joy-600 transition-all"
          >
            Clear Search
          </button>
        )}
      </div>
    );
  }

  const displayedEvents = sortedEvents.slice(0, visibleCount);
  const remainingCount = sortedEvents.length - displayedEvents.length;

  return (
    <div className="space-y-8">
      {sortedEvents.length > 1 && (
        <div className="relative z-20 flex items-center justify-end">
          <AlbumSortControls
            sortMode={sortMode}
            onSelectSort={handleSelectSort}
            onShuffle={handleReshuffle}
            count={sortedEvents.length}
          />
        </div>
      )}

      <div className="space-y-10">
        {displayedEvents.map((event) => (
          <EventCarousel
            key={event.id}
            event={event}
            onOpenMedia={onOpenMedia}
            onOpenFullEvent={onOpenFullEvent}
          />
        ))}
      </div>

      {remainingCount > 0 && (
        <div ref={loadMoreRef} className="py-4 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(prev + CAROUSEL_BATCH_SIZE, sortedEvents.length))}
            className="px-5 py-2.5 rounded-full bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-white/15 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm transition-all hover:scale-105 active:scale-95 cursor-pointer"
          >
            Load more album carousels ({remainingCount} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
