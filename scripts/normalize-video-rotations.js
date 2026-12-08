const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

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

function getFfprobePath() {
  if (process.env.FFPROBE_PATH && fs.existsSync(process.env.FFPROBE_PATH)) return process.env.FFPROBE_PATH;
  if (fs.existsSync("/opt/homebrew/bin/ffprobe")) return "/opt/homebrew/bin/ffprobe";
  if (fs.existsSync("/usr/local/bin/ffprobe")) return "/usr/local/bin/ffprobe";
  if (fs.existsSync("/usr/bin/ffprobe")) return "/usr/bin/ffprobe";
  return "ffprobe";
}

function getAssetsDir() {
  const positional = process.argv.slice(2).filter((a) => !a.startsWith("-"));
  if (positional[0] && fs.existsSync(positional[0])) {
    return positional[0];
  }
  if (process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)) {
    return process.env.ASSETS_PATH;
  }
  return path.join(process.cwd(), "public", "assets");
}

function hasFaststart(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(65536);
    const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const slice = buf.subarray(0, bytesRead);
    const moovIdx = slice.indexOf(Buffer.from("moov"));
    const mdatIdx = slice.indexOf(Buffer.from("mdat"));
    return moovIdx !== -1 && (mdatIdx === -1 || moovIdx < mdatIdx);
  } catch {
    return true;
  }
}

async function probeVideo(videoPath) {
  const ffprobe = getFfprobePath();
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      [
        "-v",
        "error",
        "-show_entries",
        "format=bit_rate:stream=codec_type,codec_name,profile,pix_fmt,color_transfer:stream_tags=rotate:stream_side_data=rotation",
        "-of",
        "json",
        videoPath,
      ],
      { env: EXEC_ENV }
    );
    const parsed = JSON.parse(stdout);
    const streams = parsed.streams || [];
    const vStream = streams.find((s) => s.codec_type === "video") || {};
    const aStream = streams.find((s) => s.codec_type === "audio") || {};
    const bitRate = parseInt((parsed.format && parsed.format.bit_rate) || "0", 10) || 0;

    let rotation = 0;
    if (vStream.tags && vStream.tags.rotate) {
      rotation = parseFloat(vStream.tags.rotate) || 0;
    } else if (Array.isArray(vStream.side_data_list)) {
      for (const sd of vStream.side_data_list) {
        if (typeof sd.rotation === "number") {
          rotation = sd.rotation;
          break;
        }
      }
    }

    return {
      vCodec: (vStream.codec_name || "").toLowerCase(),
      profile: vStream.profile || "",
      pixFmt: vStream.pix_fmt || "",
      colorTransfer: vStream.color_transfer || "",
      aCodec: (aStream.codec_name || "none").toLowerCase(),
      bitRate,
      rotation,
      faststart: hasFaststart(videoPath),
    };
  } catch (err) {
    console.warn(`⚠️  Could not probe ${path.basename(videoPath)}:`, err.message);
    return null;
  }
}

async function repairVideoFile(videoPath, info) {
  const ffmpeg = getFfmpegPath();
  const isAv1 = info.vCodec === "av1";
  const isH264TenBit =
    info.vCodec === "h264" && (info.profile.includes("10") || info.pixFmt.includes("10"));
  const isPcmAudio = info.aCodec.startsWith("pcm_");
  const isExtremeBitrate = !isAv1 && info.bitRate > 35_000_000;
  const isMistagged8BitHdr =
    !isAv1 && info.colorTransfer === "smpte2084" && !info.pixFmt.includes("10");
  const isRotated = !isAv1 && info.rotation !== 0;

  const canLosslesslyRetagHdr =
    isMistagged8BitHdr && (info.vCodec === "h264" || info.vCodec === "hevc");
  const needsVideoTranscode =
    isH264TenBit ||
    isExtremeBitrate ||
    isRotated ||
    (isMistagged8BitHdr && !canLosslesslyRetagHdr);
  const needsAudioTranscode = isPcmAudio;
  const needsFaststart = !info.faststart;

  if (
    !needsVideoTranscode &&
    !canLosslesslyRetagHdr &&
    !needsAudioTranscode &&
    !needsFaststart
  ) {
    return "skipped";
  }

  const origStat = fs.statSync(videoPath);
  const ext = path.extname(videoPath) || ".mp4";
  const tempPath = path.join(
    "/tmp",
    `fixvid_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`
  );
  const stagedTmpPath = `${videoPath}.tmp_${Date.now()}`;

  const reasons = [];
  if (isH264TenBit) reasons.push(`h264-10bit(${info.profile})`);
  if (isRotated) reasons.push(`rotate(${info.rotation}°)`);
  if (isExtremeBitrate) reasons.push(`high-bitrate(${(info.bitRate / 1e6).toFixed(1)}Mbps)`);
  if (isMistagged8BitHdr) reasons.push("8bit-smpte2084->bt709");
  if (needsAudioTranscode) reasons.push(`audio(${info.aCodec}->aac)`);
  if (needsFaststart) reasons.push("+faststart");

  const args = ["-y", "-i", videoPath, "-map", "0:v:0", "-map", "0:a?"];

  if (needsVideoTranscode) {
    // Keep AV1 untouched (never reached when isAv1 === true); normalize broken H.264/extreme streams to universal 8-bit yuv420p
    args.push(
      "-vf",
      "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709",
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-pix_fmt",
      "yuv420p",
      "-crf",
      isExtremeBitrate ? "21" : "20",
      "-maxrate",
      "12M",
      "-bufsize",
      "24M",
      "-preset",
      "fast",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709"
    );
  } else {
    // Lossless video stream copy (preserves AV1, HEVC, and clean H.264 bit-for-bit!)
    args.push("-c:v", "copy");
    if (canLosslesslyRetagHdr) {
      const bsfName = info.vCodec === "hevc" ? "hevc_metadata" : "h264_metadata";
      args.push(
        "-bsf:v",
        `${bsfName}=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1`,
        "-colorspace",
        "bt709",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709"
      );
    }
  }

  if (needsAudioTranscode || (needsVideoTranscode && info.aCodec !== "aac" && info.aCodec !== "none")) {
    args.push("-c:a", "aac", "-b:a", "160k");
  } else if (info.aCodec !== "none") {
    args.push("-c:a", "copy");
  }

  args.push("-movflags", "+faststart", "-map_metadata", "0", tempPath);

  try {
    console.log(`🔧 Fixing [${reasons.join(", ")}]: ${path.basename(videoPath)}`);
    await execFileAsync(ffmpeg, args, { env: EXEC_ENV, maxBuffer: 20 * 1024 * 1024 });

    if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 1024) {
      fs.copyFileSync(tempPath, stagedTmpPath);
      fs.utimesSync(stagedTmpPath, origStat.atime, origStat.mtime);
      fs.renameSync(stagedTmpPath, videoPath);
      fs.utimesSync(videoPath, origStat.atime, origStat.mtime);
      try {
        fs.unlinkSync(tempPath);
      } catch {}
      console.log(`✅ Repaired: ${path.basename(videoPath)}`);
      return "fixed";
    }
  } catch (err) {
    console.error(`❌ Failed to repair ${path.basename(videoPath)}:`, err.message);
  } finally {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {}
    try {
      if (fs.existsSync(stagedTmpPath)) fs.unlinkSync(stagedTmpPath);
    } catch {}
  }
  return "failed";
}

function findVideosRecursive(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const lower = entry.name.toLowerCase();
      if (lower === "video_thumbs" || lower === "thumbs" || lower === "photo_thumbs") continue;
      findVideosRecursive(fullPath, fileList);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === ".mp4" || ext === ".mov" || ext === ".m4v") {
        fileList.push(fullPath);
      }
    }
  }
  return fileList;
}

async function main() {
  const assetsDir = getAssetsDir();
  console.log(`🔍 Auditing video streams in: ${assetsDir}`);
  console.log(`ℹ️  Policy: Preserve all AV1 & healthy streams untouched; fix +faststart, h264/High 10, pcm_s16le audio, rotated streams & >35 Mbps outliers.`);

  const videos = findVideosRecursive(assetsDir);
  console.log(`📹 Found ${videos.length} MP4/MOV/M4V files...\n`);

  let fixed = 0;
  let skipped = 0;
  let failed = 0;

  for (const vid of videos) {
    const info = await probeVideo(vid);
    if (!info) continue;
    const res = await repairVideoFile(vid, info);
    if (res === "fixed") fixed++;
    else if (res === "skipped") skipped++;
    else failed++;
  }

  console.log(`\n🎉 Video stream audit complete: ${fixed} repaired, ${skipped} already optimal, ${failed} failed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
