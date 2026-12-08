"use client";

import React, { useMemo } from "react";
import { EventFolder } from "@/lib/types";
import { isVideoAssetUrl, resolveCardThumbSrc } from "@/lib/media-display";
import { ArrowRight } from "lucide-react";

interface MemorySpotlightProps {
  events: EventFolder[];
  onSelectEvent: (event: EventFolder) => void;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function extractMonthFromEvent(ev: EventFolder): number | null {
  if (ev.rawDate) {
    const match = ev.rawDate.match(/^\d{4}[-_](\d{1,2})/);
    if (match) {
      const m = parseInt(match[1], 10);
      if (m >= 1 && m <= 12) return m;
    }
  }
  if (ev.formattedDate) {
    const lower = ev.formattedDate.toLowerCase();
    for (let i = 0; i < MONTH_NAMES.length; i++) {
      if (lower.includes(MONTH_NAMES[i].toLowerCase().slice(0, 3))) {
        return i + 1;
      }
    }
  }
  return null;
}

export default function MemorySpotlight({ events, onSelectEvent }: MemorySpotlightProps) {
  const spotlight = useMemo(() => {
    if (!events || events.length < 3) return null;

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const monthLabel = MONTH_NAMES[currentMonth - 1];

    const sameMonthEvents = events.filter((ev) => extractMonthFromEvent(ev) === currentMonth);

    if (sameMonthEvents.length > 0) {
      return {
        heading: `${monthLabel} throwbacks`,
        note: `Memories captured in ${monthLabel}`,
        picks: sameMonthEvents.slice(0, 4),
      };
    }

    const sortedByRichness = [...events]
      .sort((a, b) => (b.items?.length || 0) - (a.items?.length || 0))
      .slice(0, 3);

    if (sortedByRichness.length === 0) return null;

    return {
      heading: "Featured chapters",
      note: "Highlights with the most moments",
      picks: sortedByRichness,
    };
  }, [events]);

  if (!spotlight) return null;

  return (
    <section
      aria-label={spotlight.heading}
      className="mb-12 pb-10 border-b border-zinc-900/10 dark:border-white/10"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 mb-5">
        <h2 className="font-display font-semibold text-[24px] leading-[1.2] tracking-[-0.02em] text-[#111317] dark:text-[#fafaf9]">
          {spotlight.heading}
        </h2>
        <span className="text-[13px] text-[#525866] dark:text-[#a8a29e]">
          {spotlight.note}
        </span>
      </div>

      <div
        className={`grid gap-4 ${
          spotlight.picks.length === 1
            ? "grid-cols-1 max-w-md"
            : spotlight.picks.length === 2
            ? "grid-cols-1 sm:grid-cols-2"
            : spotlight.picks.length === 3
            ? "grid-cols-1 sm:grid-cols-3"
            : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
        }`}
      >
        {spotlight.picks.map((ev) => {
          const folderThumb =
            ev.folderThumbSrc && !isVideoAssetUrl(ev.folderThumbSrc) ? ev.folderThumbSrc : "";
          const thumb = folderThumb || (ev.coverMedia ? resolveCardThumbSrc(ev.coverMedia) : "");
          const label = ev.displayAge ? ev.displayAge.replace(/\s+Old$/i, "") : ev.title;
          return (
            <button
              key={`spotlight-${ev.id}`}
              type="button"
              onClick={() => onSelectEvent(ev)}
              className="group relative flex items-center gap-3.5 p-2.5 rounded-2xl bg-white/75 hover:bg-white dark:bg-[#121216] dark:hover:bg-[#18181e] border border-zinc-900/10 dark:border-white/10 text-left transition-[background-color,border-color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            >
              <div className="relative w-16 h-16 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                {thumb && (
                  <img
                    src={thumb}
                    alt={label}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-[50%_20%] group-hover:scale-105 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="font-display font-semibold text-[15px] text-[#111317] dark:text-[#fafaf9] group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors duration-150 truncate">
                  {label}
                </div>
                {ev.subtitle && (
                  <div className="text-[13px] font-medium text-amber-700 dark:text-amber-400/95 truncate">
                    {ev.subtitle}
                  </div>
                )}
                <div className="text-[13px] text-[#525866] dark:text-[#a8a29e] mt-0.5 truncate tabular-nums">
                  {ev.formattedDate ? `${ev.formattedDate} · ` : ""}
                  {ev.items.length} items
                </div>
              </div>

              <ArrowRight className="w-4 h-4 text-[#525866] dark:text-[#a8a29e] group-hover:text-amber-600 dark:group-hover:text-amber-400 group-hover:translate-x-0.5 transition-[transform,color] duration-200 shrink-0 mr-1" />
            </button>
          );
        })}
      </div>
    </section>
  );
}
