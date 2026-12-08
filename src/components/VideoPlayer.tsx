"use client";

import React, { useRef, useState, useEffect, useCallback } from "react";
import { isAppleTouchDevice } from "@/lib/media-display";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCw,
  RotateCcw,
} from "lucide-react";

interface VideoPlayerProps {
  src: string;
  title: string;
  poster?: string;
  autoPlay?: boolean;
  initialRotation?: number;
  rotation?: number;
  mediaId?: string;
  filename?: string;
  onRotationChange?: (rotation: number) => void;
  onEnded?: () => void;
}

export default function VideoPlayer({
  src,
  title,
  poster,
  autoPlay = true,
  initialRotation = 0,
  rotation: controlledRotation,
  mediaId,
  filename,
  onRotationChange,
  onEnded,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [appleTouch, setAppleTouch] = useState(false);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    setAppleTouch(isAppleTouchDevice());
  }, []);

  const getInitialRotation = useCallback(() => {
    if (controlledRotation !== undefined) {
      return ((controlledRotation % 360) + 360) % 360;
    }
    if (typeof window !== "undefined") {
      try {
        const cached =
          (mediaId ? localStorage.getItem(`media_rot_${mediaId}`) : null) ||
          localStorage.getItem(`media_rot_${src}`);
        if (cached !== null) {
          const val = parseInt(cached, 10);
          if (!isNaN(val)) return val;
        }
      } catch {}
    }
    return initialRotation || 0;
  }, [controlledRotation, mediaId, src, initialRotation]);

  const [rotation, setRotation] = useState<number>(getInitialRotation);
  const [videoDimensions, setVideoDimensions] = useState({ width: 0, height: 0 });
  const [containerDimensions, setContainerDimensions] = useState({ width: 0, height: 0 });

  // Release hardware video decoder & media buffers immediately on unmount
  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
      if (video) {
        try {
          video.pause();
          video.removeAttribute("src");
          video.load();
        } catch {}
      }
    };
  }, []);

  // Sync controlled rotation from parent if passed
  useEffect(() => {
    if (controlledRotation !== undefined) {
      const norm = ((controlledRotation % 360) + 360) % 360;
      setRotation(norm);
    }
  }, [controlledRotation]);

  // Keep rotation updated if src/mediaId changes and not controlled
  useEffect(() => {
    if (controlledRotation === undefined) {
      setRotation(getInitialRotation());
    }
  }, [src, initialRotation, mediaId, filename, controlledRotation, getInitialRotation]);

  // Container dimensions observer
  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        setContainerDimensions({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };
    updateDimensions();
    window.addEventListener("resize", updateDimensions);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && containerRef.current) {
      ro = new ResizeObserver(() => {
        updateDimensions();
      });
      ro.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener("resize", updateDimensions);
      if (ro) ro.disconnect();
    };
  }, []);

  // Video dimensions synchronization
  const syncDimensions = useCallback(() => {
    if (!videoRef.current) return;
    const w = videoRef.current.videoWidth;
    const h = videoRef.current.videoHeight;
    if (w > 0 && h > 0) {
      setVideoDimensions((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    }
    if (videoRef.current.duration && !isNaN(videoRef.current.duration)) {
      setDuration(videoRef.current.duration);
    }
  }, []);

  useEffect(() => {
    syncDimensions();
  }, [src, syncDimensions]);

  const applyRotation = (nextRot: number) => {
    const normalized = ((nextRot % 360) + 360) % 360;
    setRotation(normalized);

    if (typeof window !== "undefined") {
      try {
        if (normalized === 0) {
          if (mediaId) localStorage.removeItem(`media_rot_${mediaId}`);
          localStorage.removeItem(`media_rot_${src}`);
        } else {
          if (mediaId) localStorage.setItem(`media_rot_${mediaId}`, String(normalized));
          localStorage.setItem(`media_rot_${src}`, String(normalized));
        }
      } catch {}
    }

    onRotationChange?.(normalized);

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("media-rotation-updated", {
          detail: { id: mediaId, filename, rotation: normalized },
        })
      );
    }

    const key = mediaId || filename || src.split("/").pop();
    if (key) {
      fetch("/api/media/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key,
          id: mediaId,
          filename,
          rotation: normalized,
        }),
      }).catch(() => {});
    }
  };

  const rotateVideo = (direction: "cw" | "ccw" = "cw") => {
    const step = direction === "cw" ? 90 : -90;
    applyRotation(rotation + step);
  };

  const resetRotation = () => {
    applyRotation(0);
  };

  // Controls auto-hide timer & touch wake-up
  const resetControlsTimeout = useCallback(() => {
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) {
        setShowControls(false);
      }
    }, 4000);
  }, [isPlaying]);

  const handleInteraction = useCallback(() => {
    setShowControls(true);
    resetControlsTimeout();
  }, [resetControlsTimeout]);

  useEffect(() => {
    if (!isPlaying) {
      setShowControls(true);
      if (controlsTimeoutRef.current) {
        clearTimeout(controlsTimeoutRef.current);
      }
    } else {
      resetControlsTimeout();
    }
  }, [isPlaying, resetControlsTimeout]);

  // Tap anywhere on video/container toggles controls overlay on mobile touch
  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("input") || target.closest("a") || target.closest('[data-no-swipe="true"]')) {
      return;
    }

    setShowControls((prev) => {
      const next = !prev;
      if (next) {
        resetControlsTimeout();
      } else {
        if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
      }
      return next;
    });
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    setCurrentTime(videoRef.current.currentTime);

    if (videoRef.current.buffered.length > 0) {
      const end = videoRef.current.buffered.end(videoRef.current.buffered.length - 1);
      setBufferedEnd(end);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    setCurrentTime(time);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const nextMuted = !isMuted;
    videoRef.current.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const changeSpeed = () => {
    const speeds = [1, 1.25, 1.5, 2, 0.75];
    const nextIndex = (speeds.indexOf(playbackRate) + 1) % speeds.length;
    const nextSpeed = speeds[nextIndex];
    setPlaybackRate(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
      } else if ((videoRef.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void })?.webkitEnterFullscreen) {
        (videoRef.current as HTMLVideoElement & { webkitEnterFullscreen: () => void }).webkitEnterFullscreen();
      }
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  const formatTime = (timeInSeconds: number) => {
    if (isNaN(timeInSeconds)) return "0:00";
    const mins = Math.floor(timeInSeconds / 60);
    const secs = Math.floor(timeInSeconds % 60);
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  // Sync isFullscreen state when exiting via Escape key or native controls
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null }).webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
    };
  }, []);

  // Stable refs for keyboard shortcuts (avoids re-binding listener 4x/sec on currentTime updates)
  const shortcutHandlersRef = useRef({
    togglePlay,
    toggleMute,
    toggleFullscreen,
    rotateVideo,
    resetRotation,
  });
  shortcutHandlersRef.current = {
    togglePlay,
    toggleMute,
    toggleFullscreen,
    rotateVideo,
    resetRotation,
  };

  // Keyboard shortcut listener (bound once for the lifetime of the player)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey) return;

      const handlers = shortcutHandlersRef.current;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        handlers.togglePlay();
      } else if (e.key === "m" || e.key === "M") {
        handlers.toggleMute();
      } else if (e.key === "f" || e.key === "F") {
        handlers.toggleFullscreen();
      } else if (e.key === "r" || e.key === "R") {
        if (e.shiftKey) {
          handlers.rotateVideo("ccw");
        } else {
          handlers.rotateVideo("cw");
        }
      } else if (e.key === "l" || e.key === "L") {
        handlers.rotateVideo("ccw");
      } else if (e.key === "0") {
        handlers.resetRotation();
      } else if (e.key === "ArrowLeft") {
        const video = videoRef.current;
        if (video) {
          video.currentTime = Math.max(0, video.currentTime - 5);
        }
      } else if (e.key === "ArrowRight") {
        const video = videoRef.current;
        if (video) {
          const maxDur = Number.isFinite(video.duration) ? video.duration : video.currentTime + 5;
          video.currentTime = Math.min(maxDur, video.currentTime + 5);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Rotated bounding box calculation
  const isRotatedQuarter = rotation % 180 !== 0;
  const effectiveWidth = isRotatedQuarter ? videoDimensions.height : videoDimensions.width;
  const effectiveHeight = isRotatedQuarter ? videoDimensions.width : videoDimensions.height;
  const isVertical = effectiveWidth > 0 && effectiveHeight > effectiveWidth;

  let videoStyle: React.CSSProperties = {
    transform: `rotate(${rotation}deg)`,
    transition: "transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
    objectFit: "contain",
  };

  if (
    containerDimensions.width > 0 &&
    containerDimensions.height > 0 &&
    videoDimensions.width > 0 &&
    videoDimensions.height > 0
  ) {
    const cw = containerDimensions.width;
    const ch = containerDimensions.height;
    const vw = videoDimensions.width;
    const vh = videoDimensions.height;

    const effW = isRotatedQuarter ? vh : vw;
    const effH = isRotatedQuarter ? vw : vh;
    const effAspect = effW / effH;

    const isMobile = cw < 640;
    const verticalPadding = isVertical && isMobile ? 64 : 0;
    const availableH = Math.max(100, ch - verticalPadding);
    const containerAspect = cw / availableH;

    let targetW: number;
    let targetH: number;

    if (effAspect > containerAspect) {
      targetW = cw;
      targetH = cw / effAspect;
    } else {
      targetH = availableH;
      targetW = availableH * effAspect;
    }

    if (isRotatedQuarter) {
      videoStyle = {
        ...videoStyle,
        width: `${targetH}px`,
        height: `${targetW}px`,
        maxWidth: "none",
        maxHeight: "none",
      };
    } else {
      videoStyle = {
        ...videoStyle,
        width: `${targetW}px`,
        height: `${targetH}px`,
        maxWidth: "100%",
        maxHeight: "100%",
      };
    }
  } else {
    videoStyle = {
      ...videoStyle,
      width: "100%",
      height: "100%",
      maxWidth: "100%",
      maxHeight: "100%",
    };
  }

  if (isVertical && !appleTouch) {
    videoStyle.filter = "drop-shadow(0 15px 35px rgba(0, 0, 0, 0.75))";
  }

  // Ambient Blurred Backdrop for Vertical Videos (throttled on iPad/iOS WebKit)
  useEffect(() => {
    if (!isVertical) return;
    const video = videoRef.current;
    const canvas = ambientCanvasRef.current;
    if (!video || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let isMounted = true;
    let vfcId: number | null = null;
    let rafId: number | null = null;
    let lastDrawTime = 0;
    const minDrawIntervalMs = appleTouch ? 250 : 0;

    const renderAmbientFrame = () => {
      if (!isMounted || !video || !canvas) return;

      const now = performance.now();
      if (video.readyState >= 2 && now - lastDrawTime >= minDrawIntervalMs) {
        lastDrawTime = now;
        const cw = canvas.width;
        const ch = canvas.height;
        ctx.save();
        ctx.translate(cw / 2, ch / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        if (rotation % 180 !== 0) {
          ctx.drawImage(video, -ch / 2, -cw / 2, ch, cw);
        } else {
          ctx.drawImage(video, -cw / 2, -ch / 2, cw, ch);
        }
        ctx.restore();
      }

      if (!video.paused && !video.ended) {
        if ("requestVideoFrameCallback" in video) {
          vfcId = (video as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(renderAmbientFrame);
        } else {
          rafId = requestAnimationFrame(renderAmbientFrame);
        }
      }
    };

    renderAmbientFrame();

    const handlePlay = () => renderAmbientFrame();
    const handleUpdate = () => renderAmbientFrame();

    video.addEventListener("play", handlePlay);
    video.addEventListener("seeked", handleUpdate);
    video.addEventListener("loadeddata", handleUpdate);
    video.addEventListener("timeupdate", handleUpdate);

    return () => {
      isMounted = false;
      video.removeEventListener("play", handlePlay);
      video.removeEventListener("seeked", handleUpdate);
      video.removeEventListener("loadeddata", handleUpdate);
      video.removeEventListener("timeupdate", handleUpdate);
      if (vfcId !== null && "cancelVideoFrameCallback" in video) {
        (video as HTMLVideoElement & { cancelVideoFrameCallback: (id: number) => void }).cancelVideoFrameCallback(vfcId);
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [isVertical, rotation, src, appleTouch]);

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleInteraction}
      onTouchStart={handleInteraction}
      onClick={handleContainerClick}
      className={`relative w-full h-full max-w-full max-h-full flex items-center justify-center bg-black select-none group ${
        isVertical ? "" : "rounded-2xl"
      } overflow-hidden shadow-2xl min-w-0 min-h-0 touch-manipulation`}
    >
      {/* Ambient Blurred Backdrop for Vertical Videos */}
      {isVertical && (
        <div
          aria-hidden="true"
          className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none z-0 select-none"
        >
          <canvas
            ref={ambientCanvasRef}
            width={64}
            height={64}
            className="w-full h-full object-cover scale-125 filter blur-2xl saturate-[1.3] brightness-[0.75] opacity-75 transition-opacity duration-700 pointer-events-none"
          />
          <div className="absolute inset-0 bg-black/25 pointer-events-none" />
        </div>
      )}

      <video
        ref={videoRef}
        src={src}
        poster={poster}
        aria-label={title}
        autoPlay={autoPlay}
        playsInline
        webkit-playsinline="true"
        x5-playsinline="true"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={syncDimensions}
        onLoadedData={syncDimensions}
        onCanPlay={syncDimensions}
        onPlay={() => {
          syncDimensions();
          setIsPlaying(true);
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          onEnded?.();
        }}
        style={videoStyle}
        className="relative z-10 object-contain cursor-pointer mx-auto"
      />

      {/* Big Central Play Button on Pause */}
      {!isPlaying && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            togglePlay();
          }}
          className="absolute inset-0 m-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-joy-500/90 text-white flex items-center justify-center shadow-glow hover:scale-110 active:scale-95 transition-transform backdrop-blur-md z-20 touch-manipulation"
          title="Play video"
          aria-label="Play video"
        >
          <Play className="w-6 h-6 sm:w-8 sm:h-8 fill-white ml-1" />
        </button>
      )}

      {/* Bottom Control Bar — guarded with data-no-swipe so Lightbox touch gestures never hijack scrubbing */}
      <div
        data-no-swipe="true"
        onTouchStart={(e) => {
          e.stopPropagation();
          handleInteraction();
        }}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className={`absolute bottom-0 left-0 right-0 p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black/95 via-black/70 to-transparent transition-opacity duration-300 z-20 ${
          showControls ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      >
        {/* Progress Bar Scrubber with generous 24px touch target */}
        <div className="relative flex items-center w-full h-6 mb-1.5 sm:mb-2 group/scrubber">
          {/* Track background */}
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-1.5 bg-white/20 rounded-full pointer-events-none" />
          {/* Buffer track */}
          <div
            className="absolute left-0 top-1/2 -translate-y-1/2 h-1.5 bg-white/35 rounded-full pointer-events-none"
            style={{ width: `${duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0}%` }}
          />
          {/* Played track */}
          <div
            className="absolute left-0 top-1/2 -translate-y-1/2 h-1.5 bg-joy-500 rounded-full pointer-events-none"
            style={{ width: `${progressPercent}%` }}
          />
          {/* Scrubber thumb dot */}
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md ring-2 ring-joy-500 pointer-events-none transition-transform group-hover/scrubber:scale-125"
            style={{ left: `${progressPercent}%` }}
          />
          <input
            type="range"
            min={0}
            max={duration || 100}
            step="any"
            value={currentTime}
            onChange={handleSeek}
            className="w-full h-6 opacity-0 cursor-pointer z-10 touch-manipulation"
            aria-label="Video progress scrubber"
          />
        </div>

        {/* Buttons Row */}
        <div className="flex items-center justify-between text-white text-[11px] sm:text-xs">
          <div className="flex items-center gap-1 sm:gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/20 active:scale-90 transition-all touch-manipulation"
              title={isPlaying ? "Pause (Space)" : "Play (Space)"}
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
              ) : (
                <Play className="w-4 h-4 sm:w-5 sm:h-5 fill-white" />
              )}
            </button>

            {/* Volume control */}
            <div className="flex items-center gap-1 sm:gap-1.5 group/vol">
              <button
                type="button"
                onClick={toggleMute}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/20 active:scale-90 transition-all touch-manipulation"
                title={isMuted ? "Unmute (M)" : "Mute (M)"}
                aria-label={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                className="w-14 sm:w-20 h-1.5 accent-joy-500 bg-white/30 rounded-full cursor-pointer hidden sm:block"
                aria-label="Volume slider"
              />
            </div>

            {/* Time Indicator */}
            <div className="font-mono text-slate-300 text-[11px] sm:text-xs ml-0.5">
              <span>{formatTime(currentTime)}</span>
              <span className="opacity-50 mx-1">/</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1.5">
            {/* Speed toggle */}
            <button
              type="button"
              onClick={changeSpeed}
              className="min-h-[36px] px-2 sm:px-2.5 rounded-lg bg-white/15 hover:bg-white/25 active:scale-90 font-mono text-[10px] sm:text-[11px] font-bold transition-all touch-manipulation"
              title="Change playback speed"
            >
              {playbackRate}x
            </button>

            {/* Rotate -90° (Counter-Clockwise) */}
            <button
              type="button"
              onClick={() => rotateVideo("ccw")}
              className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-white/20 active:scale-90 transition-all flex items-center justify-center text-slate-300 hover:text-white touch-manipulation"
              title="Rotate -90° Counter-Clockwise (Shift+R or L)"
              aria-label="Rotate -90 degrees counter-clockwise"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {/* Current rotation badge / Reset */}
            {rotation !== 0 && (
              <button
                type="button"
                onClick={resetRotation}
                className="min-h-[32px] px-2 rounded-lg bg-joy-500/30 hover:bg-joy-500/50 text-joy-300 font-mono text-[10px] font-bold active:scale-90 transition-all flex items-center touch-manipulation"
                title="Click to reset rotation to 0° (or press 0)"
                aria-label={`Current rotation is ${rotation} degrees. Click to reset to 0 degrees.`}
              >
                {rotation}°
              </button>
            )}

            {/* Rotate +90° (Clockwise) */}
            <button
              type="button"
              onClick={() => rotateVideo("cw")}
              className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-white/20 active:scale-90 transition-all flex items-center justify-center text-slate-300 hover:text-white touch-manipulation"
              title="Rotate +90° Clockwise (R)"
              aria-label="Rotate +90 degrees clockwise"
            >
              <RotateCw className="w-4 h-4" />
            </button>

            {/* Fullscreen toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/20 active:scale-90 transition-all touch-manipulation"
              title={isFullscreen ? "Exit Fullscreen (F)" : "Fullscreen (F)"}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
