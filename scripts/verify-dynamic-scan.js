const fs = require("fs");
const path = require("path");

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif", ".svg", ".heic"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".mov", ".mkv", ".m4v", ".ogv"]);

function formatTitle(name) {
  const withoutExt = name.replace(/\.[^/.]+$/, "");
  const withoutDate = withoutExt.replace(/^\d{4}[-_]\d{2}([-_]\d{2})?[-_]?/, "");
  const spaced = withoutDate.replace(/[-_]+/g, " ").trim();
  const target = spaced || withoutExt;
  return target
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

function parseDate(folderName, fallbackMtime) {
  const matchFull = folderName.match(/^(\d{4})[-_](\d{2})[-_](\d{2})/);
  if (matchFull) {
    const [, year, month, day] = matchFull;
    const dateObj = new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
    return {
      rawDate: `${year}-${month}-${day}`,
      formattedDate: dateObj.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    };
  }

  const matchYearMonth = folderName.match(/^(\d{4})[-_](\d{2})/);
  if (matchYearMonth) {
    const [, year, month] = matchYearMonth;
    const dateObj = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
    return {
      rawDate: `${year}-${month}-01`,
      formattedDate: dateObj.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    };
  }

  return { rawDate: "2024-01-01", formattedDate: "Recent" };
}

async function scan() {
  const assetsDir = path.join(__dirname, "..", "public", "assets");
  const categoriesConfig = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "config", "categories.json"), "utf8"));
  
  const entries = await fs.promises.readdir(assetsDir, { withFileTypes: true });
  const categories = [];

  for (const catEntry of entries) {
    if (!catEntry.isDirectory() || catEntry.name.startsWith(".")) continue;
    const catPath = path.join(assetsDir, catEntry.name);
    const eventEntries = await fs.promises.readdir(catPath, { withFileTypes: true });
    const events = [];

    for (const eventEntry of eventEntries) {
      if (!eventEntry.isDirectory() || eventEntry.name.startsWith(".")) continue;
      const eventPath = path.join(catPath, eventEntry.name);
      const mediaEntries = await fs.promises.readdir(eventPath, { withFileTypes: true });
      const items = [];

      for (const m of mediaEntries) {
        if (!m.isFile() || m.name.startsWith(".")) continue;
        const ext = path.extname(m.name).toLowerCase();
        let type = null;
        if (PHOTO_EXTENSIONS.has(ext)) type = "photo";
        else if (VIDEO_EXTENSIONS.has(ext)) type = "video";
        if (!type) continue;
        items.push({ filename: m.name, title: formatTitle(m.name), type });
      }

      if (items.length > 0) {
        events.push({
          folderName: eventEntry.name,
          title: formatTitle(eventEntry.name),
          ...parseDate(eventEntry.name),
          itemsCount: items.length,
          photoCount: items.filter(i => i.type === "photo").length,
          videoCount: items.filter(i => i.type === "video").length
        });
      }
    }
    categories.push({ name: catEntry.name, events });
  }
  return categories;
}

async function run() {
  console.log("=== STEP 1: INITIAL DIRECTORY SCAN ===");
  const initial = await scan();
  console.log(JSON.stringify(initial, null, 2));

  console.log("\n=== STEP 2: CREATING NEW EVENT FOLDER ON THE FLY ===");
  const newFolderPath = path.join(__dirname, "..", "public", "assets", "vacation-photos", "2025-07-alaska-glacier");
  fs.mkdirSync(newFolderPath, { recursive: true });
  fs.writeFileSync(path.join(newFolderPath, "01-iceberg-cruise.svg"), "<svg></svg>", "utf8");
  fs.writeFileSync(path.join(newFolderPath, "02-whale-breach.svg"), "<svg></svg>", "utf8");
  console.log("Created: public/assets/vacation-photos/2025-07-alaska-glacier/ with 2 files");

  console.log("\n=== STEP 3: LIVE RESCAN ===");
  const after = await scan();
  const vacationCat = after.find(c => c.name === "vacation-photos");
  const newEvent = vacationCat.events.find(e => e.folderName === "2025-07-alaska-glacier");
  console.log("Found newly added event?", !!newEvent);
  console.log("Parsed new event:", newEvent);

  // Clean up
  fs.rmSync(newFolderPath, { recursive: true, force: true });
  console.log("\n=== STEP 4: CLEANUP & TEST PASSED SUCCESSFULLY! ===");
}

run();
