"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useLocation } from "react-router";
import { PortfolioData } from "@/lib/types";
import { useBackgroundMusic } from "./BackgroundMusicProvider";
import SearchModal from "./SearchModal";

interface PortfolioContextType {
  data: PortfolioData | null;
  loading: boolean;
  isRefreshing: boolean;
  refreshPortfolio: (forceScan?: boolean) => Promise<void>;
  isSearchOpen: boolean;
  openSearch: (initialQuery?: string) => void;
  closeSearch: () => void;
  searchVersion: number;
  bumpSearchVersion: () => void;
  updateMediaRotation: (itemId: string, filename: string, rotation: number) => void;
}

const PortfolioContext = createContext<PortfolioContextType>({
  data: null,
  loading: true,
  isRefreshing: false,
  refreshPortfolio: async () => {},
  isSearchOpen: false,
  openSearch: () => {},
  closeSearch: () => {},
  searchVersion: 0,
  bumpSearchVersion: () => {},
  updateMediaRotation: () => {},
});

// Global module-level in-memory cache so transitions between categories are instantaneous (0ms)
let globalPortfolioCache: PortfolioData | null = null;

function rehydratePortfolioData(raw: PortfolioData): PortfolioData {
  const anyRaw = raw as any;
  if (!Array.isArray(anyRaw.years) || anyRaw.years.length === 0) {
    return raw;
  }

  const eventMap = new Map<string, any>();
  for (const cat of raw.categories || []) {
    for (const ev of cat.events || []) {
      eventMap.set(ev.id, ev);
    }
  }

  anyRaw.years = anyRaw.years.map((y: any) => {
    if ((!y.events || y.events.length === 0) && Array.isArray(y.eventIds)) {
      return {
        ...y,
        events: y.eventIds.map((id: string) => eventMap.get(id)).filter(Boolean),
      };
    }
    return y;
  });

  return raw;
}

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const isLoginPage = pathname === "/login";

  const [data, setData] = useState<PortfolioData | null>(globalPortfolioCache);
  const [loading, setLoading] = useState<boolean>(!globalPortfolioCache && !isLoginPage);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState<string>("");
  const [searchVersion, setSearchVersion] = useState<number>(0);
  const { refreshPlaylist } = useBackgroundMusic();

  const openSearch = useCallback((initialQuery = "") => {
    setSearchInitialQuery(initialQuery);
    setIsSearchOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    setIsSearchOpen(false);
  }, []);

  const bumpSearchVersion = useCallback(() => {
    setSearchVersion((v) => v + 1);
  }, []);

  const updateMediaRotation = useCallback((itemId: string, filename: string, rotation: number) => {
    const matchesItem = (it: { id?: string; filename?: string }) =>
      itemId ? it.id === itemId : it.filename === filename;

    if (globalPortfolioCache) {
      for (const cat of globalPortfolioCache.categories || []) {
        for (const ev of cat.events || []) {
          for (const it of ev.items || []) {
            if (matchesItem(it)) {
              it.rotation = rotation;
            }
          }
        }
      }
      const anyCache = globalPortfolioCache as any;
      if (Array.isArray(anyCache.years)) {
        for (const yr of anyCache.years) {
          for (const it of yr.allMedia || []) {
            if (matchesItem(it)) {
              it.rotation = rotation;
            }
          }
        }
      }
      setData({ ...globalPortfolioCache });
    }
    setSearchVersion((v) => v + 1);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("media-rotation-updated", {
          detail: { id: itemId, filename, rotation },
        })
      );
    }
  }, []);

  // Global Cmd+K / Ctrl+K keyboard shortcut listener (disabled on /login)
  useEffect(() => {
    if (isLoginPage) {
      setIsSearchOpen(false);
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isLoginPage]);

  const refreshPortfolio = useCallback(
    async (forceScan = false) => {
      if (isLoginPage) {
        setLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (forceScan) {
        setIsRefreshing(true);
        try {
          refreshPlaylist(true);
        } catch {
          // ignore
        }
      }

      try {
        const url = forceScan ? "/api/assets?refresh=true" : "/api/assets";
        const res = await fetch(url, { credentials: "same-origin" });

        if (res.status === 401) {
          globalPortfolioCache = null;
          setData(null);
          if (typeof window !== "undefined" && window.location.pathname !== "/login") {
            const current = window.location.pathname + window.location.search;
            const loginUrl =
              current && current !== "/"
                ? `/login?from=${encodeURIComponent(current)}`
                : "/login";
            window.location.href = loginUrl;
          }
          return;
        }

        if (!res.ok) throw new Error(`Failed to load portfolio data (${res.status})`);
        const rawJson: PortfolioData = await res.json();
        const json = rehydratePortfolioData(rawJson);
        globalPortfolioCache = json;
        setData(json);
        if (forceScan) {
          setSearchVersion((v) => v + 1);
        }
      } catch (err) {
        console.error("Error loading portfolio data:", err);
      } finally {
        setLoading(false);
        setIsRefreshing(false);
      }
    },
    [isLoginPage, refreshPlaylist]
  );

  useEffect(() => {
    if (isLoginPage) {
      setLoading(false);
      return;
    }
    if (!globalPortfolioCache) {
      setLoading(true);
      refreshPortfolio(false);
    }
  }, [isLoginPage, refreshPortfolio]);

  return (
    <PortfolioContext.Provider
      value={{
        data,
        loading,
        isRefreshing,
        refreshPortfolio,
        isSearchOpen,
        openSearch,
        closeSearch,
        searchVersion,
        bumpSearchVersion,
        updateMediaRotation,
      }}
    >
      {children}
      {!isLoginPage && (
        <SearchModal
          isOpen={isSearchOpen}
          onClose={closeSearch}
          initialQuery={searchInitialQuery}
        />
      )}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  return useContext(PortfolioContext);
}
