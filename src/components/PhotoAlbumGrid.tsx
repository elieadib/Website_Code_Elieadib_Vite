"use client";

import React, { useState, useMemo } from "react";
import { EventFolder } from "@/lib/types";
import { FolderOpen, ArrowRight, Film } from "lucide-react";
import SmoothCrossfadeImage from "@/components/SmoothCrossfadeImage";
import AlbumSortControls, { useAlbumSort } from "@/components/AlbumSortControls";
import { isVideoAssetUrl, resolveCardThumbSrc } from "@/lib/media-display";
import {
  formatAlbumPrimaryTitle,
  getAlbumTotalBytes,
  formatMediaFileSize,
} from "@/components/MediaSortMenu";

const MAX_ALBUM_COVER_ITEMS = 20;

function pickBalancedCoverItems(items: EventFolder["items"]) {
  if (!items || items.length === 0) return [];
  const valid = items.filter((it) => Boolean(resolveCardThumbSrc(it)));
  if (valid.length <= MAX_ALBUM_COVER_ITEMS) return valid;
  const step = valid.length / MAX_ALBUM_COVER_ITEMS;
  const sampled: EventFolder["items"] = [];
  for (let i = 0; i < MAX_ALBUM_COVER_ITEMS; i++) {
    sampled.push(valid[Math.floor(i * step)]);
  }
  return sampled;
}

function AlbumCard({
  event,
  eventIndex = 0,
  showAlbumSize = false,
  onSelect,
}: {
  event: EventFolder;
  eventIndex?: number;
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
  const thumbSrc = safeFolderThumb || fallbackCover;
  const coverCycleItems = useMemo(() => pickBalancedCoverItems(event.items), [event.items]);
  const previewVideoSrc =
    event.folderPreviewVideoSrc ||
    event.items.find((i) => i.type === "video" && i.previewVideoSrc)?.previewVideoSrc;
  const gifThumb = event.folderGifSrc;

  const hasPhotos = event.photoCount > 0;
  const hasVideos = event.videoCount > 0;
  const primaryTitle = formatAlbumPrimaryTitle(event);
  const totalSizeLabel = showAlbumSize ? formatMediaFileSize(getAlbumTotalBytes(event)) : "";

  const countsLabel =
    hasPhotos && hasVideos
      ? `${event.photoCount} photos, ${event.videoCount} videos`
      : hasPhotos
      ? `${event.photoCount} ${event.photoCount === 1 ? "photo" : "photos"}`
      : `${event.videoCount} ${event.videoCount === 1 ? "video" : "videos"}`;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open album ${primaryTitle}${event.subtitle ? `, ${event.subtitle}` : ""}`}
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
        containIntrinsicSize: "320px 300px",
      }}
      className="scroll-reveal-card group relative cursor-pointer flex flex-col select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-2xl"
    >
      {/* Clean Unobstructed Gallery Photographic Frame (Zero Badges Over Photos) */}
      <div className="card-hover-glow relative aspect-[4/3] w-full rounded-2xl bg-zinc-900 border border-zinc-900/10 dark:border-white/10 overflow-hidden">
        {coverCycleItems.length > 0 ? (
          <div className="w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]">
            <SmoothCrossfadeImage
              items={coverCycleItems}
              intervalMs={5800}
              staggerIndex={eventIndex}
              useThumbnails={true}
              fitMode="cover"
              showVideoBadge={false}
              showTitleOverlay={false}
            />
          </div>
        ) : thumbSrc ? (
          <img
            src={thumbSrc}
            alt={primaryTitle}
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
          <div className="w-full h-full flex items-center justify-center text-zinc-600">
            <Film className="w-8 h-8 opacity-50" />
          </div>
        )}

        {/* Lightweight 4s Muted MP4 Hover Loop (or GIF fallback) */}
        {isHovered && previewVideoSrc ? (
          <video
            src={previewVideoSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onCanPlay={() => setPreviewReady(true)}
            className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 z-10 ${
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
            className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 z-10 ${
              gifLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}
      </div>

      {/* Editorial Typography Below Frame (Titles Always Stacked Cleanly on Separate Lines) */}
      <div className="pt-3.5 px-0.5 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-display font-semibold text-[16px] leading-[1.25] tracking-[-0.015em] text-[#111317] dark:text-[#fafaf9] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors duration-150 truncate">
            {primaryTitle}
          </h3>

          {event.subtitle && (
            <p className="text-[13px] font-medium text-amber-700 dark:text-amber-400/95 truncate mt-0.5">
              {event.subtitle}
            </p>
          )}

          <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] mt-1 truncate tabular-nums">
            {event.formattedDate ? `${event.formattedDate} · ` : ""}
            {countsLabel}
            {totalSizeLabel ? ` · ${totalSizeLabel}` : ""}
          </p>
        </div>

        <ArrowRight className="w-4 h-4 mt-1 text-[#525866] dark:text-[#a8a29e] group-hover:text-amber-600 dark:group-hover:text-amber-400 group-hover:translate-x-0.5 transition-[transform,color] duration-200 shrink-0" />
      </div>
    </div>
  );
}

export interface PhotoAlbumGridProps {
  events: EventFolder[];
  onSelectAlbum: (event: EventFolder) => void;
  accentColor?: string;
  title?: string;
  subtitle?: string;
  hideHeader?: boolean;
}

export default function PhotoAlbumGrid({
  events,
  onSelectAlbum,
  title = "Monthly albums",
  subtitle = "Select any chapter to explore its full collection.",
  hideHeader = false,
}: PhotoAlbumGridProps) {
  const { sortMode, sortedEvents, handleSelectSort, handleReshuffle } = useAlbumSort(events);
  const showAlbumSize = sortMode === "size-desc" || sortMode === "size-asc";

  if (events.length === 0) {
    return (
      <div className="py-16 text-center max-w-md mx-auto">
        <FolderOpen className="w-10 h-10 text-[#525866] dark:text-[#a8a29e] mx-auto mb-3 opacity-50" />
        <h3 className="font-display font-semibold text-[20px] text-[#111317] dark:text-[#fafaf9]">
          No albums found
        </h3>
        <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-1">
          No albums matched your criteria.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Albums Header & Sort/Shuffle Controls */}
      {!hideHeader ? (
        <div className="relative z-20 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <h2 className="font-display font-semibold text-[24px] leading-[1.2] tracking-[-0.02em] text-[#111317] dark:text-[#fafaf9]">
              {title}
            </h2>
            <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-1">
              {subtitle}
            </p>
          </div>

          <AlbumSortControls
            sortMode={sortMode}
            onSelectSort={handleSelectSort}
            onShuffle={handleReshuffle}
            count={sortedEvents.length}
          />
        </div>
      ) : (
        sortedEvents.length > 1 && (
          <div className="relative z-20 flex items-center justify-end mb-6">
            <AlbumSortControls
              sortMode={sortMode}
              onSelectSort={handleSelectSort}
              onShuffle={handleReshuffle}
              count={sortedEvents.length}
            />
          </div>
        )
      )}

      {/* Responsive Editorial Albums Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-9">
        {sortedEvents.map((event, eventIndex) => (
          <AlbumCard
            key={event.id}
            event={event}
            eventIndex={eventIndex}
            showAlbumSize={showAlbumSize}
            onSelect={() => onSelectAlbum(event)}
          />
        ))}
      </div>
    </div>
  );
}
