"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Link } from "react-router";
import { Category, MediaItem } from "@/lib/types";
import SmoothCrossfadeImage from "@/components/SmoothCrossfadeImage";
import {
  getInterleavedCategoryMedia,
  getInterleavedGlobalHeroPhotos,
  getMediaAlbumYearLabel,
} from "@/lib/random-media";
import {
  ColorPalette,
  DEFAULT_PALETTE,
  extractPaletteFromImage,
} from "@/lib/color-palette";
import { resolveCardThumbSrc } from "@/lib/media-display";
import MusicToggle from "@/components/MusicToggle";
import BrandLogo from "@/components/BrandLogo";
import SystemControlsMenu from "@/components/SystemControlsMenu";
import { usePortfolio } from "@/components/PortfolioProvider";
import { ArrowRight, FolderOpen, Search, Users } from "lucide-react";

function CategoryGalleryCard({
  category,
  index,
  palette,
}: {
  category: Category;
  index: number;
  palette: ColorPalette;
}) {
  const allItems = useMemo(() => getInterleavedCategoryMedia(category), [category]);

  return (
    <Link
      to={`/category/${category.slug}`}
      style={palette.cardStyle}
      className="group relative flex flex-col rounded-2xl overflow-hidden border-[5px] hover:!border-white/90 hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
    >
      {/* Large Unobstructed Live Crossfade Photographic Preview */}
      <div className="relative w-full aspect-[4/3] lg:aspect-auto lg:h-[clamp(260px,42vh,460px)] bg-zinc-900/40 overflow-hidden">
        {allItems.length > 0 ? (
          <div className="w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]">
            <SmoothCrossfadeImage
              items={allItems}
              intervalMs={6200}
              staggerIndex={index}
              useThumbnails={true}
              fitMode="cover"
              showVideoBadge={false}
              showTitleOverlay={false}
            />
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-white/75 text-[14px] gap-1.5">
            <FolderOpen className="w-7 h-7 opacity-60" />
            <span>No albums yet</span>
          </div>
        )}
      </div>

      {/* Joyful Translucent Tinted Glass Caption Block */}
      <div
        style={palette.captionPanelStyle}
        className="p-5 sm:p-6 border-t flex items-end justify-between gap-4"
      >
        <div className="min-w-0 flex-1 drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
          <p className="text-[13px] sm:text-[14px] text-white/90 leading-snug line-clamp-1 font-medium">
            {category.description}
          </p>

          <h2 className="mt-1.5 font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] leading-[1.15] text-white group-hover:text-amber-200 transition-colors duration-150 truncate">
            {category.name}
          </h2>

          <p className="mt-2.5 text-[14px] text-white/90 tabular-nums truncate">
            <span className="font-semibold text-white">
              {category.events.length.toLocaleString()}
            </span>{" "}
            {category.events.length === 1 ? "album" : "albums"}
            {" · "}
            <span className="font-semibold text-white">
              {category.totalItems.toLocaleString()}
            </span>{" "}
            {category.totalItems === 1 ? "item" : "items"}
          </p>
        </div>

        <div className="w-10 h-10 rounded-full border border-white/35 bg-white/15 group-hover:bg-white group-hover:border-white group-hover:text-zinc-950 text-white flex items-center justify-center transition-[background-color,border-color,color] duration-200 shrink-0 shadow-sm">
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const { data, loading, isRefreshing, refreshPortfolio, openSearch } = usePortfolio();
  const [activeHeroItem, setActiveHeroItem] = useState<MediaItem | null>(null);
  const [activePalette, setActivePalette] = useState<ColorPalette>(DEFAULT_PALETTE);

  const validPhotos = useMemo(() => {
    if (!data) return [];
    return getInterleavedGlobalHeroPhotos(data.categories);
  }, [data]);

  useEffect(() => {
    if (validPhotos.length > 0 && !activeHeroItem) {
      setActiveHeroItem(validPhotos[0]);
      extractPaletteFromImage(resolveCardThumbSrc(validPhotos[0])).then(setActivePalette);
    }
  }, [validPhotos, activeHeroItem]);

  const handleBackgroundChange = useCallback((item: MediaItem) => {
    setActiveHeroItem(item);
    extractPaletteFromImage(resolveCardThumbSrc(item)).then(setActivePalette);
  }, []);

  const featuredMemoryHref = useMemo(() => {
    if (!activeHeroItem || !data) return null;
    for (const cat of data.categories) {
      for (const ev of cat.events) {
        if (ev.items.some((i) => i.id === activeHeroItem.id)) {
          return `/category/${cat.slug}?album=${encodeURIComponent(ev.id)}&media=${encodeURIComponent(activeHeroItem.id)}`;
        }
      }
    }
    return `/category/${activeHeroItem.categorySlug}`;
  }, [activeHeroItem, data]);

  if (loading || !data) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-[#09090b] text-[#fafaf9] px-6 text-center">
        <div className="w-12 h-12 rounded-full overflow-hidden ring-1 ring-white/25 bg-zinc-950 p-1.5 mb-5">
          <img
            src="/Elie_Logo_Avatar/TatouFinal.svg"
            alt="Moments of Joy emblem"
            width={48}
            height={48}
            className="w-full h-full object-contain invert brightness-110"
          />
        </div>
        <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em]">
          Moments of Joy in Our Lives
        </h1>
        <p className="text-[15px] text-[#a8a29e] mt-2">
          Preparing your family &amp; travel collections...
        </p>
      </div>
    );
  }

  const categories = data.categories || [];
  const featuredMeta = activeHeroItem ? getMediaAlbumYearLabel(activeHeroItem) : null;

  const gridColsClass =
    categories.length === 1
      ? "max-w-md mx-auto grid-cols-1"
      : categories.length === 2
      ? "max-w-4xl mx-auto grid-cols-1 sm:grid-cols-2"
      : categories.length === 3
      ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div className="relative min-h-dvh lg:h-dvh lg:overflow-hidden bg-[#141216] text-[#fafaf9] flex flex-col justify-between select-none">
      {/* Full-Bleed Vibrant Living Hero Background */}
      <div className="fixed inset-0 w-full h-full pointer-events-none z-0">
        {validPhotos.length > 0 ? (
          <SmoothCrossfadeImage
            items={validPhotos}
            intervalMs={6500}
            fitMode="cover"
            heroDisplayTier={true}
            priority={true}
            brightnessClass="brightness-[0.94] saturate-[1.12]"
            onItemChange={handleBackgroundChange}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-indigo-950 via-slate-900 to-amber-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/18 via-50% to-black/22" />
        <div className="absolute inset-0 bg-radial-vignette opacity-25" />
      </div>

      {/* Borderless Single-Line Top Masthead */}
      <header className="relative z-20 px-5 sm:px-10 py-4 sm:py-5 flex items-center justify-between gap-4">
        <BrandLogo
          isHero={true}
          textGradientStyle={activePalette.textGradientStyle}
        />

        <nav aria-label="Primary actions" className="flex items-center gap-2 shrink-0">
          <Link
            to="/people"
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-full bg-black/35 hover:bg-black/55 text-white border border-white/25 backdrop-blur-md text-[13px] font-medium transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 whitespace-nowrap"
            title="Identify people and auto-tag photos for name search"
          >
            <Users
              className="w-4 h-4 shrink-0 transition-colors duration-700"
              style={{ color: activePalette.accent }}
            />
            <span className="hidden sm:inline">People</span>
          </Link>

          <button
            type="button"
            onClick={() => openSearch()}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-full bg-black/35 hover:bg-black/55 text-white border border-white/25 backdrop-blur-md text-[13px] font-medium transition-[background-color,border-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            title="Search memories naturally by description, AI tags, people, or categories (Cmd+K)"
          >
            <Search
              className="w-4 h-4 shrink-0 transition-colors duration-700"
              style={{ color: activePalette.accent }}
            />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden md:inline text-[13px] opacity-75 tabular-nums">⌘K</kbd>
          </button>

          <MusicToggle variant="header" />

          <SystemControlsMenu
            variant="hero"
            isRefreshing={isRefreshing}
            onSync={() => refreshPortfolio(true)}
          />
        </nav>
      </header>

      {/* Main Single-Viewport Stage: Headline + All Collections in One Row */}
      <main className="relative z-10 max-w-[1600px] mx-auto w-full px-5 sm:px-10 pb-6 sm:pb-8 pt-2 flex flex-col justify-end flex-1">
        {/* Headline + In-Frame Attribution (Color-Harmonized to Active Background Photo) */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5 sm:mb-6">
          <div className="max-w-3xl">
            <h1 className="font-display font-semibold text-[clamp(2rem,3.8vw,3.5rem)] leading-[1.06] tracking-[-0.03em]">
              <span className="relative inline-block pb-0.5">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 select-none pointer-events-none"
                  style={{
                    color: "rgba(10, 12, 18, 0.82)",
                    WebkitTextStroke: "3.5px rgba(10, 12, 18, 0.82)",
                    textShadow:
                      "0 2px 6px rgba(0, 0, 0, 0.90), 0 6px 22px rgba(0, 0, 0, 0.78), 0 12px 38px rgba(0, 0, 0, 0.58)",
                  }}
                >
                  Capturing Joy, One Memory at a Time
                </span>
                <span
                  className="relative z-10 inline-block"
                  style={activePalette.textGradientStyle}
                >
                  Capturing Joy, One Memory at a Time
                </span>
              </span>
            </h1>
            <p
              style={{ color: activePalette.heroSubtitleColor }}
              className="mt-2 text-[15px] font-medium leading-[1.5] max-w-[54ch] drop-shadow-[0_2px_12px_rgba(0,0,0,0.82)] transition-colors duration-700"
            >
              Explore curated photo albums and cinema-grade family videos across every milestone and journey.
            </p>
          </div>

          {featuredMeta && featuredMemoryHref && (
            <Link
              to={featuredMemoryHref}
              style={{ color: activePalette.heroSubtitleColor }}
              className="group inline-flex items-center gap-2 text-[13px] hover:text-white transition-colors duration-300 self-start md:self-end pb-1 shrink-0 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]"
              title="Open this photograph in its album"
            >
              <span className="opacity-85">In frame:</span>
              <span className="font-semibold underline decoration-white/55 underline-offset-4 group-hover:decoration-white">
                {featuredMeta.albumName}
                {featuredMeta.year && !featuredMeta.albumName.includes(featuredMeta.year)
                  ? `, ${featuredMeta.year}`
                  : ""}
              </span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5 shrink-0"
                style={{ color: activePalette.accent }}
              />
            </Link>
          )}
        </div>

        {/* All Collections Side-by-Side on the First Row */}
        <div className={`w-full grid gap-5 sm:gap-6 ${gridColsClass}`}>
          {categories.map((cat, index) => (
            <CategoryGalleryCard
              key={cat.id}
              category={cat}
              index={index}
              palette={activePalette}
            />
          ))}
        </div>
      </main>
    </div>
  );
}
