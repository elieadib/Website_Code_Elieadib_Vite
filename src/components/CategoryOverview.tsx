"use client";

import React from "react";
import { Category } from "@/lib/types";
import { categoryIconMap } from "./Navbar";
import { ArrowRight, Image as ImageIcon, Video, FolderOpen, Calendar } from "lucide-react";

interface CategoryOverviewProps {
  categories: Category[];
  selectedCategory: string | null;
  onSelectCategory: (slug: string | null) => void;
}

export default function CategoryOverview({
  categories,
  selectedCategory,
  onSelectCategory,
}: CategoryOverviewProps) {
  return (
    <section id="categories" className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-joy-100 text-joy-800 text-xs font-bold uppercase tracking-wider mb-2">
            <span>Portfolio Sections</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 tracking-tight">
            Explore by Category
          </h2>
          <p className="text-slate-500 text-sm sm:text-base mt-1 max-w-xl">
            Choose a collection to browse dedicated photo galleries or watch high-definition video memories.
          </p>
        </div>

        {/* Reset / All filter */}
        {selectedCategory && (
          <button
            onClick={() => onSelectCategory(null)}
            className="self-start md:self-auto text-xs font-bold text-joy-600 hover:text-joy-700 bg-joy-50 hover:bg-joy-100 px-4 py-2 rounded-full transition-all flex items-center gap-1.5"
          >
            <span>Show All Categories</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Categories Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {categories.map((cat) => {
          const IconComp = categoryIconMap[cat.icon] || FolderOpen;
          const isSelected = selectedCategory === cat.slug;
          
          // Get first 4 preview items across events in this category
          const previewItems = cat.events
            .flatMap((e) => e.items)
            .slice(0, 4);

          return (
            <div
              key={cat.id}
              onClick={() => onSelectCategory(isSelected ? null : cat.slug)}
              className={`group relative rounded-3xl p-6 transition-all duration-300 cursor-pointer flex flex-col justify-between border ${
                isSelected
                  ? "bg-white ring-2 ring-joy-500 shadow-xl border-transparent scale-[1.02]"
                  : "bg-white/80 hover:bg-white border-slate-200/80 hover:border-slate-300 shadow-glass hover:shadow-glass-hover hover:-translate-y-1"
              }`}
            >
              {/* Top Accent Gradient Pill */}
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4 transition-transform group-hover:scale-110 shadow-sm"
                style={{ backgroundColor: `${cat.accentColor}15`, color: cat.accentColor }}
              >
                <IconComp className="w-6 h-6" />
              </div>

              {/* Title & Description */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-slate-900 group-hover:text-joy-600 transition-colors">
                    {cat.name}
                  </h3>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${cat.badgeColor}`}
                  >
                    {cat.type.toUpperCase()}
                  </span>
                </div>

                <p className="text-slate-500 text-xs mt-2 line-clamp-2 leading-relaxed">
                  {cat.description}
                </p>
              </div>

              {/* Mini Visual Mosaic Preview */}
              <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl overflow-hidden bg-slate-100 p-1.5 aspect-video relative">
                {previewItems.length > 0 ? (
                  previewItems.map((item, idx) => (
                    <div
                      key={item.id || idx}
                      className={`relative overflow-hidden rounded-lg bg-slate-200 ${
                        previewItems.length === 1
                          ? "col-span-2 row-span-2 h-full"
                          : previewItems.length === 3 && idx === 0
                          ? "row-span-2 h-full"
                          : "h-16"
                      }`}
                    >
                      <img
                        src={item.src}
                        alt={item.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                      />
                      {item.type === "video" && (
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                          <Video className="w-3.5 h-3.5 text-white" />
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="col-span-2 h-full flex flex-col items-center justify-center text-slate-400 text-xs">
                    <FolderOpen className="w-6 h-6 mb-1 opacity-50" />
                    <span>Empty folder</span>
                  </div>
                )}
              </div>

              {/* Footer Stats & Jump Arrow */}
              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-slate-700">
                    {cat.events.length} {cat.events.length === 1 ? "album" : "albums"}
                  </span>
                  <span>•</span>
                  <span>{cat.totalItems} files</span>
                </div>

                <div className="w-7 h-7 rounded-full bg-slate-100 group-hover:bg-joy-500 group-hover:text-white flex items-center justify-center transition-all">
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
