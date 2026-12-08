"use client";

import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "./ThemeProvider";

interface ThemeToggleProps {
  /** "hero" keeps translucent dark glass over Hero imagery; "adaptive" adapts to Light/Cinema Dark headers */
  variant?: "hero" | "adaptive";
}

export default function ThemeToggle({ variant = "adaptive" }: ThemeToggleProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  const styleClass =
    variant === "hero"
      ? "bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border-white/15 backdrop-blur-md"
      : "bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border-slate-200 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-200 dark:hover:text-white dark:border-white/15 backdrop-blur-md";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? "Switch gallery to Daylight mode" : "Switch gallery to Cinema Dark mode"}
      aria-label={isDark ? "Switch gallery to Daylight mode" : "Switch gallery to Cinema Dark mode"}
      className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full border text-xs font-semibold shadow-sm transition-all hover:scale-105 active:scale-95 cursor-pointer ${styleClass}`}
    >
      {isDark ? (
        <>
          <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="hidden xl:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span className="hidden xl:inline">Cinema</span>
        </>
      )}
    </button>
  );
}
