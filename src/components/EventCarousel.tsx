"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { EventFolder, MediaItem } from "@/lib/types";
import MediaCard from "./MediaCard";
import { resolveCardThumbSrc } from "@/lib/media-display";
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Image as ImageIcon,
  Video,
  Film,
  Maximize2,
  Folder,
} from "lucide-react";

interface EventCarouselProps {
  event: EventFolder;
  onOpenMedia: (item: MediaItem, event: EventFolder) => void;
  onOpenFullEvent: (event: EventFolder) => void;
}

const CAROUSEL_GAP = 16;
const SLIDE_OVERSCAN = 4;
const INITIAL_SLIDE_WINDOW = 10;
const THUMB_STRIP_RADIUS = 10;

function getCarouselMetrics(viewportWidth: number) {
  const slideWidth = viewportWidth >= 768 ? 380 : viewportWidth >= 640 ? 340 : 280;
  return { slideWidth, stride: slideWidth + CAROUSEL_GAP };
}

export default function EventCarousel({
  event,
  onOpenMedia,
  onOpenFullEvent,
}: EventCarouselProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const [isNearViewport, setIsNearViewport] = useState(true);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(event.items.length > 1);
  const [activeIndex, setActiveIndex] = useState(0);
  const [metrics, setMetrics] = useState(() => getCarouselMetrics(768));
  const [windowRange, setWindowRange] = useState<[number, number]>(() => [
    0,
    Math.min(event.items.length, INITIAL_SLIDE_WINDOW),
  ]);

  // Reset horizontal window and scroll when event changes
  useEffect(() => {
    setActiveIndex(0);
    setCanScrollLeft(false);
    setCanScrollRight(event.items.length > 1);
    setWindowRange([0, Math.min(event.items.length, INITIAL_SLIDE_WINDOW)]);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
    }
  }, [event.id, event.items.length]);

  // Vertically unmount heavy offscreen slide images so iPad WebKit keeps memory bounded
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsNearViewport(entry.isIntersecting);
        }
      },
      { rootMargin: "350px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const syncScrollState = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const currentMetrics = getCarouselMetrics(
      typeof window !== "undefined" ? window.innerWidth : 768
    );
    setMetrics((prev) =>
      prev.slideWidth === currentMetrics.slideWidth ? prev : currentMetrics
    );

    const total = event.items.length;
    const { scrollLeft, scrollWidth, clientWidth } = container;
    const nextLeft = scrollLeft > 10;
    const nextRight = scrollLeft < scrollWidth - clientWidth - 10;
    setCanScrollLeft((prev) => (prev === nextLeft ? prev : nextLeft));
    setCanScrollRight((prev) => (prev === nextRight ? prev : nextRight));

    if (total === 0) return;

    const idx = Math.min(
      Math.max(Math.round(scrollLeft / currentMetrics.stride), 0),
      total - 1
    );
    setActiveIndex((prev) => (prev === idx ? prev : idx));

    const visibleStart = Math.max(0, Math.floor(scrollLeft / currentMetrics.stride));
    const visibleEnd = Math.min(
      total,
      Math.ceil((scrollLeft + clientWidth) / currentMetrics.stride)
    );

    setWindowRange(([prevStart, prevEnd]) => {
      if (total <= INITIAL_SLIDE_WINDOW) {
        return prevStart === 0 && prevEnd === total ? [prevStart, prevEnd] : [0, total];
      }
      const needsLeftExpand = prevStart > 0 && visibleStart < prevStart + 1;
      const needsRightExpand = prevEnd < total && visibleEnd > prevEnd - 1;
      if (!needsLeftExpand && !needsRightExpand && prevEnd <= total) {
        return [prevStart, prevEnd];
      }
      const nextStart = Math.max(0, visibleStart - SLIDE_OVERSCAN);
      const nextEnd = Math.min(total, visibleEnd + SLIDE_OVERSCAN);
      if (nextStart === prevStart && nextEnd === prevEnd) {
        return [prevStart, prevEnd];
      }
      return [nextStart, nextEnd];
    });
  }, [event.items.length]);

  const scheduleScrollSync = useCallback(() => {
    if (rafIdRef.current !== null) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      syncScrollState();
    });
  }, [syncScrollState]);

  useEffect(() => {
    if (!isNearViewport) return;
    syncScrollState();
    window.addEventListener("resize", scheduleScrollSync);
    return () => {
      window.removeEventListener("resize", scheduleScrollSync);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isNearViewport, syncScrollState, scheduleScrollSync]);

  const scroll = (direction: "left" | "right") => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const scrollAmount = Math.max(metrics.stride, container.clientWidth * 0.75);
    container.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  };

  const scrollToIndex = (index: number) => {
    const total = event.items.length;
    if (total === 0) return;
    const clamped = Math.min(Math.max(index, 0), total - 1);
    const nextStart = Math.max(0, clamped - SLIDE_OVERSCAN);
    const nextEnd = Math.min(total, clamped + 4 + SLIDE_OVERSCAN);
    setWindowRange([nextStart, nextEnd]);
    setActiveIndex(clamped);

    window.requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      if (!container) return;
      container.scrollTo({
        left: Math.max(0, clamped * metrics.stride),
        behavior: "smooth",
      });
    });
  };

  const totalItems = event.items.length;
  const winStart = Math.min(windowRange[0], totalItems);
  const winEnd = Math.min(windowRange[1], totalItems);
  const visibleSlides = event.items.slice(winStart, winEnd);
  const paddingLeft = winStart * metrics.stride;
  const paddingRight = Math.max(0, totalItems - winEnd) * metrics.stride;

  const stripStart = Math.max(0, activeIndex - THUMB_STRIP_RADIUS);
  const stripEnd = Math.min(totalItems, activeIndex + THUMB_STRIP_RADIUS + 1);
  const visibleThumbItems = event.items.slice(stripStart, stripEnd);

  return (
    <div
      ref={cardRef}
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: "100% 420px",
      }}
      className="bg-white/95 dark:bg-slate-900/95 rounded-3xl p-6 sm:p-8 border border-slate-200/80 dark:border-white/10 shadow-sm dark:shadow-xl transition-colors duration-300"
    >
      {/* Event Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-joy-50 dark:bg-joy-500/15 text-joy-600 dark:text-joy-400 flex items-center justify-center shrink-0 border border-joy-100 dark:border-joy-400/25 shadow-sm">
            <Folder className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                {event.displayAge || event.title}
              </h3>
              {event.formattedDate && (
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-xs font-semibold border border-transparent dark:border-white/10">
                  <Calendar className="w-3 h-3 text-slate-400 dark:text-amber-300" />
                  <span>{event.formattedDate}</span>
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span className="font-medium text-joy-600 dark:text-joy-400">{event.categoryName}</span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <ImageIcon className="w-3.5 h-3.5" />
                {event.photoCount} {event.photoCount === 1 ? "photo" : "photos"}
              </span>
              {event.videoCount > 0 && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1 text-orange-600 dark:text-amber-300 font-semibold">
                    <Video className="w-3.5 h-3.5" />
                    {event.videoCount} {event.videoCount === 1 ? "video" : "videos"}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Carousel Navigation Arrows & Fullscreen Trigger */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => onOpenFullEvent(event)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-200 border border-transparent dark:border-white/10 text-xs font-bold transition-all"
            title="Open album in full-screen lightbox"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Slideshow</span>
          </button>

          <div className="h-5 w-[1px] bg-slate-200 dark:bg-white/15 mx-1 hidden sm:block" />

          <button
            type="button"
            onClick={() => scroll("left")}
            disabled={!canScrollLeft}
            className={`p-2 rounded-full border transition-all ${
              canScrollLeft
                ? "bg-white dark:bg-white/10 hover:bg-slate-50 dark:hover:bg-white/20 text-slate-700 dark:text-white border-slate-200 dark:border-white/15 shadow-sm hover:scale-105 active:scale-95"
                : "bg-slate-50 dark:bg-white/5 text-slate-300 dark:text-slate-600 border-slate-100 dark:border-white/5 cursor-not-allowed"
            }`}
            title="Scroll left"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => scroll("right")}
            disabled={!canScrollRight}
            className={`p-2 rounded-full border transition-all ${
              canScrollRight
                ? "bg-white dark:bg-white/10 hover:bg-slate-50 dark:hover:bg-white/20 text-slate-700 dark:text-white border-slate-200 dark:border-white/15 shadow-sm hover:scale-105 active:scale-95"
                : "bg-slate-50 dark:bg-white/5 text-slate-300 dark:text-slate-600 border-slate-100 dark:border-white/5 cursor-not-allowed"
            }`}
            title="Scroll right"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Windowed Swipeable Carousel Track (collapsed when vertically offscreen) */}
      {isNearViewport ? (
        <div
          ref={scrollContainerRef}
          onScroll={scheduleScrollSync}
          className="carousel-container flex overflow-x-auto no-scrollbar pb-3 pt-1 -mx-2 px-2"
          style={{ scrollbarWidth: "none" }}
        >
          <div
            className="flex gap-4 w-max"
            style={{
              paddingLeft: paddingLeft > 0 ? `${paddingLeft}px` : undefined,
              paddingRight: paddingRight > 0 ? `${paddingRight}px` : undefined,
            }}
          >
            {visibleSlides.map((item, offset) => {
              const idx = winStart + offset;
              return (
                <div
                  key={item.id || idx}
                  className="carousel-slide flex-none w-[280px] sm:w-[340px] md:w-[380px]"
                >
                  <MediaCard
                    item={item}
                    onClick={() => onOpenMedia(item, event)}
                    aspectRatio="video"
                  />
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="h-[174px] sm:h-[207px] md:h-[230px] rounded-2xl bg-slate-100/60 dark:bg-slate-800/40"
        />
      )}

      {/* Windowed Thumbnail Navigation Track Underneath */}
      {totalItems > 1 && (
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
            {stripStart > 0 && (
              <span className="text-[10px] font-mono text-slate-400 px-1 shrink-0">
                +{stripStart}
              </span>
            )}
            {visibleThumbItems.map((item, offset) => {
              const idx = stripStart + offset;
              const thumbUrl = resolveCardThumbSrc(item);
              return (
                <button
                  key={`thumb-${item.id || idx}`}
                  type="button"
                  onClick={() => scrollToIndex(idx)}
                  aria-label={`Jump to item ${idx + 1}: ${item.title}`}
                  className={`relative w-12 h-8 rounded-lg overflow-hidden shrink-0 border-2 transition-all bg-slate-900 ${
                    activeIndex === idx
                      ? "border-joy-500 scale-105 shadow-md ring-2 ring-joy-400/30"
                      : "border-transparent opacity-60 hover:opacity-100"
                  }`}
                >
                  {isNearViewport && thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-500">
                      <Film className="w-3 h-3" />
                    </div>
                  )}
                  {item.type === "video" && (
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      <Video className="w-2.5 h-2.5 text-white" />
                    </div>
                  )}
                </button>
              );
            })}
            {stripEnd < totalItems && (
              <span className="text-[10px] font-mono text-slate-400 px-1 shrink-0">
                +{totalItems - stripEnd}
              </span>
            )}
          </div>

          <div className="text-xs text-slate-400 font-semibold shrink-0">
            {activeIndex + 1} / {totalItems}
          </div>
        </div>
      )}
    </div>
  );
}
