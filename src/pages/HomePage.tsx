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
import MusicToggle from "@/components/MusicToggle";
import BrandLogo from "@/components/BrandLogo";
import SystemControlsMenu from "@/components/SystemControlsMenu";
import { usePortfolio } from "@/components/PortfolioProvider";
import { ArrowRight, FolderOpen, Search, Users } from "lucide-react";

function CategoryGalleryCard({
  category,
  index,
}: {
  category: Category;
  index: number;
}) {
  const allItems = useMemo(() => getInterleavedCategoryMedia(category), [category]);

  const cardTints = [
    "from-amber-950/58 via-slate-900/62 to-rose-950/58",
    "from-sky-950/58 via-slate-900/62 to-indigo-950/58",
    "from-emerald-950/58 via-slate-900/62 to-teal-950/58",
    "from-violet-950/58 via-slate-900/62 to-fuchsia-950/58",
  ];
  const hoverBorders = [
    "hover:border-amber-300/85 hover:shadow-[0_24px_60px_rgba(245,158,11,0.28)]",
    "hover:border-sky-300/85 hover:shadow-[0_24px_60px_rgba(56,189,248,0.28)]",
    "hover:border-emerald-300/85 hover:shadow-[0_24px_60px_rgba(52,211,153,0.28)]",
    "hover:border-violet-300/85 hover:shadow-[0_24px_60px_rgba(167,139,250,0.28)]",
  ];
  const captionTint = cardTints[index % cardTints.length];
  const hoverBorder = hoverBorders[index % hoverBorders.length];

  return (
    <Link
      to={`/category/${category.slug}`}
      className={`group relative flex flex-col rounded-2xl overflow-hidden bg-slate-900/45 backdrop-blur-md border border-white/25 ${hoverBorder} shadow-[0_20px_50px_rgba(15,23,42,0.45)] transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400`}
    >
      {/* Large Unobstructed Live Crossfade Photographic Preview */}
      <div className="relative w-full aspect-[4/3] lg:aspect-auto lg:h-[clamp(260px,42vh,460px)] bg-slate-900/60 overflow-hidden">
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
          <div className="w-full h-full flex flex-col items-center justify-center text-zinc-300 text-[14px] gap-1.5">
            <FolderOpen className="w-7 h-7 opacity-60" />
            <span>No albums yet</span>
          </div>
        )}
      </div>

      {/* Luminous Colour-Tinted Translucent Caption Block */}
      <div
        className={`p-5 sm:p-6 bg-gradient-to-br ${captionTint} backdrop-blur-xl border-t border-white/20 flex items-end justify-between gap-4`}
      >
        <div className="min-w-0 flex-1">
          <p className="text-[13px] sm:text-[14px] text-white/85 leading-snug line-clamp-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
            {category.description}
          </p>

          <h2 className="mt-1.5 font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] leading-[1.15] text-white group-hover:text-amber-200 transition-colors duration-150 truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)]">
            {category.name}
          </h2>

          <p className="mt-2.5 text-[14px] text-white/90 tabular-nums truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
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

        <div className="w-10 h-10 rounded-full border border-amber-300/40 bg-amber-400/20 group-hover:bg-amber-400 group-hover:border-amber-300 group-hover:text-zinc-950 text-amber-100 flex items-center justify-center transition-[background-color,border-color,color] duration-200 shrink-0 shadow-sm">
          <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const { data, loading, isRefreshing, refreshPortfolio, openSearch } = usePortfolio();
  const [activeHeroItem, setActiveHeroItem] = useState<MediaItem | null>(null);

  const validPhotos = useMemo(() => {
    if (!data) return [];
    return getInterleavedGlobalHeroPhotos(data.categories);
  }, [data]);

  useEffect(() => {
    if (validPhotos.length > 0 && !activeHeroItem) {
      setActiveHeroItem(validPhotos[0]);
    }
  }, [validPhotos, activeHeroItem]);

  const handleBackgroundChange = useCallback((item: MediaItem) => {
    setActiveHeroItem(item);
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
    <div className="relative min-h-dvh lg:h-dvh lg:overflow-hidden bg-[#09090b] text-[#fafaf9] flex flex-col justify-between select-none">
      {/* Full-Bleed Vibrant Living Hero Background */}
      <div className="fixed inset-0 w-full h-full pointer-events-none z-0">
        {validPhotos.length > 0 ? (
          <SmoothCrossfadeImage
            items={validPhotos}
            intervalMs={6500}
            fitMode="cover"
            heroDisplayTier={true}
            priority={true}
            brightnessClass="brightness-[0.98] saturate-[1.14]"
            onItemChange={handleBackgroundChange}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-indigo-950 via-slate-900 to-amber-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-indigo-950/20 via-50% to-amber-950/20" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(251,191,36,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(56,189,248,0.16),transparent_55%)]" />
      </div>

      {/* Borderless Single-Line Top Masthead */}
      <header className="relative z-20 px-5 sm:px-10 py-4 sm:py-5 flex items-center justify-between gap-4">
        <BrandLogo isHero={true} />

        <nav aria-label="Primary actions" className="flex items-center gap-2 shrink-0">
          <Link
            to="/people"
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-full bg-black/40 hover:bg-black/60 text-white border border-white/25 backdrop-blur-md text-[13px] font-medium transition-[background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 whitespace-nowrap"
            title="Identify people and auto-tag photos for name search"
          >
            <Users className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">People</span>
          </Link>

          <button
            type="button"
            onClick={() => openSearch()}
            className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-full bg-black/40 hover:bg-black/60 text-white border border-white/25 backdrop-blur-md text-[13px] font-medium transition-[background-color,border-color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            title="Search memories naturally by description, AI tags, people, or categories (Cmd+K)"
          >
            <Search className="w-4 h-4 text-amber-400 shrink-0" />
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
        {/* Headline + In-Frame Attribution with Translucent Glass Backing */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-5 sm:mb-6">
          <div className="max-w-3xl rounded-2xl bg-gradient-to-r from-slate-950/55 via-indigo-950/45 to-slate-950/40 backdrop-blur-md border border-white/20 px-5 py-4 sm:px-6 sm:py-5 shadow-[0_12px_36px_rgba(0,0,0,0.28)]">
            <h1 className="font-display font-semibold text-white text-[clamp(1.9rem,3.6vw,3.3rem)] leading-[1.06] tracking-[-0.03em] drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
              Capturing Joy, One Memory at a Time
            </h1>
            <p className="mt-2 text-[15px] text-white/90 leading-[1.5] max-w-[54ch] drop-shadow-[0_1px_6px_rgba(0,0,0,0.5)]">
              Explore curated photo albums and cinema-grade family videos across every milestone and journey.
            </p>
          </div>

          {featuredMeta && featuredMemoryHref && (
            <Link
              to={featuredMemoryHref}
              className="group inline-flex items-center gap-2 text-[13px] text-white hover:text-amber-200 transition-colors duration-150 self-start md:self-end shrink-0 rounded-full bg-slate-950/50 hover:bg-slate-950/65 backdrop-blur-md border border-white/20 px-4 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.25)]"
              title="Open this photograph in its album"
            >
              <span className="text-amber-200/90">In frame:</span>
              <span className="font-medium underline decoration-white/50 underline-offset-4 group-hover:decoration-amber-300">
                {featuredMeta.albumName}
                {featuredMeta.year && !featuredMeta.albumName.includes(featuredMeta.year)
                  ? `, ${featuredMeta.year}`
                  : ""}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-amber-300 transition-transform duration-150 group-hover:translate-x-0.5 shrink-0" />
            </Link>
          )}
        </div>

        {/* All Collections Side-by-Side on the First Row */}
        <div className={`w-full grid gap-5 sm:gap-6 ${gridColsClass}`}>
          {categories.map((cat, index) => (
            <CategoryGalleryCard key={cat.id} category={cat} index={index} />
          ))}
        </div>
      </main>
    </div>
  );
}
