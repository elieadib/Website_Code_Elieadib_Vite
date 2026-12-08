import fs from "fs";
import path from "path";
import { MediaType } from "./types";

let sharpLib: any = null;
try {
  sharpLib = require("sharp");
} catch {}

export interface ExtractedMediaMetadata {
  timestamp: number;
  formattedDate: string;
  sizeBytes: number;
  source: "exif" | "video" | "filename" | "fs" | "folder";
}

interface CachedMetadataEntry {
  size: number;
  mtimeMs: number;
  timestamp: number;
  formattedDate: string;
  source: "exif" | "video" | "filename" | "fs" | "folder";
}

type MetadataCacheMap = Record<string, CachedMetadataEntry>;

const MIN_VALID_YEAR = 1990;
const MAX_VALID_YEAR = 2100;
const MIN_VALID_EPOCH_MS = Date.UTC(MIN_VALID_YEAR, 0, 1);
const MAX_VALID_EPOCH_MS = Date.UTC(MAX_VALID_YEAR, 0, 1);
const QUICKTIME_EPOCH_OFFSET_SEC = 2082844800; // Seconds between 1904-01-01 and 1970-01-01

function isValidTimestampMs(ms: number | null | undefined): ms is number {
  return typeof ms === "number" && Number.isFinite(ms) && ms >= MIN_VALID_EPOCH_MS && ms <= MAX_VALID_EPOCH_MS;
}

export function formatCaptureDate(timestampMs: number, includeTime = true): string {
  const d = new Date(timestampMs);
  if (isNaN(d.getTime())) return "";
  if (!includeTime) {
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Parse EXIF ASCII date string: "YYYY:MM:DD HH:MM:SS"
 */
function parseExifDateString(
  raw: string | undefined,
  offsetStr?: string,
  subSecStr?: string
): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\0+$/, "").trim();
  const m = cleaned.match(/^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;

  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  const hour = parseInt(m[4], 10);
  const min = parseInt(m[5], 10);
  const sec = parseInt(m[6], 10);

  if (
    year < MIN_VALID_YEAR ||
    year > MAX_VALID_YEAR ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    min > 59 ||
    sec > 59
  ) {
    return null;
  }

  let ms = 0;
  if (subSecStr) {
    const digits = subSecStr.replace(/\D/g, "").slice(0, 3);
    if (digits.length > 0) {
      ms = parseInt(digits.padEnd(3, "0"), 10);
    }
  }

  if (offsetStr) {
    const cleanOff = offsetStr.replace(/\0+$/, "").trim();
    if (/^[+-]\d{2}:\d{2}$/.test(cleanOff)) {
      const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(ms).padStart(3, "0")}${cleanOff}`;
      const parsed = Date.parse(iso);
      if (isValidTimestampMs(parsed)) return parsed;
    }
  }

  const localMs = new Date(year, month - 1, day, hour, min, sec, ms).getTime();
  return isValidTimestampMs(localMs) ? localMs : null;
}

/**
 * Parse a TIFF header buffer (starting at "II\x2a\x00" or "MM\x00\x2a") to extract EXIF capture timestamp.
 */
export function parseTiffExifTimestamp(tiffBuf: Buffer): number | null {
  if (tiffBuf.length < 12) return null;

  let littleEndian: boolean;
  if (tiffBuf[0] === 0x49 && tiffBuf[1] === 0x49 && tiffBuf[2] === 0x2a && tiffBuf[3] === 0x00) {
    littleEndian = true;
  } else if (tiffBuf[0] === 0x4d && tiffBuf[1] === 0x4d && tiffBuf[2] === 0x00 && tiffBuf[3] === 0x2a) {
    littleEndian = false;
  } else {
    return null;
  }

  const readU16 = (off: number): number | null => {
    if (off < 0 || off + 2 > tiffBuf.length) return null;
    return littleEndian ? tiffBuf.readUInt16LE(off) : tiffBuf.readUInt16BE(off);
  };

  const readU32 = (off: number): number | null => {
    if (off < 0 || off + 4 > tiffBuf.length) return null;
    return littleEndian ? tiffBuf.readUInt32LE(off) : tiffBuf.readUInt32BE(off);
  };

  const readAscii = (count: number, valPos: number): string | undefined => {
    if (count <= 0 || count > 128) return undefined;
    if (count <= 4) {
      if (valPos + count > tiffBuf.length) return undefined;
      return tiffBuf.toString("ascii", valPos, valPos + count);
    }
    const strOff = readU32(valPos);
    if (strOff === null || strOff < 0 || strOff + count > tiffBuf.length) return undefined;
    return tiffBuf.toString("ascii", strOff, strOff + count);
  };

  const ifd0Off = readU32(4);
  if (ifd0Off === null || ifd0Off < 8 || ifd0Off + 2 > tiffBuf.length) return null;

  let modifyDate: string | undefined;
  let dateTimeOriginal: string | undefined;
  let dateTimeDigitized: string | undefined;
  let offsetOriginal: string | undefined;
  let offsetDigitized: string | undefined;
  let offsetGeneral: string | undefined;
  let subSecOriginal: string | undefined;
  let subSecDigitized: string | undefined;
  let exifIfdOff: number | null = null;

  const ifd0Count = readU16(ifd0Off);
  if (ifd0Count !== null && ifd0Count <= 512) {
    for (let i = 0; i < ifd0Count; i++) {
      const entryOff = ifd0Off + 2 + i * 12;
      if (entryOff + 12 > tiffBuf.length) break;
      const tag = readU16(entryOff);
      const fieldType = readU16(entryOff + 2);
      const count = readU32(entryOff + 4);
      if (tag === null || fieldType === null || count === null) continue;

      if (tag === 0x0132 && fieldType === 2) {
        modifyDate = readAscii(count, entryOff + 8);
      } else if (tag === 0x8769 && (fieldType === 4 || fieldType === 3)) {
        exifIfdOff = fieldType === 4 ? readU32(entryOff + 8) : readU16(entryOff + 8);
      }
    }
  }

  if (exifIfdOff !== null && exifIfdOff >= 8 && exifIfdOff + 2 <= tiffBuf.length) {
    const exifCount = readU16(exifIfdOff);
    if (exifCount !== null && exifCount <= 512) {
      for (let i = 0; i < exifCount; i++) {
        const entryOff = exifIfdOff + 2 + i * 12;
        if (entryOff + 12 > tiffBuf.length) break;
        const tag = readU16(entryOff);
        const fieldType = readU16(entryOff + 2);
        const count = readU32(entryOff + 4);
        if (tag === null || fieldType === null || count === null) continue;

        if (fieldType === 2) {
          if (tag === 0x9003) dateTimeOriginal = readAscii(count, entryOff + 8);
          else if (tag === 0x9004) dateTimeDigitized = readAscii(count, entryOff + 8);
          else if (tag === 0x9011) offsetOriginal = readAscii(count, entryOff + 8);
          else if (tag === 0x9012) offsetDigitized = readAscii(count, entryOff + 8);
          else if (tag === 0x9010) offsetGeneral = readAscii(count, entryOff + 8);
          else if (tag === 0x9291) subSecOriginal = readAscii(count, entryOff + 8);
          else if (tag === 0x9292) subSecDigitized = readAscii(count, entryOff + 8);
        }
      }
    }
  }

  return (
    parseExifDateString(dateTimeOriginal, offsetOriginal || offsetGeneral, subSecOriginal) ??
    parseExifDateString(dateTimeDigitized, offsetDigitized || offsetGeneral, subSecDigitized) ??
    parseExifDateString(modifyDate, offsetGeneral)
  );
}

function parseExifBuffer(buf: Buffer): number | null {
  if (buf.length < 12) return null;
  if (buf.toString("ascii", 0, 6) === "Exif\0\0") {
    return parseTiffExifTimestamp(buf.subarray(6));
  }
  return parseTiffExifTimestamp(buf);
}

function parseXmpDateFromBuffer(buf: Buffer): number | null {
  const str = buf.toString("latin1");
  const patterns = [
    /DateTimeOriginal[>="']+([12]\d{3}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/i,
    /DateCreated[>="']+([12]\d{3}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/i,
    /CreateDate[>="']+([12]\d{3}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/i,
  ];
  for (const re of patterns) {
    const m = str.match(re);
    if (m?.[1]) {
      const parsed = Date.parse(m[1].replace(" ", "T"));
      if (isValidTimestampMs(parsed)) return parsed;
    }
  }
  return null;
}

/**
 * Fast header-based EXIF/XMP timestamp extraction for photos (JPEG, PNG, WebP, HEIC, AVIF)
 */
async function extractPhotoTimestamp(filePath: string, ext: string, fileSize: number): Promise<number | null> {
  if (fileSize < 16 || ext === ".svg") return null;

  let fd: number | undefined;
  try {
    fd = fs.openSync(filePath, "r");
    const readSize = Math.min(fileSize, 131072); // 128 KB covers APP1 EXIF & XMP headers
    const buf = Buffer.allocUnsafe(readSize);
    const bytesRead = fs.readSync(fd, buf, 0, readSize, 0);
    const slice = buf.subarray(0, bytesRead);

    // 1. JPEG (0xFF 0xD8)
    if (slice[0] === 0xff && slice[1] === 0xd8) {
      let off = 2;
      while (off + 4 <= slice.length) {
        if (slice[off] !== 0xff) {
          off++;
          continue;
        }
        while (off < slice.length && slice[off] === 0xff) off++;
        if (off >= slice.length) break;
        const marker = slice[off];
        off++;
        // Standalone markers or SOS (0xDA)
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) continue;
        if (off + 2 > slice.length) break;

        const segLen = slice.readUInt16BE(off);
        if (segLen < 2) break;
        const dataStart = off + 2;
        const dataEnd = Math.min(off + segLen, slice.length);

        if (marker === 0xe1 && dataEnd > dataStart + 6) {
          const seg = slice.subarray(dataStart, dataEnd);
          if (seg.toString("ascii", 0, 6) === "Exif\0\0") {
            const ts = parseTiffExifTimestamp(seg.subarray(6));
            if (ts !== null) return ts;
          } else if (seg.includes("http://ns.adobe.com/xap/1.0/")) {
            const ts = parseXmpDateFromBuffer(seg);
            if (ts !== null) return ts;
          }
        }
        off += segLen;
      }
    }

    // 2. PNG (\x89PNG\r\n\x1a\n)
    if (slice[0] === 0x89 && slice[1] === 0x50 && slice[2] === 0x4e && slice[3] === 0x47) {
      let off = 8;
      while (off + 12 <= slice.length) {
        const chunkLen = slice.readUInt32BE(off);
        const chunkType = slice.toString("ascii", off + 4, off + 8);
        const dataStart = off + 8;
        const dataEnd = Math.min(dataStart + chunkLen, slice.length);
        if (chunkType === "eXIf" && dataEnd > dataStart) {
          const ts = parseExifBuffer(slice.subarray(dataStart, dataEnd));
          if (ts !== null) return ts;
        } else if ((chunkType === "iTXt" || chunkType === "tEXt") && dataEnd > dataStart) {
          const ts = parseXmpDateFromBuffer(slice.subarray(dataStart, dataEnd));
          if (ts !== null) return ts;
        } else if (chunkType === "IDAT" || chunkType === "IEND") {
          break;
        }
        off = dataStart + chunkLen + 4;
      }
    }

    // 3. WebP ("RIFF"...."WEBP")
    if (slice.toString("ascii", 0, 4) === "RIFF" && slice.toString("ascii", 8, 12) === "WEBP") {
      let off = 12;
      while (off + 8 <= slice.length) {
        const chunkType = slice.toString("ascii", off, off + 4);
        const chunkLen = slice.readUInt32LE(off + 4);
        const dataStart = off + 8;
        const dataEnd = Math.min(dataStart + chunkLen, slice.length);
        if (chunkType === "EXIF" && dataEnd > dataStart) {
          const ts = parseExifBuffer(slice.subarray(dataStart, dataEnd));
          if (ts !== null) return ts;
        } else if (chunkType === "XMP " && dataEnd > dataStart) {
          const ts = parseXmpDateFromBuffer(slice.subarray(dataStart, dataEnd));
          if (ts !== null) return ts;
        }
        off = dataStart + chunkLen + (chunkLen % 2);
      }
    }
  } catch {
    // ignore read error
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }

  // 4. Fallback via sharp for HEIC / AVIF (where Exif box may sit deeper in ISO BMFF container)
  if (sharpLib && (ext === ".heic" || ext === ".avif")) {
    try {
      const meta = await sharpLib(filePath).metadata();
      if (meta?.exif && Buffer.isBuffer(meta.exif)) {
        const ts = parseExifBuffer(meta.exif);
        if (ts !== null) return ts;
      }
    } catch {}
  }

  return null;
}

/**
 * Fast ISO-BMFF / QuickTime container parser for MP4, MOV, M4V videos.
 * Seeks directly over `mdat` payload without reading gigabytes of video data.
 */
function extractVideoTimestamp(filePath: string, ext: string, fileSize: number): number | null {
  if (fileSize < 16) return null;
  if (ext !== ".mp4" && ext !== ".mov" && ext !== ".m4v") return null;

  let fd: number | undefined;
  try {
    fd = fs.openSync(filePath, "r");
    const hdr = Buffer.allocUnsafe(16);
    let off = 0;
    let steps = 0;

    while (off + 8 <= fileSize && steps < 64) {
      steps++;
      const toRead = Math.min(16, fileSize - off);
      const readBytes = fs.readSync(fd, hdr, 0, toRead, off);
      if (readBytes < 8) break;

      let boxSize = hdr.readUInt32BE(0);
      const boxType = hdr.toString("ascii", 4, 8);
      let hdrLen = 8;

      if (boxSize === 1) {
        if (readBytes < 16) break;
        boxSize = Number(hdr.readBigUInt64BE(8));
        hdrLen = 16;
      } else if (boxSize === 0) {
        boxSize = fileSize - off;
      }

      if (boxSize < hdrLen) break;

      if (boxType === "moov") {
        const moovEnd = Math.min(off + boxSize, fileSize);
        let childOff = off + hdrLen;
        let childSteps = 0;
        let mvhdMs: number | null = null;
        let qtIsoMs: number | null = null;

        while (childOff + 8 <= moovEnd && childSteps < 64) {
          childSteps++;
          const cRead = fs.readSync(fd, hdr, 0, Math.min(16, moovEnd - childOff), childOff);
          if (cRead < 8) break;

          let cSize = hdr.readUInt32BE(0);
          const cType = hdr.toString("ascii", 4, 8);
          let cHdrLen = 8;

          if (cSize === 1) {
            if (cRead < 16) break;
            cSize = Number(hdr.readBigUInt64BE(8));
            cHdrLen = 16;
          } else if (cSize === 0) {
            cSize = moovEnd - childOff;
          }
          if (cSize < cHdrLen) break;

          if (cType === "mvhd") {
            const payloadLen = Math.min(cSize - cHdrLen, 64);
            if (payloadLen >= 16) {
              const mvhdBuf = Buffer.allocUnsafe(payloadLen);
              fs.readSync(fd, mvhdBuf, 0, payloadLen, childOff + cHdrLen);
              const version = mvhdBuf[0];
              const rawSec =
                version === 1 && payloadLen >= 20
                  ? Number(mvhdBuf.readBigUInt64BE(4))
                  : mvhdBuf.readUInt32BE(4);
              if (rawSec > QUICKTIME_EPOCH_OFFSET_SEC) {
                const candidateMs = (rawSec - QUICKTIME_EPOCH_OFFSET_SEC) * 1000;
                if (isValidTimestampMs(candidateMs)) {
                  mvhdMs = candidateMs;
                }
              }
            }
          } else if (cType === "meta" || cType === "udta") {
            const payloadLen = Math.min(cSize - cHdrLen, 65536);
            if (payloadLen > 0) {
              const metaBuf = Buffer.allocUnsafe(payloadLen);
              fs.readSync(fd, metaBuf, 0, payloadLen, childOff + cHdrLen);
              const metaStr = metaBuf.toString("latin1");
              // Match ISO-8601 creation date strings (e.g., com.apple.quicktime.creationdate)
              const isoMatch = metaStr.match(
                /([12]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/
              );
              if (isoMatch?.[1]) {
                // Normalize +0200 -> +02:00 if needed
                const normalizedIso = isoMatch[1].replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
                const parsed = Date.parse(normalizedIso);
                if (isValidTimestampMs(parsed)) {
                  qtIsoMs = parsed;
                }
              }
            }
          }

          childOff += cSize;
        }

        return qtIsoMs ?? mvhdMs;
      }

      off += boxSize;
    }
  } catch {
    // ignore read error
  } finally {
    if (fd !== undefined) {
      try {
        fs.closeSync(fd);
      } catch {}
    }
  }
  return null;
}

/**
 * Extract capture timestamp from common camera/phone/app filename conventions
 * (e.g., 20260826_104632_encoded.mp4, IMG_20250514_183012.jpg, 1787926350930.png, IMG-20260826-WA0005.jpg)
 */
export function extractFilenameTimestamp(filename: string): { timestamp: number; hasTime: boolean } | null {
  const base = path.basename(filename, path.extname(filename));

  // 1. Full Date + Time: YYYYMMDD_HHMMSS or YYYY-MM-DD HH.MM.SS
  const dtMatch = base.match(
    /(?:^|\D)(19\d{2}|20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])[-_ T.]([01]\d|2[0-3])[-_.:]?([0-5]\d)[-_.:]?([0-5]\d)(?:\d{1,6})?(?:\D|$)/
  );
  if (dtMatch) {
    const y = parseInt(dtMatch[1], 10);
    const mo = parseInt(dtMatch[2], 10);
    const d = parseInt(dtMatch[3], 10);
    const h = parseInt(dtMatch[4], 10);
    const mi = parseInt(dtMatch[5], 10);
    const s = parseInt(dtMatch[6], 10);
    const ts = new Date(y, mo - 1, d, h, mi, s).getTime();
    if (isValidTimestampMs(ts)) {
      return { timestamp: ts, hasTime: true };
    }
  }

  // 2. 13-digit Unix millisecond timestamp (e.g., 1787926350930.png)
  const msMatch = base.match(/^(1\d{12}|2\d{12})(?:\D|$)/);
  if (msMatch) {
    const ts = parseInt(msMatch[1], 10);
    if (isValidTimestampMs(ts)) {
      return { timestamp: ts, hasTime: true };
    }
  }

  // 3. Date-only in filename: YYYY-MM-DD or IMG-YYYYMMDD-WA...
  const dateOnlySep = base.match(/(?:^|\D)(19\d{2}|20\d{2})[-_](0[1-9]|1[0-2])[-_](0[1-9]|[12]\d|3[01])(?:\D|$)/);
  if (dateOnlySep) {
    const y = parseInt(dateOnlySep[1], 10);
    const mo = parseInt(dateOnlySep[2], 10);
    const d = parseInt(dateOnlySep[3], 10);
    const ts = new Date(y, mo - 1, d, 12, 0, 0).getTime();
    if (isValidTimestampMs(ts)) {
      return { timestamp: ts, hasTime: false };
    }
  }

  const dateOnlyCompact = base.match(
    /(?:^|IMG[-_]|VID[-_]|PANO[-_]|Screenshot[-_])(19\d{2}|20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?:\D|$)/i
  );
  if (dateOnlyCompact) {
    const y = parseInt(dateOnlyCompact[1], 10);
    const mo = parseInt(dateOnlyCompact[2], 10);
    const d = parseInt(dateOnlyCompact[3], 10);
    const ts = new Date(y, mo - 1, d, 12, 0, 0).getTime();
    if (isValidTimestampMs(ts)) {
      return { timestamp: ts, hasTime: false };
    }
  }

  return null;
}

export class MediaMetadataCache {
  private cachePath: string;
  private entries: MetadataCacheMap = {};
  private dirty = false;

  constructor(cacheFilePath?: string) {
    this.cachePath = cacheFilePath || path.join(process.cwd(), "config", "media-metadata-cache.json");
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.cachePath)) {
        const raw = fs.readFileSync(this.cachePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          this.entries = parsed;
        }
      }
    } catch {
      this.entries = {};
    }
  }

  public saveIfDirty(): void {
    if (!this.dirty) return;
    try {
      const dir = path.dirname(this.cachePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.cachePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(this.entries), "utf-8");
      fs.renameSync(tmpPath, this.cachePath);
      this.dirty = false;
    } catch {
      // Non-fatal if container filesystem is read-only
    }
  }

  public async resolveMediaMetadata(
    cacheKey: string,
    filePath: string,
    filename: string,
    ext: string,
    type: MediaType,
    fallbackRawDate: string
  ): Promise<ExtractedMediaMetadata> {
    let sizeBytes = 0;
    let mtimeMs = 0;
    let birthtimeMs = 0;

    try {
      const st = await fs.promises.stat(filePath);
      sizeBytes = st.size;
      mtimeMs = Math.floor(st.mtimeMs);
      birthtimeMs = Math.floor(st.birthtimeMs || 0);
    } catch {
      const fallbackTs = Date.parse(fallbackRawDate) || Date.now();
      return {
        timestamp: fallbackTs,
        formattedDate: fallbackRawDate,
        sizeBytes: 0,
        source: "folder",
      };
    }

    const cached = this.entries[cacheKey];
    if (cached && cached.size === sizeBytes && cached.mtimeMs === mtimeMs && isValidTimestampMs(cached.timestamp)) {
      return {
        timestamp: cached.timestamp,
        formattedDate: cached.formattedDate,
        sizeBytes,
        source: cached.source,
      };
    }

    let embeddedTs: number | null = null;
    if (type === "photo") {
      embeddedTs = await extractPhotoTimestamp(filePath, ext, sizeBytes);
    } else if (type === "video") {
      embeddedTs = extractVideoTimestamp(filePath, ext, sizeBytes);
    }

    const filenameInfo = extractFilenameTimestamp(filename);
    const isReencodedVideo =
      type === "video" && /[-_](encoded|compressed|web|h264|h265|x265|av1)(\b| copy)/i.test(filename);

    let finalTs: number;
    let source: ExtractedMediaMetadata["source"];
    let includeTime = true;

    if (embeddedTs !== null) {
      // If a video was re-encoded and the encoder stamped the encode date into mvhd,
      // prefer the earlier original recording date preserved in the filename.
      if (isReencodedVideo && filenameInfo && filenameInfo.timestamp < embeddedTs - 86400 * 1000) {
        finalTs = filenameInfo.timestamp;
        includeTime = filenameInfo.hasTime;
        source = "filename";
      } else {
        finalTs = embeddedTs;
        source = type === "photo" ? "exif" : "video";
      }
    } else if (filenameInfo !== null) {
      finalTs = filenameInfo.timestamp;
      includeTime = filenameInfo.hasTime;
      source = "filename";
    } else {
      const earliestFs =
        isValidTimestampMs(birthtimeMs) && birthtimeMs < mtimeMs ? birthtimeMs : mtimeMs;
      if (isValidTimestampMs(earliestFs)) {
        finalTs = earliestFs;
        source = "fs";
      } else {
        finalTs = Date.parse(fallbackRawDate) || Date.now();
        includeTime = false;
        source = "folder";
      }
    }

    const formattedDate = formatCaptureDate(finalTs, includeTime) || fallbackRawDate;

    this.entries[cacheKey] = {
      size: sizeBytes,
      mtimeMs,
      timestamp: finalTs,
      formattedDate,
      source,
    };
    this.dirty = true;

    return {
      timestamp: finalTs,
      formattedDate,
      sizeBytes,
      source,
    };
  }
}
