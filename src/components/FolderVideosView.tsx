"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import {
  ArrowLeft,
  Film,
  Play,
  Search,
  X,
  Shuffle,
  RotateCw,
} from "lucide-react";
import MediaSortMenu, {
  MediaSortMode,
  shuffleMediaItems,
  sortMediaItems,
  formatMediaFileSize,
} from "@/components/MediaSortMenu";
import { usePortfolio } from "@/components/PortfolioProvider";
import { resolveCardThumbSrc } from "@/lib/media-display";

interface FolderVideosViewProps {
  event: EventFolder;
  categoryName: string;
  onBack: () => void;
  onOpenVideo: (item: MediaItem, index: number, itemsList?: MediaItem[]) => void;
  accentColor?: string;
  backButtonLabel?: string;
  hideFolderSubtitle?: boolean;
}

function VideoItemCard({
  item,
  onOpen,
}: {
  item: MediaItem;
  onOpen: () => void;
}) {
  const { updateMediaRotation } = usePortfolio();
  const [isHovered, setIsHovered] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);
  const [isPortrait, setIsPortrait] = useState(item.aspectRatio === "portrait");
  const [rotation, setRotation] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const cached =
          localStorage.getItem(`media_rot_${item.id}`) ||
          localStorage.getItem(`media_rot_${item.src}`);
        if (cached !== null) {
          return parseInt(cached, 10) || 0;
        }
      } catch {}
    }
    return item.rotation || 0;
  });

  useEffect(() => {
    setIsPortrait(item.aspectRatio === "portrait");
    if (typeof window !== "undefined") {
      try {
        const cached =
          localStorage.getItem(`media_rot_${item.id}`) ||
          localStorage.getItem(`media_rot_${item.src}`);
        if (cached !== null) {
          setRotation(parseInt(cached, 10) || 0);
          return;
        }
      } catch {}
    }
    setRotation(item.rotation || 0);
  }, [item.id, item.src, item.rotation, item.aspectRatio]);

  useEffect(() => {
    const handleRotUpdate = (e: Event) => {
      const customEvent = e as CustomEvent<{ id?: string; filename?: string; rotation: number }>;
      const matches = customEvent.detail.id
        ? customEvent.detail.id === item.id
        : Boolean(customEvent.detail.filename && customEvent.detail.filename === item.filename);
      if (matches) {
        setRotation(customEvent.detail.rotation);
      }
    };
    window.addEventListener("media-rotation-updated", handleRotUpdate);
    return () => window.removeEventListener("media-rotation-updated", handleRotUpdate);
  }, [item.id, item.filename]);

  const handleQuickRotate = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    if (typeof window !== "undefined") {
      try {
        if (nextRot === 0) {
          localStorage.removeItem(`media_rot_${item.id}`);
          localStorage.removeItem(`media_rot_${item.src}`);
        } else {
          localStorage.setItem(`media_rot_${item.id}`, String(nextRot));
          localStorage.setItem(`media_rot_${item.src}`, String(nextRot));
        }
      } catch {}
    }
    updateMediaRotation(item.id, item.filename, nextRot);
    try {
      await fetch("/api/media/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: item.id,
          id: item.id,
          filename: item.filename,
          rotation: nextRot,
        }),
      });
    } catch (err) {
      console.error("[VideoItemCard] Failed to save rotation:", err);
    }
  };

  const staticThumb = resolveCardThumbSrc(item);
  const previewVideoSrc = item.previewVideoSrc;
  const gifThumb = item.gifSrc;

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Play video ${item.title}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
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
        containIntrinsicSize: "280px 210px",
      }}
      className="scroll-reveal-card group flex flex-col cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-2xl"
    >
      {/* Unobstructed 16:9 Video Frame — Same outline & hover glow as Photo Albums */}
      <div className="card-hover-glow relative aspect-[16/9] w-full rounded-2xl bg-zinc-900 border border-zinc-900/10 dark:border-white/10 overflow-hidden flex items-center justify-center">
        <div className="w-full h-full flex items-center justify-center overflow-hidden transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]">
          {staticThumb ? (
            <img
              src={staticThumb}
              alt={item.title}
              loading="lazy"
              decoding="async"
              style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
              onLoad={(e) => {
                if (e.currentTarget.naturalHeight > e.currentTarget.naturalWidth) {
                  setIsPortrait(true);
                }
              }}
              className={
                isPortrait
                  ? "max-w-full max-h-full object-contain relative z-[1]"
                  : "w-full h-full object-cover object-[50%_20%]"
              }
              onError={(e) => {
                const img = e.target as HTMLImageElement;
                if (gifThumb && img.src !== gifThumb) {
                  img.src = gifThumb;
                } else {
                  img.style.opacity = "0";
                }
              }}
            />
          ) : (
            <Film className="w-8 h-8 text-zinc-600 opacity-50" />
          )}
        </div>

        {/* Hardware-Decoded 4s Muted MP4 Hover Preview */}
        {isHovered && previewVideoSrc ? (
          <video
            src={previewVideoSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onCanPlay={() => setPreviewReady(true)}
            style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
            className={`absolute inset-0 w-full h-full ${
              isPortrait ? "object-contain" : "object-cover object-[50%_20%]"
            } pointer-events-none transition-opacity duration-200 z-[2] ${
              previewReady ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : isHovered && gifThumb ? (
          <img
            src={gifThumb}
            alt=""
            aria-hidden="true"
            decoding="async"
            style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
            onLoad={() => setGifLoaded(true)}
            className={`absolute inset-0 w-full h-full ${
              isPortrait ? "object-contain" : "object-cover object-[50%_20%]"
            } pointer-events-none transition-opacity duration-200 z-[2] ${
              gifLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        ) : null}

        {/* Quick Rotate Action (Hover / Focus Only) */}
        <div className="absolute top-2.5 left-2.5 z-20 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
          <button
            type="button"
            onClick={handleQuickRotate}
            className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/90 text-white hover:text-amber-300 backdrop-blur-md border border-white/20 flex items-center justify-center transition-colors duration-150"
            title="Rotate 90° clockwise"
            aria-label={`Rotate ${item.title} 90 degrees`}
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Minimal Center Play Indicator */}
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

      {/* Editorial Caption Below the Frame */}
      <div className="pt-2.5 px-0.5 min-w-0">
        <p className="text-[14px] font-medium text-[#111317] dark:text-[#fafaf9] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors duration-150 truncate">
          {item.title}
        </p>
        {(item.date || item.sizeBytes) && (
          <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] truncate tabular-nums mt-0.5">
            {item.date && <span>{item.date}</span>}
            {item.date && item.sizeBytes ? <span> · </span> : null}
            {item.sizeBytes ? <span>{formatMediaFileSize(item.sizeBytes)}</span> : null}
          </p>
        )}
      </div>
    </div>
  );
}

export default function FolderVideosView({
  event,
  categoryName,
  onBack,
  onOpenVideo,
  backButtonLabel,
}: FolderVideosViewProps) {
  const [videoSearch, setVideoSearch] = useState("");
  const [sortMode, setSortMode] = useState<MediaSortMode>("random");

  const videos = useMemo(
    () => event.items.filter((item) => item.type === "video"),
    [event.items]
  );

  const videosSignature = useMemo(
    () => videos.map((v) => v.id).join("|"),
    [videos]
  );

  const [randomizedVideos, setRandomizedVideos] = useState<MediaItem[]>(() =>
    shuffleMediaItems(videos)
  );
  const lastEventIdRef = useRef(event.id);
  const lastSignatureRef = useRef(videosSignature);

  useEffect(() => {
    if (lastEventIdRef.current !== event.id) {
      lastEventIdRef.current = event.id;
      lastSignatureRef.current = videosSignature;
      setSortMode("random");
      setRandomizedVideos(shuffleMediaItems(videos));
    } else if (lastSignatureRef.current !== videosSignature) {
      lastSignatureRef.current = videosSignature;
      setRandomizedVideos(shuffleMediaItems(videos));
    }
  }, [event.id, videos, videosSignature]);

  const handleReshuffle = () => {
    setSortMode("random");
    setRandomizedVideos(shuffleMediaItems(videos));
  };

  const orderedVideos = useMemo(
    () => sortMediaItems(videos, sortMode, randomizedVideos),
    [videos, sortMode, randomizedVideos]
  );

  const filteredVideos = useMemo(() => {
    return orderedVideos.filter((item) => {
      if (!videoSearch.trim()) return true;
      const q = videoSearch.toLowerCase();
      return item.title.toLowerCase().includes(q) || item.filename.toLowerCase().includes(q);
    });
  }, [orderedVideos, videoSearch]);

  return (
    <div className="space-y-8 animate-in fade-in">
      {/* Editorial Video Album Header */}
      <div className="relative z-20 pb-6 border-b border-zinc-900/10 dark:border-white/10">
        <div className="flex flex-col gap-5">
          {/* Back Link & Full-Width 1-Line Title Above Options */}
          <div className="w-full min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-[#fafaf9] transition-colors duration-150 mb-3 group whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
              <span>{backButtonLabel || `Back to ${categoryName}`}</span>
            </button>

            <div className="flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-x-4 gap-y-1 min-w-0">
              <h1 className="font-display text-[28px] sm:text-[36px] font-semibold text-[#111317] dark:text-[#fafaf9] tracking-[-0.03em] leading-[1.1] truncate">
                {event.title}
              </h1>

              <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums whitespace-nowrap shrink-0">
                {event.formattedDate && (
                  <>
                    <span>{event.formattedDate}</span>
                    <span> · </span>
                  </>
                )}
                <span>
                  {videos.length.toLocaleString()} {videos.length === 1 ? "video" : "videos"}
                </span>
              </p>
            </div>
          </div>

          {/* Options Row */}
          <div className="flex flex-wrap items-center gap-2.5">
            {videos.length > 6 && (
              <div className="relative flex items-center w-44 sm:w-52">
                <input
                  type="text"
                  placeholder="Filter videos..."
                  value={videoSearch}
                  onChange={(e) => setVideoSearch(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 min-h-[38px] rounded-full text-[13px] bg-white dark:bg-white/[0.06] border border-zinc-900/15 dark:border-white/15 text-[#111317] dark:text-[#fafaf9] placeholder-zinc-400 dark:placeholder-zinc-500 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/20 outline-none transition-[border-color,box-shadow] duration-150"
                />
                <Search className="w-3.5 h-3.5 text-[#525866] dark:text-[#a8a29e] absolute left-3 pointer-events-none" />
                {videoSearch && (
                  <button
                    type="button"
                    onClick={() => setVideoSearch("")}
                    aria-label="Clear filter"
                    className="absolute right-2.5 text-[#525866] hover:text-[#111317] dark:text-[#a8a29e] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {videos.length > 1 && (
              <>
                <MediaSortMenu sortMode={sortMode} onSelectSort={setSortMode} />

                <button
                  type="button"
                  onClick={handleReshuffle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-full bg-white dark:bg-white/[0.06] hover:bg-zinc-50 dark:hover:bg-white/15 text-[#111317] dark:text-[#fafaf9] text-[13px] font-medium border border-zinc-900/15 dark:border-white/15 transition-[background-color,border-color] duration-150 cursor-pointer"
                  title="Shuffle video order"
                >
                  <Shuffle className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  <span className="hidden sm:inline">Shuffle</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Videos Thumbnail Grid */}
      {filteredVideos.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-9">
          {filteredVideos.map((item, index) => (
            <VideoItemCard
              key={item.id}
              item={item}
              onOpen={() => onOpenVideo(item, index, filteredVideos)}
            />
          ))}
        </div>
      ) : (
        <div className="p-12 text-center bg-white dark:bg-[#121216] rounded-3xl border border-zinc-900/10 dark:border-white/10 max-w-md mx-auto my-8">
          <Film className="w-10 h-10 text-zinc-400 dark:text-zinc-600 mx-auto mb-3" />
          <h3 className="font-display font-semibold text-[22px] text-[#111317] dark:text-[#fafaf9]">
            No matching videos
          </h3>
          <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-1.5">
            {videoSearch
              ? `No videos matched "${videoSearch}".`
              : "This collection currently has no videos."}
          </p>
          {videoSearch && (
            <button
              type="button"
              onClick={() => setVideoSearch("")}
              className="mt-5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 cursor-pointer"
            >
              Clear filter
            </button>
          )}
        </div>
      )}
    </div>
  );
}
