"use client";

import React, { useState, useEffect } from "react";
import { Category, PortfolioStats } from "@/lib/types";
import {
  Heart,
  Video,
  Compass,
  Film,
  Sparkles,
  Search,
  X,
  Server,
  RefreshCw,
  FolderOpen,
  Image as ImageIcon,
  Menu
} from "lucide-react";
import { usePortfolio } from "./PortfolioProvider";

interface NavbarProps {
  categories: Category[];
  stats: PortfolioStats;
  selectedCategory: string | null;
  onSelectCategory: (slug: string | null) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
}

export const categoryIconMap: Record<string, React.ElementType> = {
  Heart,
  Video,
  Compass,
  Film,
  Sparkles,
  FolderOpen,
  Image: ImageIcon,
};

export default function Navbar({
  categories,
  stats,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  onRefresh,
  isRefreshing = false,
}: NavbarProps) {
  const { openSearch } = usePortfolio();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 px-4 sm:px-6 lg:px-8 py-3 ${
        scrolled
          ? "bg-white/85 backdrop-blur-md shadow-sm border-b border-slate-200/60 py-2.5"
          : "bg-gradient-to-b from-black/40 via-black/20 to-transparent text-white"
      }`}
    >
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        {/* Brand Logo */}
        <div
          onClick={() => {
            onSelectCategory(null);
            onSearchChange("");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          className="flex items-center gap-2.5 cursor-pointer group select-none"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-joy-500 to-coral-500 flex items-center justify-center text-white shadow-md shadow-joy-500/30 group-hover:scale-105 transition-transform">
            <Sparkles className="w-5 h-5 animate-pulse-subtle" />
          </div>
          <div>
            <span
              className={`font-display font-bold text-lg sm:text-xl tracking-tight transition-colors ${
                scrolled ? "text-slate-900" : "text-white drop-shadow-md"
              }`}
            >
              Moments<span className="text-joy-500">.</span>
            </span>
            <div className="hidden sm:flex items-center gap-2 text-[11px] font-medium opacity-80">
              <span>{stats.totalPhotos} Photos</span>
              <span>•</span>
              <span>{stats.totalVideos} Videos</span>
            </div>
          </div>
        </div>

        {/* Desktop Category Navigation */}
        <nav className="hidden md:flex items-center gap-1.5 p-1 rounded-full bg-slate-100/80 backdrop-blur-md border border-slate-200/80 shadow-inner">
          <button
            onClick={() => onSelectCategory(null)}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              selectedCategory === null
                ? "bg-white text-joy-600 shadow-sm font-bold"
                : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
            }`}
          >
            All Stories
          </button>
          {categories.map((cat) => {
            const IconComponent = categoryIconMap[cat.icon] || FolderOpen;
            const isSelected = selectedCategory === cat.slug;
            return (
              <button
                key={cat.id}
                onClick={() => onSelectCategory(cat.slug)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all ${
                  isSelected
                    ? "bg-white text-slate-900 shadow-sm font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                }`}
              >
                <IconComponent
                  className="w-3.5 h-3.5"
                  style={{ color: isSelected ? cat.accentColor : undefined }}
                />
                <span>{cat.name}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200/60 font-semibold text-slate-500">
                  {cat.totalItems}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Search & Actions */}
        <div className="flex items-center gap-2">
          {/* Spotlight Search Trigger Button */}
          <button
            type="button"
            onClick={() => openSearch(searchQuery || "")}
            className={`relative flex items-center justify-between transition-all rounded-full text-xs border px-3 py-1.5 group cursor-pointer ${
              scrolled
                ? "bg-slate-100 hover:bg-white border-slate-200 text-slate-500 hover:text-slate-800"
                : "bg-black/30 hover:bg-black/40 backdrop-blur-md border-white/20 text-white/80 hover:text-white"
            } w-9 sm:w-52`}
            title="Search naturally by description, AI tags, people, or categories (⌘K)"
          >
            <div className="flex items-center gap-2 overflow-hidden">
              <Search
                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                  scrolled ? "text-slate-500 group-hover:text-joy-500" : "text-white/80 group-hover:text-joy-400"
                }`}
              />
              <span className="hidden sm:inline truncate select-none text-left">
                {searchQuery ? searchQuery : "Search memories..."}
              </span>
            </div>
            <kbd
              className={`hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                scrolled
                  ? "bg-slate-200/80 border-slate-300 text-slate-600"
                  : "bg-white/15 border-white/25 text-white/90"
              }`}
            >
              ⌘K
            </kbd>
          </button>

          {/* Unraid Rescan Button */}
          <button
            onClick={onRefresh}
            title="Scan /assets/ folder for new media"
            disabled={isRefreshing}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all border ${
              scrolled
                ? "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                : "bg-white/20 hover:bg-white/30 text-white border-white/30 backdrop-blur-md"
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-joy-500" : ""}`} />
            <span className="hidden lg:inline">Rescan</span>
          </button>

          {/* Mobile menu trigger */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className={`p-2 rounded-xl md:hidden ${
              scrolled ? "text-slate-700 hover:bg-slate-100" : "text-white hover:bg-white/20"
            }`}
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Mobile Category Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden mt-3 p-4 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200 shadow-xl space-y-2 text-slate-900 animate-in slide-in-from-top-2">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
            Categories & Folders
          </div>
          {/* Mobile Search Trigger */}
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              openSearch(searchQuery || "");
            }}
            className="w-full flex items-center justify-between p-2.5 rounded-xl text-sm font-semibold bg-joy-50 text-joy-600 hover:bg-joy-100 transition-colors mb-2"
          >
            <div className="flex items-center gap-2.5">
              <Search className="w-4 h-4 text-joy-500" />
              <span>Search Memories...</span>
            </div>
            <kbd className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-joy-200 text-slate-600">
              ⌘K
            </kbd>
          </button>
          <button
            onClick={() => {
              onSelectCategory(null);
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center justify-between p-2.5 rounded-xl text-sm font-medium ${
              selectedCategory === null ? "bg-joy-50 text-joy-600 font-bold" : "hover:bg-slate-100"
            }`}
          >
            <span>All Stories</span>
            <span className="text-xs bg-slate-200 px-2 py-0.5 rounded-full text-slate-600 font-bold">
              {stats.totalEvents} albums
            </span>
          </button>
          {categories.map((cat) => {
            const IconComponent = categoryIconMap[cat.icon] || FolderOpen;
            const isSelected = selectedCategory === cat.slug;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  onSelectCategory(cat.slug);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between p-2.5 rounded-xl text-sm font-medium ${
                  isSelected ? "bg-joy-50 text-joy-600 font-bold" : "hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <IconComponent className="w-4 h-4" style={{ color: cat.accentColor }} />
                  <span>{cat.name}</span>
                </div>
                <span className="text-xs bg-slate-100 px-2 py-0.5 rounded-full text-slate-600 font-medium">
                  {cat.totalItems} items
                </span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
