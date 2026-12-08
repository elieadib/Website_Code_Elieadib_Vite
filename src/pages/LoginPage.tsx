"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "react-router";
import { Lock, KeyRound, Eye, EyeOff, ArrowRight, ShieldCheck } from "lucide-react";
import { sanitizeRedirectPath } from "@/lib/auth";

function LoginForm() {
  const [searchParams] = useSearchParams();
  const fromParam = searchParams.get("from");

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (error) setError("");
  }, [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loading) return;

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        const destination = sanitizeRedirectPath(fromParam);
        window.location.href = destination;
      } else {
        setError(data.error || "Incorrect password. Please try again.");
        setShake(true);
        setTimeout(() => setShake(false), 320);
      }
    } catch {
      setError("Network error occurred. Please try again.");
      setShake(true);
      setTimeout(() => setShake(false), 320);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`relative z-10 w-full max-w-md p-8 sm:p-10 rounded-3xl bg-white dark:bg-[#121216] border border-zinc-900/10 dark:border-white/12 shadow-xl dark:shadow-2xl ${
        shake ? "animate-wiggle" : ""
      }`}
    >
      <div className="flex flex-col items-center text-center">
        <div className="w-14 h-14 rounded-full bg-amber-500/10 dark:bg-white/[0.04] border border-amber-500/25 dark:border-white/15 flex items-center justify-center text-amber-600 dark:text-amber-400 mb-5">
          <Lock className="w-6 h-6" />
        </div>

        <h1 className="font-display font-semibold text-[28px] sm:text-[32px] text-[#111317] dark:text-[#fafaf9] tracking-[-0.03em] leading-[1.1]">
          Moments of Joy
        </h1>
        <p className="text-[#525866] dark:text-[#a8a29e] text-[15px] mt-2.5 leading-[1.55] max-w-[34ch]">
          Enter the family password to open Elie Adib&apos;s curated photo and video archive.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <div>
          <label
            htmlFor="portfolio-password"
            className="block text-[13px] font-medium text-[#111317] dark:text-[#d6d3d1] mb-2"
          >
            Family password
          </label>

          <div className="relative flex items-center">
            <KeyRound className="w-4 h-4 absolute left-3.5 text-[#525866] dark:text-[#a8a29e] pointer-events-none" />

            <input
              id="portfolio-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              disabled={loading}
              className="w-full pl-10 pr-11 py-3 rounded-xl bg-[#f6f7f8] dark:bg-[#09090b] border border-zinc-900/15 dark:border-white/15 text-[#111317] dark:text-[#fafaf9] placeholder-zinc-400 dark:placeholder-zinc-500 text-[15px] outline-none transition-[border-color,box-shadow] duration-150 focus:border-amber-500 dark:focus:border-amber-400 focus:ring-2 focus:ring-amber-500/25 disabled:opacity-50"
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-3 p-1.5 text-[#525866] hover:text-[#111317] dark:text-[#a8a29e] dark:hover:text-[#fafaf9] transition-colors duration-150 cursor-pointer"
              title={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {error && (
            <p
              role="alert"
              className="text-rose-600 dark:text-rose-400 text-[13px] mt-2 font-medium animate-in fade-in"
            >
              {error}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={loading || !password.trim()}
          className="w-full py-3.5 px-5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-[15px] transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.99] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? (
            <div className="w-5 h-5 border-2 border-zinc-950/30 border-t-zinc-950 rounded-full animate-spin" />
          ) : (
            <>
              <span>Unlock portfolio</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="mt-7 pt-5 border-t border-zinc-900/10 dark:border-white/10 flex items-center justify-center gap-2 text-[#525866] dark:text-[#a8a29e] text-[13px]">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>Private encrypted family session</span>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="relative min-h-dvh w-full flex items-center justify-center bg-[#f6f7f8] dark:bg-[#09090b] text-[#111317] dark:text-[#fafaf9] overflow-hidden px-5 py-10 select-none">
      <Suspense
        fallback={
          <div className="relative z-10 w-full max-w-md p-10 rounded-3xl bg-white dark:bg-[#121216] border border-zinc-900/10 dark:border-white/12 flex flex-col items-center justify-center min-h-[280px]">
            <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mb-4" />
            <p className="text-[15px] text-[#525866] dark:text-[#a8a29e]">Loading...</p>
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
