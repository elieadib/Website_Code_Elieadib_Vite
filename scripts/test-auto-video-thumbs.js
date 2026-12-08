const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");

const execFileAsync = promisify(execFile);

async function runTest() {
  console.log("=== Starting Automatic Video Thumbnail Test ===");

  const testAlbumDir = path.join(
    __dirname,
    "..",
    "public",
    "assets",
    "vacation-videos",
    "2026_09_Test_Auto_Thumb_Album"
  );
  const testVideoPath = path.join(testAlbumDir, "01_Test_Sunset_Drone.mp4");
  const expectedThumbPath = path.join(testAlbumDir, "Video_Thumbs", "01_Test_Sunset_Drone.jpg");

  try {
    // 1. Setup temporary test album
    if (fs.existsSync(testAlbumDir)) {
      fs.rmSync(testAlbumDir, { recursive: true, force: true });
    }
    fs.mkdirSync(testAlbumDir, { recursive: true });

    // 2. Generate a valid 2-second MP4 test video using ffmpeg
    console.log("1. Creating a synthetic 2s test video...");
    await execFileAsync("ffmpeg", [
      "-y",
      "-f", "lavfi",
      "-i", "testsrc=duration=2:size=640x360:rate=30",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      testVideoPath,
    ]);

    if (!fs.existsSync(testVideoPath)) {
      throw new Error("Failed to create synthetic test video");
    }
    console.log("✓ Test video created at:", testVideoPath);

    // Ensure Video_Thumbs does not exist yet
    if (fs.existsSync(path.join(testAlbumDir, "Video_Thumbs"))) {
      throw new Error("Video_Thumbs should not exist before scan");
    }
    console.log("✓ Confirmed Video_Thumbs does not exist prior to scan");

    // 3. Test generateMissingThumbnailsForEvent directly
    console.log("2. Invoking generateMissingThumbnailsForEvent...");
    const jiti = require("jiti")(__filename);
    const { generateMissingThumbnailsForEvent } = jiti("../lib/video-thumbnail-service");
    const generatedCount = await generateMissingThumbnailsForEvent(testAlbumDir);
    console.log(`✓ generateMissingThumbnailsForEvent returned count: ${generatedCount}`);

    if (generatedCount !== 1) {
      throw new Error(`Expected 1 generated thumbnail, got ${generatedCount}`);
    }

    if (!fs.existsSync(expectedThumbPath)) {
      throw new Error(`Expected thumbnail file missing at: ${expectedThumbPath}`);
    }

    const thumbStat = fs.statSync(expectedThumbPath);
    console.log(`✓ Thumbnail file successfully generated! Size: ${thumbStat.size} bytes`);
    if (thumbStat.size < 100) {
      throw new Error("Generated thumbnail file size is suspiciously small");
    }

    // 4. Test Idempotency (running again should skip already generated thumbnail)
    console.log("3. Testing idempotency (second scan on same album)...");
    const secondCount = await generateMissingThumbnailsForEvent(testAlbumDir);
    console.log(`✓ Second call returned count: ${secondCount} (expected 0)`);
    if (secondCount !== 0) {
      throw new Error(`Expected 0 thumbnails on second run, got ${secondCount}`);
    }

    // 5. Test full asset scanner integration
    console.log("4. Testing full assets scanner integration...");
    const { scanPortfolioAssets } = jiti("../lib/assets-scanner");
    const data = await scanPortfolioAssets(true);

    const testCat = data.categories.find((c) => c.slug === "vacation-videos");
    if (!testCat) throw new Error("vacation-videos category not found in scanned data");

    const testAlbum = testCat.events.find((e) => e.folderName === "2026_09_Test_Auto_Thumb_Album");
    if (!testAlbum) throw new Error("Test album not found in scanned events");

    console.log("✓ Found test album in portfolio data:", testAlbum.title);
    console.log("  Album folderThumbSrc:", testAlbum.folderThumbSrc);

    const videoItem = testAlbum.items.find((i) => i.filename === "01_Test_Sunset_Drone.mp4");
    if (!videoItem) throw new Error("Test video item not found in album items");

    console.log("  Item thumbSrc:", videoItem.thumbSrc);

    if (!videoItem.thumbSrc || !videoItem.thumbSrc.includes("Video_Thumbs/01_Test_Sunset_Drone.jpg")) {
      throw new Error(`Invalid thumbSrc on video item: ${videoItem.thumbSrc}`);
    }

    console.log("✓ thumbSrc correctly points to generated Video_Thumbs/.jpg!");
    console.log("=== All Tests PASSED! ===");
  } finally {
    // 6. Clean up temporary test album
    if (fs.existsSync(testAlbumDir)) {
      fs.rmSync(testAlbumDir, { recursive: true, force: true });
      console.log("✓ Cleaned up temporary test album");
    }
  }
}

runTest().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
