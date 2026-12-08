import { MediaItem } from "./types";

const VIDEO_EXT_RE = /\.(mp4|mov|webm|mkv|m4v|avi|ogv|3gp)(?:[?#].*)?$/i;

/**
 * Returns true on iPadOS / iOS browsers (Safari, Chrome CriOS, Edge, Firefox),
 * including iPadOS Desktop Mode ("Macintosh" UA with multi-touch support).
 */
export function isAppleTouchDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent || "";
  if (/iPad|iPhone|iPod/i.test(ua)) {
    return true;
  }
  return (
    /Macintosh/i.test(ua) &&
    typeof navigator.maxTouchPoints === "number" &&
    navigator.maxTouchPoints > 1
  );
}

/**
 * Returns true if the URL points to a video stream rather than a raster image.
 */
export function isVideoAssetUrl(url?: string | null): boolean {
  return Boolean(url && VIDEO_EXT_RE.test(url));
}

function appendWidthParam(src: string, width: number): string {
  if (!src) return "";
  if (!src.startsWith("/assets/")) return src;
  return `${src}${src.includes("?") ? "&" : "?"}w=${width}`;
}

/**
 * Resolves a lightweight image URL suitable for grid/carousel thumbnails.
 * Never returns a raw video URL for an <img> tag, and downscales un-thumbed
 * /assets/ photos via ?w=800 instead of loading multi-megabyte originals.
 */
export function resolveCardThumbSrc(item?: MediaItem | null): string {
  if (!item) return "";
  if (item.thumbSrc && !isVideoAssetUrl(item.thumbSrc)) {
    if (item.type === "photo" && item.thumbSrc === item.src && item.extension !== ".svg") {
      return appendWidthParam(item.src, 800);
    }
    return item.thumbSrc;
  }
  if (item.type === "photo" && item.src && !isVideoAssetUrl(item.src)) {
    return item.extension === ".svg" ? item.src : appendWidthParam(item.src, 800);
  }
  return "";
}

/**
 * Resolves the Lightbox display image URL. Caps Apple touch WebKit decodes
 * at ?w=1600 (and desktop viewing at ?w=1920) while leaving downloads untouched.
 */
export function resolveLightboxDisplaySrc(item: MediaItem, appleTouch: boolean): string {
  if (!item || !item.src) return "";
  if (item.type !== "photo" || item.extension === ".svg" || isVideoAssetUrl(item.src)) {
    return item.src;
  }
  return appendWidthParam(item.src, appleTouch ? 1600 : 1920);
}
