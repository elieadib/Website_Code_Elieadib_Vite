"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import {
  ArrowLeft,
  Image as ImageIcon,
  Play,
  Maximize2,
  Search,
  X,
  Film,
  Shuffle,
  RotateCw,
  LayoutGrid,
  LayoutDashboard,
  BookOpen,
} from "lucide-react";
import MediaSortMenu, {
  MediaSortMode,
  shuffleMediaItems,
  sortMediaItems,
  formatMediaFileSize,
} from "@/components/MediaSortMenu";
import { usePortfolio } from "@/components/PortfolioProvider";
import { resolveCardThumbSrc } from "@/lib/media-display";

export type GridAspectMode = "square" | "natural" | "editorial";

interface AlbumPhotosViewProps {
  event: EventFolder;
  categoryName: string;
  onBack: () => void;
  onOpenPhoto: (item: MediaItem, index: number, itemsList?: MediaItem[]) => void;
  onStartSlideshow: (itemsList?: MediaItem[]) => void;
  accentColor?: string;
}

// Interactive Media Card for Album Grid (Photos and Videos)
function AlbumMediaCard({
  item,
  index,
  gridAspect,
  onClick,
}: {
  item: MediaItem;
  index: number;
  gridAspect: GridAspectMode;
  onClick: () => void;
}) {
  const { updateMediaRotation } = usePortfolio();
  const [isHovered, setIsHovered] = useState(false);
  const [gifLoaded, setGifLoaded] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [detectedPortrait, setDetectedPortrait] = useState<boolean>(
    item.aspectRatio === "portrait"
  );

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
    setDetectedPortrait(item.aspectRatio === "portrait");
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
      console.error("[AlbumMediaCard] Failed to save rotation:", err);
    }
  };

  const isVideo = item.type === "video";
  const thumbUrl = resolveCardThumbSrc(item);
  const fullUrl = item.src;
  const displayUrl =
    gridAspect === "editorial" && !isVideo && fullUrl
      ? `${fullUrl}${fullUrl.includes("?") ? "&" : "?"}w=1600`
      : thumbUrl;
  const previewVideoUrl = item.previewVideoSrc;
  const gifUrl = item.gifSrc;

  const isRotatedQuarter = rotation % 180 !== 0;
  const isEffectivePortrait = isRotatedQuarter ? !detectedPortrait : detectedPortrait;

  if (gridAspect === "editorial") {
    const slot = index % 5;
    const editorialSpanClass =
      slot === 0
        ? "md:col-span-8"
        : slot === 1
        ? "md:col-span-4"
        : slot === 2 || slot === 3
        ? "md:col-span-6"
        : "md:col-span-12";

    const editorialFrameAspect =
      slot === 0
        ? "aspect-[16/10]"
        : slot === 1
        ? "aspect-[4/5] md:aspect-auto md:h-full md:min-h-[340px]"
        : slot === 2 || slot === 3
        ? "aspect-[4/3]"
        : "aspect-[16/9] max-h-[72vh]";

    return (
      <figure
        role="button"
        tabIndex={0}
        aria-label={`Open ${item.title}`}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick();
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
          containIntrinsicSize: "480px 380px",
        }}
        className={`scroll-reveal-card group flex flex-col cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-2xl ${editorialSpanClass}`}
      >
        <div
          className={`card-hover-glow relative w-full ${editorialFrameAspect} rounded-2xl bg-zinc-900 border border-zinc-900/10 dark:border-white/10 overflow-hidden`}
        >
          <div className="w-full h-full overflow-hidden group-hover:scale-[1.02] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-center bg-zinc-950">
            {displayUrl ? (
              <img
                src={displayUrl}
                alt={item.title}
                loading="lazy"
                decoding="async"
                style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
                onLoad={(e) => {
                  setImgLoaded(true);
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setDetectedPortrait(img.naturalHeight > img.naturalWidth * 1.08);
                  }
                }}
                className={`w-full h-full object-cover object-[50%_20%] transition-opacity duration-200 ${
                  imgLoaded ? "opacity-100" : "opacity-40"
                }`}
                onError={(e) => {
                  const img = e.target as HTMLImageElement;
                  if (thumbUrl && img.src !== thumbUrl) {
                    img.src = thumbUrl;
                  } else if (
                    fullUrl &&
                    !fullUrl.toLowerCase().endsWith(".mp4") &&
                    !fullUrl.toLowerCase().endsWith(".mov") &&
                    img.src !== fullUrl
                  ) {
                    img.src = fullUrl;
                  }
                }}
              />
            ) : (
              <Film className="w-8 h-8 text-zinc-600 opacity-50" />
            )}
          </div>

          {/* 4s Muted MP4 Hover Preview */}
          {isVideo && isHovered && previewVideoUrl ? (
            <video
              src={previewVideoUrl}
              autoPlay
              loop
              muted
              playsInline
              preload="metadata"
              onCanPlay={() => setPreviewReady(true)}
              style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
              className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 ${
                previewReady ? "opacity-100" : "opacity-0"
              }`}
            />
          ) : isVideo && isHovered && gifUrl ? (
            <img
              src={gifUrl}
              alt=""
              aria-hidden="true"
              decoding="async"
              style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
              onLoad={() => setGifLoaded(true)}
              className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 ${
                gifLoaded ? "opacity-100" : "opacity-0"
              }`}
            />
          ) : null}

          {/* Quick Rotate Button (Hover Only) */}
          <div className="absolute top-3 left-3 z-20 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
            <button
              type="button"
              onClick={handleQuickRotate}
              className="w-8 h-8 rounded-full bg-black/70 hover:bg-black/90 text-white hover:text-amber-300 backdrop-blur-md border border-white/20 flex items-center justify-center transition-[transform,color,background-color] duration-150 active:scale-95 cursor-pointer"
              title="Rotate 90° clockwise"
              aria-label={`Rotate ${item.title} 90 degrees`}
            >
              <RotateCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Minimal Video Play Cue */}
          {isVideo && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div
                className={`w-12 h-12 rounded-full bg-black/65 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-[transform,opacity] duration-200 ${
                  isHovered && (previewReady || gifLoaded)
                    ? "scale-75 opacity-0"
                    : isHovered
                    ? "scale-105 opacity-100"
                    : "scale-95 opacity-90"
                }`}
              >
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </div>
            </div>
          )}
        </div>

        {/* Clean Photobook Caption Below Plate */}
        <figcaption className="pt-3 px-0.5 flex items-baseline justify-between gap-4 text-[13px]">
          <span className="font-medium text-[#111317] dark:text-[#fafaf9] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors duration-150 truncate">
            {item.title}
          </span>
          {(item.date || item.sizeBytes) && (
            <span className="text-[#525866] dark:text-[#a8a29e] shrink-0 tabular-nums">
              {item.date}
              {item.date && item.sizeBytes ? " · " : ""}
              {item.sizeBytes ? formatMediaFileSize(item.sizeBytes) : ""}
            </span>
          )}
        </figcaption>
      </figure>
    );
  }

  const shapeClass =
    gridAspect === "natural"
      ? isEffectivePortrait
        ? "row-span-2 aspect-[3/4] sm:aspect-auto sm:h-full min-h-[260px]"
        : "aspect-[4/3] sm:aspect-auto sm:h-full min-h-[180px]"
      : "aspect-square";

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Open ${item.title}`}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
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
        containIntrinsicSize: "220px 220px",
      }}
      className={`scroll-reveal-card card-hover-glow group relative ${shapeClass} rounded-xl bg-zinc-900 border border-zinc-900/10 dark:border-white/10 overflow-hidden cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500`}
    >
      {/* Thumbnail Image with fast async decoding & lazy loading */}
      <div className="w-full h-full overflow-hidden group-hover:scale-[1.03] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-center bg-zinc-950">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
            onLoad={(e) => {
              setImgLoaded(true);
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setDetectedPortrait(img.naturalHeight > img.naturalWidth * 1.08);
              }
            }}
            className={`w-full h-full object-cover object-[50%_20%] transition-opacity duration-200 ${
              imgLoaded ? "opacity-100" : "opacity-40"
            }`}
            onError={(e) => {
              const img = e.target as HTMLImageElement;
              if (
                fullUrl &&
                !fullUrl.toLowerCase().endsWith(".mp4") &&
                !fullUrl.toLowerCase().endsWith(".mov") &&
                img.src !== fullUrl
              ) {
                img.src = fullUrl;
              }
            }}
          />
        ) : (
          <Film className="w-7 h-7 text-zinc-600 opacity-50" />
        )}
      </div>

      {/* Hardware-accelerated 4s Muted MP4 Hover Micro-Preview */}
      {isVideo && isHovered && previewVideoUrl ? (
        <video
          src={previewVideoUrl}
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          onCanPlay={() => setPreviewReady(true)}
          style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
          className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 ${
            previewReady ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : isVideo && isHovered && gifUrl ? (
        <img
          src={gifUrl}
          alt=""
          aria-hidden="true"
          decoding="async"
          style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
          onLoad={() => setGifLoaded(true)}
          className={`absolute inset-0 w-full h-full object-cover object-[50%_20%] pointer-events-none transition-opacity duration-200 ${
            gifLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}

      {/* Quick Rotate Button (Hover Only) */}
      <div className="absolute top-2.5 left-2.5 z-20 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
        <button
          type="button"
          onClick={handleQuickRotate}
          className="w-8 h-8 rounded-full bg-black/70 hover:bg-black/90 text-white hover:text-amber-300 backdrop-blur-md border border-white/20 flex items-center justify-center transition-[transform,color,background-color] duration-150 active:scale-95 cursor-pointer"
          title="Rotate 90° clockwise"
          aria-label={`Rotate ${item.title} 90 degrees`}
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Minimal Video Play Cue (No Decorative Pill Chrome) */}
      {isVideo && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div
            className={`w-10 h-10 rounded-full bg-black/65 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-[transform,opacity] duration-200 ${
              isHovered && (previewReady || gifLoaded)
                ? "scale-75 opacity-0"
                : isHovered
                ? "scale-105 opacity-100"
                : "scale-95 opacity-90"
            }`}
          >
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </div>
        </div>
      )}

      {/* Subtle Hover Gradient & Metadata */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-between p-3 pointer-events-none">
        <div className="self-end">
          {!isVideo && (
            <div className="w-7 h-7 rounded-full bg-black/55 border border-white/20 backdrop-blur-md flex items-center justify-center text-white">
              <Maximize2 className="w-3.5 h-3.5" />
            </div>
          )}
        </div>

        <div className="min-w-0">
          <p className="text-[13px] font-medium text-white truncate">
            {item.title}
          </p>
          {(item.date || item.sizeBytes) && (
            <p className="text-[12px] text-white/80 truncate flex items-center gap-1 mt-0.5 tabular-nums">
              {item.date && <span className="truncate">{item.date}</span>}
              {item.date && item.sizeBytes ? <span>·</span> : null}
              {item.sizeBytes ? <span className="shrink-0">{formatMediaFileSize(item.sizeBytes)}</span> : null}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AlbumPhotosView({
  event,
  categoryName,
  onBack,
  onOpenPhoto,
  onStartSlideshow,
}: AlbumPhotosViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<"all" | "photo" | "video">("all");
  const [sortMode, setSortMode] = useState<MediaSortMode>("random");
  const [gridAspect, setGridAspect] = useState<GridAspectMode>("editorial");
  const [visibleCount, setVisibleCount] = useState(48);
  const observerTarget = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("portfolio_grid_aspect_v2");
      if (saved === "natural" || saved === "square" || saved === "editorial") {
        setGridAspect(saved);
      }
    } catch {}
  }, []);

  const handleSelectGridAspect = (next: GridAspectMode) => {
    setGridAspect(next);
    try {
      localStorage.setItem("portfolio_grid_aspect_v2", next);
    } catch {}
  };

  // Randomize photo & video assets whenever the album or its item set changes
  const itemsSignature = useMemo(
    () => event.items.map((i) => i.id).join("|"),
    [event.items]
  );
  const [randomizedItems, setRandomizedItems] = useState<MediaItem[]>(() => shuffleMediaItems(event.items));
  const lastEventIdRef = useRef(event.id);
  const lastSignatureRef = useRef(itemsSignature);

  useEffect(() => {
    if (lastEventIdRef.current !== event.id) {
      lastEventIdRef.current = event.id;
      lastSignatureRef.current = itemsSignature;
      setSortMode("random");
      setRandomizedItems(shuffleMediaItems(event.items));
      setVisibleCount(48);
    } else if (lastSignatureRef.current !== itemsSignature) {
      lastSignatureRef.current = itemsSignature;
      setRandomizedItems(shuffleMediaItems(event.items));
    }
  }, [event.id, event.items, itemsSignature]);

  const handleSelectSort = (mode: MediaSortMode) => {
    setSortMode(mode);
    setVisibleCount(48);
  };

  const handleReshuffle = () => {
    setSortMode("random");
    setRandomizedItems(shuffleMediaItems(event.items));
    setVisibleCount(48);
  };

  const totalPhotos = event.items.filter((i) => i.type === "photo").length;
  const totalVideos = event.items.filter((i) => i.type === "video").length;
  const hasMixedMedia = totalPhotos > 0 && totalVideos > 0;

  const orderedItems = useMemo(() => {
    return sortMediaItems(event.items, sortMode, randomizedItems);
  }, [event.items, sortMode, randomizedItems]);

  const filteredItems = useMemo(() => {
    return orderedItems.filter((item) => {
      if (filterType !== "all" && item.type !== filterType) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return item.title.toLowerCase().includes(q) || item.filename.toLowerCase().includes(q);
    });
  }, [orderedItems, filterType, searchQuery]);

  useEffect(() => {
    setVisibleCount(48);
  }, [searchQuery, filterType, event.id]);

  useEffect(() => {
    if (searchQuery || visibleCount >= filteredItems.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + 48, filteredItems.length));
        }
      },
      { rootMargin: "600px 0px" }
    );

    const currentTarget = observerTarget.current;
    if (currentTarget) {
      observer.observe(currentTarget);
    }

    return () => {
      if (currentTarget) {
        observer.unobserve(currentTarget);
      }
    };
  }, [searchQuery, visibleCount, filteredItems.length]);

  const displayedItems = searchQuery ? filteredItems : filteredItems.slice(0, visibleCount);
  const hasMore = !searchQuery && visibleCount < filteredItems.length;

  return (
    <div className="space-y-8 animate-in fade-in">
      {/* Editorial Album Header: Full-Width 1-Line Title Above Options Toolbar */}
      <div className="relative z-20 pb-6 border-b border-zinc-900/10 dark:border-white/10">
        <div className="flex flex-col gap-5">
          {/* Back Button & Full-Width 1-Line Album Title */}
          <div className="w-full min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 text-[13px] font-medium text-[#525866] dark:text-[#a8a29e] hover:text-amber-600 dark:hover:text-amber-400 transition-colors duration-150 mb-3 group cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0 group-hover:-translate-x-0.5 transition-transform duration-150" />
              <span>Back to {categoryName}</span>
            </button>

            <div className="flex flex-wrap sm:flex-nowrap items-baseline gap-x-4 gap-y-1 min-w-0">
              <h1 className="font-display text-[28px] sm:text-[36px] font-semibold text-[#111317] dark:text-[#fafaf9] tracking-[-0.025em] leading-[1.1] truncate">
                {event.displayAge || event.title}
              </h1>

              {(event.formattedDate || event.subtitle || (event.displayAge && event.displayAge !== event.title)) && (
                <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] whitespace-nowrap shrink-0 tabular-nums">
                  {event.formattedDate && <span>{event.formattedDate}</span>}
                  {event.formattedDate && (event.subtitle || (event.displayAge && event.displayAge !== event.title)) && (
                    <span className="mx-2 opacity-50">·</span>
                  )}
                  {(event.subtitle || (event.displayAge && event.displayAge !== event.title)) && (
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      {event.subtitle || event.title}
                    </span>
                  )}
                </p>
              )}
            </div>
          </div>

          {/* Options Toolbar Row */}
          <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-zinc-900/10 dark:border-white/10">
            {/* Connected Segmented Control: Media Type */}
            {hasMixedMedia && (
              <div
                role="tablist"
                aria-label="Filter media type"
                className="inline-flex items-center bg-zinc-900/[0.06] dark:bg-white/[0.07] rounded-full p-1 border border-zinc-900/10 dark:border-white/10 text-[13px] font-medium tabular-nums"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterType === "all"}
                  onClick={() => setFilterType("all")}
                  className={`px-3 py-1 rounded-full transition-[background-color,color] duration-150 cursor-pointer ${
                    filterType === "all"
                      ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                      : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                  }`}
                >
                  All ({event.items.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterType === "photo"}
                  onClick={() => setFilterType("photo")}
                  className={`px-3 py-1 rounded-full transition-[background-color,color] duration-150 cursor-pointer ${
                    filterType === "photo"
                      ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                      : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                  }`}
                >
                  Photos ({totalPhotos})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filterType === "video"}
                  onClick={() => setFilterType("video")}
                  className={`px-3 py-1 rounded-full transition-[background-color,color] duration-150 cursor-pointer ${
                    filterType === "video"
                      ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                      : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                  }`}
                >
                  Videos ({totalVideos})
                </button>
              </div>
            )}

            {/* Filter Search inside album */}
            {event.items.length > 6 && (
              <div className="relative flex items-center w-40 sm:w-48">
                <input
                  type="text"
                  placeholder="Filter items..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-7 py-2 rounded-full text-[13px] bg-white/90 dark:bg-white/[0.07] border border-zinc-900/12 dark:border-white/12 text-[#111317] dark:text-[#fafaf9] placeholder-[#525866] dark:placeholder-[#a8a29e] focus:border-amber-500 focus:ring-2 focus:ring-amber-500/25 outline-none transition-[border-color,box-shadow] duration-150"
                />
                <Search className="w-3.5 h-3.5 text-[#525866] dark:text-[#a8a29e] absolute left-3 pointer-events-none" />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear filter"
                    className="absolute right-2.5 text-[#525866] hover:text-[#111317] dark:text-[#a8a29e] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Connected Segmented Control: Editorial vs Bento vs Square */}
            {event.items.length > 1 && (
              <div
                role="group"
                aria-label="Gallery layout mode"
                className="inline-flex items-center bg-zinc-900/[0.06] dark:bg-white/[0.07] rounded-full p-1 border border-zinc-900/10 dark:border-white/10 text-[13px] font-medium"
              >
                <button
                  type="button"
                  aria-pressed={gridAspect === "editorial"}
                  onClick={() => handleSelectGridAspect("editorial")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-[background-color,color] duration-150 cursor-pointer ${
                    gridAspect === "editorial"
                      ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                      : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                  }`}
                  title="Magazine-style editorial photobook spreads"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Editorial</span>
                </button>
                <button
                  type="button"
                  aria-pressed={gridAspect === "natural"}
                  onClick={() => handleSelectGridAspect("natural")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-[background-color,color] duration-150 cursor-pointer ${
                    gridAspect === "natural"
                      ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                      : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                  }`}
                  title="Natural aspect bento grid"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Bento</span>
                </button>
                <button
                  type="button"
                  aria-pressed={gridAspect === "square"}
                  onClick={() => handleSelectGridAspect("square")}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-[background-color,color] duration-150 cursor-pointer ${
                    gridAspect === "square"
                      ? "bg-white dark:bg-[#fafaf9] text-[#111317] shadow-sm font-semibold"
                      : "text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white"
                  }`}
                  title="Uniform square grid"
                >
                  <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Square</span>
                </button>
              </div>
            )}

            {/* Sort + Shuffle */}
            {event.items.length > 1 && (
              <>
                <MediaSortMenu sortMode={sortMode} onSelectSort={handleSelectSort} />

                <button
                  type="button"
                  onClick={handleReshuffle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/90 hover:bg-white dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-[#111317] dark:text-[#fafaf9] border border-zinc-900/12 dark:border-white/14 text-[13px] font-medium transition-[background-color,border-color] duration-150 cursor-pointer"
                  title="Shuffle photo and video order"
                >
                  <Shuffle className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  <span className="hidden sm:inline">Shuffle</span>
                </button>
              </>
            )}

            {/* Single Primary CTA: Slideshow */}
            <button
              type="button"
              onClick={() => onStartSlideshow(filteredItems.length > 0 ? filteredItems : orderedItems)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 cursor-pointer ml-auto"
              title="Start full-screen slideshow"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Slideshow</span>
            </button>
          </div>
        </div>
      </div>

      {/* Media Items Thumbnail Grid */}
      {displayedItems.length > 0 ? (
        <>
          <div
            className={
              gridAspect === "editorial"
                ? "grid grid-cols-1 md:grid-cols-12 gap-x-6 gap-y-10"
                : gridAspect === "natural"
                ? "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 auto-rows-[190px] grid-flow-dense gap-3 sm:gap-4"
                : "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4"
            }
          >
            {displayedItems.map((item, index) => {
              const fullIndex = filteredItems.findIndex((i) => i.id === item.id);
              return (
                <AlbumMediaCard
                  key={item.id}
                  item={item}
                  index={index}
                  gridAspect={gridAspect}
                  onClick={() => onOpenPhoto(item, fullIndex >= 0 ? fullIndex : index, filteredItems)}
                />
              );
            })}
          </div>

          {hasMore && (
            <div
              ref={observerTarget}
              className="py-8 flex flex-col items-center justify-center gap-2"
            >
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => Math.min(prev + 48, filteredItems.length))}
                className="px-5 py-2.5 rounded-full bg-white dark:bg-[#121216] hover:bg-zinc-50 dark:hover:bg-[#1a1a20] border border-zinc-900/12 dark:border-white/14 text-[13px] font-medium text-[#111317] dark:text-[#fafaf9] transition-colors duration-150 cursor-pointer tabular-nums"
              >
                Load more media ({filteredItems.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="py-16 text-center max-w-md mx-auto">
          <ImageIcon className="w-10 h-10 text-[#525866] dark:text-[#a8a29e] mx-auto mb-3 opacity-50" />
          <h3 className="font-display font-semibold text-[20px] text-[#111317] dark:text-[#fafaf9]">
            No matching media
          </h3>
          <p className="text-[15px] text-[#525866] dark:text-[#a8a29e] mt-1">
            {searchQuery
              ? `No items matched "${searchQuery}".`
              : "This album currently has no media items for this filter."}
          </p>
          {(searchQuery || filterType !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setFilterType("all");
              }}
              className="mt-5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
