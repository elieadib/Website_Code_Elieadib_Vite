import fs from "fs";
import path from "path";

const THUMB_FOLDER_CANDIDATES = [
  "thumbs",
  "video_thumbs",
  "videothumbs",
  "photo_thumbs",
  "photothumbs",
  ".thumbs",
  "thumbnails",
];

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".svg"]);

export interface EventThumbnailContext {
  thumbFolderName: string | null;
  photoThumbFolder?: string;
  videoThumbFolder?: string;
  firstThumbFolder?: string;
  firstGifFolder?: string;
  firstPreviewVideoFolder?: string;
  thumbMap: Map<string, string>;
  photoThumbMap: Map<string, string>;
  videoThumbMap: Map<string, string>;
  gifMap: Map<string, string>;
  previewVideoMap: Map<string, string>;
  firstThumbFile?: string;
  firstGifFile?: string;
  firstPreviewVideoFile?: string;
}

/**
 * Check if a folder name is a thumbnail subfolder (so the scanner skips it as a regular album)
 */
export function isThumbnailFolder(folderName: string): boolean {
  const lower = folderName.toLowerCase();
  return THUMB_FOLDER_CANDIDATES.includes(lower);
}

/**
 * Normalize filename or base title for flexible matching with Unicode NFC normalization
 */
export function normalizeThumbKey(name: string): string {
  return name
    .normalize("NFC")
    .replace(/\.[^/.]+$/, "")
    .replace(/[\s_.-]+/g, "_")
    .toLowerCase()
    .trim();
}

/**
 * Normalized key without date prefix (e.g. "2001_08_Summer_Holidays_Spain" -> "summer_holidays_spain")
 */
export function normalizeThumbKeyWithoutDate(name: string): string {
  const norm = normalizeThumbKey(name);
  return norm.replace(/^\d{4}_\d{2}(_\d{2})?_?/, "").trim() || norm;
}

/**
 * Build an in-memory index of all thumbnails, 4s .preview.mp4 clips, and GIFs in an event folder.
 * Reads the thumbnail directory once per event instead of once per media file.
 * Separates photoThumbMap and videoThumbMap to avoid key collision between photos and videos.
 */
export async function createEventThumbnailContext(
  eventPath: string,
  eventEntries?: fs.Dirent[]
): Promise<EventThumbnailContext> {
  const context: EventThumbnailContext = {
    thumbFolderName: null,
    thumbMap: new Map(),
    photoThumbMap: new Map(),
    videoThumbMap: new Map(),
    gifMap: new Map(),
    previewVideoMap: new Map(),
  };

  try {
    let entries = eventEntries;
    if (!entries) {
      entries = await fs.promises.readdir(eventPath, { withFileTypes: true });
    }

    // Find all thumb subfolder candidates (e.g. Video_Thumbs, Thumbs)
    const thumbEntries = entries.filter(
      (e) => e.isDirectory() && THUMB_FOLDER_CANDIDATES.includes(e.name.toLowerCase())
    );

    if (thumbEntries.length === 0) {
      return context;
    }

    // Identify primary thumb folders
    const videoThumbEntry = thumbEntries.find((e) =>
      /video/i.test(e.name.toLowerCase())
    );
    const photoThumbEntry = thumbEntries.find(
      (e) => !/video/i.test(e.name.toLowerCase())
    );

    if (videoThumbEntry) context.videoThumbFolder = videoThumbEntry.name;
    if (photoThumbEntry) context.photoThumbFolder = photoThumbEntry.name;
    context.thumbFolderName = (photoThumbEntry || videoThumbEntry || thumbEntries[0]).name;

    for (const thumbEntry of thumbEntries) {
      const isVideoFolder = /video/i.test(thumbEntry.name.toLowerCase());
      const thumbDirPath = path.join(eventPath, thumbEntry.name);
      if (!fs.existsSync(thumbDirPath)) continue;

      const thumbFiles = await fs.promises.readdir(thumbDirPath);

      for (const filename of thumbFiles) {
        if (filename.startsWith(".") || filename.endsWith(".tmp") || filename.includes(".tmp.")) continue;
        const ext = path.extname(filename).toLowerCase();
        const fileLower = filename.normalize("NFC").toLowerCase();
        const pathValue = `${thumbEntry.name}/${filename}`;

        // Skip full-screen web display derivatives (-hero.jpg / -display.jpg) so grid thumbnails stay lightweight
        if (/-hero\.(jpg|jpeg|webp)$/i.test(fileLower) || /-display\.(jpg|jpeg|webp)$/i.test(fileLower)) {
          continue;
        }

        // Index 4s muted hover micro-preview videos (<base>.preview.mp4 / <base>-preview.mp4)
        if ((ext === ".mp4" || ext === ".webm") && isVideoFolder) {
          const rawVideoBase = fileLower
            .replace(/\.(mp4|webm)$/i, "")
            .replace(/[._-]preview$/i, "");
          const normPreviewKey = normalizeThumbKey(rawVideoBase);
          context.previewVideoMap.set(normPreviewKey, pathValue);
          context.previewVideoMap.set(rawVideoBase, pathValue);
          const cleanVideoBase = rawVideoBase.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
          if (cleanVideoBase !== rawVideoBase) {
            context.previewVideoMap.set(cleanVideoBase, pathValue);
            context.previewVideoMap.set(normalizeThumbKey(cleanVideoBase), pathValue);
          }
          if (!context.firstPreviewVideoFile) {
            context.firstPreviewVideoFile = filename;
            context.firstPreviewVideoFolder = thumbEntry.name;
          }
          continue;
        }

        const normKey = normalizeThumbKey(filename);
        const baseKey = filename
          .normalize("NFC")
          .replace(/\.[^/.]+$/, "")
          .toLowerCase();

        if (ext === ".gif") {
          context.gifMap.set(normKey, pathValue);
          context.gifMap.set(baseKey, pathValue);
          context.gifMap.set(fileLower, pathValue);
          if (!context.firstGifFile) {
            context.firstGifFile = filename;
            context.firstGifFolder = thumbEntry.name;
          }
        } else if (PHOTO_EXTENSIONS.has(ext)) {
          if (isVideoFolder) {
            context.videoThumbMap.set(normKey, pathValue);
            context.videoThumbMap.set(baseKey, pathValue);
            context.videoThumbMap.set(fileLower, pathValue);
          } else {
            context.photoThumbMap.set(normKey, pathValue);
            context.photoThumbMap.set(baseKey, pathValue);
            context.photoThumbMap.set(fileLower, pathValue);
          }

          context.thumbMap.set(normKey, pathValue);
          context.thumbMap.set(baseKey, pathValue);
          context.thumbMap.set(fileLower, pathValue);

          const stripSuffix = baseKey.replace(/[-_](thumb|poster)$/i, "");
          if (stripSuffix !== baseKey) {
            if (isVideoFolder) {
              context.videoThumbMap.set(stripSuffix, pathValue);
              context.videoThumbMap.set(normalizeThumbKey(stripSuffix), pathValue);
            } else {
              context.photoThumbMap.set(stripSuffix, pathValue);
              context.photoThumbMap.set(normalizeThumbKey(stripSuffix), pathValue);
            }
            context.thumbMap.set(stripSuffix, pathValue);
            context.thumbMap.set(normalizeThumbKey(stripSuffix), pathValue);
          }

          if (!context.firstThumbFile) {
            context.firstThumbFile = filename;
            context.firstThumbFolder = thumbEntry.name;
          }
        }
      }
    }
  } catch (err) {
    console.error(`Error building thumbnail context for ${eventPath}:`, err);
  }

  return context;
}

/**
 * Resolve thumbnail for a media file using in-memory EventThumbnailContext (O(1) lookup).
 * Accurately selects from videoThumbMap for videos and photoThumbMap for photos.
 */
export function resolveThumbnailFromContext(
  categoryFolderName: string,
  eventFolderName: string,
  mediaFileName: string,
  mediaType: "photo" | "video",
  thumbContext: EventThumbnailContext
): string {
  const normKey = normalizeThumbKey(mediaFileName);
  const baseKey = mediaFileName
    .normalize("NFC")
    .replace(/\.[^/.]+$/, "")
    .toLowerCase();
  const fileLower = mediaFileName.normalize("NFC").toLowerCase();

  let match: string | undefined;

  if (mediaType === "video") {
    // 1. Look specifically in videoThumbMap first
    match =
      thumbContext.videoThumbMap.get(normKey) ||
      thumbContext.videoThumbMap.get(baseKey) ||
      thumbContext.videoThumbMap.get(fileLower);

    // 2. Fallback to generic thumbMap only if not found in videoThumbMap
    if (!match) {
      match =
        thumbContext.thumbMap.get(normKey) ||
        thumbContext.thumbMap.get(baseKey) ||
        thumbContext.thumbMap.get(fileLower);
    }
  } else {
    // 1. Look specifically in photoThumbMap first
    match =
      thumbContext.photoThumbMap.get(normKey) ||
      thumbContext.photoThumbMap.get(baseKey) ||
      thumbContext.photoThumbMap.get(fileLower);

    // 2. Fallback to generic thumbMap only if not found in photoThumbMap
    if (!match) {
      match =
        thumbContext.thumbMap.get(normKey) ||
        thumbContext.thumbMap.get(baseKey) ||
        thumbContext.thumbMap.get(fileLower);
    }
  }

  // 3. Fallback to base name without encoding/compression suffixes
  if (!match) {
    const cleanBase = baseKey.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
    if (cleanBase !== baseKey) {
      const cleanNorm = normalizeThumbKey(cleanBase);
      if (mediaType === "video") {
        match =
          thumbContext.videoThumbMap.get(cleanNorm) ||
          thumbContext.videoThumbMap.get(cleanBase) ||
          thumbContext.thumbMap.get(cleanNorm) ||
          thumbContext.thumbMap.get(cleanBase);
      } else {
        match =
          thumbContext.photoThumbMap.get(cleanNorm) ||
          thumbContext.photoThumbMap.get(cleanBase) ||
          thumbContext.thumbMap.get(cleanNorm) ||
          thumbContext.thumbMap.get(cleanBase);
      }
    }
  }

  if (match) {
    let subfolder = thumbContext.firstThumbFolder || thumbContext.thumbFolderName || (mediaType === "video" ? "Video_Thumbs" : "Thumbs");
    let filename = match;
    if (match.includes("/")) {
      const slashIdx = match.indexOf("/");
      subfolder = match.substring(0, slashIdx);
      filename = match.substring(slashIdx + 1);
    }
    return `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
      eventFolderName
    )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
  }

  // Fallback to original media URL
  return `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
    eventFolderName
  )}/${encodeURIComponent(mediaFileName)}`;
}

/**
 * Resolve animated GIF for a video file using in-memory EventThumbnailContext (O(1) lookup)
 */
export function resolveVideoGifFromContext(
  categoryFolderName: string,
  eventFolderName: string,
  mediaFileName: string,
  thumbContext: EventThumbnailContext
): string | undefined {
  if (thumbContext.thumbFolderName || thumbContext.gifMap.size > 0) {
    const normKey = normalizeThumbKey(mediaFileName);
    const baseKey = mediaFileName
      .normalize("NFC")
      .replace(/\.[^/.]+$/, "")
      .toLowerCase();
    const fileLower = mediaFileName.normalize("NFC").toLowerCase();

    const match =
      thumbContext.gifMap.get(normKey) ||
      thumbContext.gifMap.get(baseKey) ||
      thumbContext.gifMap.get(fileLower);

    if (match) {
      let subfolder = thumbContext.firstGifFolder || thumbContext.videoThumbFolder || thumbContext.thumbFolderName || "Video_Thumbs";
      let filename = match;
      if (match.includes("/")) {
        const slashIdx = match.indexOf("/");
        subfolder = match.substring(0, slashIdx);
        filename = match.substring(slashIdx + 1);
      }
      return `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
    }
  }

  return undefined;
}

/**
 * Resolve 4s muted .preview.mp4 hover micro-preview for a video file using EventThumbnailContext (O(1) lookup)
 */
export function resolveVideoPreviewFromContext(
  categoryFolderName: string,
  eventFolderName: string,
  mediaFileName: string,
  thumbContext: EventThumbnailContext
): string | undefined {
  if (thumbContext.previewVideoMap.size > 0) {
    const normKey = normalizeThumbKey(mediaFileName);
    const baseKey = mediaFileName
      .normalize("NFC")
      .replace(/\.[^/.]+$/, "")
      .toLowerCase();
    const cleanBase = baseKey.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");

    const match =
      thumbContext.previewVideoMap.get(normKey) ||
      thumbContext.previewVideoMap.get(baseKey) ||
      (cleanBase !== baseKey
        ? thumbContext.previewVideoMap.get(cleanBase) ||
          thumbContext.previewVideoMap.get(normalizeThumbKey(cleanBase))
        : undefined);

    if (match) {
      let subfolder =
        thumbContext.firstPreviewVideoFolder ||
        thumbContext.videoThumbFolder ||
        thumbContext.thumbFolderName ||
        "Video_Thumbs";
      let filename = match;
      if (match.includes("/")) {
        const slashIdx = match.indexOf("/");
        subfolder = match.substring(0, slashIdx);
        filename = match.substring(slashIdx + 1);
      }
      return `/assets/${encodeURIComponent(categoryFolderName)}/${encodeURIComponent(
        eventFolderName
      )}/${encodeURIComponent(subfolder)}/${encodeURIComponent(filename)}`;
    }
  }
  return undefined;
}

/**
 * Backwards compatibility helper
 */
export async function findExistingThumbFolder(
  eventDirPath: string,
  mediaType: "photo" | "video"
): Promise<string | null> {
  try {
    const entries = await fs.promises.readdir(eventDirPath, { withFileTypes: true });
    if (mediaType === "video") {
      const videoThumbEntry = entries.find(
        (e) =>
          e.isDirectory() &&
          (e.name.toLowerCase() === "video_thumbs" || e.name.toLowerCase() === "videothumbs")
      );
      if (videoThumbEntry) return videoThumbEntry.name;
    }
    const thumbEntry = entries.find(
      (e) => e.isDirectory() && THUMB_FOLDER_CANDIDATES.includes(e.name.toLowerCase())
    );
    if (thumbEntry) return thumbEntry.name;
  } catch {
    // ignore
  }
  return null;
}

/**
 * Backwards compatibility helper
 */
export async function resolveOrCreateThumbnail(
  categoryFolderName: string,
  eventFolderName: string,
  mediaFileName: string,
  mediaType: "photo" | "video",
  eventDirPath: string
): Promise<string> {
  const context = await createEventThumbnailContext(eventDirPath);
  return resolveThumbnailFromContext(
    categoryFolderName,
    eventFolderName,
    mediaFileName,
    mediaType,
    context
  );
}

/**
 * Backwards compatibility helper
 */
export async function resolveVideoGif(
  categoryFolderName: string,
  eventFolderName: string,
  mediaFileName: string,
  eventDirPath: string
): Promise<string | undefined> {
  const context = await createEventThumbnailContext(eventDirPath);
  return resolveVideoGifFromContext(categoryFolderName, eventFolderName, mediaFileName, context);
}

const VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".m4v",
  ".avi",
  ".3gp",
  ".ogv",
]);

const PROTECTED_THUMB_NAMES = new Set([
  "cover",
  "folder",
  "poster",
  "default",
  "album",
  "artwork",
  "thumbnail",
]);

/**
 * Clean up orphaned thumbnails inside an album folder when media files are deleted.
 */
export async function cleanupOrphanedAlbumThumbnails(
  eventPath: string,
  mediaEntries?: fs.Dirent[]
): Promise<number> {
  let deletedCount = 0;

  try {
    let entries = mediaEntries;
    if (!entries) {
      entries = await fs.promises.readdir(eventPath, { withFileTypes: true });
    }

    const validPhotoKeys = new Set<string>();
    const validVideoKeys = new Set<string>();

    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith(".")) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const normKey = normalizeThumbKey(entry.name);
      const baseKey = entry.name
        .normalize("NFC")
        .replace(/\.[^/.]+$/, "")
        .toLowerCase();
      const fileLower = entry.name.normalize("NFC").toLowerCase();

      if (PHOTO_EXTENSIONS.has(ext) || ext === ".heic") {
        validPhotoKeys.add(normKey);
        validPhotoKeys.add(baseKey);
        validPhotoKeys.add(fileLower);
        const withoutDate = normalizeThumbKeyWithoutDate(entry.name);
        if (withoutDate) validPhotoKeys.add(withoutDate);
      } else if (VIDEO_EXTENSIONS.has(ext)) {
        validVideoKeys.add(normKey);
        validVideoKeys.add(baseKey);
        validVideoKeys.add(fileLower);
        const withoutDate = normalizeThumbKeyWithoutDate(entry.name);
        if (withoutDate) validVideoKeys.add(withoutDate);
      }
    }

    const thumbEntries = entries.filter(
      (e) => e.isDirectory() && THUMB_FOLDER_CANDIDATES.includes(e.name.toLowerCase())
    );

    for (const thumbEntry of thumbEntries) {
      const thumbDirPath = path.join(eventPath, thumbEntry.name);
      if (!fs.existsSync(thumbDirPath)) continue;

      const isVideoFolder =
        thumbEntry.name.toLowerCase().includes("video") ||
        thumbEntry.name.toLowerCase().includes("videothumb");

      const thumbFiles = await fs.promises.readdir(thumbDirPath);

      for (const filename of thumbFiles) {
        if (filename.startsWith(".")) continue;
        const ext = path.extname(filename).toLowerCase();
        const isVideoPreview = isVideoFolder && (ext === ".mp4" || ext === ".webm");
        if (!PHOTO_EXTENSIONS.has(ext) && !isVideoPreview) continue;

        const base = path.basename(filename, ext).normalize("NFC").toLowerCase();
        const cleanBase = base.replace(/[._-](thumb|poster|preview|display|hero)$/i, "");
        if (PROTECTED_THUMB_NAMES.has(base) || PROTECTED_THUMB_NAMES.has(cleanBase)) {
          continue;
        }

        const normKey = normalizeThumbKey(filename);
        const baseKey = base;
        const fileLower = filename.normalize("NFC").toLowerCase();
        const stripSuffix = cleanBase;
        const normStrip = normalizeThumbKey(stripSuffix);
        const withoutDate = normalizeThumbKeyWithoutDate(filename);

        let isValid = false;

        if (isVideoFolder) {
          isValid =
            validVideoKeys.has(normKey) ||
            validVideoKeys.has(baseKey) ||
            validVideoKeys.has(fileLower) ||
            validVideoKeys.has(stripSuffix) ||
            validVideoKeys.has(normStrip) ||
            (withoutDate ? validVideoKeys.has(withoutDate) : false);
        } else {
          isValid =
            validPhotoKeys.has(normKey) ||
            validPhotoKeys.has(baseKey) ||
            validPhotoKeys.has(fileLower) ||
            validPhotoKeys.has(stripSuffix) ||
            validPhotoKeys.has(normStrip) ||
            (withoutDate ? validPhotoKeys.has(withoutDate) : false);
        }

        if (!isValid) {
          const filePath = path.join(thumbDirPath, filename);
          try {
            await fs.promises.unlink(filePath);
            deletedCount++;
            console.log(
              `[Auto-Cleanup] Deleted orphaned thumbnail: ${path.basename(eventPath)}/${thumbEntry.name}/${filename}`
            );
          } catch (delErr) {
            console.error(`[Auto-Cleanup] Failed to delete orphaned thumbnail ${filePath}:`, delErr);
          }
        }
      }
    }
  } catch (err) {
    console.error(`[Auto-Cleanup] Error checking orphaned thumbnails for ${eventPath}:`, err);
  }

  return deletedCount;
}
