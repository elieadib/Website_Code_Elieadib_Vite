"use client";

import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import { useLocation } from "react-router";
import { AudioTrack } from "@/lib/types";

interface BackgroundMusicContextType {
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  currentTrack: AudioTrack | null;
  tracks: AudioTrack[];
  toggleMute: () => void;
  togglePlay: () => void;
  pauseMusic: () => void;
  resumeMusic: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  setVolume: (vol: number) => void;
  refreshPlaylist: (force?: boolean) => Promise<void>;
}

const BackgroundMusicContext = createContext<BackgroundMusicContextType | null>(null);

function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Stop every audio element on document
function stopAllAudioElements() {
  if (typeof document !== "undefined") {
    document.querySelectorAll("audio").forEach((el) => {
      try {
        el.pause();
      } catch {}
    });
  }
  if (typeof window !== "undefined" && (window as any).__portfolio_audio) {
    try {
      (window as any).__portfolio_audio.pause();
    } catch {}
  }
}

export function BackgroundMusicProvider({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const isLoginPage = pathname === "/login";

  const [tracks, setTracks] = useState<AudioTrack[]>([]);
  const [playlistQueue, setPlaylistQueue] = useState<AudioTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(0.35);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const userExplicitlyPausedRef = useRef(false);
  const playlistQueueRef = useRef<AudioTrack[]>([]);
  const currentIndexRef = useRef(0);
  const volumeRef = useRef(0.35);

  // Restore volume and mute preferences on client mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const savedMute = localStorage.getItem("music_muted_pref");
        if (savedMute === "true") {
          userExplicitlyPausedRef.current = true;
        }
        const savedVol = localStorage.getItem("music_volume");
        if (savedVol !== null) {
          const parsed = parseFloat(savedVol);
          if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
            volumeRef.current = parsed;
            setVolumeState(parsed);
            if (audioRef.current) {
              audioRef.current.volume = parsed;
            }
          }
        }
      } catch {}
    }
  }, []);

  // Ensure audio is stopped if navigating to login page
  useEffect(() => {
    if (isLoginPage) {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        audio.pause();
      }
      stopAllAudioElements();
      setIsPlaying(false);
    }
  }, [isLoginPage]);

  // Switch track cleanly
  const changeTrack = useCallback((track: AudioTrack, autoStart = true) => {
    const audio = audioRef.current;
    if (!audio || !track) return;

    audio.pause();
    audio.src = track.src;
    audio.volume = volumeRef.current;
    audio.load();

    if (autoStart && !userExplicitlyPausedRef.current) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, []);

  // Advance to next song in round-robin queue (stable ref-backed, no setState inside updater)
  const playNext = useCallback(() => {
    const queue = playlistQueueRef.current;
    if (queue.length === 0) return;
    const nextIdx = (currentIndexRef.current + 1) % queue.length;
    currentIndexRef.current = nextIdx;
    setCurrentIndex(nextIdx);
    changeTrack(queue[nextIdx], true);
  }, [changeTrack]);

  // Go to previous song
  const playPrev = useCallback(() => {
    const queue = playlistQueueRef.current;
    if (queue.length === 0) return;
    const prevIdx = (currentIndexRef.current - 1 + queue.length) % queue.length;
    currentIndexRef.current = prevIdx;
    setCurrentIndex(prevIdx);
    changeTrack(queue[prevIdx], true);
  }, [changeTrack]);

  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;

  // Fetch playlist from API
  const refreshPlaylist = useCallback(async (force = false) => {
    if (isLoginPage) return;
    try {
      const url = force ? "/api/music?refresh=true" : "/api/music";
      const res = await fetch(url, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data.tracks && data.tracks.length > 0) {
          const fetchedTracks: AudioTrack[] = data.tracks;
          setTracks(fetchedTracks);

          const currentQueue = playlistQueueRef.current;
          if (currentQueue.length === 0) {
            const randomized = shuffle(fetchedTracks);
            playlistQueueRef.current = randomized;
            currentIndexRef.current = 0;
            setPlaylistQueue(randomized);
            setCurrentIndex(0);
          } else {
            const existingIds = new Set(currentQueue.map((t) => t.id));
            const newTracks = fetchedTracks.filter((t) => !existingIds.has(t.id));
            if (newTracks.length > 0) {
              const updated = [...currentQueue, ...shuffle(newTracks)];
              playlistQueueRef.current = updated;
              setPlaylistQueue(updated);
            }
          }
        }
      }
    } catch (err) {
      console.error("Failed to load /api/music:", err);
    }
  }, [isLoginPage]);

  const pauseMusic = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
      setIsPlaying(false);
    }
  }, []);

  const resumeMusic = useCallback(() => {
    if (userExplicitlyPausedRef.current) return;
    const audio = audioRef.current;
    if (audio && audio.paused && audio.src) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }
  }, []);

  // Initialize and bind audio (only re-runs when entering/leaving login page)
  useEffect(() => {
    stopAllAudioElements();

    const audio = audioRef.current;
    if (!audio) return;

    if (isLoginPage) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    audio.volume = volumeRef.current;

    if (typeof window !== "undefined") {
      (window as any).__portfolio_audio = audio;
    }

    const handlePlay = () => setIsPlaying(true);
    const handlePause = () => setIsPlaying(false);
    const handleEnded = () => playNextRef.current();

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);

    let isCancelled = false;

    // Gesture unlocker for browsers that block unprompted autoplay on non-localhost IPs
    const unlockAutoplay = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[data-music-toggle]")) return;
      if (userExplicitlyPausedRef.current) return;

      const currentAudio = audioRef.current;
      if (currentAudio && currentAudio.src && currentAudio.paused) {
        currentAudio
          .play()
          .then(() => {
            setIsPlaying(true);
            cleanupGestureListeners();
          })
          .catch(() => {});
      }
    };

    const cleanupGestureListeners = () => {
      window.removeEventListener("click", unlockAutoplay);
      window.removeEventListener("pointerdown", unlockAutoplay);
      window.removeEventListener("touchstart", unlockAutoplay);
      window.removeEventListener("keydown", unlockAutoplay);
      window.removeEventListener("scroll", unlockAutoplay);
    };

    window.addEventListener("click", unlockAutoplay, { passive: true });
    window.addEventListener("pointerdown", unlockAutoplay, { passive: true });
    window.addEventListener("touchstart", unlockAutoplay, { passive: true });
    window.addEventListener("keydown", unlockAutoplay, { passive: true });
    window.addEventListener("scroll", unlockAutoplay, { passive: true });

    fetch("/api/music", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (isCancelled || !data) return;
        if (data.tracks && data.tracks.length > 0) {
          const list: AudioTrack[] = data.tracks;
          setTracks(list);
          const randomized = shuffle(list);
          playlistQueueRef.current = randomized;
          currentIndexRef.current = 0;
          setPlaylistQueue(randomized);
          setCurrentIndex(0);

          audio.src = randomized[0].src;
          audio.volume = volumeRef.current;
          audio.load();

          // Attempt unprompted autoplay only if user hasn't explicitly muted
          if (!userExplicitlyPausedRef.current) {
            audio
              .play()
              .then(() => {
                if (!isCancelled) {
                  setIsPlaying(true);
                  cleanupGestureListeners();
                }
              })
              .catch(() => {
                // If browser blocks initial unprompted autoplay on remote IP,
                // unlockAutoplay will immediately start audio on the first gesture
                if (!isCancelled) setIsPlaying(false);
              });
          }
        }
      })
      .catch(console.error);

    // Stop background music whenever any unmuted video element starts playing
    const handleVideoPlay = (e: Event) => {
      const target = e.target as HTMLVideoElement;
      if (target && target.tagName === "VIDEO" && !target.muted) {
        pauseMusic();
      }
    };
    window.addEventListener("play", handleVideoPlay, true);

    return () => {
      isCancelled = true;
      cleanupGestureListeners();
      window.removeEventListener("play", handleVideoPlay, true);
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.pause();
    };
  }, [pauseMusic, isLoginPage]);

  // Sync volume updates
  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // Stop / Play toggle with complete audio silence guarantee
  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!audio.paused || isPlaying) {
      // User clicked STOP -> forcefully pause and silence everything
      userExplicitlyPausedRef.current = true;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("music_muted_pref", "true");
        } catch {}
      }
      audio.pause();
      stopAllAudioElements();
      setIsPlaying(false);
    } else {
      // User clicked PLAY -> resume current track
      userExplicitlyPausedRef.current = false;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("music_muted_pref", "false");
        } catch {}
      }
      stopAllAudioElements();
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(console.error);
    }
  }, [isPlaying]);

  const toggleMute = togglePlay;

  const setVolume = useCallback((val: number) => {
    const clamped = Math.max(0, Math.min(1, val));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("music_volume", String(clamped));
      } catch {}
    }
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const currentTrack = playlistQueue[currentIndex] || tracks[0] || null;

  return (
    <BackgroundMusicContext.Provider
      value={{
        isPlaying,
        isMuted: !isPlaying,
        volume,
        currentTrack,
        tracks,
        toggleMute,
        togglePlay,
        pauseMusic,
        resumeMusic,
        nextTrack: playNext,
        prevTrack: playPrev,
        setVolume,
        refreshPlaylist,
      }}
    >
      {/* Real React-managed Audio DOM Element */}
      <audio ref={audioRef} preload="auto" />
      {children}
    </BackgroundMusicContext.Provider>
  );
}

export function useBackgroundMusic() {
  const ctx = useContext(BackgroundMusicContext);
  if (!ctx) {
    throw new Error("useBackgroundMusic must be used within BackgroundMusicProvider");
  }
  return ctx;
}
