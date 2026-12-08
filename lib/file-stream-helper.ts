import fs from "fs";
import path from "path";
import { Readable } from "stream";

export const MIME_TYPES: Record<string, string> = {
  // Photos
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".heic": "image/heic",
  // Videos
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mkv": "video/x-matroska",
  ".m4v": "video/x-m4v",
  ".ogv": "video/ogg",
  ".avi": "video/x-msvideo",
  // Audio
  ".mp3": "audio/mpeg",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".opus": "audio/opus",
  ".aiff": "audio/aiff",
  ".wma": "audio/x-ms-wma",
};

/**
 * Safely decodes URL slug segments, preventing URIError exceptions and path traversal
 * (including URL-encoded directory separators such as %2F or %5C).
 */
export function safeDecodeSlug(slug: string[] | undefined): string[] | null {
  if (!slug || !Array.isArray(slug) || slug.length === 0) return null;
  const decoded: string[] = [];
  for (const part of slug) {
    if (typeof part !== "string" || !part.trim()) return null;
    try {
      const clean = decodeURIComponent(part);
      // Reject directory traversal markers, null bytes, or encoded path separators
      if (
        clean.includes("\0") ||
        clean.includes("/") ||
        clean.includes("\\") ||
        clean === ".." ||
        clean === "."
      ) {
        return null;
      }
      decoded.push(clean);
    } catch {
      return null;
    }
  }
  return decoded;
}

/**
 * Resolves child path inside baseDir, guaranteeing path traversal is impossible.
 */
export function resolveSafeChildPath(baseDir: string, segments: string[]): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (resolvedTarget === resolvedBase || !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

/**
 * Serves media files with full RFC 9110 HTTP Range support, ETag 304,
 * stream abort cleanup, and private caching.
 */
export async function streamMediaFileResponse(
  req: Request,
  filePath: string,
  options?: {
    contentType?: string;
    cacheControl?: string;
    maxChunkSize?: number;
    downloadFilename?: string;
  }
): Promise<Response | null> {
  let stat: fs.Stats;
  try {
    stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) {
      return null;
    }
  } catch {
    return null;
  }

  const fileSize = stat.size;
  const ext = path.extname(filePath).toLowerCase();
  const contentType = options?.contentType || MIME_TYPES[ext] || "application/octet-stream";
  const cacheControl = options?.cacheControl || "private, max-age=86400, stale-while-revalidate=604800";
  const rawTag = `"${fileSize.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const etag = rawTag;
  const weakEtag = `W/${rawTag}`;
  const lastModified = stat.mtime.toUTCString();

  const baseHeaders: Record<string, string> = {
    "Content-Type": contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": cacheControl,
    "ETag": etag,
    "Last-Modified": lastModified,
    "X-Content-Type-Options": "nosniff",
  };

  if (options?.downloadFilename) {
    const safeAscii = options.downloadFilename.replace(/["\\\r\n]/g, "_");
    const encodedUtf8 = encodeURIComponent(options.downloadFilename);
    baseHeaders["Content-Disposition"] = `attachment; filename="${safeAscii}"; filename*=UTF-8''${encodedUtf8}`;
  }

  if (ext === ".svg") {
    baseHeaders["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  }

  // Handle HEAD requests
  if (req.method === "HEAD") {
    baseHeaders["Content-Length"] = String(fileSize);
    return new Response(null, { status: 200, headers: baseHeaders });
  }

  let range = req.headers.get("range");

  // RFC 9110 If-Range check: only honor Range if representation is unchanged
  if (range) {
    const ifRange = req.headers.get("if-range")?.trim();
    if (ifRange) {
      const matchesEtag = ifRange === etag;
      const matchesDate = ifRange === lastModified;
      if (!matchesEtag && !matchesDate) {
        range = null;
      }
    }
  }

  // Conditional GET (304 Not Modified) only if no Range requested
  if (!range) {
    const ifNoneMatch = req.headers.get("if-none-match")?.trim();
    if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch === weakEtag)) {
      return new Response(null, { status: 304, headers: baseHeaders });
    }
    if (!ifNoneMatch) {
      const ifModifiedSince = req.headers.get("if-modified-since");
      if (ifModifiedSince) {
        const sinceTime = Date.parse(ifModifiedSince);
        if (!isNaN(sinceTime) && Math.floor(stat.mtimeMs / 1000) <= Math.floor(sinceTime / 1000)) {
          return new Response(null, { status: 304, headers: baseHeaders });
        }
      }
    }
  }

  // Handle HTTP Range Requests (Videos, Audio, Large Assets)
  if (range && range.startsWith("bytes=")) {
    const rangeSpec = range.slice(6).trim();

    // Reject multi-part ranges (rare in media players) with 416
    if (rangeSpec.includes(",")) {
      return new Response(null, {
        status: 416,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes */${fileSize}`,
        },
      });
    }

    let start = 0;
    let end = fileSize - 1;

    if (rangeSpec.startsWith("-")) {
      // Suffix range: bytes=-500 (e.g. Safari requesting last 500 bytes to inspect moov atom)
      const suffixLength = parseInt(rangeSpec.slice(1), 10);
      if (isNaN(suffixLength) || suffixLength <= 0) {
        return new Response(null, {
          status: 416,
          headers: { ...baseHeaders, "Content-Range": `bytes */${fileSize}` },
        });
      }
      start = Math.max(0, fileSize - suffixLength);
      end = fileSize - 1;
    } else {
      const parts = rangeSpec.split("-");
      start = parseInt(parts[0], 10);
      if (isNaN(start) || start < 0) {
        return new Response(null, {
          status: 416,
          headers: { ...baseHeaders, "Content-Range": `bytes */${fileSize}` },
        });
      }

      if (parts[1] && parts[1].trim()) {
        end = parseInt(parts[1], 10);
        if (isNaN(end)) {
          return new Response(null, {
            status: 416,
            headers: { ...baseHeaders, "Content-Range": `bytes */${fileSize}` },
          });
        }
      } else {
        // Open-ended range: bytes=start-
        if (options?.maxChunkSize && options.maxChunkSize > 0) {
          end = Math.min(start + options.maxChunkSize - 1, fileSize - 1);
        } else {
          end = fileSize - 1;
        }
      }
    }

    // Out of bounds check
    if (start >= fileSize || start > end) {
      return new Response(null, {
        status: 416,
        headers: {
          ...baseHeaders,
          "Content-Range": `bytes */${fileSize}`,
        },
      });
    }

    // Clamp end
    end = Math.min(end, fileSize - 1);
    const contentLength = end - start + 1;

    const stream = fs.createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(stream) as ReadableStream;

    // Attach abort listener to prevent file-descriptor leaks during video scrubbing
    if (req.signal) {
      if (req.signal.aborted) {
        try { stream.destroy(); } catch {}
      } else {
        const onAbort = () => {
          try { stream.destroy(); } catch {}
        };
        req.signal.addEventListener("abort", onAbort, { once: true });
        stream.once("close", () => {
          req.signal?.removeEventListener("abort", onAbort);
        });
      }
    }

    return new Response(webStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Content-Length": String(contentLength),
      },
    });
  }

  // Full file response (200 OK)
  baseHeaders["Content-Length"] = String(fileSize);

  // If small file (<= 512 KB), read directly to avoid stream overhead
  if (fileSize <= 512 * 1024) {
    try {
      const buffer = await fs.promises.readFile(filePath);
      return new Response(new Uint8Array(buffer), { status: 200, headers: baseHeaders });
    } catch {
      return null;
    }
  }

  // Stream larger files (photos > 512KB, hover GIFs, videos)
  const stream = fs.createReadStream(filePath);
  const webStream = Readable.toWeb(stream) as ReadableStream;

  if (req.signal) {
    if (req.signal.aborted) {
      try { stream.destroy(); } catch {}
    } else {
      const onAbort = () => {
        try { stream.destroy(); } catch {}
      };
      req.signal.addEventListener("abort", onAbort, { once: true });
      stream.once("close", () => {
        req.signal?.removeEventListener("abort", onAbort);
      });
    }
  }

  return new Response(webStream, { status: 200, headers: baseHeaders });
}
