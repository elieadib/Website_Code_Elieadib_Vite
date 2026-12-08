import { Hono } from "hono";
import fs from "fs";
import path from "path";
import sharp from "sharp";
import {
  getAssetsDirectory,
  getPhotoThumbsDirectories,
  getVideoThumbsDirectories,
} from "@/lib/assets-scanner";
import { normalizeThumbKey } from "@/lib/thumbnail-service";
import {
  safeDecodeSlug,
  resolveSafeChildPath,
  streamMediaFileResponse,
} from "@/lib/file-stream-helper";

const staticMediaRoutes = new Hono();

const ALLOWED_DISPLAY_WIDTHS = new Set([800, 1200, 1600, 1920]);
const RESIZABLE_IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif"]);

function extractWildcardSegments(reqPath: string, prefix: string): string[] {
  const withoutPrefix = reqPath.startsWith(prefix) ? reqPath.slice(prefix.length) : reqPath;
  return withoutPrefix.split("/").filter(Boolean);
}

// ============================================================
// 1. /assets/* — Full media streaming + ?w=800|1200|1600|1920 display resize
// ============================================================
async function handleAssetsRequest(req: Request, rawPath: string): Promise<Response> {
  try {
    const slug = extractWildcardSegments(rawPath, "/assets/");
    const decodedSlug = safeDecodeSlug(slug);
    if (!decodedSlug || decodedSlug.length === 0) {
      return new Response("Not Found", { status: 404 });
    }

    const assetsDir = getAssetsDirectory();
    const filePath = resolveSafeChildPath(assetsDir, decodedSlug);
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response("Asset Not Found", { status: 404 });
    }

    const url = new URL(req.url);
    const isDownload = url.searchParams.get("download") === "1";
    const widthParam = url.searchParams.get("w");
    const requestedWidth = widthParam ? parseInt(widthParam, 10) : 0;
    const ext = path.extname(filePath).toLowerCase();

    if (
      req.method === "GET" &&
      !isDownload &&
      requestedWidth > 0 &&
      ALLOWED_DISPLAY_WIDTHS.has(requestedWidth) &&
      RESIZABLE_IMAGE_EXTS.has(ext)
    ) {
      try {
        const stat = await fs.promises.stat(filePath);
        const etag = `"w${requestedWidth}-${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
        const ifNoneMatch = req.headers.get("if-none-match")?.trim();
        if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === `W/${etag}`)) {
          return new Response(null, {
            status: 304,
            headers: {
              ETag: etag,
              "Cache-Control": "private, max-age=2592000, stale-while-revalidate=604800",
            },
          });
        }

        const resized = await sharp(filePath, { failOn: "none" })
          .rotate()
          .resize({
            width: requestedWidth,
            height: requestedWidth,
            fit: "inside",
            withoutEnlargement: true,
          })
          .jpeg({ quality: 84, mozjpeg: true })
          .toBuffer();

        return new Response(new Uint8Array(resized), {
          status: 200,
          headers: {
            "Content-Type": "image/jpeg",
            "Content-Length": String(resized.length),
            "Cache-Control": "private, max-age=2592000, stale-while-revalidate=604800",
            ETag: etag,
            "X-Content-Type-Options": "nosniff",
          },
        });
      } catch (resizeErr) {
        console.warn("[assets] Display resize failed, falling back to original:", resizeErr);
      }
    }

    const response = await streamMediaFileResponse(req, filePath, {
      downloadFilename: isDownload ? path.basename(filePath) : undefined,
    });
    if (!response) {
      return new Response("Asset Not Found", { status: 404 });
    }
    return response;
  } catch (err) {
    console.error("[assets] Error serving media:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}

staticMediaRoutes.on(["GET", "HEAD"], "/assets/*", (c) =>
  handleAssetsRequest(c.req.raw, new URL(c.req.url).pathname)
);

// ============================================================
// 2. /Photo_Thumbs/* — Pre-generated photo thumbnails
// ============================================================
function findPhotoThumbFast(relSegments: string[]): string | null {
  const dirs = getPhotoThumbsDirectories();
  const requestedFilename = relSegments[relSegments.length - 1];
  const requestedBase = normalizeThumbKey(requestedFilename);
  const requestedExt = path.extname(requestedFilename).toLowerCase();
  const candExts = [requestedExt, ".jpg", ".jpeg", ".png", ".webp", ".avif"].filter(Boolean);

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;

    const directPath = resolveSafeChildPath(dir, relSegments);
    try {
      if (directPath && fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
        return directPath;
      }
    } catch {}

    const directFile = resolveSafeChildPath(dir, [requestedFilename]);
    try {
      if (directFile && fs.existsSync(directFile) && fs.statSync(directFile).isFile()) {
        return directFile;
      }
    } catch {}

    for (const ext of candExts) {
      const altRelPath = resolveSafeChildPath(dir, [
        ...relSegments.slice(0, -1),
        `${requestedBase}${ext}`,
      ]);
      try {
        if (altRelPath && fs.existsSync(altRelPath) && fs.statSync(altRelPath).isFile()) {
          return altRelPath;
        }
      } catch {}

      const altRoot = resolveSafeChildPath(dir, [`${requestedBase}${ext}`]);
      try {
        if (altRoot && fs.existsSync(altRoot) && fs.statSync(altRoot).isFile()) {
          return altRoot;
        }
      } catch {}
    }
  }

  return null;
}

async function handlePhotoThumb(req: Request, rawPath: string): Promise<Response> {
  try {
    const slug = extractWildcardSegments(rawPath, "/Photo_Thumbs/");
    const decodedSlug = safeDecodeSlug(slug);
    if (!decodedSlug || decodedSlug.length === 0) {
      return new Response("Not Found", { status: 404 });
    }

    const foundPath = findPhotoThumbFast(decodedSlug);
    if (!foundPath) {
      return new Response("Thumbnail Not Found", { status: 404 });
    }

    const response = await streamMediaFileResponse(req, foundPath, {
      cacheControl: "private, max-age=2592000, stale-while-revalidate=604800",
    });
    if (!response) {
      return new Response("Thumbnail Not Found", { status: 404 });
    }
    return response;
  } catch (err) {
    console.error("[Photo_Thumbs] Error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}

staticMediaRoutes.on(["GET", "HEAD"], "/Photo_Thumbs/*", (c) =>
  handlePhotoThumb(c.req.raw, new URL(c.req.url).pathname)
);

// ============================================================
// 3. /Video_Thumbs/* — Video thumbnails & hover previews
// ============================================================
function findVideoThumbFast(relSegments: string[]): string | null {
  const dirs = getVideoThumbsDirectories();
  const requestedFilename = relSegments[relSegments.length - 1];
  const requestedBase = normalizeThumbKey(requestedFilename);
  const requestedExt = path.extname(requestedFilename).toLowerCase();
  const candExts = [requestedExt, ".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4", ".webm"].filter(
    Boolean
  );

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;

    const directPath = resolveSafeChildPath(dir, relSegments);
    try {
      if (directPath && fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
        return directPath;
      }
    } catch {}

    const directFile = resolveSafeChildPath(dir, [requestedFilename]);
    try {
      if (directFile && fs.existsSync(directFile) && fs.statSync(directFile).isFile()) {
        return directFile;
      }
    } catch {}

    for (const ext of candExts) {
      const altRelPath = resolveSafeChildPath(dir, [
        ...relSegments.slice(0, -1),
        `${requestedBase}${ext}`,
      ]);
      try {
        if (altRelPath && fs.existsSync(altRelPath) && fs.statSync(altRelPath).isFile()) {
          return altRelPath;
        }
      } catch {}

      const altRoot = resolveSafeChildPath(dir, [`${requestedBase}${ext}`]);
      try {
        if (altRoot && fs.existsSync(altRoot) && fs.statSync(altRoot).isFile()) {
          return altRoot;
        }
      } catch {}
    }
  }

  return null;
}

async function handleVideoThumb(req: Request, rawPath: string): Promise<Response> {
  try {
    const slug = extractWildcardSegments(rawPath, "/Video_Thumbs/");
    const decodedSlug = safeDecodeSlug(slug);
    if (!decodedSlug || decodedSlug.length === 0) {
      return new Response("Not Found", { status: 404 });
    }

    const foundPath = findVideoThumbFast(decodedSlug);
    if (!foundPath) {
      return new Response("Video Thumbnail Not Found", { status: 404 });
    }

    const response = await streamMediaFileResponse(req, foundPath, {
      cacheControl: "private, max-age=2592000, stale-while-revalidate=604800",
    });
    if (!response) {
      return new Response("Video Thumbnail Not Found", { status: 404 });
    }
    return response;
  } catch (err) {
    console.error("[Video_Thumbs] Error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}

staticMediaRoutes.on(["GET", "HEAD"], "/Video_Thumbs/*", (c) =>
  handleVideoThumb(c.req.raw, new URL(c.req.url).pathname)
);

// ============================================================
// 4. /audio/* — Background music streaming
// ============================================================
function getAudioDir(): string {
  if (process.env.AUDIO_PATH && fs.existsSync(process.env.AUDIO_PATH)) {
    return process.env.AUDIO_PATH;
  }
  if (fs.existsSync("/app/public/audio")) {
    return "/app/public/audio";
  }
  return path.join(process.cwd(), "public", "audio");
}

async function handleAudioRequest(req: Request, rawPath: string): Promise<Response> {
  try {
    const slug = extractWildcardSegments(rawPath, "/audio/");
    const decodedSlug = safeDecodeSlug(slug);
    if (!decodedSlug || decodedSlug.length === 0) {
      return new Response("Not Found", { status: 404 });
    }

    const audioDir = getAudioDir();
    const filePath = resolveSafeChildPath(audioDir, decodedSlug);
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response("Audio Not Found", { status: 404 });
    }

    const response = await streamMediaFileResponse(req, filePath);
    if (!response) {
      return new Response("Audio Not Found", { status: 404 });
    }
    return response;
  } catch (err) {
    console.error("[audio] Error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}

staticMediaRoutes.on(["GET", "HEAD"], "/audio/*", (c) =>
  handleAudioRequest(c.req.raw, new URL(c.req.url).pathname)
);

// ============================================================
// 5. /Elie_Logo_Avatar/* — Brand logo & avatar
// ============================================================
function getLogoDir(): string {
  if (process.env.LOGO_PATH && fs.existsSync(process.env.LOGO_PATH)) {
    return process.env.LOGO_PATH;
  }
  if (fs.existsSync("/app/public/Elie_Logo_Avatar")) {
    return "/app/public/Elie_Logo_Avatar";
  }
  return path.join(process.cwd(), "public", "Elie_Logo_Avatar");
}

async function handleLogoRequest(req: Request, rawPath: string): Promise<Response> {
  try {
    const slug = extractWildcardSegments(rawPath, "/Elie_Logo_Avatar/");
    const decodedSlug = safeDecodeSlug(slug);
    if (!decodedSlug || decodedSlug.length === 0) {
      return new Response("Not Found", { status: 404 });
    }

    const logoDir = getLogoDir();
    const filePath = resolveSafeChildPath(logoDir, decodedSlug);
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response("Logo Not Found", { status: 404 });
    }

    const response = await streamMediaFileResponse(req, filePath);
    if (!response) {
      return new Response("Logo Not Found", { status: 404 });
    }
    return response;
  } catch (err) {
    console.error("[Elie_Logo_Avatar] Error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}

staticMediaRoutes.on(["GET", "HEAD"], "/Elie_Logo_Avatar/*", (c) =>
  handleLogoRequest(c.req.raw, new URL(c.req.url).pathname)
);

export default staticMediaRoutes;
