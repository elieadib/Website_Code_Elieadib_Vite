"use client";

import React, { useState, useEffect } from "react";
import { Category, MediaItem, PortfolioStats } from "@/lib/types";
import {
  ChevronDown,
  Image as ImageIcon,
  Sparkles,
  ArrowRight,
  RefreshCw,
  FolderOpen,
  Maximize2
} from "lucide-react";
import { categoryIconMap } from "./Navbar";

interface HeroSectionProps {
  heroMedia: MediaItem[];
  categories: Category[];
  stats: PortfolioStats;
  onExploreClick: () => void;
  onMediaClick: (item: MediaItem) => void;
}

export default function HeroSection({
  heroMedia,
  categories,
  stats,
  onExploreClick,
  onMediaClick,
}: HeroSectionProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoaded, setIsLoaded] = useState(false);

  // Filter hero items to guarantee only photos
  const validPhotos = heroMedia.filter((item) => item.type === "photo");
  const currentPhoto = validPhotos[currentIndex] || null;

  // Auto-cycle through hero photos every 2 seconds
  useEffect(() => {
    if (validPhotos.length <= 1) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % validPhotos.length);
    }, 2000);

    return () => clearInterval(timer);
  }, [validPhotos.length]);

  const handleNextPhoto = () => {
    if (validPhotos.length > 1) {
      setCurrentIndex((prev) => (prev + 1) % validPhotos.length);
    }
  };

  return (
    <section className="relative w-full h-screen min-h-[640px] flex items-center justify-center overflow-hidden bg-slate-950">
      {/* Background Photo Container with Smooth Fade Transitions */}
      <div className="absolute inset-0 w-full h-full">
        {currentPhoto ? (
          <div className="relative w-full h-full">
            <img
              key={currentPhoto.src}
              src={currentPhoto.src}
              alt={currentPhoto.title}
              onLoad={() => setIsLoaded(true)}
              className="w-full h-full object-cover scale-105 filter brightness-[0.82] transition-all duration-1000 ease-out animate-in fade-in zoom-in-95"
            />
          </div>
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900" />
        )}

        {/* Dynamic Multi-layered Gradient Overlays for high contrast text readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-slate-950/25" />
        <div className="absolute inset-0 bg-radial-gradient from-transparent via-black/30 to-black/70" />
      </div>

      {/* Hero Content Box */}
      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center flex flex-col items-center justify-center mt-12">
        {/* Joyful Tagline Badge */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/15 backdrop-blur-xl border border-white/25 text-white shadow-xl shadow-black/20 text-xs sm:text-sm font-semibold tracking-wide mb-6 animate-in fade-in zoom-in duration-700">
          <Sparkles className="w-4 h-4 text-joy-400 animate-pulse" />
          <span>Curated Moments & Stories</span>
          <span className="w-1.5 h-1.5 rounded-full bg-joy-400" />
          <span className="text-white/80 font-normal">{stats.totalEvents} Albums Loaded</span>
        </div>

        {/* Main Title */}
        <h1 className="font-display text-4xl sm:text-6xl md:text-7xl font-extrabold text-white tracking-tight leading-[1.1] max-w-4xl drop-shadow-lg animate-in fade-in slide-in-from-bottom-4 duration-700 delay-100">
          Capturing Joy, <br className="hidden sm:inline" />
          <span className="bg-gradient-to-r from-joy-300 via-amber-200 to-coral-400 bg-clip-text text-transparent">
            One Memory at a Time
          </span>
        </h1>

        {/* Subtitle Description */}
        <p className="mt-6 text-base sm:text-lg md:text-xl text-slate-200/90 max-w-2xl font-normal leading-relaxed drop-shadow animate-in fade-in slide-in-from-bottom-4 duration-700 delay-200">
          An automated visual archive of family milestones, childhood laughter, and breathtaking global vacations, organized seamlessly from your storage.
        </p>

        {/* Quick Jump Category Pills */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-3xl animate-in fade-in slide-in-from-bottom-4 duration-700 delay-300">
          {categories.map((cat) => {
            const IconComp = categoryIconMap[cat.icon] || FolderOpen;
            return (
              <a
                key={cat.id}
                href={`#category-${cat.slug}`}
                className="group flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-lg border border-white/20 text-white text-xs sm:text-sm font-medium transition-all hover:scale-105 hover:border-white/40 shadow-sm"
              >
                <IconComp className="w-4 h-4 transition-transform group-hover:rotate-6" style={{ color: cat.accentColor }} />
                <span>{cat.name}</span>
                <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] text-white/90 font-bold">
                  {cat.totalItems}
                </span>
              </a>
            );
          })}
        </div>

        {/* Call to Action Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row items-center gap-3.5 sm:gap-4 animate-in fade-in slide-in-from-bottom-4 duration-700 delay-400">
          <button
            onClick={onExploreClick}
            className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-gradient-to-r from-joy-500 via-orange-500 to-coral-500 hover:from-joy-600 hover:to-coral-600 text-white text-sm sm:text-base font-bold shadow-lg shadow-orange-500/30 hover:shadow-orange-500/50 hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-2.5"
          >
            <span>Explore All Galleries</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          {currentPhoto && (
            <button
              onClick={() => onMediaClick(currentPhoto)}
              className="w-full sm:w-auto px-6 py-3.5 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-xl border border-white/30 text-white text-sm sm:text-base font-semibold hover:scale-105 transition-all flex items-center justify-center gap-2 shadow-md"
            >
              <Maximize2 className="w-4 h-4 text-white" />
              <span>View Full Photo</span>
            </button>
          )}
        </div>
      </div>

      {/* Photo Controls Bottom Bar */}
      <div className="absolute bottom-6 left-6 right-6 z-20 flex items-center justify-between pointer-events-none">
        {/* Current Photo Information */}
        {currentPhoto && (
          <div className="pointer-events-auto flex items-center gap-3 px-4 py-2 rounded-2xl bg-black/40 backdrop-blur-xl border border-white/15 text-white text-xs max-w-sm sm:max-w-md truncate shadow-lg">
            <div className="w-2 h-2 rounded-full bg-joy-400 animate-ping" />
            <div className="truncate">
              <span className="font-semibold text-joy-300">{currentPhoto.categoryName}: </span>
              <span className="text-white/90">{currentPhoto.title}</span>
            </div>
          </div>
        )}

        {/* Next Slide Control */}
        <div className="pointer-events-auto flex items-center gap-2">
          {validPhotos.length > 1 && (
            <button
              onClick={handleNextPhoto}
              title="Next background photo"
              className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-xl border border-white/20 text-white text-xs font-semibold hover:scale-105 transition-all shadow-md"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Next Photo</span>
            </button>
          )}
        </div>
      </div>

      {/* Smooth Scroll Indicator */}
      <div
        onClick={onExploreClick}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 cursor-pointer flex flex-col items-center gap-1 text-white/80 hover:text-white transition-colors group"
      >
        <span className="text-[11px] font-semibold tracking-wider uppercase opacity-75 group-hover:opacity-100">
          Scroll Down
        </span>
        <ChevronDown className="w-4 h-4 animate-bounce" />
      </div>
    </section>
  );
}
