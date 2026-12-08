import fs from "fs";
import path from "path";

let sharp: any = null;
try {
  sharp = require("sharp");
} catch {
  // sharp not available
}

const PHOTO_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  ".heic",
  ".gif",
]);

const VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".m4v",
  ".mov",
  ".avi",
  ".mkv",
  ".webm",
  ".wmv",
  ".flv",
  ".3gp",
  ".mts",
  ".m2ts",
  ".ts",
  ".vob",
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

const THUMB_IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  ".gif",
  ".svg",
]);

// Single-flight deduplication map to prevent duplicate concurrent sharp/ffmpeg runs on the same output
const inflightPhotoOps = new Map<string, Promise<boolean>>();

async function runImageResize(
  photoPath: string,
  outputPath: string,
  maxDim: number,
  quality: number
): Promise<boolean> {
  const key = `${outputPath}:${maxDim}`;
  const existing = inflightPhotoOps.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      await fs.promises.mkdir(outputDir, { recursive: true });
    }

    if (fs.existsSync(outputPath)) {
      try {
        const stat = await fs.promises.stat(outputPath);
        if (stat.size > 0) return true;
      } catch {}
    }

    const ext = path.extname(photoPath).toLowerCase();
    const outExt = path.extname(outputPath).toLowerCase();
    const tmpPath = `${outputPath}.${process.pid}.${Date.now()}.tmp`;

    if (ext === ".svg") {
      try {
        await fs.promises.copyFile(photoPath, tmpPath);
        await fs.promises.rename(tmpPath, outputPath);
        return true;
      } catch {
        try { await fs.promises.unlink(tmpPath); } catch {}
        return false;
      }
    }

    if (sharp) {
      try {
        let pipeline = sharp(photoPath, { failOn: "none" })
          .rotate()
          .resize({
            width: maxDim,
            height: maxDim,
            fit: "inside",
            withoutEnlargement: true,
          });

        if (outExt === ".webp") {
          pipeline = pipeline.webp({ quality });
        } else {
          pipeline = pipeline.jpeg({ quality, mozjpeg: true });
        }

        await pipeline.toFile(tmpPath);
        const stat = await fs.promises.stat(tmpPath);
        if (stat.size > 0) {
          await fs.promises.rename(tmpPath, outputPath);
          return true;
        }
      } catch (err: any) {
        try { await fs.promises.unlink(tmpPath); } catch {}
        console.warn(
          `[PhotoThumbnail] Sharp resize failed for ${path.basename(photoPath)}: ${err.message}`
        );
      }
    }

    // Resilient ffmpeg fallback for HEIC, AVIF, or when sharp cannot decode an image;
    // NEVER copy raw multi-megabyte originals or undecodable HEIC files into Thumbs!
    try {
      const { execFile } = await import("child_process");
      const util = await import("util");
      const execFileAsync = util.promisify(execFile);
      const ffmpegBin = fs.existsSync("/opt/homebrew/bin/ffmpeg")
        ? "/opt/homebrew/bin/ffmpeg"
        : fs.existsSync("/usr/local/bin/ffmpeg")
        ? "/usr/local/bin/ffmpeg"
        : "ffmpeg";
      await execFileAsync(ffmpegBin, [
        "-y",
        "-i", photoPath,
        "-frames:v", "1",
        "-vf", `scale='min(${maxDim},iw)':'min(${maxDim},ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`,
        "-q:v", "3",
        "-f", outExt === ".webp" ? "webp" : "image2",
        tmpPath,
      ]);
      if (fs.existsSync(tmpPath) && (await fs.promises.stat(tmpPath)).size > 0) {
        await fs.promises.rename(tmpPath, outputPath);
        return true;
      }
    } catch {
      try { await fs.promises.unlink(tmpPath); } catch {}
    }

    return false;
  })().finally(() => {
    inflightPhotoOps.delete(key);
  });

  inflightPhotoOps.set(key, promise);
  return promise;
}

/**
 * Generate a single high-quality grid thumbnail (max 720px) from a source photo.
 */
export async function generatePhotoThumbnail(
  photoPath: string,
  outputPath: string
): Promise<boolean> {
  return runImageResize(photoPath, outputPath, 720, 82);
}

/**
 * Generate a crisp web-safe display image (default 1920px) for HEIC originals or 1600px Hero backdrops.
 */
export async function generateWebDisplayPhoto(
  photoPath: string,
  outputPath: string,
  maxDim = 1920
): Promise<boolean> {
  return runImageResize(photoPath, outputPath, maxDim, 85);
}

/**
 * Generate thumbnails for multiple photos concurrently with a concurrency limit.
 */
export async function generateMissingThumbnailsForPhotos(
  tasks: { photoPath: string; outputThumbPath: string }[],
  concurrency = 4
): Promise<number> {
  if (tasks.length === 0) return 0;

  let successCount = 0;
  for (let i = 0; i < tasks.length; i += concurrency) {
    const batch = tasks.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (task) => {
        if (fs.existsSync(task.outputThumbPath)) {
          try {
            if (fs.statSync(task.outputThumbPath).size > 0) {
              successCount++;
              return;
            }
          } catch {}
        }
        const ok = await generatePhotoThumbnail(task.photoPath, task.outputThumbPath);
        if (ok) successCount++;
      })
    );
  }

  return successCount;
}

/**
 * Check if a photo already has an existing thumbnail inside the album's Thumbs directory
 */
export function hasExistingThumbnail(
  photoFileName: string,
  existingThumbFilesLower: Set<string>
): boolean {
  const rawExt = path.extname(photoFileName);
  const ext = rawExt.toLowerCase();
  const baseName = path.basename(photoFileName, rawExt).normalize("NFC").toLowerCase();
  const fileLower = photoFileName.normalize("NFC").toLowerCase();

  // Check exact file match, or baseName with image extensions
  if (existingThumbFilesLower.has(fileLower)) return true;
  if (existingThumbFilesLower.has(`${baseName}.jpg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}.jpeg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}.webp`)) return true;
  if (existingThumbFilesLower.has(`${baseName}.png`)) return true;
  if (existingThumbFilesLower.has(`${baseName}-thumb.jpg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}-thumb.webp`)) return true;

  // Normalized key match check
  const normKey = baseName.replace(/[\s_.-]+/g, "_").trim();
  for (const existing of Array.from(existingThumbFilesLower)) {
    const existingBase = existing
      .normalize("NFC")
      .replace(/\.[^/.]+$/, "")
      .replace(/[\s_.-]+/g, "_")
      .trim();
    if (existingBase === normKey) return true;
  }

  return false;
}

/**
 * Generate missing photo thumbnails for an album/event folder.
 * Saves thumbnails into <eventDirPath>/Thumbs/<photo_base>.jpg.
 */
export async function generateMissingPhotoThumbnailsForEvent(
  eventDirPath: string,
  mediaEntries?: fs.Dirent[]
): Promise<number> {
  try {
    let entries = mediaEntries;
    if (!entries) {
      if (!fs.existsSync(eventDirPath)) return 0;
      entries = await fs.promises.readdir(eventDirPath, { withFileTypes: true });
    }

    // Identify photo files in the album
    const photoFiles = entries
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => e.name)
      .filter((filename) => {
        const ext = path.extname(filename).toLowerCase();
        return PHOTO_EXTENSIONS.has(ext) || ext === ".svg";
      });

    if (photoFiles.length === 0) {
      return 0;
    }

    // Target the album's Thumbs folder
    const targetThumbDir = path.join(eventDirPath, "Thumbs");

    // Gather existing thumbnails in Thumbs (and any legacy thumbs folders)
    const existingThumbsSet = new Set<string>();
    const possibleThumbDirs = [
      targetThumbDir,
      path.join(eventDirPath, "thumbs"),
      path.join(eventDirPath, "Photo_Thumbs"),
      path.join(eventDirPath, "photo_thumbs"),
      path.join(eventDirPath, "thumbnails"),
    ];

    for (const dir of possibleThumbDirs) {
      if (fs.existsSync(dir)) {
        try {
          const files = await fs.promises.readdir(dir);
          for (const f of files) {
            existingThumbsSet.add(f.toLowerCase());
          }
        } catch {
          // ignore
        }
      }
    }

    // Filter photos missing thumbnails
    const photosNeedingThumbs = photoFiles.filter(
      (photoFile) => !hasExistingThumbnail(photoFile, existingThumbsSet)
    );

    if (photosNeedingThumbs.length === 0) {
      return 0;
    }

    // Ensure Thumbs directory exists
    if (!fs.existsSync(targetThumbDir)) {
      await fs.promises.mkdir(targetThumbDir, { recursive: true });
    }

    let generatedCount = 0;
    const CONCURRENCY = 4; // Controlled concurrency for sharp image resizing

    for (let i = 0; i < photosNeedingThumbs.length; i += CONCURRENCY) {
      const batch = photosNeedingThumbs.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (photoFile) => {
          const rawExt = path.extname(photoFile);
          const ext = rawExt.toLowerCase();
          const baseName = path.basename(photoFile, rawExt);
          const inputPath = path.join(eventDirPath, photoFile);
          const outExt = ext === ".svg" ? ".svg" : ".jpg";
          const outputPath = path.join(targetThumbDir, `${baseName}${outExt}`);

          const success = await generatePhotoThumbnail(inputPath, outputPath);
          if (success) {
            generatedCount++;
            existingThumbsSet.add(`${baseName.toLowerCase()}${outExt}`);
          }
        })
      );
    }

    if (generatedCount > 0) {
      console.log(
        `[PhotoThumbnail] Generated ${generatedCount} photo thumbnails in ${path.basename(eventDirPath)}/Thumbs/`
      );
    }

    return generatedCount;
  } catch (err: any) {
    console.error(
      `[PhotoThumbnail] Error processing photo thumbnails for ${eventDirPath}:`,
      err.message
    );
    return 0;
  }
}

/**
 * Clean up orphaned thumbnails inside Thumbs (and legacy photo thumbs subfolders)
 * when their source photo/media has been removed from the album.
 */
export async function cleanupOrphanedPhotoThumbnails(
  eventDirPath: string,
  mediaEntries?: fs.Dirent[]
): Promise<number> {
  try {
    let entries = mediaEntries;
    if (!entries) {
      if (!fs.existsSync(eventDirPath)) return 0;
      entries = await fs.promises.readdir(eventDirPath, { withFileTypes: true });
    }

    // Set of existing photo & media basenames and normalized keys in this album
    const existingMediaBases = new Set<string>();
    const existingMediaNormKeys = new Set<string>();

    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith(".")) continue;
      const rawExt = path.extname(e.name);
      const ext = rawExt.toLowerCase();
      if (PHOTO_EXTENSIONS.has(ext) || VIDEO_EXTENSIONS.has(ext) || ext === ".svg") {
        const base = path.basename(e.name, rawExt).normalize("NFC").toLowerCase();
        existingMediaBases.add(base);
        existingMediaNormKeys.add(base.replace(/[\s_.-]+/g, "_").trim());
      }
    }

    // Identify all photo thumbnail subfolders present in this event folder
    const thumbCandidateNames = new Set(["thumbs", "photo_thumbs", "photothumbs", "thumbnails"]);
    const targetDirs: string[] = entries
      .filter((e) => e.isDirectory() && thumbCandidateNames.has(e.name.toLowerCase()))
      .map((e) => path.join(eventDirPath, e.name));

    if (targetDirs.length === 0 && fs.existsSync(path.join(eventDirPath, "Thumbs"))) {
      targetDirs.push(path.join(eventDirPath, "Thumbs"));
    }

    let deletedCount = 0;

    for (const thumbDir of targetDirs) {
      if (!fs.existsSync(thumbDir)) continue;
      const thumbFiles = await fs.promises.readdir(thumbDir);

      for (const file of thumbFiles) {
        if (file.startsWith(".")) continue;
        const rawExt = path.extname(file);
        const ext = rawExt.toLowerCase();
        if (!THUMB_IMAGE_EXTENSIONS.has(ext)) continue;

        const base = path.basename(file, rawExt).normalize("NFC").toLowerCase();
        const cleanBase = base.replace(/[-_](thumb|preview|thumbnail|poster|display|hero)$/i, "");
        const normKey = cleanBase.replace(/[\s_.-]+/g, "_").trim();

        // If it's a designated cover/poster or matches an existing photo, keep it
        if (PROTECTED_THUMB_NAMES.has(cleanBase) || PROTECTED_THUMB_NAMES.has(base)) continue;
        if (
          existingMediaBases.has(base) ||
          existingMediaBases.has(cleanBase) ||
          existingMediaNormKeys.has(normKey)
        ) {
          continue;
        }

        // No matching photo/media found in this album - this thumbnail is orphaned!
        try {
          await fs.promises.unlink(path.join(thumbDir, file));
          deletedCount++;
          console.log(
            `[PhotoThumbnail] Deleted orphaned thumbnail: ${file} in ${path.basename(eventDirPath)}/${path.basename(thumbDir)}/`
          );
        } catch (err: any) {
          console.warn(`[PhotoThumbnail] Failed to delete orphaned thumbnail ${file}: ${err.message}`);
        }
      }
    }

    return deletedCount;
  } catch (err: any) {
    console.error(
      `[PhotoThumbnail] Error cleaning up orphaned photo thumbnails for ${eventDirPath}:`,
      err.message
    );
    return 0;
  }
}

// Background queue for on-demand single photo thumbnails
const queuedTasks = new Set<string>();
const pendingQueue: { photoPath: string; outputThumbPath: string }[] = [];
let activeWorkers = 0;
const MAX_CONCURRENT_PHOTO_WORKERS = 4;

async function processPhotoQueue() {
  if (activeWorkers >= MAX_CONCURRENT_PHOTO_WORKERS || pendingQueue.length === 0) return;
  const task = pendingQueue.shift();
  if (!task) return;

  activeWorkers++;
  try {
    await generatePhotoThumbnail(task.photoPath, task.outputThumbPath);
  } catch (err) {
    console.error(`[Auto-Photo-Thumb] Failed for ${task.photoPath}:`, err);
  } finally {
    queuedTasks.delete(task.photoPath);
    activeWorkers--;
    setImmediate(processPhotoQueue);
  }
}

export function queuePhotoThumbnail(photoPath: string, outputThumbPath: string): void {
  if (queuedTasks.has(photoPath)) return;
  queuedTasks.add(photoPath);
  pendingQueue.push({ photoPath, outputThumbPath });
  processPhotoQueue();
}
