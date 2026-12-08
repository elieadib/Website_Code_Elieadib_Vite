const fs = require("fs");
const path = require("path");

const ROOT_DIR = process.cwd();
const PUBLIC_ASSETS_DIR = process.env.ASSETS_PATH && fs.existsSync(process.env.ASSETS_PATH)
  ? process.env.ASSETS_PATH
  : path.join(ROOT_DIR, "public/assets");
const REGISTRY_PATH = path.join(ROOT_DIR, "public/data/person-registry.json");
const OUTPUT_INDEX_PATH = path.join(ROOT_DIR, "public/data/search-index.json");
const VISION_TAGS_PATH = path.join(ROOT_DIR, "public/data/ai-vision-tags.json");
const CONFIG_ROTATIONS_PATH = path.join(ROOT_DIR, "config/media-rotations.json");
const LEGACY_ROTATIONS_PATH = path.join(ROOT_DIR, "public/data/media-rotations.json");

const PHOTO_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".heic", ".dng", ".svg"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);
const THUMB_FOLDER_NAMES = new Set([
  "thumbs",
  "thumbnails",
  "photo_thumbs",
  "photothumbs",
  "video_thumbs",
  "videothumbs",
]);

function isThumbnailFolderName(name) {
  return THUMB_FOLDER_NAMES.has(String(name || "").toLowerCase());
}

function loadRotations() {
  const candidates = [CONFIG_ROTATIONS_PATH, LEGACY_ROTATIONS_PATH];
  for (const rotPath of candidates) {
    if (fs.existsSync(rotPath)) {
      try {
        return JSON.parse(fs.readFileSync(rotPath, "utf-8"));
      } catch (e) {
        console.error("[generate-search-index] Error parsing rotations:", e);
      }
    }
  }
  return {};
}

function loadVisionTags() {
  if (fs.existsSync(VISION_TAGS_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(VISION_TAGS_PATH, "utf-8"));
    } catch (e) {
      console.error("[generate-search-index] Error parsing vision tags:", e);
    }
  }
  return { objects: {}, persons: {} };
}

function loadPersonRegistry() {
  if (fs.existsSync(REGISTRY_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf-8"));
    } catch (e) {
      console.error("[generate-search-index] Error parsing registry:", e);
    }
  }
  return {
    version: "1.0",
    persons: [
      { id: "ruben", name: "Ruben", aliases: ["ruben", "baby", "bebe", "boy"], birthDate: "2024-03-01", isPrimary: true },
      { id: "elie", name: "Elie", aliases: ["elie", "dad", "daddy", "papa"], birthDate: null },
      { id: "bibi", name: "Bibi", aliases: ["bibi", "mom", "mommy", "maman"], birthDate: null },
      { id: "melissa", name: "Melissa", aliases: ["melissa"], birthDate: null },
      { id: "alicia", name: "Alicia", aliases: ["alicia"], birthDate: null }
    ],
    photoAssignments: {}
  };
}

function computeSeason(month, albumName = "") {
  const lower = albumName.toLowerCase();
  if (lower.includes("winter") || lower.includes("ski")) return "Winter";
  if (lower.includes("summer")) return "Summer";
  if (lower.includes("autumn") || lower.includes("fall")) return "Autumn";
  if (lower.includes("spring")) return "Spring";

  if (month >= 3 && month <= 5) return "Spring";
  if (month >= 6 && month <= 8) return "Summer";
  if (month >= 9 && month <= 11) return "Autumn";
  return "Winter";
}

function computeRubenAge(year, month, monthNumFromFolder) {
  let mNum = monthNumFromFolder;
  if (mNum === undefined || isNaN(mNum)) {
    mNum = (year - 2024) * 12 + (month - 3) + 1;
  }

  if (mNum <= 0) return "Newborn";
  if (mNum === 1) return "1 Month Old";
  if (mNum < 12) return `${mNum} Months Old`;
  if (mNum === 12) return "1 Year Old";

  const years = Math.floor(mNum / 12);
  const remainingMonths = mNum % 12;
  const yrStr = years === 1 ? "1 Year" : `${years} Years`;
  if (remainingMonths === 0) return `${yrStr} Old`;
  if (remainingMonths === 1) return `${yrStr} & 1 Month Old`;
  return `${yrStr} & ${remainingMonths} Months Old`;
}

function deduceLocation(albumName, categorySlug) {
  const lower = albumName.toLowerCase();

  if (lower.includes("spain") || lower.includes("espagne")) {
    return { country: "Spain", city: "Barcelona", placeName: "Spain" };
  }
  if (lower.includes("les arcs")) {
    return { country: "France", city: "Les Arcs", placeName: "Les Arcs, Savoie, France" };
  }
  if (lower.includes("mont blanc")) {
    return { country: "France", city: "Chamonix", placeName: "Tour du Mont Blanc, France" };
  }
  if (lower.includes("crête") || lower.includes("crete")) {
    return { country: "Greece", city: "Heraklion", placeName: "Crete, Greece" };
  }
  if (lower.includes("paris")) {
    return { country: "France", city: "Paris", placeName: "Paris, France" };
  }

  // Default residence for family memories
  return { country: "France", city: "Paris", placeName: "Paris, France" };
}

function deduceActivities(filename, albumName) {
  const text = `${filename} ${albumName}`.toLowerCase();
  const activities = new Set();

  if (text.includes("cake") || text.includes("cutting")) {
    activities.add("cutting cake");
    activities.add("celebrating");
  }
  if (text.includes("ski") || text.includes("snow")) {
    activities.add("skiing");
    activities.add("winter sports");
  }
  if (text.includes("rando") || text.includes("tour") || text.includes("hiking") || text.includes("walk")) {
    activities.add("hiking");
    activities.add("walking");
  }
  if (text.includes("halloween")) {
    activities.add("halloween");
    activities.add("celebrating");
  }
  if (text.includes("birthday") || text.includes("year of ruben") || text.includes("celebrating")) {
    activities.add("birthday");
    activities.add("celebrating");
  }
  if (text.includes("school")) {
    activities.add("school activities");
  }
  if (text.includes("confirmation")) {
    activities.add("ceremony");
  }
  if (text.includes("swim") || text.includes("beach") || text.includes("pool")) {
    activities.add("swimming");
  }
  if (text.includes("eat") || text.includes("eating") || text.includes("food") || text.includes("meal")) {
    activities.add("eating");
  }
  if (text.includes("play") || text.includes("toys") || text.includes("park")) {
    activities.add("playing");
  }
  if (text.includes("sleep") || text.includes("sleeping")) {
    activities.add("sleeping");
  }
  if (text.includes("reading") || text.includes("book")) {
    activities.add("reading");
  }

  return Array.from(activities);
}

function deduceObjects(filename, albumName) {
  const text = `${filename} ${albumName}`.toLowerCase();
  const objects = new Set();

  if (text.includes("ski") || text.includes("snow") || text.includes("winter")) {
    objects.add("snow");
    objects.add("mountains");
  }
  if (text.includes("rando") || text.includes("nature") || text.includes("mont blanc") || text.includes("park") || text.includes("trees")) {
    objects.add("nature");
    objects.add("trees");
    if (text.includes("park")) objects.add("park");
    if (text.includes("mountain") || text.includes("mont blanc")) objects.add("mountains");
  }
  if (text.includes("bicycle") || text.includes("bike") || text.includes("velo")) {
    objects.add("bicycle");
  }
  if (text.includes("cake")) {
    objects.add("cake");
  }
  if (text.includes("halloween") || text.includes("costume")) {
    objects.add("costume");
  }
  if (text.includes("beach") || text.includes("sea") || text.includes("crete") || text.includes("crête")) {
    objects.add("beach");
    objects.add("sea");
    objects.add("nature");
  }
  if (text.includes("stroller") || text.includes("poussette")) {
    objects.add("stroller");
  }
  if (text.includes("park") || text.includes("garden") || text.includes("jardin")) {
    objects.add("park");
    objects.add("nature");
    objects.add("trees");
  }
  if (text.includes("balloon") || text.includes("balloons")) {
    objects.add("balloons");
  }

  return Array.from(objects);
}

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

function generateSearchIndex() {
  console.log("🔍 Scanning assets directory for search index:", PUBLIC_ASSETS_DIR);
  if (!fs.existsSync(PUBLIC_ASSETS_DIR)) {
    console.error("❌ Assets directory not found:", PUBLIC_ASSETS_DIR);
    return;
  }

  const registry = loadPersonRegistry();
  const visionTags = loadVisionTags();
  const rotations = loadRotations();
  const records = [];

  const personCounts = {};
  const locationCounts = {};
  const seasonCounts = { Spring: 0, Summer: 0, Autumn: 0, Winter: 0 };
  const yearCounts = {};
  const ageCounts = {};
  const activityCounts = {};
  const objectCounts = {};

  const categories = fs
    .readdirSync(PUBLIC_ASSETS_DIR)
    .filter((f) => !f.startsWith(".") && !isThumbnailFolderName(f));

  for (const catFolder of categories) {
    const catPath = path.join(PUBLIC_ASSETS_DIR, catFolder);
    if (!fs.statSync(catPath).isDirectory()) continue;

    const catSlug = catFolder.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const catName = formatTitle(catFolder);

    const albums = fs
      .readdirSync(catPath)
      .filter((f) => !f.startsWith(".") && !isThumbnailFolderName(f));
    for (const albumFolder of albums) {
      const albumPath = path.join(catPath, albumFolder);
      if (!fs.statSync(albumPath).isDirectory()) continue;

      const eventId = `${catSlug}--${albumFolder.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      const eventTitle = formatTitle(albumFolder);

      // Extract month number from album folder (e.g. Month_01, Month_12)
      const monthMatch = albumFolder.match(/Month[-_ ]*(\d+)/i);
      const monthNum = monthMatch ? parseInt(monthMatch[1], 10) : undefined;

      // Extract date from album folder name (YYYY-MM or YYYY_MM)
      let albumYear = 2024;
      let albumMonth = 1;
      const albumDateMatch = albumFolder.match(/(20\d{2})[-_](\d{2})/);
      if (albumDateMatch) {
        albumYear = parseInt(albumDateMatch[1], 10);
        albumMonth = parseInt(albumDateMatch[2], 10);
      } else {
        const yearOnlyMatch = albumFolder.match(/\b(20\d{2}|19\d{2})\b/);
        if (yearOnlyMatch) {
          albumYear = parseInt(yearOnlyMatch[1], 10);
        }
      }

      const location = deduceLocation(albumFolder, catSlug);
      const albumSeason = computeSeason(albumMonth, albumFolder);

      const files = fs
        .readdirSync(albumPath)
        .filter((f) => !f.startsWith(".") && !isThumbnailFolderName(f));

      for (const filename of files) {
        const rawExt = path.extname(filename);
        const ext = rawExt.toLowerCase();
        const isPhoto = PHOTO_EXTS.has(ext);
        const isVideo = VIDEO_EXTS.has(ext);
        if (!isPhoto && !isVideo) continue;

        const mediaType = isPhoto ? "photo" : "video";
        const mediaId = `${eventId}--${filename.replace(/[^a-z0-9]+/gi, "-")}`;
        const title = formatTitle(filename);
        const src = `/assets/${encodeURIComponent(catFolder)}/${encodeURIComponent(albumFolder)}/${encodeURIComponent(filename)}`;

        // Determine specific item date
        let itemYear = albumYear;
        let itemMonth = albumMonth;
        let itemDay = undefined;
        let rawDate = `${albumYear}-${String(albumMonth).padStart(2, "0")}-01`;

        const fnMatch = filename.match(/(20\d{2})[-_]?(\d{2})[-_]?(\d{2})/);
        if (fnMatch) {
          const parsedYear = parseInt(fnMatch[1], 10);
          const parsedMonth = parseInt(fnMatch[2], 10);
          const parsedDay = parseInt(fnMatch[3], 10);
          if (parsedMonth >= 1 && parsedMonth <= 12 && parsedDay >= 1 && parsedDay <= 31) {
            itemYear = parsedYear;
            itemMonth = parsedMonth;
            itemDay = parsedDay;
            rawDate = `${itemYear}-${String(itemMonth).padStart(2, "0")}-${String(itemDay).padStart(2, "0")}`;
          }
        }

        const dateObj = new Date(itemYear, itemMonth - 1, itemDay || 1);
        const formattedDate = dateObj.toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
          ...(itemDay ? { day: "numeric" } : {})
        });

        const season = computeSeason(itemMonth, albumFolder);

        // Person Identification: strictly and exclusively from biometric facial recognition
        const personsSet = new Set();
        if (registry.photoAssignments && (registry.photoAssignments[mediaId] || registry.photoAssignments[filename])) {
          const list = registry.photoAssignments[mediaId] || registry.photoAssignments[filename];
          list.forEach((p) => {
            // BiBi is the nickname of Ruben; normalize to Ruben
            const canonicalName = p === "Bibi" ? "Ruben" : p;
            personsSet.add(canonicalName);
          });
        }

        const persons = Array.from(personsSet);

        // Calculate ages
        const ages = [];
        if (persons.includes("Ruben")) {
          const rubenAgeStr = computeRubenAge(itemYear, itemMonth, monthNum);
          ages.push({
            person: "Ruben",
            displayAge: rubenAgeStr,
            ageMonths: monthNum,
            ageYears: monthNum ? Math.floor(monthNum / 12) : Math.floor(((itemYear - 2024) * 12 + (itemMonth - 3)) / 12)
          });
        }
        if (persons.includes("Melissa") && albumFolder.includes("4_6an")) {
          ages.push({ person: "Melissa", displayAge: "4-6 Years Old", ageYears: 5 });
        }
        if (persons.includes("Alicia") && albumFolder.includes("1_3an")) {
          ages.push({ person: "Alicia", displayAge: "1-3 Years Old", ageYears: 2 });
        }

        const activities = deduceActivities(filename, albumFolder);
        const objects = deduceObjects(filename, albumFolder);

        // Merge AI vision detected objects
        const aiObjs = visionTags?.objects?.[mediaId] || visionTags?.objects?.[filename];
        if (Array.isArray(aiObjs)) {
          aiObjs.forEach((o) => {
            if (!objects.includes(o)) objects.push(o);
          });
          if (aiObjs.includes("cake") && !activities.includes("celebrating")) {
            activities.push("celebrating");
          }
        }

        // Flat tokens for fast multi-criteria queries
        const tokenSet = new Set();
        tokenSet.add(mediaType);
        tokenSet.add(catSlug);
        tokenSet.add(catName.toLowerCase());
        tokenSet.add(filename.toLowerCase());
        tokenSet.add(title.toLowerCase());
        tokenSet.add(eventTitle.toLowerCase());
        tokenSet.add(season.toLowerCase());
        tokenSet.add(String(itemYear));
        tokenSet.add(dateObj.toLocaleDateString("en-US", { month: "long" }).toLowerCase());
        tokenSet.add(dateObj.toLocaleDateString("en-US", { month: "short" }).toLowerCase());

        if (location.country) tokenSet.add(location.country.toLowerCase());
        if (location.city) tokenSet.add(location.city.toLowerCase());
        if (location.placeName) tokenSet.add(location.placeName.toLowerCase());

        for (const p of persons) {
          tokenSet.add(p.toLowerCase());
        }
        for (const a of ages) {
          tokenSet.add(a.displayAge.toLowerCase());
          if (a.ageMonths) {
            tokenSet.add(`${a.ageMonths}m`);
            tokenSet.add(`${a.ageMonths} month`);
            tokenSet.add(`${a.ageMonths} months`);
            tokenSet.add(`${a.ageMonths} months old`);
          }
        }
        for (const act of activities) {
          tokenSet.add(act.toLowerCase());
        }
        for (const obj of objects) {
          tokenSet.add(obj.toLowerCase());
        }

        // Thumbnail path
        // Dynamically resolve existing thumbnail subfolder on disk (Thumbs vs Photo_Thumbs vs Video_Thumbs)
        const baseName = path.basename(filename, rawExt);
        const candidateThumbNames = ext === ".svg" 
          ? [filename] 
          : [`${baseName}.jpg`, `${baseName}.png`, `${baseName}.webp`, `${baseName}.jpeg`];
        const candidateSubdirs = isPhoto 
          ? ["Thumbs", "Photo_Thumbs", "photo_thumbs", "thumbs"]
          : ["Video_Thumbs", "Thumbs", "video_thumbs", "thumbs"];

        let resolvedThumbSubdir = null;
        let resolvedThumbFilename = candidateThumbNames[0];

        outerLoop: for (const sub of candidateSubdirs) {
          for (const candName of candidateThumbNames) {
            const diskCheck = path.join(catPath, albumFolder, sub, candName);
            if (fs.existsSync(diskCheck)) {
              resolvedThumbSubdir = sub;
              resolvedThumbFilename = candName;
              break outerLoop;
            }
          }
        }

        const thumbSrc = resolvedThumbSubdir
          ? `/assets/${encodeURIComponent(catFolder)}/${encodeURIComponent(albumFolder)}/${encodeURIComponent(resolvedThumbSubdir)}/${encodeURIComponent(resolvedThumbFilename)}`
          : src;

        const itemRotation = rotations[mediaId] ?? rotations[filename] ?? 0;

        const record = {
          id: mediaId,
          src,
          thumbSrc,
          filename,
          title,
          type: mediaType,
          categorySlug: catSlug,
          categoryName: catName,
          eventId,
          eventTitle,
          rotation: typeof itemRotation === "number" ? itemRotation : 0,
          persons,
          personCount: persons.length,
          activities,
          objects,
          location,
          season,
          date: {
            year: itemYear,
            month: itemMonth,
            day: itemDay,
            formatted: formattedDate,
            rawDate
          },
          ages,
          searchTokens: Array.from(tokenSet)
        };

        records.push(record);

        // Update counts
        for (const p of persons) {
          personCounts[p] = (personCounts[p] || 0) + 1;
        }
        if (location.country) {
          locationCounts[location.country] = {
            type: "country",
            count: (locationCounts[location.country]?.count || 0) + 1
          };
        }
        if (location.city && location.city !== location.country) {
          locationCounts[location.city] = {
            type: "city",
            count: (locationCounts[location.city]?.count || 0) + 1
          };
        }
        seasonCounts[season] = (seasonCounts[season] || 0) + 1;
        yearCounts[itemYear] = (yearCounts[itemYear] || 0) + 1;
        for (const a of ages) {
          ageCounts[a.displayAge] = (ageCounts[a.displayAge] || 0) + 1;
        }
        for (const act of activities) {
          activityCounts[act] = (activityCounts[act] || 0) + 1;
        }
        for (const obj of objects) {
          objectCounts[obj] = (objectCounts[obj] || 0) + 1;
        }
      }
    }
  }

  const facets = {
    persons: Object.entries(personCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count),
    locations: Object.entries(locationCounts)
      .map(([name, { type, count }]) => ({ name, type, count }))
      .sort((a, b) => b.count - a.count),
    seasons: ["Spring", "Summer", "Autumn", "Winter"].map((s) => ({
      season: s,
      count: seasonCounts[s] || 0
    })),
    years: Object.entries(yearCounts)
      .map(([yr, count]) => ({ year: parseInt(yr, 10), count }))
      .sort((a, b) => b.year - a.year),
    ages: Object.entries(ageCounts)
      .map(([age, count]) => ({ age, count }))
      .sort((a, b) => b.count - a.count),
    activities: Object.entries(activityCounts)
      .map(([activity, count]) => ({ activity, count }))
      .sort((a, b) => b.count - a.count),
    objects: Object.entries(objectCounts)
      .map(([object, count]) => ({ object, count }))
      .sort((a, b) => b.count - a.count)
  };

  const output = {
    version: "1.0",
    generatedAt: new Date().toISOString(),
    totalRecords: records.length,
    facets,
    records
  };

  const dir = path.dirname(OUTPUT_INDEX_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const tmpPath = `${OUTPUT_INDEX_PATH}.tmp_${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(output, null, 2), "utf-8");
  fs.renameSync(tmpPath, OUTPUT_INDEX_PATH);
  console.log(`✅ Successfully generated search index with ${records.length} records at: ${OUTPUT_INDEX_PATH}`);
  console.log("📊 Summary of Indexed Facets:");
  console.log("  - Persons:", facets.persons.map((p) => `${p.name} (${p.count})`).join(", "));
  console.log("  - Locations:", facets.locations.map((l) => `${l.name} (${l.count})`).join(", "));
  console.log("  - Seasons:", facets.seasons.map((s) => `${s.season} (${s.count})`).join(", "));
  console.log("  - Years:", facets.years.map((y) => `${y.year} (${y.count})`).join(", "));
  console.log("  - Activities:", facets.activities.map((a) => `${a.activity} (${a.count})`).join(", "));
  console.log("  - Objects:", facets.objects.map((o) => `${o.object} (${o.count})`).join(", "));
  return output;
}

if (require.main === module) {
  generateSearchIndex();
}

module.exports = { generateSearchIndex };
