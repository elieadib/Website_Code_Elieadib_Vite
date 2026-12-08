"use client";

import React, { useState, useEffect, useRef, useId } from "react";
import { Link } from "react-router";
import {
  SlidersHorizontal,
  ChevronDown,
  Sun,
  Moon,
  RefreshCw,
  Lock,
  Rows3,
  LayoutGrid,
  Users,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";

interface SystemControlsMenuProps {
  variant?: "hero" | "adaptive";
  isRefreshing: boolean;
  onSync: () => void;
  layoutMode?: "grid" | "carousels";
  onToggleLayoutMode?: () => void;
}

export default function SystemControlsMenu({
  variant = "adaptive",
  isRefreshing,
  onSync,
  layoutMode,
  onToggleLayoutMode,
}: SystemControlsMenuProps) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  const [hovered, setHovered] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const shouldFocusFirstItemRef = useRef(false);
  const menuId = useId();

  const showMenu = hovered || pinnedOpen;

  useEffect(() => {
    if (!pinnedOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPinnedOpen(false);
        setHovered(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [pinnedOpen]);

  useEffect(() => {
    if (!showMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setPinnedOpen(false);
        setHovered(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [showMenu]);

  useEffect(() => {
    if (showMenu && shouldFocusFirstItemRef.current) {
      shouldFocusFirstItemRef.current = false;
      requestAnimationFrame(() => {
        const first = menuRef.current?.querySelector<HTMLElement>(
          '[role="menuitem"]:not([disabled])'
        );
        first?.focus();
      });
    }
  }, [showMenu]);

  const handleTriggerClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const isKeyboardActivation = e.detail === 0;
    if (pinnedOpen) {
      setPinnedOpen(false);
      setHovered(false);
      return;
    }
    if (isKeyboardActivation) {
      shouldFocusFirstItemRef.current = true;
    }
    setPinnedOpen(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      shouldFocusFirstItemRef.current = true;
      setPinnedOpen(true);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') || []
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(currentIndex + 1 + items.length) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(currentIndex - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Tab") {
      setPinnedOpen(false);
      setHovered(false);
    }
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch {
      window.location.href = "/login";
    }
  };

  const triggerStyleClass =
    variant === "hero"
      ? "bg-black/35 hover:bg-black/55 text-white border-white/25 backdrop-blur-md"
      : "bg-white/90 hover:bg-white dark:bg-white/10 dark:hover:bg-white/15 text-[#111317] dark:text-[#fafaf9] border-zinc-900/12 dark:border-white/15";

  const itemBaseClass =
    "w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[42px] rounded-xl text-[13px] font-medium text-[#111317] dark:text-[#fafaf9] hover:bg-zinc-900/5 dark:hover:bg-white/10 transition-colors duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400";

  return (
    <div
      ref={containerRef}
      className="relative inline-flex items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={showMenu}
        aria-controls={menuId}
        title="Display settings, people, library sync, and lock"
        aria-label="Settings menu"
        className={`flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-full border text-[13px] font-medium transition-[background-color,border-color,color] duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${triggerStyleClass}`}
      >
        {isRefreshing ? (
          <RefreshCw className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
        ) : (
          <SlidersHorizontal className="w-4 h-4 shrink-0" />
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-75 transition-transform duration-150 ${
            showMenu ? "rotate-180" : ""
          }`}
        />
      </button>

      {showMenu && (
        <div className="absolute top-full pt-2 right-0 z-50">
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label="Settings"
            onKeyDown={handleMenuKeyDown}
            className="p-1.5 rounded-2xl bg-white/96 dark:bg-[#121216]/96 backdrop-blur-2xl border border-zinc-900/12 dark:border-white/14 shadow-2xl min-w-[236px] animate-in fade-in zoom-in-95"
          >
            <Link
              to="/people"
              role="menuitem"
              onClick={() => {
                setPinnedOpen(false);
                setHovered(false);
              }}
              className={itemBaseClass}
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                <span>People &amp; Faces</span>
              </span>
              <span className="text-[13px] text-[#525866] dark:text-[#a8a29e]">Tag</span>
            </Link>

            {onToggleLayoutMode && (
              <button
                type="button"
                role="menuitem"
                onClick={() => onToggleLayoutMode()}
                className={itemBaseClass}
              >
                <span className="flex items-center gap-2.5">
                  {layoutMode === "grid" ? (
                    <Rows3 className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  ) : (
                    <LayoutGrid className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  )}
                  <span>{layoutMode === "grid" ? "Carousel view" : "Grid view"}</span>
                </span>
                <span className="text-[13px] text-[#525866] dark:text-[#a8a29e]">
                  {layoutMode === "carousels" ? "Carousel" : "Grid"}
                </span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={() => toggleTheme()}
              className={itemBaseClass}
            >
              <span className="flex items-center gap-2.5">
                {isDark ? (
                  <Sun className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Moon className="w-4 h-4 text-zinc-600 shrink-0" />
                )}
                <span>{isDark ? "Gallery light" : "Cinema dark"}</span>
              </span>
              <span className="text-[13px] text-[#525866] dark:text-[#a8a29e]">
                {isDark ? "Dark" : "Light"}
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              disabled={isRefreshing}
              onClick={() => onSync()}
              className={itemBaseClass}
            >
              <span className="flex items-center gap-2.5">
                <RefreshCw
                  className={`w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0 ${
                    isRefreshing ? "animate-spin" : ""
                  }`}
                />
                <span>{isRefreshing ? "Syncing library..." : "Sync library"}</span>
              </span>
            </button>

            <hr className="my-1.5 border-zinc-900/10 dark:border-white/10" />

            <button
              type="button"
              role="menuitem"
              disabled={loggingOut}
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 min-h-[42px] rounded-xl text-[13px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors duration-150 cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>{loggingOut ? "Locking..." : "Lock portfolio"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
