"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { withViewTransition } from "@/lib/view-transition";

export type PortfolioTheme = "dark" | "light";

interface ThemeContextValue {
  theme: PortfolioTheme;
  setTheme: (theme: PortfolioTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  toggleTheme: () => {},
});

const STORAGE_KEY = "portfolio_theme_v2";

function applyDomTheme(next: PortfolioTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (next === "dark") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<PortfolioTheme>("light");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const resolved: PortfolioTheme = saved === "dark" ? "dark" : "light";
      setThemeState(resolved);
      applyDomTheme(resolved);
    } catch {
      applyDomTheme("light");
    }
  }, []);

  const setTheme = useCallback((next: PortfolioTheme) => {
    withViewTransition(() => {
      setThemeState(next);
      applyDomTheme(next);
    });
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
