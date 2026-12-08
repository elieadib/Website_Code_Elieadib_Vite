import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const EXEC_ENV = {
  ...process.env,
  PATH: `${process.env.PATH || ""}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
};

export function getFfmpegPath(): string {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  if (fs.existsSync("/opt/homebrew/bin/ffmpeg")) return "/opt/homebrew/bin/ffmpeg";
  if (fs.existsSync("/usr/local/bin/ffmpeg")) return "/usr/local/bin/ffmpeg";
  if (fs.existsSync("/usr/bin/ffmpeg")) return "/usr/bin/ffmpeg";
  return "ffmpeg";
}

export function getFfprobePath(): string {
  if (process.env.FFPROBE_PATH && fs.existsSync(process.env.FFPROBE_PATH)) return process.env.FFPROBE_PATH;
  if (fs.existsSync("/opt/homebrew/bin/ffprobe")) return "/opt/homebrew/bin/ffprobe";
  if (fs.existsSync("/usr/local/bin/ffprobe")) return "/usr/local/bin/ffprobe";
  if (fs.existsSync("/usr/bin/ffprobe")) return "/usr/bin/ffprobe";
  return "ffprobe";
}

export async function getVideoDuration(videoPath: string): Promise<number> {
  const ffprobe = getFfprobePath();

  // 1. Try format duration
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        videoPath,
      ],
      { env: EXEC_ENV, timeout: 10000 }
    );
    const d = parseFloat(stdout.trim());
    if (!isNaN(d) && d > 0) return d;
  } catch {}

  // 2. Try first video stream duration
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        videoPath,
      ],
      { env: EXEC_ENV, timeout: 10000 }
    );
    const d = parseFloat(stdout.trim());
    if (!isNaN(d) && d > 0) return d;
  } catch {}

  // 3. Fallback to ffmpeg -i stderr duration parse
  try {
    const ffmpeg = getFfmpegPath();
    await execFileAsync(ffmpeg, ["-i", videoPath], { env: EXEC_ENV, timeout: 10000 });
  } catch (err: any) {
    const stderr = err?.stderr || "";
    const match = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (match) {
      const h = parseFloat(match[1]);
      const m = parseFloat(match[2]);
      const s = parseFloat(match[3]);
      const total = h * 3600 + m * 60 + s;
      if (!isNaN(total) && total > 0) return total;
    }
  }

  return 0;
}

const inflightVideoOps = new Map<string, Promise<boolean>>();
const inflightPreviewOps = new Map<string, Promise<boolean>>();

function getConfiguredRotation(videoPath: string): number {
  try {
    const configPath = path.join(process.cwd(), "config", "media-rotations.json");
    if (fs.existsSync(configPath)) {
      const rotData = JSON.parse(fs.readFileSync(configPath, "utf-8"));
      const filename = path.basename(videoPath);
      return rotData[filename] ?? 0;
    }
  } catch {}
  return 0;
}

/**
 * Generate a thumbnail from a frame in the video.
 * Handles auto-rotation, custom rotation from config/media-rotations.json,
 * single-flight deduplication, atomic temp writes, safe even-dimension scaling filter,
 * and multi-attempt seek fallbacks.
 */
export async function generateVideoThumbnail(
  videoPath: string,
  outputThumbPath: string,
  force = false
): Promise<boolean> {
  if (!fs.existsSync(videoPath)) {
    return false;
  }

  const dir = path.dirname(outputThumbPath);
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }

  if (!force) {
    // If already exists and not empty, skip
    if (fs.existsSync(outputThumbPath)) {
      try {
        const stat = fs.statSync(outputThumbPath);
        if (stat.size > 0) return true;
      } catch {}
    }

    // Check if an existing thumbnail with another supported extension already exists
    const baseName = path.basename(outputThumbPath, path.extname(outputThumbPath));
    const cleanBase = baseName.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
    for (const candExt of [".jpg", ".jpeg", ".png", ".webp"]) {
      const cand = path.join(dir, `${baseName}${candExt}`);
      if (fs.existsSync(cand)) {
        try {
          if (fs.statSync(cand).size > 0) return true;
        } catch {}
      }
      if (cleanBase !== baseName) {
        const cleanCand = path.join(dir, `${cleanBase}${candExt}`);
        if (fs.existsSync(cleanCand)) {
          try {
            if (fs.statSync(cleanCand).size > 0) return true;
          } catch {}
        }
      }
    }
  }

  const inflightKey = `${outputThumbPath}:${force ? "1" : "0"}`;
  const existingOp = inflightVideoOps.get(inflightKey);
  if (existingOp) return existingOp;

  const op = (async (): Promise<boolean> => {
    const ffmpeg = getFfmpegPath();
    const rot = getConfiguredRotation(videoPath);

    // Safe scale filter: always truncate to even numbers to prevent ffmpeg dimension division errors
    // Explicitly force format=yuv420p to ensure 10-bit HDR / HLG / BT.2020 smartphone videos convert reliably to 8-bit JPEG
    const scaleFilter = "scale=trunc(min(720\\,iw)/2)*2:-2,format=yuv420p";
    let vfFilter = scaleFilter;
    if (rot === 90) vfFilter = `transpose=1,${scaleFilter}`;
    else if (rot === 180) vfFilter = `transpose=2,transpose=2,${scaleFilter}`;
    else if (rot === 270) vfFilter = `transpose=2,${scaleFilter}`;

    const tmpOut = `${outputThumbPath}.tmp.${process.pid}.${Date.now()}.jpg`;
    const commitTmp = (): boolean => {
      try {
        if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 0) {
          fs.renameSync(tmpOut, outputThumbPath);
          return true;
        }
      } catch {}
      return false;
    };

    try {
      // Attempt 1: Fast keyframe seeking at 8-second mark with -noaccurate_seek
      try {
        await execFileAsync(
          ffmpeg,
          [
            "-y",
            "-ss", "00:00:08",
            "-noaccurate_seek",
            "-autorotate",
            "-i", videoPath,
            "-frames:v", "1",
            "-an", "-sn", "-dn",
            "-vf", vfFilter,
            "-q:v", "2",
            "-update", "1",
            tmpOut,
          ],
          { env: EXEC_ENV, timeout: 60000 }
        );
        if (commitTmp()) return true;
      } catch {}

      // Attempt 2: Fallback to 4-second mark (for shorter videos)
      try {
        await execFileAsync(
          ffmpeg,
          [
            "-y",
            "-ss", "00:00:04",
            "-noaccurate_seek",
            "-autorotate",
            "-i", videoPath,
            "-frames:v", "1",
            "-an", "-sn", "-dn",
            "-vf", vfFilter,
            "-q:v", "2",
            "-update", "1",
            tmpOut,
          ],
          { env: EXEC_ENV, timeout: 60000 }
        );
        if (commitTmp()) return true;
      } catch {}

      // Attempt 3: 1-second fallback
      try {
        await execFileAsync(
          ffmpeg,
          [
            "-y",
            "-ss", "00:00:01",
            "-noaccurate_seek",
            "-autorotate",
            "-i", videoPath,
            "-frames:v", "1",
            "-an", "-sn", "-dn",
            "-vf", vfFilter,
            "-q:v", "2",
            "-update", "1",
            tmpOut,
          ],
          { env: EXEC_ENV, timeout: 60000 }
        );
        if (commitTmp()) return true;
      } catch {}

      // Attempt 4: Output seeking fallback (demuxes container first, then seeks)
      try {
        await execFileAsync(
          ffmpeg,
          [
            "-y",
            "-autorotate",
            "-i", videoPath,
            "-ss", "00:00:01",
            "-frames:v", "1",
            "-an", "-sn", "-dn",
            "-vf", vfFilter,
            "-q:v", "2",
            "-update", "1",
            tmpOut,
          ],
          { env: EXEC_ENV, timeout: 75000 }
        );
        if (commitTmp()) return true;
      } catch {}

      // Attempt 5: Direct frame capture without complex filters (resilient fallback)
      try {
        await execFileAsync(
          ffmpeg,
          [
            "-y",
            "-ss", "00:00:00",
            "-noaccurate_seek",
            "-autorotate",
            "-i", videoPath,
            "-frames:v", "1",
            "-an", "-sn", "-dn",
            "-pix_fmt", "yuv420p",
            "-q:v", "2",
            "-update", "1",
            tmpOut,
          ],
          { env: EXEC_ENV, timeout: 60000 }
        );
        if (commitTmp()) return true;
      } catch {}

      console.warn(`[Video-Thumb] Failed to generate thumbnail for ${path.basename(videoPath)}`);
      return false;
    } finally {
      try {
        if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      } catch {}
    }
  })().finally(() => {
    inflightVideoOps.delete(inflightKey);
  });

  inflightVideoOps.set(inflightKey, op);
  return op;
}

/**
 * Generate a lightweight 4-second muted 480p H.264 hover micro-preview (.preview.mp4).
 * Replaces multi-megabyte animated GIFs with ~60–180 KB hardware-decoded MP4 loops.
 */
export async function generateVideoHoverPreview(
  videoPath: string,
  outputPreviewPath: string,
  force = false
): Promise<boolean> {
  if (!fs.existsSync(videoPath)) return false;

  const dir = path.dirname(outputPreviewPath);
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }

  if (!force && fs.existsSync(outputPreviewPath)) {
    try {
      if (fs.statSync(outputPreviewPath).size > 2048) return true;
    } catch {}
  }

  const inflightKey = `${outputPreviewPath}:${force ? "1" : "0"}`;
  const existingOp = inflightPreviewOps.get(inflightKey);
  if (existingOp) return existingOp;

  const op = (async (): Promise<boolean> => {
    const ffmpeg = getFfmpegPath();
    const rot = getConfiguredRotation(videoPath);
    const duration = await getVideoDuration(videoPath);

    let startSec = 8;
    if (duration > 0 && duration < 11) {
      startSec = duration >= 5 ? Math.max(0, Math.floor(duration * 0.25)) : 0;
    }

    const scaleFilter = "scale=trunc(min(480\\,iw)/2)*2:-2,fps=15,format=yuv420p";
    let vfFilter = scaleFilter;
    if (rot === 90) vfFilter = `transpose=1,${scaleFilter}`;
    else if (rot === 180) vfFilter = `transpose=2,transpose=2,${scaleFilter}`;
    else if (rot === 270) vfFilter = `transpose=2,${scaleFilter}`;

    const tmpOut = `${outputPreviewPath}.tmp.${process.pid}.${Date.now()}.mp4`;
    const commitTmp = (): boolean => {
      try {
        if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 2048) {
          fs.renameSync(tmpOut, outputPreviewPath);
          return true;
        }
      } catch {}
      return false;
    };

    try {
      const candidateSeeks = startSec > 0 ? [String(startSec), "0"] : ["0"];
      for (const seekVal of candidateSeeks) {
        try {
          await execFileAsync(
            ffmpeg,
            [
              "-y",
              "-ss", seekVal,
              "-autorotate",
              "-i", videoPath,
              "-t", "4",
              "-an", "-sn", "-dn",
              "-vf", vfFilter,
              "-c:v", "libx264",
              "-profile:v", "main",
              "-pix_fmt", "yuv420p",
              "-crf", "28",
              "-preset", "fast",
              "-movflags", "+faststart",
              tmpOut,
            ],
            { env: EXEC_ENV, timeout: 90000 }
          );
          if (commitTmp()) return true;
        } catch {}
      }
      return false;
    } finally {
      try {
        if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      } catch {}
    }
  })().finally(() => {
    inflightPreviewOps.delete(inflightKey);
  });

  inflightPreviewOps.set(inflightKey, op);
  return op;
}

/**
 * Check if a video already has an existing thumbnail inside the Video_Thumbs directory
 */
export function hasExistingVideoThumbnail(
  videoFileName: string,
  existingThumbFilesLower: Set<string>
): boolean {
  const rawExt = path.extname(videoFileName);
  const ext = rawExt.toLowerCase();
  const baseName = path.basename(videoFileName, rawExt).normalize("NFC").toLowerCase();
  const fileLower = videoFileName.normalize("NFC").toLowerCase();

  if (existingThumbFilesLower.has(fileLower)) return true;
  if (existingThumbFilesLower.has(`${baseName}.jpg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}.jpeg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}.png`)) return true;
  if (existingThumbFilesLower.has(`${baseName}.webp`)) return true;
  if (existingThumbFilesLower.has(`${baseName}-thumb.jpg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}-poster.jpg`)) return true;
  if (existingThumbFilesLower.has(`${baseName}-poster.png`)) return true;

  // Suffix normalization: if video is named e.g. "myvideo_encoded.mp4" or "myvideo-compressed.mp4",
  // check if a thumbnail exists for the root name "myvideo"
  const cleanBase = baseName.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
  if (cleanBase !== baseName) {
    if (existingThumbFilesLower.has(`${cleanBase}.jpg`)) return true;
    if (existingThumbFilesLower.has(`${cleanBase}.jpeg`)) return true;
    if (existingThumbFilesLower.has(`${cleanBase}.png`)) return true;
    if (existingThumbFilesLower.has(`${cleanBase}.webp`)) return true;
  }

  const normKey = baseName.replace(/[\s_.-]+/g, "_").trim();
  const normCleanKey = cleanBase.replace(/[\s_.-]+/g, "_").trim();
  for (const existing of Array.from(existingThumbFilesLower)) {
    const existingBase = existing
      .normalize("NFC")
      .replace(/\.[^/.]+$/, "")
      .replace(/[\s_.-]+/g, "_")
      .trim();
    const existingClean = existingBase.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
    if (
      existingBase === normKey ||
      existingBase === normCleanKey ||
      existingClean === normKey ||
      existingClean === normCleanKey
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Generate thumbnails (and optional 4s .preview.mp4 hover clips) for multiple videos concurrently.
 */
export async function generateMissingThumbnailsForVideos(
  tasks: { videoPath: string; outputThumbPath: string }[],
  concurrency = 2,
  force = false,
  alsoGeneratePreview = true
): Promise<number> {
  if (tasks.length === 0) return 0;

  let successCount = 0;
  for (let i = 0; i < tasks.length; i += concurrency) {
    const batch = tasks.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (task) => {
        const ok = await generateVideoThumbnail(task.videoPath, task.outputThumbPath, force);
        if (alsoGeneratePreview) {
          const previewPath = task.outputThumbPath.replace(/\.[^.]+$/, ".preview.mp4");
          await generateVideoHoverPreview(task.videoPath, previewPath, force);
        }
        if (ok) successCount++;
      })
    );
  }

  return successCount;
}

// Throttled background queue for on-the-fly single thumbnail + hover preview generation
const queuedTasks = new Set<string>();
const pendingQueue: {
  videoPath: string;
  outputThumbPath: string;
  force: boolean;
  alsoGeneratePreview: boolean;
}[] = [];
let activeWorkers = 0;
const MAX_CONCURRENT = 2;

async function processQueue() {
  if (activeWorkers >= MAX_CONCURRENT || pendingQueue.length === 0) return;
  const task = pendingQueue.shift();
  if (!task) return;

  activeWorkers++;
  try {
    await generateVideoThumbnail(task.videoPath, task.outputThumbPath, task.force);
    if (task.alsoGeneratePreview) {
      const previewPath = task.outputThumbPath.replace(/\.[^.]+$/, ".preview.mp4");
      await generateVideoHoverPreview(task.videoPath, previewPath, task.force);
    }
  } catch (err) {
    console.error(`[Auto-Thumb] Failed for ${task.videoPath}:`, err);
  } finally {
    queuedTasks.delete(task.videoPath);
    activeWorkers--;
    setImmediate(processQueue);
  }
}

/**
 * Safely queue a video for background thumbnail + hover preview generation (max 2 concurrent ffmpeg jobs).
 */
export function queueVideoThumbnail(
  videoPath: string,
  outputThumbPath: string,
  force = false,
  alsoGeneratePreview = true
): void {
  if (queuedTasks.has(videoPath)) return;
  queuedTasks.add(videoPath);
  pendingQueue.push({ videoPath, outputThumbPath, force, alsoGeneratePreview });
  processQueue();
}

/**
 * Generate missing video thumbnails and .preview.mp4 hover clips for a given event/album folder.
 * Saves thumbnails into <eventDirPath>/Video_Thumbs/<video_base>.jpg and <video_base>.preview.mp4.
 */
export async function generateMissingThumbnailsForEvent(
  eventDirPath: string,
  mediaEntries?: fs.Dirent[],
  force = false
): Promise<number> {
  try {
    let entries = mediaEntries;
    if (!entries) {
      if (!fs.existsSync(eventDirPath)) return 0;
      entries = await fs.promises.readdir(eventDirPath, { withFileTypes: true });
    }

    const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv", ".avi"]);
    const videoFiles = entries
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => e.name)
      .filter((filename) => {
        const ext = path.extname(filename).toLowerCase();
        return VIDEO_EXTENSIONS.has(ext);
      });

    if (videoFiles.length === 0) return 0;

    const targetThumbDir = path.join(eventDirPath, "Video_Thumbs");
    const existingThumbsSet = new Set<string>();

    const possibleThumbDirs = [
      targetThumbDir,
      path.join(eventDirPath, "video_thumbs"),
      path.join(eventDirPath, "videothumbs"),
    ];

    for (const dir of possibleThumbDirs) {
      if (fs.existsSync(dir)) {
        try {
          const files = await fs.promises.readdir(dir);
          for (const f of files) {
            existingThumbsSet.add(f.toLowerCase());
          }
        } catch {}
      }
    }

    const videosNeedingWork = force
      ? videoFiles
      : videoFiles.filter((videoFile) => {
          const rawExt = path.extname(videoFile);
          const baseLower = path.basename(videoFile, rawExt).normalize("NFC").toLowerCase();
          const hasPreview =
            existingThumbsSet.has(`${baseLower}.preview.mp4`) ||
            existingThumbsSet.has(`${baseLower}-preview.mp4`);
          return !hasExistingVideoThumbnail(videoFile, existingThumbsSet) || !hasPreview;
        });

    if (videosNeedingWork.length === 0) return 0;

    if (!fs.existsSync(targetThumbDir)) {
      await fs.promises.mkdir(targetThumbDir, { recursive: true });
    }

    const tasks = videosNeedingWork.map((videoFile) => {
      const rawExt = path.extname(videoFile);
      const baseName = path.basename(videoFile, rawExt);
      return {
        videoPath: path.join(eventDirPath, videoFile),
        outputThumbPath: path.join(targetThumbDir, `${baseName}.jpg`),
      };
    });

    return await generateMissingThumbnailsForVideos(tasks, 2, force, true);
  } catch (err: any) {
    console.error(`[VideoThumbnail] Error processing thumbnails for ${eventDirPath}:`, err.message);
    return 0;
  }
}

const PROTECTED_THUMB_NAMES = new Set([
  "cover",
  "folder",
  "poster",
  "default",
  "album",
  "artwork",
  "thumbnail",
]);

const THUMB_DERIVATIVE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
  ".mp4",
  ".webm",
]);

/**
 * Clean up orphaned thumbnails and preview clips inside Video_Thumbs when their source video has been removed
 */
export async function cleanupOrphanedVideoThumbnails(
  eventDirPath: string,
  mediaEntries?: fs.Dirent[]
): Promise<number> {
  try {
    let entries = mediaEntries;
    if (!entries) {
      if (!fs.existsSync(eventDirPath)) return 0;
      entries = await fs.promises.readdir(eventDirPath, { withFileTypes: true });
    }

    const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv", ".avi"]);
    const existingVideoBases = new Set<string>();
    const existingVideoNormKeys = new Set<string>();

    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith(".")) continue;
      const rawExt = path.extname(e.name);
      const ext = rawExt.toLowerCase();
      if (VIDEO_EXTENSIONS.has(ext)) {
        const base = path.basename(e.name, rawExt).normalize("NFC").toLowerCase();
        const cleanVideoBase = base.replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
        existingVideoBases.add(base);
        existingVideoBases.add(cleanVideoBase);
        existingVideoNormKeys.add(base.replace(/[\s_.-]+/g, "_").trim());
        existingVideoNormKeys.add(cleanVideoBase.replace(/[\s_.-]+/g, "_").trim());
      }
    }

    const thumbCandidateNames = new Set(["video_thumbs", "videothumbs"]);
    const targetDirs: string[] = entries
      .filter((e) => e.isDirectory() && thumbCandidateNames.has(e.name.toLowerCase()))
      .map((e) => path.join(eventDirPath, e.name));

    if (targetDirs.length === 0 && fs.existsSync(path.join(eventDirPath, "Video_Thumbs"))) {
      targetDirs.push(path.join(eventDirPath, "Video_Thumbs"));
    }

    let deletedCount = 0;

    for (const targetThumbDir of targetDirs) {
      if (!fs.existsSync(targetThumbDir)) continue;
      const thumbFiles = await fs.promises.readdir(targetThumbDir);

      for (const file of thumbFiles) {
        if (file.startsWith(".")) continue;
        // Never unlink active atomic temporary files
        if (file.includes(".tmp.")) continue;
        const rawExt = path.extname(file);
        const ext = rawExt.toLowerCase();
        if (!THUMB_DERIVATIVE_EXTENSIONS.has(ext)) continue;

        const base = path.basename(file, rawExt).normalize("NFC").toLowerCase();
        const cleanBase = base
          .replace(/(\.preview|[-_](preview|thumb|poster))$/i, "")
          .replace(/[-_](encoded|compressed|web|h264|h265|x265|av1)$/i, "");
        const normKey = cleanBase.replace(/[\s_.-]+/g, "_").trim();

        if (PROTECTED_THUMB_NAMES.has(cleanBase) || PROTECTED_THUMB_NAMES.has(base)) continue;
        if (
          existingVideoBases.has(base) ||
          existingVideoBases.has(cleanBase) ||
          existingVideoNormKeys.has(normKey)
        ) {
          continue;
        }

        try {
          await fs.promises.unlink(path.join(targetThumbDir, file));
          deletedCount++;
        } catch {}
      }
    }

    return deletedCount;
  } catch {
    return 0;
  }
}

