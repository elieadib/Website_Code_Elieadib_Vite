"use client";

import React, { useState } from "react";
import { Lock } from "lucide-react";

interface LogoutButtonProps {
  variant?: "dark" | "light" | "adaptive";
}

export default function LogoutButton({ variant = "dark" }: LogoutButtonProps) {
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
      });
      window.location.href = "/login";
    } catch {
      window.location.href = "/login";
    }
  };

  const styleClass =
    variant === "adaptive"
      ? "bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border-slate-200 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-200 dark:hover:text-white dark:border-white/15 backdrop-blur-md shadow-sm"
      : variant === "light"
      ? "bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border-slate-200 shadow-sm"
      : "bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border-white/15 backdrop-blur-md shadow-sm";

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={loggingOut}
      title="Lock Portfolio / Sign Out"
      className={`flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full border text-xs font-semibold transition-all hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer ${styleClass}`}
    >
      <Lock className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">Lock</span>
    </button>
  );
}
