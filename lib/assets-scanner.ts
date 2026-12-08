import fs from "fs";
import path from "path";
import { Category, CategoryConfig, EventFolder, MediaItem, MediaType, PortfolioData } from "./types";
import {
  isThumbnailFolder,
  createEventThumbnailContext,
  resolveThumbnailFromContext,
  resolveVideoGifFromContext,
  resolveVideoPreviewFromContext,
  normalizeThumbKey,
  normalizeThumbKeyWithoutDate,
  EventThumbnailContext,
} from "./thumbnail-service";
import { cleanupOrphanedVideoThumbnails, queueVideoThumbnail } from "./video-thumbnail-service";
import { cleanupOrphanedPhotoThumbnails, queuePhotoThumbnail } from "./photo-thumbnail-service";
import { MediaMetadataCache } from "./media-metadata";

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".svg", ".heic"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv"]);

// Helper: Format folder/filename into human-readable title
export function formatTitle(name: string): string {
  // Remove file extension
  const withoutExt = name.replace(/\.[^/.]+$/, "");
  
  // Remove leading date patterns like 2024-06- or 2024-05-12-
  const withoutDate = withoutExt.replace(/^\d{4}[-_]\d{2}([-_]\d{2})?[-_]?/, "");
  
  // Replace underscores and hyphens with spaces
  const spaced = withoutDate.replace(/[-_]+/g, " ").trim();
  
  // If empty after date removal, fallback to withoutExt
  const target = spaced || withoutExt;
  
  // Capitalize words
  return target
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

// Helper: Parse date from folder name
export function parseDate(folderName: string, fallbackMtime?: Date): { rawDate: string; formattedDate: string } {
  // Match YYYY-MM-DD or YYYY-MM
  const matchFull = folderName.match(/^(\d{4})[-_](\d{2})[-_](\d{2})/);
  if (matchFull) {
    const [, year, month, day] = matchFull;
    const dateObj = new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
    const formatted = dateObj.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    return { rawDate: `${year}-${month}-${day}`, formattedDate: formatted };
  }

  const matchYearMonth = folderName.match(/^(\d{4})[-_](\d{2})/);
  if (matchYearMonth) {
    const [, year, month] = matchYearMonth;
    const dateObj = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
    const formatted = dateObj.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
    return { rawDate: `${year}-${month}-01`, formattedDate: formatted };
  }

  const matchYear = folderName.match(/\b(20\d{2}|19\d{2})\b/);
  if (matchYear) {
    return { rawDate: `${matchYear[1]}-01-01`, formattedDate: matchYear[1] };
  }

  if (fallbackMtime) {
    return {
      rawDate: fallbackMtime.toISOString().split("T")[0],
      formattedDate: fallbackMtime.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      }),
    };
  }

  return { rawDate: "2024-01-01", formattedDate: "Recent" };
}

let sharp: any = null;
try {
  sharp = require("sharp");
} catch {}

// Get the base assets folder path
export function getAssetsDirectory(): string {
  // If ASSETS_PATH is set (e.g. from Docker mount on Unraid), use that, else default to public/assets
  if (process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)) {
    return process.env.ASSETS_PATH;
  }
  return path.join(process.cwd(), "public", "assets");
}

// Helper: Case-insensitive folder scanner to find subdirectories matching any candidate names
export function findMatchingDirCaseInsensitive(parentDir: string, candidateNames: string[]): string[] {
  const matches: string[] = [];
  try {
    if (!fs.existsSync(parentDir)) return matches;
    const entries = fs.readdirSync(parentDir, { withFileTypes: true });
    const lowerCandidates = new Set(candidateNames.map((c) => c.toLowerCase()));
    for (const entry of entries) {
      if (entry.isDirectory() && lowerCandidates.has(entry.name.toLowerCase())) {
        matches.push(path.join(parentDir, entry.name));
      }
    }
  } catch {}
  return matches;
}

const PHOTO_THUMB_DIR_NAMES = [
  "Photo_Thumbs",
  "photo_thumbs",
  "Photo_thumbs",
  "photo_Thumbs",
  "PhotoThumbs",
  "photothumbs",
  "thumbnails",
  "Thumbnails",
  "thumbs",
  "Thumbs",
];

const VIDEO_THUMB_DIR_NAMES = [
  "Video_Thumbs",
  "video_thumbs",
  "Video_thumbs",
  "video_Thumbs",
  "VideoThumbs",
  "videothumbs",
];

const THUMB_DIRS_TTL_MS = 5 * 60 * 1000;
let cachedPhotoThumbDirs: { dirs: string[]; expiresAt: number } | null = null;
let cachedVideoThumbDirs: { dirs: string[]; expiresAt: number } | null = null;

// Get all candidate directories for Photo_Thumbs (handling Unraid external mounts and internal public/assets)
export function getPhotoThumbsDirectories(): string[] {
  const now = Date.now();
  if (cachedPhotoThumbDirs && now < cachedPhotoThumbDirs.expiresAt) {
    return cachedPhotoThumbDirs.dirs;
  }

  const dirs: string[] = [];
  if (process.env.PHOTO_THUMBS_PATH) dirs.push(process.env.PHOTO_THUMBS_PATH);

  const searchRoots = [
    getAssetsDirectory(),
    path.dirname(getAssetsDirectory()),
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), "public", "assets"),
    process.cwd(),
    "/app/public",
    "/app/public/assets",
    "/app",
  ];

  for (const root of searchRoots) {
    dirs.push(...findMatchingDirCaseInsensitive(root, PHOTO_THUMB_DIR_NAMES));
  }

  dirs.push(path.join(getAssetsDirectory(), "Photo_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "assets", "Photo_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "Photo_Thumbs"));
  dirs.push("/app/public/assets/Photo_Thumbs");
  dirs.push("/app/public/Photo_Thumbs");

  const resolved = Array.from(new Set(dirs)).filter((d) => fs.existsSync(d));
  cachedPhotoThumbDirs = { dirs: resolved, expiresAt: now + THUMB_DIRS_TTL_MS };
  return resolved;
}

// Legacy single directory getter
export function getPhotoThumbsDirectory(): string {
  const dirs = getPhotoThumbsDirectories();
  return dirs[0] || path.join(process.cwd(), "public", "Photo_Thumbs");
}

// Get all candidate directories for Video_Thumbs (handling Unraid external mounts and internal public/assets)
export function getVideoThumbsDirectories(): string[] {
  const now = Date.now();
  if (cachedVideoThumbDirs && now < cachedVideoThumbDirs.expiresAt) {
    return cachedVideoThumbDirs.dirs;
  }

  const dirs: string[] = [];
  if (process.env.VIDEO_THUMBS_PATH) dirs.push(process.env.VIDEO_THUMBS_PATH);

  const searchRoots = [
    getAssetsDirectory(),
    path.dirname(getAssetsDirectory()),
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), "public", "assets"),
    process.cwd(),
    "/app/public",
    "/app/public/assets",
    "/app",
  ];

  for (const root of searchRoots) {
    dirs.push(...findMatchingDirCaseInsensitive(root, VIDEO_THUMB_DIR_NAMES));
  }

  dirs.push(path.join(getAssetsDirectory(), "Video_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "assets", "Video_Thumbs"));
  dirs.push(path.join(process.cwd(), "public", "Video_Thumbs"));
  dirs.push("/app/public/assets/Video_Thumbs");
  dirs.push("/app/public/Video_Thumbs");

  const resolved = Array.from(new Set(dirs)).filter((d) => fs.existsSync(d));
  cachedVideoThumbDirs = { dirs: resolved, expiresAt: now + THUMB_DIRS_TTL_MS };
  return resolved;
}

// Legacy single directory getter
export function getVideoThumbsDirectory(): string {
  const dirs = getVideoThumbsDirectories();
  return dirs[0] || path.join(process.cwd(), "public", "Video_Thumbs");
}

export interface DiscoveredThumbFile {
  filename: string;
  relativePath: string;
  fullPath: string;
}

function scanFilesRecursively(dir: string, baseDir: string, allowedExtensions: Set<string>): DiscoveredThumbFile[] {
  const results: DiscoveredThumbFile[] = [];
  try {
    if (!fs.existsSync(dir)) return results;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...scanFilesRecursively(full, baseDir, allowedExtensions));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowedExtensions.has(ext)) {
          const rel = path.relative(baseDir, full);
          results.push({
            filename: entry.name,
            relativePath: rel,
            fullPath: full,
          });
        }
      }
    }
  } catch {}
  return results;
}

/**
 * Fast single-pass in-memory index for all Photo_Thumbs across candidate directories and subfolders
 */
export class PhotoThumbsIndex {
  private exactMap = new Map<string, string>();
  private noDateMap = new Map<string, string>();
  private categoryMap = new Map<string, string>();

  constructor(dirs: string[]) {
    const seenPaths = new Set<string>();
    for (const dir of dirs) {
      const files = scanFilesRecursively(dir, dir, PHOTO_EXTENSIONS);
      for (const file of files) {
        if (seenPaths.has(file.fullPath)) continue;
        seenPaths.add(file.fullPath);

        const urlSegments = file.relativePath.split(path.sep).map(encodeURIComponent).join("/");
        const webUrl = `/Photo_Thumbs/${urlSegments}`;

        const normKey = normalizeThumbKey(file.filename);
        const noDateKey = normalizeThumbKeyWithoutDate(file.filename);

        if (!this.exactMap.has(normKey)) {
          this.exactMap.set(normKey, webUrl);
        }
        if (!this.noDateMap.has(noDateKey)) {
          this.noDateMap.set(noDateKey, webUrl);
        }

        const parts = file.relativePath.split(path.sep);
        if (parts.length > 1) {
          const catSubfolder = parts[0].toLowerCase();
          const catKey = `${catSubfolder}/${normKey}`;
          if (!this.categoryMap.has(catKey)) {
            this.categoryMap.set(catKey, webUrl);
          }
        }
      }
    }
  }

  findThumb(eventFolderName: string, categoryFolderName?: string): string | undefined {
    const normKey = normalizeThumbKey(eventFolderName);

    // 1. Check category-scoped map if category is known
    if (categoryFolderName) {
      const catKey = `${categoryFolderName.toLowerCase()}/${normKey}`;
      const catMatch = this.categoryMap.get(catKey);
      if (catMatch) return catMatch;
    }

    // 2. Check exact normalized key
    const exactMatch = this.exactMap.get(normKey);
    if (exactMatch) return exactMatch;

    // 3. Check without-date key
    const noDateKey = normalizeThumbKeyWithoutDate(eventFolderName);
    const noDateMatch = this.noDateMap.get(noDateKey);
    if (noDateMatch) return noDateMatch;

    return undefined;
  }
}

/**
 * Fast single-pass in-memory index for all Video_Thumbs across candidate directories and subfolders
 */
export class VideoThumbsIndex {
  private exactThumbMap = new Map<string, string>();
  private exactGifMap = new Map<string, string>();
  private exactPreviewMap = new Map<string, string>();
  private categoryThumbMap = new Map<string, string>();
  private categoryGifMap = new Map<string, string>();
  private categoryPreviewMap = new Map<string, string>();

  constructor(dirs: string[]) {
    const seenPaths = new Set<string>();
    const allowed = new Set([...Array.from(PHOTO_EXTENSIONS), ".gif", ".mp4", ".webm"]);
    for (const dir of dirs) {
      const files = scanFilesRecursively(dir, dir, allowed);
      for (const file of files) {
        if (seenPaths.has(file.fullPath)) continue;
        seenPaths.add(file.fullPath);

        const urlSegments = file.relativePath.split(path.sep).map(encodeURIComponent).join("/");
        const webUrl = `/Video_Thumbs/${urlSegments}`;
        const ext = path.extname(file.filename).toLowerCase();
        const parts = file.relativePath.split(path.sep);
        const catSubfolder = parts.length > 1 ? parts[0].toLowerCase() : null;

        if (ext === ".mp4" || ext === ".webm") {
          const stripped = file.filename.replace(/\.(mp4|webm)$/i, "").replace(/[._-]preview$/i, "");
          const normKey = normalizeThumbKey(stripped);
          if (!this.exactPreviewMap.has(normKey)) this.exactPreviewMap.set(normKey, webUrl);
          if (catSubfolder && !this.categoryPreviewMap.has(`${catSubfolder}/${normKey}`)) {
            this.categoryPreviewMap.set(`${catSubfolder}/${normKey}`, webUrl);
          }
        } else if (ext === ".gif") {
          const normKey = normalizeThumbKey(file.filename);
          if (!this.exactGifMap.has(normKey)) this.exactGifMap.set(normKey, webUrl);
          if (catSubfolder && !this.categoryGifMap.has(`${catSubfolder}/${normKey}`)) {
            this.categoryGifMap.set(`${catSubfolder}/${normKey}`, webUrl);
          }
        } else {
          const normKey = normalizeThumbKey(file.filename);
          if (!this.exactThumbMap.has(normKey)) this.exactThumbMap.set(normKey, webUrl);
          if (catSubfolder && !this.categoryThumbMap.has(`${catSubfolder}/${normKey}`)) {
            this.categoryThumbMap.set(`${catSubfolder}/${normKey}`, webUrl);
          }
        }
      }
    }
  }

  findThumbAndGif(
    eventFolderName: string,
    categoryFolderName?: string
  ): { thumbSrc?: string; gifSrc?: string; previewVideoSrc?: string } {
    const normKey = normalizeThumbKey(eventFolderName);
    let thumbSrc: string | undefined;
    let gifSrc: string | undefined;
    let previewVideoSrc: string | undefined;

    if (categoryFolderName) {
      const catKey = `${categoryFolderName.toLowerCase()}/${normKey}`;
      thumbSrc = this.categoryThumbMap.get(catKey);
      gifSrc = this.categoryGifMap.get(catKey);
      previewVideoSrc = this.categoryPreviewMap.get(catKey);
    }

    if (!thumbSrc) thumbSrc = this.exactThumbMap.get(normKey);
    if (!gifSrc) gifSrc = this.exactGifMap.get(normKey);
    if (!previewVideoSrc) previewVideoSrc = this.exactPreviewMap.get(normKey);

    return { thumbSrc, gifSrc, previewVideoSrc };
  }
}

// Find existing folder thumbnail in Photo_Thumbs directories or fallback to album's Thumbs folder
export async function resolveOrCreateFolderThumbnail(
  eventFolderName: string,
  firstPhotoPath?: string,
  eventContext?: EventThumbnailContext,
  categoryFolderName?: string,
  photoIndex?: PhotoThumbsIndex
): Promise<string | undefined> {
  const index = photoIndex || new PhotoThumbsIndex(getPhotoThumbsDirectories());

  // 1. Search in Photo_Thumbs index (covers external share, public/Photo_Thumbs, subfolders, NFC)
  const matchedThumb = index.findThumb(eventFolderName, categoryFolderName);
  if (matchedThumb) {
    return matchedThumb;
  }

  // 2. If not found in Photo_Thumbs directories, fallback to the first photo thumbnail in the album's own Thumbs folder!
  if (eventContext?.firstThumbFile && categoryFolderName) {
    let subfolder = eventContext.firstThumbFolder || eventContext.thumbFolderName || "Thumbs";
    let filename = eventContext.firstThumbFile;
    if (filename.includes("/")) {
      const slashIdx = filename.indexOf("/");
      subfolder = filename.substring(0, slashIdx);
      filename = filename.substring(slashIdx + 1);
    }
    return `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
      eventFolderName
    )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
  }

  // 3. If still not found and firstPhotoPath exists, auto-generate thumbnail with sharp if writable
  const dirs = getPhotoThumbsDirectories();
  if (firstPhotoPath && sharp && fs.existsSync(firstPhotoPath) && dirs.length > 0) {
    try {
      const targetDir = dirs[0];
      const targetFileName = `${eventFolderName}.jpg`;
      const targetPath = path.join(targetDir, targetFileName);
      const tmpPath = `${targetPath}.tmp.${process.pid}`;
      await sharp(firstPhotoPath)
        .rotate()
        .resize({ width: 720, height: 480, fit: "cover", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(tmpPath);
      fs.renameSync(tmpPath, targetPath);
      return `/Photo_Thumbs/${encodeURIComponent(targetFileName)}`;
    } catch {
      // Auto-generate failed, fallback gracefully without copying raw 12MB HEIC/JPEG files
    }
  }

  return undefined;
}

// Resolve static thumbnail, 4s hover MP4 preview, and animated GIF for video folders
export async function resolveVideoFolderThumbAndGif(
  eventFolderName: string,
  eventContext?: EventThumbnailContext,
  categoryFolderName?: string,
  videoIndex?: VideoThumbsIndex
): Promise<{ thumbSrc?: string; gifSrc?: string; previewVideoSrc?: string }> {
  const index = videoIndex || new VideoThumbsIndex(getVideoThumbsDirectories());

  // 1. Search across Video_Thumbs directories & subfolders
  const {
    thumbSrc: indexedThumb,
    gifSrc: indexedGif,
    previewVideoSrc: indexedPreview,
  } = index.findThumbAndGif(eventFolderName, categoryFolderName);
  let thumbSrc = indexedThumb;
  let gifSrc = indexedGif;
  let previewVideoSrc = indexedPreview;

  // 2. Fallback to first video thumbnail, preview clip, and GIF from the album's own Video_Thumbs/ folder
  if (categoryFolderName) {
    if (!thumbSrc && eventContext?.firstThumbFile) {
      let subfolder = eventContext.firstThumbFolder || eventContext.thumbFolderName || "Video_Thumbs";
      let filename = eventContext.firstThumbFile;
      if (filename.includes("/")) {
        const slashIdx = filename.indexOf("/");
        subfolder = filename.substring(0, slashIdx);
        filename = filename.substring(slashIdx + 1);
      }
      thumbSrc = `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
    }
    if (!previewVideoSrc && eventContext?.firstPreviewVideoFile) {
      const subfolder = eventContext.firstPreviewVideoFolder || eventContext.videoThumbFolder || "Video_Thumbs";
      previewVideoSrc = `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(eventContext.firstPreviewVideoFile)}`;
    }
    if (!gifSrc && eventContext?.firstGifFile) {
      let subfolder = eventContext.firstGifFolder || eventContext.thumbFolderName || "Video_Thumbs";
      let filename = eventContext.firstGifFile;
      if (filename.includes("/")) {
        const slashIdx = filename.indexOf("/");
        subfolder = filename.substring(0, slashIdx);
        filename = filename.substring(slashIdx + 1);
      }
      gifSrc = `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
    }
  }

  return { thumbSrc, gifSrc, previewVideoSrc };
}

// Load custom media rotation overrides
export function loadMediaRotations(): Record<string, number> {
  try {
    const configPath = path.join(process.cwd(), "config", "media-rotations.json");
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error reading media-rotations.json:", error);
  }
  return {};
}

// Load default categories config
export function loadCategoryConfigs(): CategoryConfig[] {
  try {
    const configPath = path.join(process.cwd(), "config", "categories.json");
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, "utf-8");
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error reading categories.json:", error);
  }
  
  return [
    {
      id: "kids-photos",
      name: "Kids Photos",
      slug: "kids-photos",
      folderName: "kids-photos",
      description: "Heartwarming memories and playful everyday moments.",
      type: "photo",
      icon: "Heart",
      accentColor: "#ff6b6b",
      themeClass: "from-rose-500/10 via-pink-500/5 to-amber-500/10",
      badgeColor: "bg-rose-50 text-rose-700 border-rose-200",
    },
    {
      id: "kids-videos",
      name: "Kids Videos",
      slug: "kids-videos",
      folderName: "kids-videos",
      description: "High-definition recordings of laughter and milestones.",
      type: "video",
      icon: "Video",
      accentColor: "#f57d23",
      themeClass: "from-amber-500/10 via-orange-500/5 to-yellow-500/10",
      badgeColor: "bg-orange-50 text-orange-700 border-orange-200",
    },
    {
      id: "vacation-photos",
      name: "Vacation Photos",
      slug: "vacation-photos",
      folderName: "vacation-photos",
      description: "Breathtaking landscapes and adventures abroad.",
      type: "mixed",
      icon: "Compass",
      accentColor: "#0ea5e9",
      themeClass: "from-sky-500/10 via-blue-500/5 to-cyan-500/10",
      badgeColor: "bg-sky-50 text-sky-700 border-sky-200",
    },
    {
      id: "vacation-videos",
      name: "Vacation Videos",
      slug: "vacation-videos",
      folderName: "vacation-videos",
      description: "Cinematic drone footage and road trips.",
      type: "video",
      icon: "Film",
      accentColor: "#10b981",
      themeClass: "from-emerald-500/10 via-teal-500/5 to-green-500/10",
      badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
  ];
}

let cachedPortfolioData: PortfolioData | null = null;
let lastScanTimestamp = 0;
let activeScanPromise: Promise<PortfolioData> | null = null;
let scanGeneration = 0;
const CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour in-memory cache

export function invalidatePortfolioCache(): void {
  scanGeneration++;
  cachedPortfolioData = null;
  lastScanTimestamp = 0;
  cachedPhotoThumbDirs = null;
  cachedVideoThumbDirs = null;
  imageDimensionCache.clear();
}

const imageDimensionCache = new Map<string, { width: number; height: number } | null>();

export function getFastImageDimensions(filePath: string): { width: number; height: number } | null {
  if (imageDimensionCache.has(filePath)) {
    return imageDimensionCache.get(filePath)!;
  }

  let fd: number | undefined;
  try {
    if (!fs.existsSync(filePath)) {
      imageDimensionCache.set(filePath, null);
      return null;
    }
    fd = fs.openSync(filePath, "r");
    // Read up to 64KB so large APP1/EXIF headers can be skipped cleanly via JPEG segment lengths
    const buffer = Buffer.alloc(65536);
    const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, 0);
    if (bytesRead < 24) {
      imageDimensionCache.set(filePath, null);
      return null;
    }

    // PNG check
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) {
      const width = buffer.readUInt32BE(16);
      const height = buffer.readUInt32BE(20);
      if (width > 0 && height > 0) {
        const res = { width, height };
        imageDimensionCache.set(filePath, res);
        return res;
      }
    }

    // JPEG check — walk marker segments by declared length so EXIF embedded thumbnails are skipped
    if (buffer[0] === 0xFF && buffer[1] === 0xD8) {
      let i = 2;
      while (i + 3 < bytesRead) {
        if (buffer[i] !== 0xFF) {
          i++;
          continue;
        }
        while (i < bytesRead && buffer[i] === 0xFF) i++;
        if (i >= bytesRead) break;

        const marker = buffer[i++];
        if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
          continue;
        }
        if (marker === 0xDA) break;

        if (i + 2 > bytesRead) break;
        const segmentLen = buffer.readUInt16BE(i);
        if (segmentLen < 2) break;

        const isSof =
          (marker >= 0xC0 && marker <= 0xC3) ||
          (marker >= 0xC5 && marker <= 0xC7) ||
          (marker >= 0xC9 && marker <= 0xCB) ||
          (marker >= 0xCD && marker <= 0xCF);

        if (isSof && i + 7 <= bytesRead) {
          const height = buffer.readUInt16BE(i + 3);
          const width = buffer.readUInt16BE(i + 5);
          if (width > 0 && height > 0) {
            const res = { width, height };
            imageDimensionCache.set(filePath, res);
            return res;
          }
          break;
        }

        i += segmentLen;
      }
    }

    // WebP check
    if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
      const vp8 = buffer.toString("ascii", 12, 16);
      if (vp8 === "VP8X" && bytesRead >= 30) {
        const width = 1 + buffer.readUIntLE(24, 3);
        const height = 1 + buffer.readUIntLE(27, 3);
        if (width > 0 && height > 0) {
          const res = { width, height };
          imageDimensionCache.set(filePath, res);
          return res;
        }
      } else if (vp8 === "VP8L" && bytesRead >= 25) {
        const b0 = buffer[21];
        const b1 = buffer[22];
        const b2 = buffer[23];
        const b3 = buffer[24];
        const width = 1 + (((b1 & 0x3F) << 8) | b0);
        const height = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6));
        if (width > 0 && height > 0) {
          const res = { width, height };
          imageDimensionCache.set(filePath, res);
          return res;
        }
      } else if (vp8 === "VP8 " && bytesRead >= 30 && buffer[23] === 0x9D && buffer[24] === 0x01 && buffer[25] === 0x2A) {
        const width = buffer.readUInt16LE(26) & 0x3FFF;
        const height = buffer.readUInt16LE(28) & 0x3FFF;
        if (width > 0 && height > 0) {
          const res = { width, height };
          imageDimensionCache.set(filePath, res);
          return res;
        }
      }
    }
  } catch {} finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
  imageDimensionCache.set(filePath, null);
  return null;
}

export const getFastJpegDimensions = getFastImageDimensions;

// Scan the local directory dynamically with in-memory caching and single-pass disk indexing
export async function scanPortfolioAssets(forceRefresh = false, forceThumbs = false): Promise<PortfolioData> {
  const now = Date.now();
  if (!forceRefresh && !forceThumbs && cachedPortfolioData && now - lastScanTimestamp < CACHE_TTL_MS) {
    return cachedPortfolioData;
  }

  if (!forceRefresh && !forceThumbs && activeScanPromise) {
    return activeScanPromise;
  }

  if (forceRefresh || forceThumbs) {
    scanGeneration++;
  }
  const myGeneration = scanGeneration;

  const scanPromise = doScanPortfolioAssets(forceRefresh, forceThumbs, myGeneration).finally(() => {
    if (activeScanPromise === scanPromise) {
      activeScanPromise = null;
    }
  });
  activeScanPromise = scanPromise;

  return scanPromise;
}

async function doScanPortfolioAssets(
  forceRefresh = false,
  forceThumbs = false,
  myGeneration = scanGeneration
): Promise<PortfolioData> {

  const assetsDir = getAssetsDirectory();
  const definedConfigs = loadCategoryConfigs();
  const mediaRotations = loadMediaRotations();
  const metadataCache = new MediaMetadataCache();
  const configMap = new Map<string, CategoryConfig>();
  definedConfigs.forEach((c) => configMap.set(c.folderName.toLowerCase(), c));

  // Ensure assets directory exists
  if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
  }

  const categoryEntries = await fs.promises.readdir(assetsDir, { withFileTypes: true });
  const categories: Category[] = [];
  const allMediaItems: MediaItem[] = [];
  const allEvents: EventFolder[] = [];

  // Single-pass in-memory index for all album covers and hover GIFs
  const photoThumbsDirs = getPhotoThumbsDirectories();
  const videoThumbsDirs = getVideoThumbsDirectories();
  const photoThumbsIndex = new PhotoThumbsIndex(photoThumbsDirs);
  const videoThumbsIndex = new VideoThumbsIndex(videoThumbsDirs);

  // Group directories
  for (const catEntry of categoryEntries) {
    if (!catEntry.isDirectory() || catEntry.name.startsWith(".") || isThumbnailFolder(catEntry.name)) continue;

    const folderName = catEntry.name;
    const catPath = path.join(assetsDir, folderName);
    
    // Find or synthesize config
    let config = configMap.get(folderName.toLowerCase());
    if (!config) {
      const title = formatTitle(folderName);
      const isVideo = folderName.toLowerCase().includes("video");
      config = {
        id: folderName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: title,
        slug: folderName.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        folderName: folderName,
        description: `Galleries and events inside ${title}.`,
        type: isVideo ? "video" : "photo",
        icon: isVideo ? "Film" : "Image",
        accentColor: "#6366f1",
        themeClass: "from-indigo-500/10 via-purple-500/5 to-pink-500/10",
        badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200",
      };
    }

    const eventEntries = await fs.promises.readdir(catPath, { withFileTypes: true });
    const events: EventFolder[] = [];

    for (const eventEntry of eventEntries) {
      if (!eventEntry.isDirectory() || eventEntry.name.startsWith(".") || isThumbnailFolder(eventEntry.name)) continue;

      const eventFolderName = eventEntry.name;
      const eventPath = path.join(catPath, eventFolderName);
      const eventStat = await fs.promises.stat(eventPath);
      const { rawDate, formattedDate } = parseDate(eventFolderName, eventStat.mtime);
      const eventTitle = formatTitle(eventFolderName);
      const eventId = `${config.slug}--${eventFolderName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

      const mediaEntries = await fs.promises.readdir(eventPath, { withFileTypes: true });

      // Automatically clean up orphaned thumbnails if media files were removed
      await cleanupOrphanedVideoThumbnails(eventPath, mediaEntries);
      await cleanupOrphanedPhotoThumbnails(eventPath, mediaEntries);

      // Build single-pass in-memory thumbnail context for this entire event folder
      const eventContext = await createEventThumbnailContext(eventPath, mediaEntries);

      const items: MediaItem[] = [];

      for (const mediaEntry of mediaEntries) {
        if (!mediaEntry.isFile() || mediaEntry.name.startsWith(".")) continue;

        const filename = mediaEntry.name;
        const rawExt = path.extname(filename);
        const ext = rawExt.toLowerCase();
        let type: MediaType | null = null;

        if (PHOTO_EXTENSIONS.has(ext)) {
          type = "photo";
        } else if (VIDEO_EXTENSIONS.has(ext)) {
          type = "video";
        }

        if (!type) continue;

        const mediaFilePath = path.join(eventPath, filename);
        const meta = await metadataCache.resolveMediaMetadata(
          `${folderName}/${eventFolderName}/${filename}`,
          mediaFilePath,
          filename,
          ext,
          type,
          rawDate
        );

        // Web accessible source URL for full-res media
        const src = `/assets/${encodeURIComponent(folderName)}/${encodeURIComponent(eventFolderName)}/${encodeURIComponent(filename)}`;

        // Fast O(1) in-memory resolution of thumbnail
        const thumbSrc = resolveThumbnailFromContext(
          folderName,
          eventFolderName,
          filename,
          type,
          eventContext
        );

        const hasResolvedThumb = Boolean(thumbSrc && thumbSrc !== src);
        const baseName = path.basename(filename, rawExt);

        let gifSrc: string | undefined;
        let previewVideoSrc: string | undefined;

        if (type === "photo") {
          if (!hasResolvedThumb && ext !== ".svg") {
            const outThumbPath = path.join(eventPath, "Thumbs", `${baseName}.jpg`);
            queuePhotoThumbnail(mediaFilePath, outThumbPath);
          }
        } else {
          gifSrc = resolveVideoGifFromContext(folderName, eventFolderName, filename, eventContext);
          previewVideoSrc = resolveVideoPreviewFromContext(folderName, eventFolderName, filename, eventContext);
          if (forceThumbs || !hasResolvedThumb || !previewVideoSrc) {
            const outThumbPath = path.join(eventPath, "Video_Thumbs", `${baseName}.jpg`);
            queueVideoThumbnail(mediaFilePath, outThumbPath, forceThumbs, true);
          }
        }

        const itemId = `${eventId}--${filename.replace(/[^a-z0-9]+/gi, "-")}`;

        let aspectRatio = "landscape";
        if (hasResolvedThumb && thumbSrc.startsWith("/assets/")) {
          const relThumb = thumbSrc
            .slice("/assets/".length)
            .split("/")
            .map(decodeURIComponent)
            .join(path.sep);
          const thumbDiskPath = path.join(assetsDir, relThumb);
          const dim = getFastImageDimensions(thumbDiskPath);
          if (dim) {
            aspectRatio =
              dim.height > dim.width
                ? "portrait"
                : dim.width === dim.height
                ? "square"
                : "landscape";
          }
        } else if (type === "photo") {
          const dim = getFastImageDimensions(mediaFilePath);
          if (dim) {
            aspectRatio =
              dim.height > dim.width
                ? "portrait"
                : dim.width === dim.height
                ? "square"
                : "landscape";
          }
        }

        // Default rotation to 0 unless explicitly overridden in media-rotations.json
        const rotation = mediaRotations[itemId] ?? mediaRotations[filename] ?? 0;

        const mediaItem: MediaItem = {
          id: itemId,
          filename,
          title: formatTitle(filename),
          src,
          thumbSrc,
          type,
          extension: ext,
          sizeBytes: meta.sizeBytes,
          date: meta.formattedDate,
          timestamp: meta.timestamp,
          categorySlug: config.slug,
          categoryName: config.name,
          eventId,
          eventTitle,
          aspectRatio,
          gifSrc,
          previewVideoSrc,
          rotation,
        };

        items.push(mediaItem);
        allMediaItems.push(mediaItem);
      }

      // Sort items: cover first if named cover/thumbnail, then alphabetical
      items.sort((a, b) => {
        const isCoverA = a.filename.toLowerCase().includes("cover") || a.filename.toLowerCase().includes("thumb");
        const isCoverB = b.filename.toLowerCase().includes("cover") || b.filename.toLowerCase().includes("thumb");
        if (isCoverA && !isCoverB) return -1;
        if (!isCoverA && isCoverB) return 1;
        return a.filename.localeCompare(b.filename, undefined, { numeric: true });
      });

      if (items.length > 0) {
        const photoCount = items.filter((i) => i.type === "photo").length;
        const videoCount = items.filter((i) => i.type === "video").length;

        // Find best cover media (prefer cover image or first item)
        const coverMedia = items[0];

        // Resolve folder thumbnail, 4s hover MP4 preview, & GIF
        let folderThumbSrc: string | undefined;
        let folderGifSrc: string | undefined;
        let folderPreviewVideoSrc: string | undefined;
        if (config.type === "photo") {
          const firstPhotoItem = items.find((i) => i.type === "photo");
          const firstPhotoPath = firstPhotoItem ? path.join(eventPath, firstPhotoItem.filename) : undefined;
          folderThumbSrc = await resolveOrCreateFolderThumbnail(
            eventFolderName,
            firstPhotoPath,
            eventContext,
            folderName,
            photoThumbsIndex
          );
        } else if (config.type === "video") {
          const v = await resolveVideoFolderThumbAndGif(
            eventFolderName,
            eventContext,
            folderName,
            videoThumbsIndex
          );
          folderThumbSrc = v.thumbSrc;
          folderGifSrc = v.gifSrc;
          folderPreviewVideoSrc = v.previewVideoSrc;
        } else {
          // Mixed category (photos + videos)
          const firstPhotoItem = items.find((i) => i.type === "photo");
          const firstPhotoPath = firstPhotoItem ? path.join(eventPath, firstPhotoItem.filename) : undefined;
          folderThumbSrc = await resolveOrCreateFolderThumbnail(
            eventFolderName,
            firstPhotoPath,
            eventContext,
            folderName,
            photoThumbsIndex
          );
          const v = await resolveVideoFolderThumbAndGif(
            eventFolderName,
            eventContext,
            folderName,
            videoThumbsIndex
          );
          if (!folderThumbSrc && v.thumbSrc) {
            folderThumbSrc = v.thumbSrc;
          }
          if (v.gifSrc) {
            folderGifSrc = v.gifSrc;
          }
          if (v.previewVideoSrc) {
            folderPreviewVideoSrc = v.previewVideoSrc;
          }
        }

        const firstVideoWithPreview = items.find((i) => i.type === "video" && i.previewVideoSrc);

        const eventFolder: EventFolder = {
          id: eventId,
          folderName: eventFolderName,
          title: eventTitle,
          rawDate,
          formattedDate,
          categorySlug: config.slug,
          categoryName: config.name,
          coverMedia,
          items,
          photoCount,
          videoCount,
          folderThumbSrc: folderThumbSrc || coverMedia.thumbSrc || coverMedia.src,
          folderGifSrc: folderGifSrc || coverMedia.gifSrc,
          folderPreviewVideoSrc:
            folderPreviewVideoSrc ||
            coverMedia.previewVideoSrc ||
            firstVideoWithPreview?.previewVideoSrc,
        };

        events.push(eventFolder);
        allEvents.push(eventFolder);
      }
    }

    // Sort events by date descending (newest first)
    events.sort((a, b) => b.rawDate.localeCompare(a.rawDate));

    const totalPhotos = events.reduce((acc, e) => acc + e.photoCount, 0);
    const totalVideos = events.reduce((acc, e) => acc + e.videoCount, 0);
    const totalItems = totalPhotos + totalVideos;

    categories.push({
      ...config,
      events,
      totalItems,
      totalPhotos,
      totalVideos,
    });
  }

  // Also sort categories by defined config order if available
  const definedSlugs = definedConfigs.map((c) => c.slug);
  categories.sort((a, b) => {
    const idxA = definedSlugs.indexOf(a.slug);
    const idxB = definedSlugs.indexOf(b.slug);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  const stats = {
    totalCategories: categories.length,
    totalEvents: allEvents.length,
    totalPhotos: allMediaItems.filter((i) => i.type === "photo").length,
    totalVideos: allMediaItems.filter((i) => i.type === "video").length,
  };

  const result: PortfolioData = {
    categories,
    heroMedia: [],
    recentEvents: [],
    stats,
    lastScanned: new Date().toISOString(),
  };

  metadataCache.saveIfDirty();
  if (myGeneration === scanGeneration) {
    cachedPortfolioData = result;
    lastScanTimestamp = Date.now();
  }

  return result;
}

