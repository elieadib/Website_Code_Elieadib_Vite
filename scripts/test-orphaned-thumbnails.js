const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const { promisify } = require("util");
const jiti = require("jiti")(__filename);

const execFileAsync = promisify(execFile);

let sharp = null;
try {
  sharp = require("sharp");
} catch {}

async function runTest() {
  console.log("=== Starting Orphaned Thumbnail Cleanup Test ===");

  const testAlbumDir = path.join(
    __dirname,
    "..",
    "public",
    "assets",
    "vacation-photos",
    "2026_09_Test_Orphan_Cleanup_Album"
  );

  const testPhotoPath = path.join(testAlbumDir, "01_Summer_Beach.jpg");
  const testVideoPath = path.join(testAlbumDir, "02_Sunset_Flight.mp4");

  const photoThumbPath = path.join(testAlbumDir, "Thumbs", "01_Summer_Beach.webp");
  const videoThumbPath = path.join(testAlbumDir, "Video_Thumbs", "02_Sunset_Flight.jpg");

  const protectedPhotoCoverPath = path.join(testAlbumDir, "Thumbs", "cover.webp");
  const protectedVideoCoverPath = path.join(testAlbumDir, "Video_Thumbs", "cover.jpg");

  try {
    // 1. Setup temporary test album
    if (fs.existsSync(testAlbumDir)) {
      fs.rmSync(testAlbumDir, { recursive: true, force: true });
    }
    fs.mkdirSync(testAlbumDir, { recursive: true });

    // 2. Create synthetic test photo
    console.log("1. Creating test photo...");
    if (!sharp) throw new Error("sharp is required for test");
    await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 3,
        background: { r: 34, g: 139, b: 34 },
      },
    })
      .jpeg({ quality: 90 })
      .toFile(testPhotoPath);
    console.log("✓ Test photo created:", testPhotoPath);

    // 3. Create synthetic test video
    console.log("2. Creating test video...");
    await execFileAsync("ffmpeg", [
      "-y",
      "-f", "lavfi",
      "-i", "testsrc=duration=2:size=640x360:rate=30",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      testVideoPath,
    ]);
    console.log("✓ Test video created:", testVideoPath);

    // 4. Run initial scanPortfolioAssets to generate thumbnails
    console.log("3. Running initial scan to generate thumbnails...");
    const { scanPortfolioAssets } = jiti("../lib/assets-scanner");
    await scanPortfolioAssets(true);

    if (!fs.existsSync(photoThumbPath)) {
      throw new Error(`Expected photo thumbnail not generated at: ${photoThumbPath}`);
    }
    if (!fs.existsSync(videoThumbPath)) {
      throw new Error(`Expected video thumbnail not generated at: ${videoThumbPath}`);
    }
    console.log("✓ Photo thumbnail generated:", photoThumbPath);
    console.log("✓ Video thumbnail generated:", videoThumbPath);

    // Create protected covers to ensure protected files are NEVER deleted
    await fs.promises.copyFile(photoThumbPath, protectedPhotoCoverPath);
    await fs.promises.copyFile(videoThumbPath, protectedVideoCoverPath);
    console.log("✓ Protected cover files created");

    // 5. Simulate user removing the photo and video from assets
    console.log("4. Simulating removal of source photo and video...");
    fs.unlinkSync(testPhotoPath);
    fs.unlinkSync(testVideoPath);

    if (fs.existsSync(testPhotoPath) || fs.existsSync(testVideoPath)) {
      throw new Error("Failed to delete source media files");
    }
    console.log("✓ Source media files removed from disk");

    // Verify thumbnails are currently orphaned on disk before rescan
    if (!fs.existsSync(photoThumbPath) || !fs.existsSync(videoThumbPath)) {
      throw new Error("Thumbnails should still be on disk prior to rescan");
    }
    console.log("✓ Confirmed thumbnails currently exist as orphans on disk");

    // 6. Trigger rescan (simulate user clicking rescan or viewing portfolio)
    console.log("5. Triggering rescan with forceRefresh=true...");
    await scanPortfolioAssets(true);

    // 7. Verify orphaned thumbnails were automatically deleted
    console.log("6. Verifying orphaned thumbnails were cleaned up...");
    if (fs.existsSync(photoThumbPath)) {
      throw new Error(`Orphaned photo thumbnail was NOT deleted: ${photoThumbPath}`);
    }
    console.log("✓ Orphaned photo thumbnail successfully deleted!");

    if (fs.existsSync(videoThumbPath)) {
      throw new Error(`Orphaned video thumbnail was NOT deleted: ${videoThumbPath}`);
    }
    console.log("✓ Orphaned video thumbnail successfully deleted!");

    // 8. Verify protected files were NOT touched
    if (!fs.existsSync(protectedPhotoCoverPath)) {
      throw new Error("Protected photo cover was accidentally deleted!");
    }
    if (!fs.existsSync(protectedVideoCoverPath)) {
      throw new Error("Protected video cover was accidentally deleted!");
    }
    console.log("✓ Protected cover thumbnails were preserved!");

    console.log("=== All Orphan Cleanup Tests PASSED Successfully! ===");
  } finally {
    // Clean up temporary test album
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
