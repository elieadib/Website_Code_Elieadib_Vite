import React, { Suspense, lazy } from "react";
import { Routes, Route, Navigate } from "react-router";
import { ThemeProvider } from "@/components/ThemeProvider";
import { BackgroundMusicProvider } from "@/components/BackgroundMusicProvider";
import { PortfolioProvider } from "@/components/PortfolioProvider";
import HomePage from "./pages/HomePage";
import CategoryPage from "./pages/CategoryPage";
import LoginPage from "./pages/LoginPage";

const PeoplePage = lazy(() => import("./pages/PeoplePage"));

export default function App() {
  return (
    <ThemeProvider>
      <BackgroundMusicProvider>
        <PortfolioProvider>
          <Suspense
            fallback={
              <div className="min-h-dvh w-full flex items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b]">
                <div className="w-7 h-7 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/category/:slug" element={<CategoryPage />} />
              <Route path="/people" element={<PeoplePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </PortfolioProvider>
      </BackgroundMusicProvider>
    </ThemeProvider>
  );
}
