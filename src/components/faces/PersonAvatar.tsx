"use client";

import React, { useState } from "react";

interface PersonAvatarProps {
  name: string;
  src?: string | null;
  sizeClass?: string;
}

const MONOGRAM_TONES = [
  "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  "bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200",
  "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  "bg-rose-100 text-rose-900 dark:bg-rose-950/60 dark:text-rose-200",
  "bg-indigo-100 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200",
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getToneIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % MONOGRAM_TONES.length;
  }
  return Math.abs(hash) % MONOGRAM_TONES.length;
}

export default function PersonAvatar({
  name,
  src,
  sizeClass = "w-20 h-20",
}: PersonAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (src && !imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-xl overflow-hidden shrink-0 bg-slate-200 dark:bg-slate-800 border border-slate-200/80 dark:border-white/10`}
      >
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const tone = MONOGRAM_TONES[getToneIndex(name)];

  return (
    <div
      aria-hidden="true"
      className={`${sizeClass} rounded-xl shrink-0 flex items-center justify-center font-display font-semibold text-lg tracking-tight border border-slate-200/80 dark:border-white/10 ${tone}`}
    >
      {getInitials(name)}
    </div>
  );
}
