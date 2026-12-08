"use client";

import React, { useState, useEffect, memo } from "react";
import { MediaItem } from "@/lib/types";
import { Play, Maximize2, Image as ImageIcon, Film, RotateCw } from "lucide-react";
import { usePortfolio } from "@/components/PortfolioProvider";
import { resolveCardThumbSrc } from "@/lib/media-display";

interface MediaCardProps {
  item: MediaItem;
  onClick: () => void;
  aspectRatio?: "square" | "video" | "auto";
  priority?: boolean;
}

function MediaCard({
  item,
  onClick,
  aspectRatio = "video",
  priority = false,
}: MediaCardProps) {
  const { updateMediaRotation } = usePortfolio();
  const [isLoaded, setIsLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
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
    setImgError(false);
    setIsLoaded(false);
    setIsPortrait(item.aspectRatio === "portrait");
  }, [item.id, item.thumbSrc, item.src, item.aspectRatio]);

  useEffect(() => {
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
    setRotation(typeof item.rotation === "number" ? item.rotation : 0);
  }, [item.id, item.src, item.rotation]);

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

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setIsLoaded(true);
    const img = e.currentTarget;
    if (img.naturalHeight > img.naturalWidth) {
      setIsPortrait(true);
    }
  };

  const handleRotate = async (e: React.MouseEvent) => {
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
      console.error("[MediaCard] Failed to save rotation:", err);
    }
  };

  const aspectClass =
    aspectRatio === "square"
      ? "aspect-square"
      : aspectRatio === "video"
      ? "aspect-video"
      : "aspect-[4/3]";

  const isTransposed = rotation === 90 || rotation === 270;
  const isEffectivePortrait = isPortrait || isTransposed;
  const thumbRotation = rotation;

  const displayThumbSrc = resolveCardThumbSrc(item);
  const showImage = Boolean(displayThumbSrc) && !imgError;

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
      className={`card-hover-glow group relative overflow-hidden rounded-2xl bg-slate-950 border border-slate-200/60 dark:border-white/15 cursor-pointer select-none hover:-translate-y-1.5 hover:scale-[1.015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-joy-400 ${aspectClass}`}
    >
      {/* Background skeleton / fallback */}
      {(!isLoaded || !showImage) && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 flex items-center justify-center">
          {item.type === "video" ? (
            <Film className="w-7 h-7 text-slate-500 opacity-60" />
          ) : (
            <ImageIcon className="w-6 h-6 text-slate-500 opacity-40" />
          )}
        </div>
      )}

      {/* Single Lightweight Image / Video Poster Thumbnail (no duplicate GPU blur layer) */}
      {showImage && (
        <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-slate-950">
          <img
            src={displayThumbSrc}
            alt={item.title}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            onLoad={handleImageLoad}
            onError={() => {
              setImgError(true);
              setIsLoaded(true);
            }}
            className={`transition-all duration-500 group-hover:scale-105 ${
              isLoaded ? "opacity-100" : "opacity-0"
            } ${
              isEffectivePortrait || thumbRotation !== 0
                ? "max-w-full max-h-full object-contain"
                : "w-full h-full object-cover"
            }`}
            style={thumbRotation !== 0 ? { transform: `rotate(${thumbRotation}deg)` } : undefined}
          />
        </div>
      )}

      {/* Video Indicator Tag */}
      {item.type === "video" && (
        <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/75 border border-white/20 text-white text-[11px] font-bold shadow-md">
          <Play className="w-3 h-3 fill-white" />
          <span>VIDEO</span>
        </div>
      )}

      {/* Quick Rotate Button */}
      <div className="absolute top-3 left-3 z-10 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
        <button
          type="button"
          onClick={handleRotate}
          className="p-1.5 rounded-full bg-black/75 hover:bg-black/95 text-white hover:text-joy-300 border border-white/20 transition-all hover:scale-105 active:scale-95 shadow-md flex items-center gap-1 text-[11px] font-semibold px-2.5 min-h-[32px]"
          title="Rotate 90° clockwise"
        >
          <RotateCw className="w-3 h-3" />
          <span className="hidden sm:inline">Rotate</span>
        </button>
      </div>

      {/* Hover Information Gradient Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-200 flex flex-col justify-end p-4 text-white pointer-events-none">
        <div className="flex items-end justify-between gap-2 transform translate-y-2 group-hover:translate-y-0 transition-transform duration-200">
          <div className="truncate">
            <span className="text-[10px] font-bold uppercase tracking-wider text-joy-300 block mb-0.5">
              {item.eventTitle}
            </span>
            <p className="font-semibold text-sm truncate text-white">{item.title}</p>
          </div>

          <div className="w-8 h-8 rounded-full bg-white/25 flex items-center justify-center text-white shrink-0">
            <Maximize2 className="w-4 h-4" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(MediaCard);
