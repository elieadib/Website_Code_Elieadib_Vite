import { Hono } from "hono";
import fs from "fs";
import path from "path";
import { scanPortfolioAssets, invalidatePortfolioCache } from "@/lib/assets-scanner";
import { invalidateSearchIndexCache } from "@/lib/search-cache";
import type { AudioTrack } from "@/lib/types";

const assetsRoutes = new Hono();

let isSearchIndexForkRunning = false;

// ============================================================
// GET /api/assets
// ============================================================
assetsRoutes.get("/assets", async (c) => {
  try {
    const categoryFilter = c.req.query("category");
    const searchQuery = c.req.query("q")?.toLowerCase();
    const forceRefresh = c.req.query("refresh") === "true";
    const forceThumbs =
      c.req.query("forceThumbs") === "true" || c.req.query("force") === "true";

    if (forceRefresh && !isSearchIndexForkRunning) {
      try {
        const scriptPath = path.join(process.cwd(), "scripts", "generate-search-index.js");
        if (fs.existsSync(scriptPath)) {
          isSearchIndexForkRunning = true;
          const { fork } = await import("child_process");
          const child = fork(scriptPath, [], { stdio: "ignore" });
          child.on("exit", () => {
            isSearchIndexForkRunning = false;
          });
          child.on("error", () => {
            isSearchIndexForkRunning = false;
          });
        }
      } catch (err) {
        isSearchIndexForkRunning = false;
        console.error("[api/assets] Failed to regenerate search index on refresh:", err);
      }
    }

    const data = await scanPortfolioAssets(forceRefresh, forceThumbs);
    const etag = `"${data.lastScanned}"`;
    const cacheHeaders: Record<string, string> =
      forceRefresh || forceThumbs
        ? { "Cache-Control": "no-store, must-revalidate", ETag: etag }
        : { "Cache-Control": "private, max-age=0, stale-while-revalidate=60", ETag: etag };

    if (!forceRefresh && !forceThumbs && !categoryFilter && !searchQuery) {
      const ifNoneMatch = c.req.header("if-none-match");
      if (ifNoneMatch && ifNoneMatch === etag) {
        return new Response(null, { status: 304, headers: cacheHeaders });
      }
    }

    const slimYears = Array.isArray((data as any).years)
      ? (data as any).years.map((y: any) => ({
          ...y,
          eventIds: y.eventIds || (y.events ? y.events.map((e: any) => e.id) : []),
          events: [],
          allMedia: Array.isArray(y.allMedia) ? y.allMedia.slice(0, 24) : [],
        }))
      : undefined;

    const basePayload = slimYears ? { ...data, years: slimYears } : data;

    if (categoryFilter) {
      const filteredCategories = data.categories.filter(
        (cat) => cat.slug === categoryFilter || cat.id === categoryFilter
      );
      return c.json({ ...basePayload, categories: filteredCategories }, 200, cacheHeaders);
    }

    if (searchQuery) {
      const filteredCategories = data.categories
        .map((cat) => {
          const matchingEvents = cat.events.filter(
            (event) =>
              event.title.toLowerCase().includes(searchQuery) ||
              event.formattedDate.toLowerCase().includes(searchQuery) ||
              event.items.some(
                (item) =>
                  item.title.toLowerCase().includes(searchQuery) ||
                  item.filename.toLowerCase().includes(searchQuery)
              )
          );
          return {
            ...cat,
            events: matchingEvents,
            totalItems: matchingEvents.reduce((sum, e) => sum + e.items.length, 0),
          };
        })
        .filter((cat) => cat.events.length > 0);

      return c.json({ ...basePayload, categories: filteredCategories }, 200, cacheHeaders);
    }

    return c.json(basePayload, 200, cacheHeaders);
  } catch (error) {
    console.error("[api/assets] Failed to scan portfolio assets:", error);
    return c.json({ error: "Failed to scan portfolio assets directory" }, 500);
  }
});

// ============================================================
// GET /api/music
// ============================================================
const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".aac",
  ".flac",
  ".wma",
  ".aiff",
  ".opus",
]);

function guessGenre(titleOrFilename: string, relativeDir = ""): string {
  const lower = (titleOrFilename + " " + relativeDir).toLowerCase();
  if (lower.includes("blues")) return "Blues";
  if (lower.includes("country")) return "Country";
  if (lower.includes("rock")) return "Classic Rock";
  if (lower.includes("ambient") || lower.includes("relax") || lower.includes("chill")) {
    return "Ambient";
  }
  if (lower.includes("jazz")) return "Jazzy";
  if (lower.includes("acoustic") || lower.includes("folk")) return "Acoustic";
  if (lower.includes("pop")) return "Pop";
  if (lower.includes("classical")) return "Classical";
  return "Atmospheric";
}

function formatTrackTitle(filename: string): string {
  const ext = path.extname(filename);
  let base = path.basename(filename, ext);
  base = base.replace(/^\d+[-_.\s]+/, "");
  base = base.replace(/[-_]+/g, " ");
  return base
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function getAudioDirectory(): string {
  if (process.env.AUDIO_PATH && fs.existsSync(process.env.AUDIO_PATH)) {
    return process.env.AUDIO_PATH;
  }
  if (fs.existsSync("/app/public/audio")) {
    return "/app/public/audio";
  }
  const cwdPath = path.join(process.cwd(), "public", "audio");
  if (fs.existsSync(cwdPath)) {
    return cwdPath;
  }
  return "/app/public/audio";
}

function scanAudioRecursively(
  dir: string,
  baseDir: string = dir
): { relativePath: string; filename: string }[] {
  let results: { relativePath: string; filename: string }[] = [];
  if (!fs.existsSync(dir)) return results;

  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        results = results.concat(scanAudioRecursively(fullPath, baseDir));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (SUPPORTED_AUDIO_EXTENSIONS.has(ext)) {
          const rel = path.relative(baseDir, fullPath).replace(/\\/g, "/");
          results.push({ relativePath: rel, filename: entry.name });
        }
      }
    }
  } catch (err) {
    console.error(`[api/music] Error reading directory ${dir}:`, err);
  }
  return results;
}

let cachedAudioData: { tracks: AudioTrack[]; totalTracks: number } | null = null;
let lastAudioScanTime = 0;
const AUDIO_CACHE_TTL_MS = 1000 * 60 * 60;

assetsRoutes.get("/music", (c) => {
  try {
    const forceRefresh = c.req.query("refresh") === "true";
    const now = Date.now();

    if (!forceRefresh && cachedAudioData && now - lastAudioScanTime < AUDIO_CACHE_TTL_MS) {
      return c.json(cachedAudioData, 200, {
        "Cache-Control": "private, max-age=600, stale-while-revalidate=1200",
      });
    }

    const audioDir = getAudioDirectory();
    const tracks: AudioTrack[] = [];

    if (fs.existsSync(audioDir)) {
      const discoveredFiles = scanAudioRecursively(audioDir, audioDir);
      for (const item of discoveredFiles) {
        const id = item.relativePath.replace(/[^a-zA-Z0-9_-]+/g, "-");
        const title = formatTrackTitle(item.filename);
        const genre = guessGenre(item.filename, item.relativePath);
        const urlPath = item.relativePath
          .split("/")
          .map((part) => encodeURIComponent(part))
          .join("/");

        tracks.push({
          id,
          title,
          genre,
          src: `/audio/${urlPath}`,
          filename: item.filename,
        });
      }
    }

    tracks.sort((a, b) => a.filename.localeCompare(b.filename));

    const responseData = {
      tracks,
      totalTracks: tracks.length,
    };

    cachedAudioData = responseData;
    lastAudioScanTime = Date.now();

    return c.json(responseData, 200, {
      "Cache-Control": forceRefresh
        ? "no-cache, no-store, must-revalidate"
        : "private, max-age=600, stale-while-revalidate=1200",
    });
  } catch (error) {
    console.error("[api/music] Error scanning audio files:", error);
    return c.json({ tracks: [], totalTracks: 0, error: "Failed to scan audio files" }, 500);
  }
});

// ============================================================
// GET / POST /api/media/rotate (non-destructive JSON metadata)
// ============================================================
function getRotationsFilePath(): string {
  return path.join(process.cwd(), "config", "media-rotations.json");
}

function readRotations(): Record<string, number> {
  const filePath = getRotationsFilePath();
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf-8"));
    }
  } catch (err) {
    console.error("[api/media/rotate] Error reading rotations file:", err);
  }
  return {};
}

async function writeRotations(rotations: Record<string, number>): Promise<void> {
  const filePath = getRotationsFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    await fs.promises.mkdir(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.tmp.${Date.now()}`;
  await fs.promises.writeFile(tmpPath, JSON.stringify(rotations, null, 2), "utf-8");
  await fs.promises.rename(tmpPath, filePath);
}

const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
let rotationWriteChain: Promise<void> = Promise.resolve();

function isSafeKey(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 512 && !FORBIDDEN_KEYS.has(v);
}

assetsRoutes.get("/media/rotate", (c) => {
  return c.json({ rotations: readRotations() });
});

assetsRoutes.post("/media/rotate", async (c) => {
  try {
    let body: any;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON body" }, 400);
    }
    const { key, rotation, filename, id } = body || {};

    const rotationValue =
      typeof rotation === "number" ? ((rotation % 360) + 360) % 360 : 0;
    if (![0, 90, 180, 270].includes(rotationValue)) {
      return c.json({ error: "Invalid rotation value" }, 400);
    }

    const primaryKey = id || key || filename;
    if (!isSafeKey(primaryKey)) {
      return c.json({ error: "Invalid media key or identifier" }, 400);
    }

    let updatedRotations: Record<string, number> = {};

    const task = rotationWriteChain.then(async () => {
      const rotations = readRotations();

      if (rotationValue === 0) {
        delete rotations[primaryKey];
        if (isSafeKey(id) && id in rotations) delete rotations[id];
        if (isSafeKey(key) && key in rotations) delete rotations[key];
        if (isSafeKey(filename) && filename in rotations) delete rotations[filename];
      } else {
        rotations[primaryKey] = rotationValue;
      }

      await writeRotations(rotations);
      updatedRotations = rotations;
    });

    rotationWriteChain = task.catch(() => {});
    await task;

    invalidatePortfolioCache();
    invalidateSearchIndexCache();

    return c.json({
      success: true,
      rotation: rotationValue,
      rotations: updatedRotations,
    });
  } catch (err) {
    console.error("[api/media/rotate] Failed to update rotation:", err);
    return c.json({ error: "Failed to update rotation" }, 500);
  }
});

export default assetsRoutes;
