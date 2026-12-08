"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { MediaItem } from "@/lib/types";
import { getMediaAlbumYearLabel } from "@/lib/random-media";
import {
  isAppleTouchDevice,
  isVideoAssetUrl,
  resolveCardThumbSrc,
} from "@/lib/media-display";
import { Play } from "lucide-react";

// Subtle, gentle cinematic motion presets (keeps full photo framing visible)
const AMBIENT_TRANSFORMS = [
  "scale-100 translate-x-0 translate-y-0",
  "scale-[1.02] -translate-x-0.5 translate-y-0",
  "scale-[1.02] translate-x-0.5 -translate-y-0.5",
  "scale-[1.01] -translate-x-0.5 -translate-y-0.5",
  "scale-[1.02] translate-x-0.5 translate-y-0.5",
  "scale-100 translate-x-0 translate-y-0",
];

const COVER_TRANSFORMS = [
  "scale-[1.02] translate-x-0 translate-y-0",
  "scale-[1.04] -translate-x-0.5 translate-y-0",
  "scale-[1.04] translate-x-0.5 translate-y-0",
  "scale-[1.03] translate-x-0 translate-y-0",
  "scale-[1.04] -translate-x-0.5 translate-y-0",
  "scale-[1.02] translate-x-0 translate-y-0",
];

// Helper to generate a Fisher-Yates shuffled copy of media items
function createShuffledPlaylist(items: MediaItem[]): MediaItem[] {
  if (items.length <= 1) return [...items];
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface SmoothCrossfadeProps {
  items: MediaItem[];
  intervalMs?: number;
  className?: string;
  fitMode?: "cover" | "contain-ambient" | "contain" | "adaptive";
  useThumbnails?: boolean;
  heroDisplayTier?: boolean;
  priority?: boolean;
  showVideoBadge?: boolean;
  showTitleOverlay?: boolean;
  brightnessClass?: string;
  staggerIndex?: number;
  staggerMs?: number;
  enableViewportObserver?: boolean;
  randomizeOrder?: boolean;
  onItemChange?: (item: MediaItem) => void;
}

function resolveDisplaySrc(
  item: MediaItem,
  useThumbnails: boolean,
  heroDisplayTier: boolean
): string {
  if (useThumbnails) {
    return resolveCardThumbSrc(item);
  }
  if (heroDisplayTier && item.type === "photo" && item.src && !isVideoAssetUrl(item.src)) {
    return `${item.src}${item.src.includes("?") ? "&" : "?"}w=1600`;
  }
  if (item.type === "video") {
    return resolveCardThumbSrc(item);
  }
  return isVideoAssetUrl(item.src) ? "" : item.src;
}

export default function SmoothCrossfadeImage({
  items,
  intervalMs = 5000,
  className = "",
  fitMode = "cover",
  useThumbnails = false,
  heroDisplayTier = false,
  priority = false,
  showVideoBadge = false,
  showTitleOverlay = false,
  brightnessClass = "brightness-100",
  staggerIndex,
  staggerMs,
  enableViewportObserver = true,
  randomizeOrder = true,
  onItemChange,
}: SmoothCrossfadeProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [appleTouch, setAppleTouch] = useState(false);
  const [isVisible, setIsVisible] = useState(() => priority || !enableViewportObserver);
  const [isDocVisible, setIsDocVisible] = useState(true);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [detectedPortraits, setDetectedPortraits] = useState<Record<string, boolean>>({});
  const transformList = fitMode === "contain-ambient" ? AMBIENT_TRANSFORMS : COVER_TRANSFORMS;

  // Never feed raw video URLs into <img> elements
  const safeItems = useMemo(() => {
    return items.filter((item) => Boolean(resolveDisplaySrc(item, useThumbnails, heroDisplayTier)));
  }, [items, useThumbnails, heroDisplayTier]);

  useEffect(() => {
    setAppleTouch(isAppleTouchDevice());
  }, []);

  // Respect OS/Browser prefers-reduced-motion setting
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Pause cycling when browser tab or screen is hidden
  useEffect(() => {
    const handleVisibility = () => {
      setIsDocVisible(!document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  // Maintain active randomized playlist
  const playlistRef = useRef<MediaItem[]>([]);
  if (playlistRef.current.length === 0 && safeItems.length > 0) {
    playlistRef.current = randomizeOrder ? createShuffledPlaylist(safeItems) : [...safeItems];
  }

  // Layer A and Layer B states for double-buffered crossfade (inactive layer unmounts after transition)
  const [layerA, setLayerA] = useState<{ item: MediaItem; transform: string } | null>(() => {
    const list = playlistRef.current.length > 0 ? playlistRef.current : safeItems;
    return list.length > 0 ? { item: list[0], transform: transformList[0] } : null;
  });
  const [layerB, setLayerB] = useState<{ item: MediaItem; transform: string } | null>(null);
  const [activeLayer, setActiveLayer] = useState<"A" | "B">("A");
  const activeLayerRef = useRef<"A" | "B">("A");
  const currentIndexRef = useRef(0);
  const onItemChangeRef = useRef(onItemChange);
  onItemChangeRef.current = onItemChange;

  // Sync / reshuffle when input items change
  useEffect(() => {
    if (safeItems.length > 0) {
      const newPlaylist = randomizeOrder ? createShuffledPlaylist(safeItems) : [...safeItems];
      playlistRef.current = newPlaylist;
      currentIndexRef.current = 0;
      activeLayerRef.current = "A";
      setLayerA({ item: newPlaylist[0], transform: transformList[0] });
      setLayerB(null);
      setActiveLayer("A");
      onItemChangeRef.current?.(newPlaylist[0]);
    } else {
      playlistRef.current = [];
      activeLayerRef.current = "A";
      setLayerA(null);
      setLayerB(null);
    }
  }, [safeItems, randomizeOrder, transformList]);

  // Unmount faded-out layer after the 1000ms CSS crossfade completes so GPU textures don't stay doubled
  useEffect(() => {
    if (prefersReducedMotion) return;
    const cleanupTimer = setTimeout(() => {
      if (activeLayer === "A") {
        setLayerB(null);
      } else {
        setLayerA(null);
      }
    }, 1150);
    return () => clearTimeout(cleanupTimer);
  }, [activeLayer, prefersReducedMotion]);

  // Mobile & Battery Optimization: Viewport IntersectionObserver
  // Pauses timer and animation loops when card is off-screen
  useEffect(() => {
    if (!enableViewportObserver) {
      setIsVisible(true);
      return;
    }
    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries[0]?.isIntersecting ?? true);
      },
      { rootMargin: "40px" }
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [enableViewportObserver]);

  // Double-buffered interval transition with Micro-Staggering & Bounded Preloading
  useEffect(() => {
    if (!isVisible || !isDocVisible || prefersReducedMotion || safeItems.length <= 1) return;

    const calculatedStagger =
      staggerMs !== undefined
        ? staggerMs
        : staggerIndex !== undefined
        ? (staggerIndex % 6) * 400
        : 0;

    let intervalId: NodeJS.Timeout | null = null;

    const startCycling = () => {
      intervalId = setInterval(() => {
        const playlist = playlistRef.current.length > 0 ? playlistRef.current : safeItems;
        if (playlist.length === 0) return;
        const nextIndex = (currentIndexRef.current + 1) % playlist.length;

        if (nextIndex === 0 && randomizeOrder && safeItems.length > 1) {
          playlistRef.current = createShuffledPlaylist(safeItems);
        }

        currentIndexRef.current = nextIndex;
        const currentList = playlistRef.current.length > 0 ? playlistRef.current : safeItems;
        const nextItem = currentList[nextIndex];
        const nextTransform =
          transformList[Math.floor(Math.random() * transformList.length)];

        // Only detach-preload on priority / hero images or desktop (avoid WebKit bitmap leaks on iPad cards)
        if ((!useThumbnails || priority || !appleTouch) && typeof Image !== "undefined") {
          const preloadIndex = (nextIndex + 1) % currentList.length;
          const preloadItem = currentList[preloadIndex];
          if (preloadItem) {
            const preloadSrc = resolveDisplaySrc(preloadItem, useThumbnails, heroDisplayTier);
            if (preloadSrc) {
              const preloader = new Image();
              preloader.decoding = "async";
              preloader.src = preloadSrc;
            }
          }
        }

        const nextLayer: "A" | "B" = activeLayerRef.current === "A" ? "B" : "A";
        activeLayerRef.current = nextLayer;
        if (nextLayer === "B") {
          setLayerB({ item: nextItem, transform: nextTransform });
        } else {
          setLayerA({ item: nextItem, transform: nextTransform });
        }
        setActiveLayer(nextLayer);

        onItemChangeRef.current?.(nextItem);
      }, intervalMs);
    };

    const initialTimer = setTimeout(startCycling, calculatedStagger);

    return () => {
      clearTimeout(initialTimer);
      if (intervalId) clearInterval(intervalId);
    };
  }, [
    isVisible,
    isDocVisible,
    prefersReducedMotion,
    safeItems,
    intervalMs,
    staggerIndex,
    staggerMs,
    useThumbnails,
    heroDisplayTier,
    priority,
    appleTouch,
    randomizeOrder,
    transformList,
  ]);

  const currentDisplayItem =
    activeLayer === "A" ? layerA?.item : layerB?.item || layerA?.item;

  if (!layerA && !layerB) {
    return <div ref={containerRef} className={`w-full h-full bg-slate-900 ${className}`} />;
  }

  const handleLoadDetectAspect = (itemId: string, e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      const isPort = img.naturalHeight > img.naturalWidth * 1.05;
      setDetectedPortraits((prev) =>
        prev[itemId] === isPort ? prev : { ...prev, [itemId]: isPort }
      );
    }
  };

  // Helper to render an image layer with the chosen fit mode
  const renderImageContent = (item: MediaItem, transform: string, isHighPriority = false) => {
    const src = resolveDisplaySrc(item, useThumbnails, heroDisplayTier);
    const thumbForBlur = resolveCardThumbSrc(item) || src;
    const isTransposed = item.rotation === 90 || item.rotation === 270;
    const isPortraitItem =
      item.aspectRatio === "portrait" ||
      detectedPortraits[item.id] === true ||
      isTransposed;

    const useAmbientPortraitFrame =
      fitMode === "contain-ambient" || (fitMode === "adaptive" && isPortraitItem);

    const motionClass = prefersReducedMotion
      ? ""
      : `transition-transform duration-[4500ms] ease-out ${
          isHighPriority ? "will-change-transform" : ""
        } ${transform}`;

    if (useAmbientPortraitFrame) {
      return (
        <div className="relative w-full h-full overflow-hidden flex items-center justify-center bg-slate-950">
          {thumbForBlur && (
            <img
              src={thumbForBlur}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
              style={item.rotation ? { transform: `scale(1.18) rotate(${item.rotation}deg)` } : undefined}
              className="absolute inset-0 w-full h-full object-cover filter blur-2xl scale-110 opacity-70 brightness-[0.65] pointer-events-none"
            />
          )}
          <div className={`relative z-10 w-full h-full flex items-center justify-center ${motionClass}`}>
            <img
              src={src}
              alt={item.title}
              loading={isHighPriority ? "eager" : "lazy"}
              {...({ fetchPriority: isHighPriority ? "high" : "auto" } as any)}
              decoding="async"
              onLoad={(e) => handleLoadDetectAspect(item.id, e)}
              onError={(e) => {
                const img = e.currentTarget;
                const fallback = resolveCardThumbSrc(item);
                if (fallback && img.src !== fallback) {
                  img.src = fallback;
                }
              }}
              style={item.rotation ? { transform: `rotate(${item.rotation}deg)` } : undefined}
              className={`max-w-full max-h-full w-full h-full object-contain filter ${brightnessClass} drop-shadow-[0_24px_48px_rgba(0,0,0,0.75)]`}
            />
          </div>
        </div>
      );
    }

    return (
      <div className={`w-full h-full min-w-full min-h-full ${motionClass}`}>
        <img
          src={src}
          alt={item.title}
          loading={isHighPriority ? "eager" : "lazy"}
          {...({ fetchPriority: isHighPriority ? "high" : "auto" } as any)}
          decoding="async"
          onLoad={(e) => handleLoadDetectAspect(item.id, e)}
          style={item.rotation ? { transform: `rotate(${item.rotation}deg)` } : undefined}
          onError={(e) => {
            const img = e.currentTarget;
            const fallback = resolveCardThumbSrc(item);
            if (fallback && img.src !== fallback) {
              img.src = fallback;
            }
          }}
          className={`w-full h-full min-w-full min-h-full ${
            fitMode === "contain" ? "object-contain" : "object-cover object-[50%_20%]"
          } filter ${brightnessClass}`}
        />
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none ${className}`}
    >
      {/* Layer A: Incoming renders at z-[5] opacity-100; Outgoing fades out on z-10 */}
      {layerA && (
        <div
          className={`absolute inset-0 w-full h-full transition-opacity duration-1000 ease-in-out ${
            activeLayer === "A" ? "opacity-100 z-[5]" : "opacity-0 z-10 pointer-events-none"
          }`}
        >
          {renderImageContent(layerA.item, layerA.transform, priority)}
        </div>
      )}

      {/* Layer B */}
      {layerB && (
        <div
          className={`absolute inset-0 w-full h-full transition-opacity duration-1000 ease-in-out ${
            activeLayer === "B" ? "opacity-100 z-[5]" : "opacity-0 z-10 pointer-events-none"
          }`}
        >
          {renderImageContent(layerB.item, layerB.transform, false)}
        </div>
      )}

      {/* Video Play Badge */}
      {showVideoBadge && currentDisplayItem?.type === "video" && (
        <div className="absolute top-2 right-2 z-20 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/75 border border-white/20 text-white text-[9px] font-bold shadow-md transition-opacity duration-300">
          <Play className="w-2.5 h-2.5 fill-white" />
          <span>VIDEO</span>
        </div>
      )}

      {/* Bottom Album Name / Year Overlay */}
      {showTitleOverlay && currentDisplayItem && (() => {
        const { albumName, year } = getMediaAlbumYearLabel(currentDisplayItem);
        const showSeparateYear = Boolean(year && !albumName.includes(year));
        return (
          <div className="absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 py-2 flex items-center justify-between gap-2 text-left pointer-events-none">
            <span className="text-[10.5px] text-white/95 font-semibold truncate drop-shadow">
              {albumName}
            </span>
            {showSeparateYear && year && (
              <span className="text-[9.5px] text-amber-200/95 font-bold shrink-0 px-1.5 py-0.5 rounded bg-black/55 border border-white/15 tabular-nums">
                {year}
              </span>
            )}
          </div>
        );
      })()}
    </div>
  );
}
