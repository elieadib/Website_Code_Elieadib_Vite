const fs = require("fs");
const path = require("path");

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

const PROTECTED_THUMB_NAMES = new Set([
  "cover",
  "folder",
  "poster",
  "thumb",
  "thumbnail",
  "album",
]);

function normalizeThumbKey(name) {
  return name
    .normalize("NFC")
    .replace(/\.[^/.]+$/, "")
    .replace(/[\s_.-]+/g, "_")
    .toLowerCase()
    .trim();
}

function normalizeThumbKeyWithoutDate(name) {
  const norm = normalizeThumbKey(name);
  return norm.replace(/^\d{4}_\d{2}(_\d{2})?_?/, "").trim() || norm;
}

function cleanupAlbumOrphanedThumbnails(eventPath) {
  let deletedCount = 0;
  let entries;
  try {
    entries = fs.readdirSync(eventPath, { withFileTypes: true });
  } catch {
    return 0;
  }

  const validPhotoKeys = new Set();
  const validVideoKeys = new Set();

  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const ext = path.extname(entry.name).toLowerCase();
    const normKey = normalizeThumbKey(entry.name);
    const baseKey = entry.name.replace(/\.[^/.]+$/, "").toLowerCase();
    const fileLower = entry.name.toLowerCase();

    if (PHOTO_EXTENSIONS.has(ext)) {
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
    (e) => e.isDirectory() && THUMB_FOLDER_NAMES.has(e.name.toLowerCase())
  );

  const albumFolderNorm = normalizeThumbKey(path.basename(eventPath));

  for (const thumbEntry of thumbEntries) {
    const thumbDirPath = path.join(eventPath, thumbEntry.name);
    const isVideoFolder =
      thumbEntry.name.toLowerCase().includes("video") ||
      thumbEntry.name.toLowerCase().includes("videothumb");

    let thumbFiles;
    try {
      thumbFiles = fs.readdirSync(thumbDirPath);
    } catch {
      continue;
    }

    for (const filename of thumbFiles) {
      if (filename.startsWith(".")) continue;
      const ext = path.extname(filename).toLowerCase();
      const normKey = normalizeThumbKey(filename);
      const baseKey = filename.replace(/\.[^/.]+$/, "").toLowerCase();
      const fileLower = filename.toLowerCase();
      const stripSuffix = baseKey.replace(/[-_](thumb|poster)$/i, "");
      const normStrip = normalizeThumbKey(stripSuffix);
      const withoutDate = normalizeThumbKeyWithoutDate(filename);

      // Protect cover thumbnails and hover GIFs
      const isProtectedCover =
        PROTECTED_THUMB_NAMES.has(baseKey) ||
        PROTECTED_THUMB_NAMES.has(stripSuffix) ||
        baseKey === albumFolderNorm ||
        normKey === albumFolderNorm ||
        ext === ".gif";

      let isValid = isProtectedCover;
      if (!isValid) {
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
      }

      if (!isValid) {
        const filePath = path.join(thumbDirPath, filename);
        try {
          fs.unlinkSync(filePath);
          deletedCount++;
          console.log(
            `🗑️  Deleted orphaned thumbnail: ${path.basename(eventPath)}/${thumbEntry.name}/${filename}`
          );
        } catch (err) {
          console.error(`Failed to delete ${filePath}:`, err.message);
        }
      }
    }
  }

  return deletedCount;
}

function cleanupRootCoverThumbnails(assetsDir) {
  let deletedCount = 0;
  const activeAlbumKeys = new Set();

  try {
    const categories = fs.readdirSync(assetsDir, { withFileTypes: true });
    for (const cat of categories) {
      if (!cat.isDirectory() || cat.name.startsWith(".")) continue;
      const catPath = path.join(assetsDir, cat.name);
      const albums = fs.readdirSync(catPath, { withFileTypes: true });
      for (const alb of albums) {
        if (!alb.isDirectory() || alb.name.startsWith(".") || THUMB_FOLDER_NAMES.has(alb.name.toLowerCase())) continue;
        activeAlbumKeys.add(normalizeThumbKey(alb.name));
        activeAlbumKeys.add(alb.name.toLowerCase());
        const withoutDate = normalizeThumbKeyWithoutDate(alb.name);
        if (withoutDate) activeAlbumKeys.add(withoutDate);
      }
    }
  } catch {}

  const rootCandidateDirs = [
    path.join(assetsDir, "Photo_Thumbs"),
    path.join(assetsDir, "Video_Thumbs"),
    path.join(assetsDir, "..", "Photo_Thumbs"),
    path.join(assetsDir, "..", "Video_Thumbs"),
  ];

  for (const rootDir of rootCandidateDirs) {
    if (!fs.existsSync(rootDir)) continue;
    try {
      const files = fs.readdirSync(rootDir);
      for (const file of files) {
        if (file.startsWith(".")) continue;
        const normKey = normalizeThumbKey(file);
        const baseKey = file.replace(/\.[^/.]+$/, "").toLowerCase();
        const withoutDate = normalizeThumbKeyWithoutDate(file);

        const isValid =
          PROTECTED_THUMB_NAMES.has(baseKey) ||
          activeAlbumKeys.has(normKey) ||
          activeAlbumKeys.has(baseKey) ||
          (withoutDate ? activeAlbumKeys.has(withoutDate) : false);

        if (!isValid) {
          const filePath = path.join(rootDir, file);
          try {
            fs.unlinkSync(filePath);
            deletedCount++;
            console.log(`🗑️  Deleted orphaned root cover: ${path.basename(rootDir)}/${file}`);
          } catch (err) {
            console.error(`Failed to delete ${filePath}:`, err.message);
          }
        }
      }
    } catch {}
  }

  return deletedCount;
}

async function main() {
  const startTime = Date.now();
  const targetRoot =
    process.argv[2] ||
    (process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)
      ? process.env.ASSETS_PATH
      : path.join(process.cwd(), "public", "assets"));

  console.log("=========================================");
  console.log("  🧹 Orphaned Thumbnail Cleaner");
  console.log("=========================================");
  console.log(`Target directory: ${targetRoot}\n`);

  if (!fs.existsSync(targetRoot)) {
    console.error(`Error: Directory not found: ${targetRoot}`);
    process.exit(1);
  }

  let totalAlbumsChecked = 0;
  let totalDeleted = 0;

  function scanAndClean(currentDir) {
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

        totalAlbumsChecked++;
        totalDeleted += cleanupAlbumOrphanedThumbnails(full);
        scanAndClean(full);
      }
    }
  }

  scanAndClean(targetRoot);
  totalDeleted += cleanupRootCoverThumbnails(targetRoot);

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  console.log("\n=========================================");
  if (totalDeleted > 0) {
    console.log(`🎉 Cleanup complete: Removed ${totalDeleted} orphaned thumbnails across ${totalAlbumsChecked} folders in ${elapsed}s!`);
  } else {
    console.log(`✨ All thumbnails are clean! No orphaned files found across ${totalAlbumsChecked} folders (${elapsed}s).`);
  }
  console.log("=========================================");
}

main().catch((err) => {
  console.error("Fatal error in thumbnail cleanup:", err);
  process.exit(1);
});
