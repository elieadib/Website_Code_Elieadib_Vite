const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

let sharp = null;
try {
  sharp = require("sharp");
} catch (err) {
  console.error("Warning: sharp is not available:", err.message);
}

const PHOTO_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
  ".heic",
  ".svg",
]);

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

const THUMB_FOLDER_NAMES = new Set([
  "thumbs",
  "photo_thumbs",
  "photothumbs",
  "video_thumbs",
  "videothumbs",
  "thumbnails",
  ".thumbs",
]);

function normalizeThumbKey(name) {
  return name
    .normalize("NFC")
    .replace(/\.(preview|hover|loop)\.(mp4|webm)$/i, "")
    .replace(/-(display|hero|preview)\.[^/.]+$/i, "")
    .replace(/\.[^/.]+$/, "")
    .replace(/[\s_.-]+/g, "_")
    .toLowerCase()
    .trim();
}

const EXEC_ENV = {
  ...process.env,
  PATH: `${process.env.PATH || ""}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
};

function getFfmpegPath() {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  if (fs.existsSync("/opt/homebrew/bin/ffmpeg")) return "/opt/homebrew/bin/ffmpeg";
  if (fs.existsSync("/usr/local/bin/ffmpeg")) return "/usr/local/bin/ffmpeg";
  if (fs.existsSync("/usr/bin/ffmpeg")) return "/usr/bin/ffmpeg";
  return "ffmpeg";
}

async function generateSinglePhotoThumbnail(photoPath, outputThumbPath) {
  const dir = path.dirname(outputThumbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const ext = path.extname(photoPath).toLowerCase();
  if (ext === ".svg") {
    try {
      fs.copyFileSync(photoPath, outputThumbPath);
      return true;
    } catch {
      return false;
    }
  }

  if (sharp) {
    const tmpPath = `${outputThumbPath}.tmp_${process.pid}_${Date.now()}.jpg`;
    try {
      await sharp(photoPath, { failOn: "none" })
        .rotate()
        .resize({ width: 720, height: 720, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82, mozjpeg: true })
        .toFile(tmpPath);
      if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 0) {
        fs.renameSync(tmpPath, outputThumbPath);
        return true;
      }
    } catch (err) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
      console.error(`Error generating photo thumbnail for ${path.basename(photoPath)}:`, err.message);
      return false;
    }
  }
  return false;
}

async function generateSingleVideoThumbnail(videoPath, outputThumbPath) {
  const dir = path.dirname(outputThumbPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const ffmpeg = getFfmpegPath();
  const tmpPath = `${outputThumbPath}.tmp_${process.pid}_${Date.now()}.jpg`;
  const seekPoints = ["00:00:08", "00:00:04", "00:00:01", "00:00:00"];
  for (const seekTime of seekPoints) {
    try {
      await execFileAsync(
        ffmpeg,
        [
          "-y",
          "-ss",
          seekTime,
          "-i",
          videoPath,
          "-frames:v",
          "1",
          "-update",
          "1",
          "-q:v",
          "3",
          "-vf",
          "scale='min(720,iw)':-2",
          tmpPath,
        ],
        { env: EXEC_ENV }
      );
      if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 0) {
        fs.renameSync(tmpPath, outputThumbPath);
        return true;
      }
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
    }
  }
  console.error(`Error generating video thumbnail for ${path.basename(videoPath)}`);
  return false;
}

async function generateSingleVideoPreview(videoPath, outputPreviewPath) {
  const dir = path.dirname(outputPreviewPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const ffmpeg = getFfmpegPath();
  const tmpPath = path.join(
    "/tmp",
    `prev_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`
  );
  const seekPoints = ["00:00:08", "00:00:03", "00:00:00"];

  for (const seekTime of seekPoints) {
    try {
      await execFileAsync(
        ffmpeg,
        [
          "-y",
          "-ss",
          seekTime,
          "-t",
          "4",
          "-i",
          videoPath,
          "-an",
          "-vf",
          "fps=15,scale='min(480,iw)':-2:flags=lanczos",
          "-c:v",
          "libx264",
          "-profile:v",
          "main",
          "-pix_fmt",
          "yuv420p",
          "-crf",
          "28",
          "-maxrate",
          "450k",
          "-bufsize",
          "900k",
          "-preset",
          "veryfast",
          "-movflags",
          "+faststart",
          tmpPath,
        ],
        { env: EXEC_ENV }
      );
      if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 1024) {
        fs.copyFileSync(tmpPath, outputPreviewPath);
        try {
          fs.unlinkSync(tmpPath);
        } catch {}
        return true;
      }
    } catch {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
    }
  }
  console.error(`Error generating video hover preview for ${path.basename(videoPath)}`);
  return false;
}

async function runPool(tasks, workerFn, concurrency, label) {
  let completed = 0;
  let successCount = 0;
  const total = tasks.length;
  const executing = [];

  for (const task of tasks) {
    const p = workerFn(task).then((ok) => {
      completed++;
      if (ok) successCount++;
      if (completed % 15 === 0 || completed === total) {
        const pct = Math.round((completed / total) * 100);
        console.log(`${label}: ${completed}/${total} (${pct}%)`);
      }
      const idx = executing.indexOf(p);
      if (idx !== -1) executing.splice(idx, 1);
    });

    executing.push(p);
    if (executing.length >= concurrency) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
  return successCount;
}

async function main() {
  const startTime = Date.now();
  const rawArgs = process.argv.slice(2);
  const force = rawArgs.includes("--force") || rawArgs.includes("-f");
  const skipPreviews = rawArgs.includes("--no-previews");
  const positionalArgs = rawArgs.filter((a) => !a.startsWith("-"));
  const targetRoot =
    positionalArgs[0] ||
    (process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)
      ? process.env.ASSETS_PATH
      : path.join(process.cwd(), "public", "assets"));

  console.log("=========================================");
  console.log("  🚀 Complete Media Derivative Generator");
  console.log("=========================================");
  console.log(`Target directory: ${targetRoot}`);
  if (force) console.log("Mode: FORCE (regenerating existing derivatives)");
  console.log();

  if (!fs.existsSync(targetRoot)) {
    console.error(`Error: Directory not found: ${targetRoot}`);
    process.exit(1);
  }

  const photoTasks = [];
  const videoThumbTasks = [];
  const videoPreviewTasks = [];
  let totalPhotos = 0;
  let totalVideos = 0;

  function scanDir(currentDir) {
    let entries;
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        const lower = entry.name.toLowerCase();
        if (THUMB_FOLDER_NAMES.has(lower)) continue;

        let albumFiles;
        try {
          albumFiles = fs.readdirSync(full, { withFileTypes: true });
        } catch {
          continue;
        }

        let photoThumbSubdir = "Thumbs";
        let videoThumbSubdir = "Video_Thumbs";

        for (const f of albumFiles) {
          if (f.isDirectory()) {
            const fLower = f.name.toLowerCase();
            if (fLower === "photo_thumbs" || fLower === "photothumbs") {
              photoThumbSubdir = f.name;
            } else if (fLower === "thumbs") {
              photoThumbSubdir = f.name;
            } else if (fLower === "video_thumbs" || fLower === "videothumbs") {
              videoThumbSubdir = f.name;
            }
          }
        }

        const photoThumbDir = path.join(full, photoThumbSubdir);
        const videoThumbDir = path.join(full, videoThumbSubdir);

        // Clean up orphaned photo thumbnails (preserving -display and -hero derivatives for valid photos)
        if (fs.existsSync(photoThumbDir)) {
          const validPhotoKeys = new Set(
            albumFiles
              .filter((f) => f.isFile() && PHOTO_EXTENSIONS.has(path.extname(f.name).toLowerCase()))
              .flatMap((f) => [
                normalizeThumbKey(f.name),
                f.name.replace(/\.[^/.]+$/, "").toLowerCase(),
                f.name.toLowerCase(),
              ])
          );

          try {
            const currentThumbs = fs.readdirSync(photoThumbDir);
            for (const tFile of currentThumbs) {
              if (tFile.startsWith(".") || tFile.includes(".tmp")) continue;
              const tNorm = normalizeThumbKey(tFile);
              const tBase = tFile
                .replace(/-(display|hero)\.[^/.]+$/i, "")
                .replace(/\.[^/.]+$/, "")
                .toLowerCase();
              if (!validPhotoKeys.has(tNorm) && !validPhotoKeys.has(tBase)) {
                fs.unlinkSync(path.join(photoThumbDir, tFile));
                console.log(`🗑️  Cleaned orphaned photo derivative: ${entry.name}/${photoThumbSubdir}/${tFile}`);
              }
            }
          } catch {}
        }

        // Clean up orphaned video thumbnails & previews
        if (fs.existsSync(videoThumbDir)) {
          const validVideoKeys = new Set(
            albumFiles
              .filter((f) => f.isFile() && VIDEO_EXTENSIONS.has(path.extname(f.name).toLowerCase()))
              .flatMap((f) => [
                normalizeThumbKey(f.name),
                f.name.replace(/\.[^/.]+$/, "").toLowerCase(),
                f.name.toLowerCase(),
              ])
          );

          try {
            const currentThumbs = fs.readdirSync(videoThumbDir);
            for (const tFile of currentThumbs) {
              if (tFile.startsWith(".") || tFile.includes(".tmp")) continue;
              const tNorm = normalizeThumbKey(tFile);
              const tBase = tFile
                .replace(/\.(preview|hover|loop)\.(mp4|webm)$/i, "")
                .replace(/-(preview|hover|loop)\.(mp4|webm)$/i, "")
                .replace(/\.[^/.]+$/, "")
                .toLowerCase();
              if (!validVideoKeys.has(tNorm) && !validVideoKeys.has(tBase)) {
                fs.unlinkSync(path.join(videoThumbDir, tFile));
                console.log(`🗑️  Cleaned orphaned video derivative: ${entry.name}/${videoThumbSubdir}/${tFile}`);
              }
            }
          } catch {}
        }

        for (const file of albumFiles) {
          if (!file.isFile() || file.name.startsWith(".")) continue;
          const ext = path.extname(file.name).toLowerCase();

          if (PHOTO_EXTENSIONS.has(ext)) {
            totalPhotos++;
            const base = path.basename(file.name, path.extname(file.name));
            const targetFilename = ext === ".svg" ? `${base}.svg` : `${base}.jpg`;
            const outThumb = path.join(photoThumbDir, targetFilename);

            if (force || !fs.existsSync(outThumb) || fs.statSync(outThumb).size === 0) {
              photoTasks.push({
                photoPath: path.join(full, file.name),
                outputThumbPath: outThumb,
              });
            }
          } else if (VIDEO_EXTENSIONS.has(ext)) {
            totalVideos++;
            const base = path.basename(file.name, path.extname(file.name));
            const outThumb = path.join(videoThumbDir, `${base}.jpg`);
            const outPreview = path.join(videoThumbDir, `${base}.preview.mp4`);

            if (force || !fs.existsSync(outThumb) || fs.statSync(outThumb).size === 0) {
              videoThumbTasks.push({
                videoPath: path.join(full, file.name),
                outputThumbPath: outThumb,
              });
            }

            if (
              !skipPreviews &&
              (force || !fs.existsSync(outPreview) || fs.statSync(outPreview).size <= 1024)
            ) {
              videoPreviewTasks.push({
                videoPath: path.join(full, file.name),
                outputPreviewPath: outPreview,
              });
            }
          }
        }

        scanDir(full);
      }
    }
  }

  scanDir(targetRoot);

  console.log(`📊 Scanned Total: ${totalPhotos} photos, ${totalVideos} videos`);
  console.log(`📸 Missing photo thumbnails: ${photoTasks.length}`);
  console.log(`🖼️  Missing video 8s posters: ${videoThumbTasks.length}`);
  console.log(`🎞️  Missing video 4s hover MP4 previews: ${videoPreviewTasks.length}\n`);

  if (photoTasks.length > 0) {
    const ok = await runPool(
      photoTasks,
      (t) => generateSinglePhotoThumbnail(t.photoPath, t.outputThumbPath),
      6,
      "📸 Photo thumbs"
    );
    console.log(`✅ Generated ${ok}/${photoTasks.length} photo thumbnails.\n`);
  }

  if (videoThumbTasks.length > 0) {
    const ok = await runPool(
      videoThumbTasks,
      (t) => generateSingleVideoThumbnail(t.videoPath, t.outputThumbPath),
      4,
      "🖼️  Video 8s posters"
    );
    console.log(`✅ Generated ${ok}/${videoThumbTasks.length} video posters.\n`);
  }

  if (videoPreviewTasks.length > 0) {
    const ok = await runPool(
      videoPreviewTasks,
      (t) => generateSingleVideoPreview(t.videoPath, t.outputPreviewPath),
      3,
      "🎞️  Video 4s hover MP4s"
    );
    console.log(`✅ Generated ${ok}/${videoPreviewTasks.length} video 4s hover MP4 previews.\n`);
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log("=========================================");
  console.log(`🎉 All derivatives processed in ${elapsed}s!`);
  console.log("=========================================");
}

main().catch((err) => {
  console.error("Fatal error in thumbnail generator:", err);
  process.exit(1);
});
