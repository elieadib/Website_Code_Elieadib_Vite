const fs = require("fs");
const path = require("path");
const jiti = require("jiti")(__filename);

let sharp = null;
try {
  sharp = require("sharp");
} catch {}

async function runTest() {
  console.log("=== Starting Automatic Photo Thumbnail Test ===");

  const testAlbumDir = path.join(
    __dirname,
    "..",
    "public",
    "assets",
    "vacation-photos",
    "2026_09_Test_Auto_Photo_Album"
  );
  const testPhotoPath = path.join(testAlbumDir, "01_Grand_Canyon_Panoramic.jpg");
  const expectedThumbPath = path.join(testAlbumDir, "Thumbs", "01_Grand_Canyon_Panoramic.webp");

  try {
    // 1. Setup temporary test album
    if (fs.existsSync(testAlbumDir)) {
      fs.rmSync(testAlbumDir, { recursive: true, force: true });
    }
    fs.mkdirSync(testAlbumDir, { recursive: true });

    // 2. Create a 2000x1500 synthetic test photo using sharp
    console.log("1. Creating a synthetic 2000x1500 high-res photo...");
    if (sharp) {
      await sharp({
        create: {
          width: 2000,
          height: 1500,
          channels: 3,
          background: { r: 52, g: 152, b: 219 },
        },
      })
        .jpeg({ quality: 95 })
        .toFile(testPhotoPath);
    } else {
      throw new Error("sharp library required for test");
    }

    const origStat = fs.statSync(testPhotoPath);
    console.log(`✓ Original photo created: ${origStat.size} bytes`);

    // Ensure Thumbs does not exist prior to scan
    if (fs.existsSync(path.join(testAlbumDir, "Thumbs"))) {
      throw new Error("Thumbs directory should not exist before scan");
    }
    console.log("✓ Confirmed Thumbs does not exist prior to scan");

    // 3. Test generateMissingPhotoThumbnailsForEvent directly
    console.log("2. Invoking generateMissingPhotoThumbnailsForEvent...");
    const { generateMissingPhotoThumbnailsForEvent } = jiti("../lib/photo-thumbnail-service");
    const generatedCount = await generateMissingPhotoThumbnailsForEvent(testAlbumDir);
    console.log(`✓ generateMissingPhotoThumbnailsForEvent returned count: ${generatedCount}`);

    if (generatedCount !== 1) {
      throw new Error(`Expected 1 generated thumbnail, got ${generatedCount}`);
    }

    if (!fs.existsSync(expectedThumbPath)) {
      throw new Error(`Expected thumbnail file missing at: ${expectedThumbPath}`);
    }

    const thumbStat = fs.statSync(expectedThumbPath);
    console.log(`✓ WebP thumbnail created successfully! Size: ${thumbStat.size} bytes`);
    console.log(`  Size reduction: ${((1 - thumbStat.size / origStat.size) * 100).toFixed(1)}%`);

    if (thumbStat.size > 80000) {
      throw new Error("Generated thumbnail file is unexpectedly large");
    }

    // 4. Test Idempotency (running again should skip already generated thumbnail)
    console.log("3. Testing idempotency (second scan on same album)...");
    const secondCount = await generateMissingPhotoThumbnailsForEvent(testAlbumDir);
    console.log(`✓ Second call returned count: ${secondCount} (expected 0)`);
    if (secondCount !== 0) {
      throw new Error(`Expected 0 thumbnails on second run, got ${secondCount}`);
    }

    // 5. Test full asset scanner integration
    console.log("4. Testing full assets scanner integration...");
    const { scanPortfolioAssets } = jiti("../lib/assets-scanner");
    const data = await scanPortfolioAssets(true);

    const testCat = data.categories.find((c) => c.slug === "vacation-photos");
    if (!testCat) throw new Error("vacation-photos category not found in scanned data");

    const testAlbum = testCat.events.find((e) => e.folderName === "2026_09_Test_Auto_Photo_Album");
    if (!testAlbum) throw new Error("Test album not found in scanned events");

    console.log("✓ Found test album in portfolio data:", testAlbum.title);

    const photoItem = testAlbum.items.find((i) => i.filename === "01_Grand_Canyon_Panoramic.jpg");
    if (!photoItem) throw new Error("Test photo item not found in album items");

    console.log("  Item thumbSrc:", photoItem.thumbSrc);
    if (!photoItem.thumbSrc || !photoItem.thumbSrc.includes("Thumbs/01_Grand_Canyon_Panoramic.webp")) {
      throw new Error(`Invalid thumbSrc on photo item: ${photoItem.thumbSrc}`);
    }

    console.log("✓ thumbSrc correctly points to generated Thumbs/.webp!");
    console.log("=== All Photo Thumbnail Tests PASSED! ===");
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
