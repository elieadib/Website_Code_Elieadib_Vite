"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import VideoPlayer from "./VideoPlayer";
import LightboxPeopleTagging from "./faces/LightboxPeopleTagging";
import { useBackgroundMusic } from "./BackgroundMusicProvider";
import { usePortfolio } from "./PortfolioProvider";
import {
  isAppleTouchDevice,
  resolveCardThumbSrc,
  resolveLightboxDisplaySrc,
} from "@/lib/media-display";
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Download,
  Share2,
  Info,
  Image as ImageIcon,
  Video,
  Play,
  Pause,
  Check,
} from "lucide-react";

interface LightboxModalProps {
  items: MediaItem[];
  initialIndex: number;
  event?: EventFolder | null;
  isOpen: boolean;
  onClose: () => void;
  initialSlideshow?: boolean;
  onItemChange?: (item: MediaItem, index: number) => void;
  allowOverSearch?: boolean;
}

export default function LightboxModal({
  items,
  initialIndex,
  event,
  isOpen,
  onClose,
  initialSlideshow = false,
  onItemChange,
  allowOverSearch = false,
}: LightboxModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingPan, setIsDraggingPan] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [isSlideshow, setIsSlideshow] = useState(initialSlideshow);
  const [fullImgLoaded, setFullImgLoaded] = useState(false);
  const [navDirection, setNavDirection] = useState<"next" | "prev" | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [appleTouch, setAppleTouch] = useState(false);

  const activeThumbRef = useRef<HTMLButtonElement | null>(null);
  const fullImgRef = useRef<HTMLImageElement | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    setAppleTouch(isAppleTouchDevice());
  }, []);

  const { updateMediaRotation, isSearchOpen } = usePortfolio();
  const { pauseMusic } = useBackgroundMusic();

  const onItemChangeRef = useRef(onItemChange);
  onItemChangeRef.current = onItemChange;
  const wasOpenRef = useRef(false);
  const lastInitialIndexRef = useRef(initialIndex);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const getItemRotation = useCallback((item: MediaItem | null) => {
    if (!item) return 0;
    if (typeof window !== "undefined") {
      try {
        const cached =
          (item.id ? localStorage.getItem(`media_rot_${item.id}`) : null) ||
          localStorage.getItem(`media_rot_${item.src}`);
        if (cached !== null) {
          const val = parseInt(cached, 10);
          if (!isNaN(val)) return val;
        }
      } catch {}
    }
    return item.rotation || 0;
  }, []);

  const [activeRotation, setActiveRotation] = useState<number>(() =>
    getItemRotation(items[initialIndex] || null)
  );

  // Sync initialIndex and slideshow mode ONLY when opening or when initialIndex explicitly changes
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    const justOpened = !wasOpenRef.current;
    const initialChanged = lastInitialIndexRef.current !== initialIndex;
    wasOpenRef.current = true;
    lastInitialIndexRef.current = initialIndex;

    if (justOpened || initialChanged) {
      const safeIdx = Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)));
      setCurrentIndex(safeIdx);
      setZoomLevel(1);
      setPanOffset({ x: 0, y: 0 });
      setNavDirection(null);
      setIsSlideshow(initialSlideshow);
      setActiveRotation(getItemRotation(items[safeIdx] || null));
    } else if (items.length > 0 && currentIndex >= items.length) {
      const clamped = items.length - 1;
      setCurrentIndex(clamped);
      setActiveRotation(getItemRotation(items[clamped] || null));
    }
  }, [initialIndex, isOpen, initialSlideshow, items, currentIndex, getItemRotation]);

  const currentItem = items[currentIndex] || null;

  // Reset progressive fullImgLoaded when currentItem changes
  useEffect(() => {
    if (!currentItem || currentItem.type !== "photo") {
      setFullImgLoaded(false);
      return;
    }
    if (fullImgRef.current && fullImgRef.current.complete && fullImgRef.current.naturalWidth > 0) {
      setFullImgLoaded(true);
    } else {
      setFullImgLoaded(false);
    }
  }, [currentItem?.id, currentItem?.src, currentItem?.type]);

  // Auto-center active thumbnail in filmstrip
  useEffect(() => {
    if (!isOpen || !activeThumbRef.current) return;
    try {
      activeThumbRef.current.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    } catch {}
  }, [isOpen, currentIndex]);

  // Reset pan offset whenever zoom returns to 1x
  useEffect(() => {
    if (zoomLevel <= 1) {
      setPanOffset({ x: 0, y: 0 });
    }
  }, [zoomLevel]);

  // Preload adjacent photos safely (limit concurrent decodes on iPad/iOS WebKit)
  useEffect(() => {
    if (!isOpen || items.length <= 1 || typeof Image === "undefined") return;
    const nextIdx = (currentIndex + 1) % items.length;
    const prevIdx = (currentIndex - 1 + items.length) % items.length;

    const nextItem = items[nextIdx];
    if (nextItem && nextItem.type === "photo") {
      const nextImg = new Image();
      nextImg.decoding = "async";
      nextImg.src = resolveLightboxDisplaySrc(nextItem, appleTouch);
    }

    if (!appleTouch) {
      const prevItem = items[prevIdx];
      if (prevItem && prevItem.type === "photo") {
        const prevImg = new Image();
        prevImg.decoding = "async";
        prevImg.src = resolveLightboxDisplaySrc(prevItem, false);
      }
    }
  }, [isOpen, currentIndex, items, appleTouch]);

  // Automatically pause background music whenever a video item is active
  useEffect(() => {
    if (isOpen && currentItem?.type === "video") {
      pauseMusic();
    }
  }, [isOpen, currentItem, pauseMusic]);

  // Notify parent on active item change for URL synchronization
  useEffect(() => {
    if (isOpen && currentItem) {
      onItemChangeRef.current?.(currentItem, currentIndex);
    }
  }, [isOpen, currentIndex, currentItem?.id, currentItem?.src]);

  const handlePrev = useCallback(() => {
    if (items.length <= 1) return;
    const nextIdx = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
    setNavDirection("prev");
    setCurrentIndex(nextIdx);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setActiveRotation(getItemRotation(items[nextIdx] || null));
  }, [items, currentIndex, getItemRotation]);

  const handleNext = useCallback(() => {
    if (items.length <= 1) return;
    const nextIdx = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
    setNavDirection("next");
    setCurrentIndex(nextIdx);
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setActiveRotation(getItemRotation(items[nextIdx] || null));
  }, [items, currentIndex, getItemRotation]);

  const handleRotate = useCallback(
    async (direction: "cw" | "ccw" = "cw") => {
      if (!currentItem) return;
      const step = direction === "cw" ? 90 : -90;
      const next = ((activeRotation + step) % 360 + 360) % 360;
      setActiveRotation(next);
      currentItem.rotation = next;

      if (typeof window !== "undefined") {
        try {
          if (next === 0) {
            if (currentItem.id) localStorage.removeItem(`media_rot_${currentItem.id}`);
            localStorage.removeItem(`media_rot_${currentItem.src}`);
          } else {
            if (currentItem.id) localStorage.setItem(`media_rot_${currentItem.id}`, String(next));
            localStorage.setItem(`media_rot_${currentItem.src}`, String(next));
          }
          window.dispatchEvent(
            new CustomEvent("media-rotation-updated", {
              detail: { id: currentItem.id, filename: currentItem.filename, rotation: next },
            })
          );
        } catch {}
      }

      updateMediaRotation(currentItem.id, currentItem.filename, next);

      const key = currentItem.id || currentItem.filename || currentItem.src.split("/").pop();
      if (key) {
        fetch("/api/media/rotate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key,
            id: currentItem.id,
            filename: currentItem.filename,
            rotation: next,
          }),
        }).catch(() => {});
      }
    },
    [currentItem, activeRotation, updateMediaRotation]
  );

  const handleResetRotation = useCallback(async () => {
    if (!currentItem) return;
    setActiveRotation(0);
    currentItem.rotation = 0;

    if (typeof window !== "undefined") {
      try {
        if (currentItem.id) localStorage.removeItem(`media_rot_${currentItem.id}`);
        localStorage.removeItem(`media_rot_${currentItem.src}`);
        window.dispatchEvent(
          new CustomEvent("media-rotation-updated", {
            detail: { id: currentItem.id, filename: currentItem.filename, rotation: 0 },
          })
        );
      } catch {}
    }

    updateMediaRotation(currentItem.id, currentItem.filename, 0);

    const key = currentItem.id || currentItem.filename || currentItem.src.split("/").pop();
    if (key) {
      fetch("/api/media/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key,
          id: currentItem.id,
          filename: currentItem.filename,
          rotation: 0,
        }),
      }).catch(() => {});
    }
  }, [currentItem, updateMediaRotation]);

  // Slideshow auto-advance timer for photos
  useEffect(() => {
    if (!isOpen || !isSlideshow || items.length <= 1) return;
    if (currentItem?.type === "video") return;

    const timer = setInterval(() => {
      handleNext();
    }, 4000);

    return () => clearInterval(timer);
  }, [isOpen, isSlideshow, items.length, handleNext, currentItem]);

  // Body scroll lock isolated from keyboard listener and restoring original overflow
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen || (isSearchOpen && !allowOverSearch)) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditable) return;

      if (e.key === "Escape") {
        onClose();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (currentItem?.type === "video") {
        return;
      }

      if (e.key === "ArrowLeft") {
        handlePrev();
      } else if (e.key === "ArrowRight") {
        handleNext();
      } else if (e.key === "+" || e.key === "=") {
        setZoomLevel((prev) => Math.min(prev + 0.5, 4));
      } else if (e.key === "-") {
        setZoomLevel((prev) => Math.max(prev - 0.5, 1));
      } else if (e.key === "r" || e.key === "R") {
        if (e.shiftKey) {
          handleRotate("ccw");
        } else {
          handleRotate("cw");
        }
      } else if (e.key === "l" || e.key === "L") {
        handleRotate("ccw");
      } else if (e.key === "0") {
        handleResetRotation();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isSearchOpen, allowOverSearch, onClose, handlePrev, handleNext, handleRotate, handleResetRotation, currentItem]);

  // Touch & Pinch-Zoom & Pan Gestures (strictly isolated from range sliders & filmstrip)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const touchEndRef = useRef<{ x: number; y: number } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest('[data-no-swipe="true"]') ||
      target?.closest('input[type="range"]') ||
      target?.closest("button") ||
      target?.closest("a")
    ) {
      touchStartRef.current = null;
      return;
    }

    if (e.touches.length === 2 && currentItem?.type === "photo") {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoomLevel;
      touchStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      if (zoomLevel > 1 && currentItem?.type === "photo") {
        panStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          origX: panOffset.x,
          origY: panOffset.y,
        };
        setIsDraggingPan(true);
        touchStartRef.current = null;
        return;
      }

      touchStartRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
      };
      touchEndRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchStartDistRef.current && currentItem?.type === "photo") {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const scaleFactor = dist / pinchStartDistRef.current;
      const nextZoom = Math.min(4, Math.max(1, pinchStartZoomRef.current * scaleFactor));
      setZoomLevel(nextZoom);
      return;
    }

    if (e.touches.length === 1 && panStartRef.current && zoomLevel > 1) {
      const dx = e.touches[0].clientX - panStartRef.current.x;
      const dy = e.touches[0].clientY - panStartRef.current.y;
      setPanOffset({
        x: panStartRef.current.origX + dx,
        y: panStartRef.current.origY + dy,
      });
      return;
    }

    if (!touchStartRef.current || e.touches.length !== 1) return;
    touchEndRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = () => {
    pinchStartDistRef.current = null;
    if (panStartRef.current) {
      panStartRef.current = null;
      setIsDraggingPan(false);
      return;
    }

    if (!touchStartRef.current || !touchEndRef.current) {
      touchStartRef.current = null;
      touchEndRef.current = null;
      return;
    }

    const deltaX = touchEndRef.current.x - touchStartRef.current.x;
    const deltaY = touchEndRef.current.y - touchStartRef.current.y;

    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      if (Math.abs(deltaX) > 55) {
        if (deltaX > 0) {
          handlePrev();
        } else {
          handleNext();
        }
      }
    } else if (deltaY > 120) {
      onClose();
    }

    touchStartRef.current = null;
    touchEndRef.current = null;
  };

  // Desktop mouse pointer drag-to-pan when zoomed in
  const handleMouseDownPhoto = (e: React.MouseEvent) => {
    if (zoomLevel <= 1) return;
    e.preventDefault();
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: panOffset.x,
      origY: panOffset.y,
    };
    setIsDraggingPan(true);
  };

  const handleMouseMovePhoto = (e: React.MouseEvent) => {
    if (!isDraggingPan || !panStartRef.current || zoomLevel <= 1) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPanOffset({
      x: panStartRef.current.origX + dx,
      y: panStartRef.current.origY + dy,
    });
  };

  const handleMouseUpPhoto = () => {
    if (isDraggingPan) {
      panStartRef.current = null;
      setIsDraggingPan(false);
    }
  };

  // Double tap / double click to toggle 2x zoom on photos
  const lastTapRef = useRef<number>(0);
  const handlePhotoDoubleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      setZoomLevel((prev) => {
        const next = prev > 1 ? 1 : 2.25;
        if (next === 1) setPanOffset({ x: 0, y: 0 });
        return next;
      });
    }
    lastTapRef.current = now;
  };

  // Native Web Share API with non-blocking toast clipboard fallback
  const handleShare = async () => {
    if (!currentItem) return;
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (navigator.share) {
      try {
        await navigator.share({
          title: currentItem.title,
          text: `Check out this memory from ${currentItem.categoryName || "Portfolio"}!`,
          url: shareUrl,
        });
        return;
      } catch {}
    }
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Link copied to clipboard");
      } catch {
        showToast("Unable to copy link");
      }
    }
  };

  if (!isOpen || !currentItem) return null;

  const zoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.5, 4));
  const zoomOut = () => setZoomLevel((prev) => Math.max(prev - 0.5, 1));
  const resetZoom = () => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const isRotatedQuarter = activeRotation % 180 !== 0;
  const downloadHref = `${currentItem.src}${currentItem.src.includes("?") ? "&" : "?"}download=1`;
  const displayPhotoSrc =
    currentItem.type === "photo"
      ? resolveLightboxDisplaySrc(currentItem, appleTouch)
      : currentItem.src;
  const progressiveThumbSrc = resolveCardThumbSrc(currentItem);
  const videoPosterSrc = resolveCardThumbSrc(currentItem) || undefined;

  // Windowed filmstrip slice so large albums never bloat DOM
  const windowRadius = appleTouch ? 15 : 30;
  const stripStart = Math.max(0, currentIndex - windowRadius);
  const stripEnd = Math.min(items.length, currentIndex + windowRadius + 1);
  const visibleStripItems = items.slice(stripStart, stripEnd);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={currentItem.title}
      className="fixed inset-0 w-full h-[100dvh] max-h-[100dvh] z-50 flex flex-col justify-between bg-black/[0.97] text-white select-none overflow-hidden animate-in fade-in duration-200 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseMove={handleMouseMovePhoto}
      onMouseUp={handleMouseUpPhoto}
      onMouseLeave={handleMouseUpPhoto}
    >
      {/* Non-blocking Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/95 border border-emerald-400/40 text-white text-xs font-semibold shadow-2xl animate-in fade-in slide-in-from-top-2">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <div className="relative z-20 flex items-center justify-between px-3 sm:px-6 py-2 sm:py-3 bg-gradient-to-b from-black/85 to-transparent shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 truncate max-w-[44%] sm:max-w-[60%]">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/10 border border-white/10 flex items-center justify-center shrink-0">
            {currentItem.type === "video" ? (
              <Video className="w-4 h-4 text-joy-400" />
            ) : (
              <ImageIcon className="w-4 h-4 text-sky-400" />
            )}
          </div>
          <div className="truncate">
            <h4 className="font-semibold text-xs sm:text-base text-white truncate">
              {currentItem.title}
            </h4>
            <p className="text-[11px] sm:text-xs text-slate-400 truncate">
              {event?.displayAge || currentItem.eventTitle}
              {currentItem.date ? ` • ${currentItem.date}` : ""}
            </p>
          </div>
        </div>

        {/* Action Buttons — 44px touch targets on mobile, deduplicated rotation (VideoPlayer owns video rotation) */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          {currentItem.type === "photo" && (
            <LightboxPeopleTagging
              photoFilename={currentItem.filename}
              onTagsSaved={(names) =>
                showToast(
                  names.length > 0
                    ? `Tagged: ${names.join(", ")}`
                    : "Cleared people tags for this photo"
                )
              }
            />
          )}
          {currentItem.type === "photo" && (
            <div className="flex items-center gap-0.5 sm:gap-1 bg-white/10 border border-white/10 rounded-full px-1 sm:px-2 py-0.5">
              <button
                type="button"
                onClick={() => handleRotate("ccw")}
                className="min-w-[36px] min-h-[36px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center hover:bg-white/20 active:scale-90 rounded-full transition-all text-slate-300 hover:text-white touch-manipulation"
                title="Rotate -90° Counter-Clockwise (L)"
                aria-label="Rotate -90 degrees counter-clockwise"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              {activeRotation !== 0 && (
                <button
                  type="button"
                  onClick={handleResetRotation}
                  className="px-1.5 py-0.5 rounded bg-joy-500/30 hover:bg-joy-500/50 text-joy-300 font-mono text-[10px] font-bold active:scale-90 transition-all"
                  title="Reset rotation to 0°"
                  aria-label={`Reset rotation to 0 degrees (currently ${activeRotation}°)`}
                >
                  {activeRotation}°
                </button>
              )}
              <button
                type="button"
                onClick={() => handleRotate("cw")}
                className="min-w-[36px] min-h-[36px] sm:min-w-[32px] sm:min-h-[32px] flex items-center justify-center hover:bg-white/20 active:scale-90 rounded-full transition-all text-slate-300 hover:text-white touch-manipulation"
                title="Rotate +90° Clockwise (R)"
                aria-label="Rotate +90 degrees clockwise"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Zoom controls for photos */}
          {currentItem.type === "photo" && (
            <div className="hidden md:flex items-center gap-1 bg-white/10 border border-white/10 rounded-full px-2 py-0.5">
              <button
                type="button"
                onClick={zoomOut}
                disabled={zoomLevel <= 1}
                className="p-1.5 hover:bg-white/20 rounded-full disabled:opacity-30"
                title="Zoom out (-)"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-mono px-1 min-w-[40px] text-center">
                {Math.round(zoomLevel * 100)}%
              </span>
              <button
                type="button"
                onClick={zoomIn}
                disabled={zoomLevel >= 4}
                className="p-1.5 hover:bg-white/20 rounded-full disabled:opacity-30"
                title="Zoom in (+)"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              {zoomLevel > 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  className="p-1.5 hover:bg-white/20 rounded-full text-joy-300"
                  title="Reset zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Slideshow play/pause button */}
          {items.length > 1 && currentItem.type === "photo" && (
            <button
              type="button"
              onClick={() => setIsSlideshow(!isSlideshow)}
              className={`min-h-[40px] flex items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-all touch-manipulation ${
                isSlideshow
                  ? "bg-amber-500 text-white shadow-lg shadow-amber-500/30 animate-pulse"
                  : "bg-white/10 hover:bg-white/20 text-slate-200 border border-white/10"
              }`}
              title={isSlideshow ? "Pause automatic slideshow" : "Start automatic slideshow (4s)"}
            >
              {isSlideshow ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span className="hidden sm:inline">Slideshow</span>
                </>
              )}
            </button>
          )}

          {/* Info toggle */}
          <button
            type="button"
            onClick={() => setShowInfo(!showInfo)}
            aria-label="Toggle media details"
            className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full transition-all touch-manipulation ${
              showInfo ? "bg-joy-500 text-white" : "bg-white/10 hover:bg-white/20 text-slate-300"
            }`}
            title="Toggle item details"
          >
            <Info className="w-4 h-4" />
          </button>

          {/* Share button */}
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share media link"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-slate-300 transition-all touch-manipulation"
            title="Share media"
          >
            <Share2 className="w-4 h-4" />
          </button>

          {/* Direct Download (with ?download=1 so .heic downloads untouched original) */}
          <a
            href={downloadHref}
            download={currentItem.filename}
            aria-label="Download original file"
            className="min-w-[40px] min-h-[40px] hidden sm:flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-slate-300 transition-all touch-manipulation"
            title="Download original file"
          >
            <Download className="w-4 h-4" />
          </a>

          {/* Close button (44x44px hit target) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close viewer"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/15 hover:bg-rose-500 text-white transition-all ml-0.5 sm:ml-1.5 touch-manipulation"
            title="Close viewer (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewing Area */}
      <div
        className={`relative flex-1 flex items-center justify-center ${
          currentItem.type === "video" ? "p-0" : "p-2 sm:p-6"
        } overflow-hidden min-w-0 min-h-0 w-full`}
      >
        {/* Left Arrow (44px+ hit target) */}
        {items.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous item"
            className="absolute left-2 sm:left-6 z-30 min-w-[44px] min-h-[44px] sm:w-12 sm:h-12 flex items-center justify-center rounded-full bg-black/75 hover:bg-black/90 border border-white/15 text-white transition-all hover:scale-110 active:scale-95 shadow-xl touch-manipulation"
            title="Previous item (Left Arrow)"
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        {/* Center Media Presentation */}
        <div
          className={`w-full h-full ${
            currentItem.type === "video" ? "max-w-full" : "max-w-6xl"
          } min-w-0 min-h-0 flex items-center justify-center overflow-hidden`}
        >
          {currentItem.type === "video" && currentItem.extension !== ".svg" ? (
            <VideoPlayer
              key={currentItem.src}
              src={currentItem.src}
              poster={videoPosterSrc}
              title={currentItem.title}
              autoPlay={true}
              initialRotation={activeRotation}
              rotation={activeRotation}
              mediaId={currentItem.id}
              filename={currentItem.filename}
              onEnded={() => {
                if (isSlideshow) {
                  handleNext();
                }
              }}
              onRotationChange={(newRot) => {
                setActiveRotation(newRot);
                currentItem.rotation = newRot;
                updateMediaRotation(currentItem.id, currentItem.filename, newRot);
              }}
            />
          ) : (
            <div
              key={currentItem.id}
              onClick={handlePhotoDoubleTap}
              onMouseDown={handleMouseDownPhoto}
              className={`relative max-w-full max-h-[82dvh] overflow-hidden rounded-2xl flex items-center justify-center animate-in fade-in duration-200 ${
                navDirection === "next"
                  ? "slide-in-from-right-4"
                  : ""
              } ${
                zoomLevel > 1
                  ? isDraggingPan
                    ? "cursor-grabbing"
                    : "cursor-grab"
                  : "cursor-zoom-in"
              }`}
            >
              {/* Instant progressive blurred thumbnail placeholder while display photo streams */}
              {!fullImgLoaded && progressiveThumbSrc && progressiveThumbSrc !== displayPhotoSrc && (
                <img
                  src={progressiveThumbSrc}
                  alt=""
                  aria-hidden="true"
                  style={{
                    transform: `rotate(${activeRotation}deg) scale(1.03)`,
                    maxHeight: isRotatedQuarter ? "80vw" : "82dvh",
                    maxWidth: isRotatedQuarter ? "82dvh" : "100%",
                  }}
                  className="object-contain rounded-xl blur-md opacity-80 select-none pointer-events-none"
                />
              )}

              <img
                ref={fullImgRef}
                src={displayPhotoSrc}
                alt={currentItem.title}
                draggable={false}
                decoding="async"
                onLoad={() => setFullImgLoaded(true)}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (currentItem.src && img.src !== currentItem.src) {
                    img.src = currentItem.src;
                  }
                }}
                style={{
                  transform: `translate3d(${panOffset.x}px, ${panOffset.y}px, 0) scale(${zoomLevel}) rotate(${activeRotation}deg)`,
                  transition: isDraggingPan ? "none" : "transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease-out",
                  maxHeight: isRotatedQuarter ? "80vw" : "82dvh",
                  maxWidth: isRotatedQuarter ? "82dvh" : "100%",
                }}
                className={`object-contain rounded-xl shadow-2xl select-none ${
                  !fullImgLoaded && progressiveThumbSrc && progressiveThumbSrc !== displayPhotoSrc
                    ? "absolute inset-0 m-auto opacity-0"
                    : "opacity-100"
                }`}
              />
            </div>
          )}
        </div>

        {/* Right Arrow (44px+ hit target) */}
        {items.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next item"
            className="absolute right-2 sm:right-6 z-30 min-w-[44px] min-h-[44px] sm:w-12 sm:h-12 flex items-center justify-center rounded-full bg-black/75 hover:bg-black/90 border border-white/15 text-white transition-all hover:scale-110 active:scale-95 shadow-xl touch-manipulation"
            title="Next item (Right Arrow)"
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        {/* Floating Metadata Drawer (technical NAS filenames kept cleanly inside here) */}
        {showInfo && (
          <div
            data-no-swipe="true"
            className="absolute right-4 top-4 z-40 w-80 max-w-[calc(100vw-2rem)] bg-slate-900/95 backdrop-blur-xl border border-white/15 rounded-2xl p-5 shadow-2xl space-y-4 animate-in slide-in-from-right-4 duration-200"
          >
            <div className="flex items-center justify-between">
              <h5 className="font-bold text-sm text-white flex items-center gap-2">
                <Info className="w-4 h-4 text-joy-400" />
                <span>Media Details</span>
              </h5>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <span className="text-slate-400 block">Filename:</span>
                <span className="font-mono text-slate-200 break-all">{currentItem.filename}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Collection:</span>
                <span className="font-semibold text-joy-300">{currentItem.categoryName}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Album:</span>
                <span className="text-slate-200">{currentItem.eventTitle}</span>
              </div>
              {currentItem.date && (
                <div>
                  <span className="text-slate-400 block">Captured:</span>
                  <span className="text-slate-200">{currentItem.date}</span>
                </div>
              )}
              <div>
                <span className="text-slate-400 block">Format:</span>
                <span className="uppercase font-mono text-slate-300">
                  {currentItem.type} ({currentItem.extension})
                </span>
              </div>
              {currentItem.sizeBytes && (
                <div>
                  <span className="text-slate-400 block">Size:</span>
                  <span className="text-slate-200">
                    {(currentItem.sizeBytes / 1024 / 1024).toFixed(2)} MB
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-white/10 sm:hidden">
                <a
                  href={downloadHref}
                  download={currentItem.filename}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Original</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Windowed Bottom Thumbnail Strip — auto-centered & swipe-isolated */}
      {items.length > 1 && (
        <div
          data-no-swipe="true"
          className={`relative z-20 px-4 py-2 sm:py-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent ${
            currentItem.type === "video" ? "hidden sm:flex" : "flex"
          } items-center justify-center shrink-0`}
        >
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-4xl py-1 px-2">
            {stripStart > 0 && (
              <span className="text-[10px] font-mono text-slate-500 px-1 shrink-0">
                +{stripStart}
              </span>
            )}
            {visibleStripItems.map((item, offset) => {
              const idx = stripStart + offset;
              const isCurrent = currentIndex === idx;
              const thumbSrc = resolveCardThumbSrc(item);
              return (
                <button
                  key={`lightbox-thumb-${item.id || idx}`}
                  ref={isCurrent ? activeThumbRef : undefined}
                  type="button"
                  onClick={() => {
                    setNavDirection(idx > currentIndex ? "next" : "prev");
                    setCurrentIndex(idx);
                    setZoomLevel(1);
                    setPanOffset({ x: 0, y: 0 });
                    setActiveRotation(getItemRotation(item));
                  }}
                  aria-label={`Jump to item ${idx + 1}: ${item.title}`}
                  className={`relative w-14 h-10 rounded-lg overflow-hidden shrink-0 border-2 transition-all bg-slate-900 ${
                    isCurrent
                      ? "border-joy-500 scale-110 shadow-glow ring-2 ring-joy-400"
                      : "border-transparent opacity-50 hover:opacity-100"
                  }`}
                >
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      style={item.rotation ? { transform: `rotate(${item.rotation}deg)` } : undefined}
                      className="w-full h-full object-cover"
                    />
                  ) : null}
                  {item.type === "video" && (
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      <Video className="w-3 h-3 text-white" />
                    </div>
                  )}
                </button>
              );
            })}
            {stripEnd < items.length && (
              <span className="text-[10px] font-mono text-slate-500 px-1 shrink-0">
                +{items.length - stripEnd}
              </span>
            )}
          </div>

          <div className="absolute right-6 text-xs text-slate-400 font-mono hidden sm:block">
            {currentIndex + 1} / {items.length}
          </div>
        </div>
      )}
    </div>
  );
}
