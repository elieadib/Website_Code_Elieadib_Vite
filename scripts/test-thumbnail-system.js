const fs = require("fs");
const path = require("path");

async function testThumbnailSystem() {
  const assetsDir = path.join(__dirname, "..", "public", "assets");
  console.log("=== Testing Thumbs & Video_Thumbs Creation and Detection ===");

  // Check all category and event folders
  const categories = fs.readdirSync(assetsDir);
  for (const cat of categories) {
    if (cat.startsWith(".")) continue;
    const catPath = path.join(assetsDir, cat);
    if (!fs.statSync(catPath).isDirectory()) continue;

    const events = fs.readdirSync(catPath);
    for (const ev of events) {
      if (ev.startsWith(".")) continue;
      const evPath = path.join(catPath, ev);
      if (!fs.statSync(evPath).isDirectory()) continue;

      console.log(`\nFolder: ${cat}/${ev}`);
      const contents = fs.readdirSync(evPath);
      console.log("  Contents before scan:", contents);
    }
  }

  // Query local API or trigger scan
  const http = require("http");
  http.get("http://localhost:3000/api/assets", (res) => {
    let rawData = "";
    res.on("data", (chunk) => { rawData += chunk; });
    res.on("end", () => {
      try {
        const parsed = JSON.parse(rawData);
        console.log("\n=== API Scan Completed Successfully ===");
        console.log(`Total Categories: ${parsed.stats.totalCategories}`);
        console.log(`Total Events: ${parsed.stats.totalEvents}`);
        console.log(`Total Photos: ${parsed.stats.totalPhotos}, Total Videos: ${parsed.stats.totalVideos}`);

        // Sample check first event
        const firstCat = parsed.categories[0];
        const firstEvent = firstCat.events[0];
        console.log(`\nSample Event: ${firstCat.name} -> ${firstEvent.title}`);
        console.log(`Sample item 0:`, {
          filename: firstEvent.items[0].filename,
          src: firstEvent.items[0].src,
          thumbSrc: firstEvent.items[0].thumbSrc,
        });

        // Inspect physical directories after scan to verify Thumbs/ or Video_Thumbs/ folders were created
        for (const cat of categories) {
          if (cat.startsWith(".")) continue;
          const catPath = path.join(assetsDir, cat);
          if (!fs.statSync(catPath).isDirectory()) continue;

          const events = fs.readdirSync(catPath);
          for (const ev of events) {
            if (ev.startsWith(".")) continue;
            const evPath = path.join(catPath, ev);
            if (!fs.statSync(evPath).isDirectory()) continue;

            const subDirs = fs.readdirSync(evPath).filter(f => fs.statSync(path.join(evPath, f)).isDirectory());
            console.log(`  ${cat}/${ev} subdirectories:`, subDirs);
          }
        }

      } catch (e) {
        console.error("Failed to parse API response:", e, rawData.slice(0, 200));
      }
    });
  }).on("error", (e) => {
    console.error("HTTP error:", e.message);
  });
}

testThumbnailSystem();
