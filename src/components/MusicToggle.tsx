"use client";

import React, { useState, useEffect, useRef } from "react";
import { useBackgroundMusic } from "./BackgroundMusicProvider";
import {
  Play,
  Pause,
  Disc,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  ChevronDown,
} from "lucide-react";

export default function MusicToggle({
  variant = "header",
}: {
  variant?: "header" | "floating" | "compact" | "adaptive";
}) {
  const {
    isPlaying,
    volume,
    setVolume,
    togglePlay,
    nextTrack,
    prevTrack,
    currentTrack,
    tracks,
  } = useBackgroundMusic();

  const [hovered, setHovered] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const showPopover = hovered || pinnedOpen;

  useEffect(() => {
    if (!pinnedOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinnedOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinnedOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [pinnedOpen]);

  const handleToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    togglePlay();
  };

  const handleNext = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    nextTrack();
  };

  const handlePrev = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    prevTrack();
  };

  const isAdaptive = variant === "compact" || variant === "adaptive";

  const pillClass = isAdaptive
    ? isPlaying
      ? "bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-300"
      : "bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 border-zinc-900/12 dark:border-white/15 text-[#111317] dark:text-[#fafaf9]"
    : isPlaying
    ? "bg-black/45 border-amber-400/50 text-amber-200 backdrop-blur-md"
    : "bg-black/35 hover:bg-black/55 border-white/25 text-white backdrop-blur-md";

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center"
      data-music-toggle="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className={`flex items-center rounded-full border text-[13px] font-medium transition-[background-color,border-color,color] duration-150 select-none ${pillClass}`}
      >
        <button
          type="button"
          onClick={handleToggle}
          title={isPlaying ? "Pause soundtrack" : "Play soundtrack"}
          aria-label={isPlaying ? "Pause background music" : "Play background music"}
          className="flex items-center gap-2 pl-3.5 pr-2 py-2 min-h-[38px] cursor-pointer focus-visible:outline-none"
        >
          {isPlaying ? (
            <Pause className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 fill-current shrink-0" />
          ) : (
            <Play className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 fill-current shrink-0" />
          )}
          <span className="hidden sm:inline truncate max-w-[120px]">
            {isPlaying ? currentTrack?.title || "Playing" : "Soundtrack"}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setPinnedOpen((prev) => !prev);
          }}
          aria-expanded={showPopover}
          aria-label="Soundtrack track and volume controls"
          title="Track and volume controls"
          className="pr-3 pl-1 py-2 min-h-[38px] opacity-75 hover:opacity-100 transition-opacity duration-150 cursor-pointer focus-visible:outline-none"
        >
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              showPopover ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {showPopover && (
        <div className="absolute top-full pt-2 right-0 z-50">
          <div className="p-4 rounded-2xl bg-white/96 dark:bg-[#121216]/96 backdrop-blur-2xl border border-zinc-900/12 dark:border-white/14 text-[#111317] dark:text-[#fafaf9] shadow-2xl min-w-[264px] animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-zinc-900/10 dark:border-white/10">
              <div className="flex items-center gap-2 text-[13px] font-semibold">
                <Disc className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                <span>Ambient soundtrack</span>
              </div>
              <span className="text-[13px] text-[#525866] dark:text-[#a8a29e]">
                {isPlaying ? "Playing" : "Paused"}
              </span>
            </div>

            <div className="py-3">
              <p className="font-semibold text-[15px] text-[#111317] dark:text-[#fafaf9] truncate">
                {currentTrack?.title || "Family playlist"}
              </p>
              <p className="text-[13px] text-[#525866] dark:text-[#a8a29e] mt-0.5 tabular-nums">
                {currentTrack?.genre ? `${currentTrack.genre} · ` : ""}
                {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
              </p>
            </div>

            <div className="flex items-center justify-between py-2.5 border-t border-zinc-900/10 dark:border-white/10 gap-2">
              <button
                type="button"
                onClick={handlePrev}
                className="p-2 rounded-lg hover:bg-zinc-900/5 dark:hover:bg-white/10 text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white transition-colors duration-150 cursor-pointer"
                title="Previous track"
                aria-label="Previous track"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggle}
                className="px-4 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[13px] font-semibold transition-colors duration-150 flex items-center gap-1.5 cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5 fill-current" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Play</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="p-2 rounded-lg hover:bg-zinc-900/5 dark:hover:bg-white/10 text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white transition-colors duration-150 cursor-pointer"
                title="Next track"
                aria-label="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5 pt-2.5 border-t border-zinc-900/10 dark:border-white/10">
              <button
                type="button"
                onClick={() => setVolume(volume > 0 ? 0 : 0.35)}
                className="p-1 text-[#525866] dark:text-[#a8a29e] hover:text-[#111317] dark:hover:text-white transition-colors duration-150 cursor-pointer"
                title={volume === 0 ? "Unmute" : "Mute"}
                aria-label={volume === 0 ? "Unmute soundtrack" : "Mute soundtrack"}
              >
                {volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-500" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={(e) => setVolume(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-zinc-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-amber-500"
                aria-label="Soundtrack volume"
              />
              <span className="text-[13px] text-[#525866] dark:text-[#a8a29e] tabular-nums w-9 text-right shrink-0">
                {Math.round(volume * 100)}%
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
