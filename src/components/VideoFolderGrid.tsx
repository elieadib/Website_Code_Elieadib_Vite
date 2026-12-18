"use client";

import React, { useState } from "react";
import { EventFolder } from "@/lib/types";
import { Film, ArrowRight, Play, FolderOpen } from "lucide-react";
import AlbumSortControls, { useAlbumSort } from "@/components/AlbumSortControls";
import { getAlbumTotalBytes, formatMediaFileSize } from "@/components/MediaSortMenu";
import { isVideoAssetUrl, resolveCardThumbSrc } from "@/lib/media-display";

interface VideoFolderGridProps {
  events: EventFolder[];
  onSelectFolder: (event: EventFolder) => void;
  accentColor?: string;
}

function VideoFolderCard({
  event,
  showAlbumSize = false,
  onSelect,
}: {
  event: EventFolder;
  showAlbumSize?: boolean;
  onSelect: () => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);

  const safeFolderThumb =
    event.folderThumbSrc && !isVideoAssetUrl(event.folderThumbSrc)
      ? event.folderThumbSrc
      : "";
  const fallbackCover = resolveCardThumbSrc(event.coverMedia);
  const staticThumb = safeFolderThumb || fallbackCover;
  const previewVideoSrc =
    event.folderPreviewVideoSrc ||
    event.items.find((i) => i.type === "video" && i.previewVideoSrc)?.previewVideoSrc;
  const gifThumb = event.folderGifSrc;
  const totalSizeLabel = showAlbumSize ? formatMediaFileSize(getAlbumTotalBytes(event)) : "";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open video album ${event.title}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setPreviewReady(false);
        setGifLoaded(false);
      }}
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "320px 260px",
      }}
      className="scroll-reveal-card group relative flex flex-col cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-2xl"
    >
      {/* Unobstructed 16:9 Video Frame — Same outline & hover glow as Photo Albums */}
      <div className="card-hover-glow relative aspect-[16/9] w-full rounded-2xl bg-zinc-900 border border-zinc-900/10 dark:border-white/10 overflow-hidden">
        {staticThumb ? (
          <img
            src={staticThumb}
            alt={event.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover object-[50%_20%] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]"
            onError={(e) => {
              const img = e.target as HTMLImageElement;
              if (fallbackCover && img.src !== fallbackCover) {
                img.src = fallbackCover;
              }
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-zinc-400 dark:text-zinc-600">
            <Film className="w-8 h-8 opacity-45" />
          </div>
        )}

        {/* Hardware-Decoded 4s Muted MP4 Hover Loop (preferred over GIF) */}
        {isHovered && previewVideoSrc ? (
          <video
            src={previewVideoSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onCanPlay={() => setPreviewReady(true)}
            className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 z-[2] ${
              previewReady ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : isHovered && gifThumb ? (
          <img
            src={gifThumb}
            alt=""
            aria-hidden="true"
            decoding="async"
            onLoad={() => setGifLoaded(true)}
            className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 z-[2] ${
              gifLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}

        {/* Minimal Center Play Indicator (fades out once live preview plays) */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-[4]">
          <div
            className={`w-11 h-11 rounded-full bg-black/55 backdrop-blur-sm border border-white/25 text-white flex items-center justify-center transition-[transform,opacity] duration-200 ${
              isHovered && (previewReady || gifLoaded)
                ? "scale-75 opacity-0"
                : isHovered
                ? "scale-105 opacity-100"
                : "scale-95 opacity-85"
            }`}
          >
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </div>
        </div>
      </div>

      {/* Editorial Caption Block Below the Frame */}
      <div className="pt-3.5 px-0.5 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display font-semibold text-[18px] leading-[1.2] tracking-[-0.02em] text-[#111317] dark:text-[#fafaf9] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors duration-150 truncate">
            {event.title}
          </h3>

          {event.subtitle && (
            <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] truncate mt-1">
              {event.subtitle}
            </p>
          )}

          <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] mt-1 tabular-nums truncate">
            {event.formattedDate && (
              <>
                <span>{event.formattedDate}</span>
                <span> · </span>
              </>
            )}
            <span>
              {event.videoCount} {event.videoCount === 1 ? "video" : "videos"}
            </span>
            {totalSizeLabel && <span> · {totalSizeLabel}</span>}
          </p>
        </div>

        <span className="mt-1 w-8 h-8 rounded-full border border-zinc-900/15 dark:border-white/15 bg-transparent group-hover:bg-amber-500 group-hover:border-amber-500 group-hover:text-zinc-950 text-[#525866] dark:text-[#a8a29e] flex items-center justify-center transition-[background-color,border-color,color] duration-150 shrink-0">
          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
        </span>
      </div>
    </div>
  );
}

export default function VideoFolderGrid({
  events,
  onSelectFolder,
}: VideoFolderGridProps) {
  const { sortMode, sortedEvents, handleSelectSort, handleReshuffle } = useAlbumSort(events);
  const showAlbumSize = sortMode === "size-desc" || sortMode === "size-asc";

  if (events.length === 0) {
    return (
      <div className="p-12 text-center bg-white dark:bg-[#121216] rounded-3xl border border-zinc-900/10 dark:border-white/10 max-w-md mx-auto my-8">
        <FolderOpen className="w-10 h-10 text-zinc-400 dark:text-zinc-600 mx-auto mb-3" />
        <h3 className="font-display font-semibold text-[22px] text-[#111317] dark:text-[#fafaf9]">
          No video albums found
        </h3>
        <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-1.5">
          No video albums matched your criteria.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Video Folders Header & Sort/Shuffle Controls */}
      <div className="relative z-20 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
        <div>
          <h2 className="font-display font-semibold text-[24px] text-[#111317] dark:text-[#fafaf9] tracking-[-0.02em] leading-[1.2]">
            Video Collections
          </h2>
          <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] mt-1">
            Hover over any album for a live motion preview
          </p>
        </div>

        <AlbumSortControls
          sortMode={sortMode}
          onSelectSort={handleSelectSort}
          onShuffle={handleReshuffle}
          count={sortedEvents.length}
        />
      </div>

      {/* Responsive Video Folders Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10">
        {sortedEvents.map((event) => (
          <VideoFolderCard
            key={event.id}
            event={event}
            showAlbumSize={showAlbumSize}
            onSelect={() => onSelectFolder(event)}
          />
        ))}
      </div>
    </div>
  );
}
