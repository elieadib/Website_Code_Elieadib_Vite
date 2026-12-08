import fs from "fs";
import path from "path";
import {
  SearchIndexData,
  Season,
  MediaSearchRecord,
  MediaLocation,
  PersonAgeRecord,
  SearchFacetOptions,
} from "@/lib/search-types";
import { scanPortfolioAssets, getAssetsDirectory, loadCategoryConfigs } from "@/lib/assets-scanner";
import { getSearchCacheInvalidatedAt } from "@/lib/search-cache";
import { MediaItem } from "@/lib/types";
import { LibraryVocabulary } from "@/lib/gemini";

let cachedIndex: SearchIndexData | null = null;
let lastLoadedTime = 0;

function findSearchIndexPath(): string | null {
  const candidatePaths = [
    process.env.SEARCH_INDEX_PATH,
    path.join(process.cwd(), "public/data/search-index.json"),
    path.join(process.cwd(), "data/search-index.json"),
    path.join(getAssetsDirectory(), "../data/search-index.json"),
    path.join(getAssetsDirectory(), "data/search-index.json"),
    path.join(getAssetsDirectory(), "search-index.json"),
    "/app/public/data/search-index.json",
    "/app/data/search-index.json",
    process.env.DATA_PATH ? path.join(process.env.DATA_PATH, "search-index.json") : undefined,
  ].filter(Boolean) as string[];

  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      return p;
    }
  }
  return null;
}

export function loadPersonRegistry(): any {
  const candidatePaths = [
    path.join(process.cwd(), "public/data/person-registry.json"),
    path.join(process.cwd(), "data/person-registry.json"),
    path.join(getAssetsDirectory(), "../data/person-registry.json"),
    "/app/public/data/person-registry.json",
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, "utf-8"));
      } catch {}
    }
  }
  return null;
}

function loadVisionTags(): any {
  const candidatePaths = [
    path.join(process.cwd(), "public/data/ai-vision-tags.json"),
    path.join(process.cwd(), "data/ai-vision-tags.json"),
    path.join(getAssetsDirectory(), "../data/ai-vision-tags.json"),
    "/app/public/data/ai-vision-tags.json",
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, "utf-8"));
      } catch {}
    }
  }
  return null;
}

function computeSeason(month: number, albumName = ""): Season {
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

function deduceLocation(albumName: string, categorySlug: string): MediaLocation {
  const lower = `${albumName} ${categorySlug}`.toLowerCase();
  if (lower.includes("spain") || lower.includes("espagne")) {
    return { country: "Spain", city: "Barcelona", placeName: "Spain" };
  }
  if (lower.includes("barcelona") || lower.includes("barcelone")) {
    return { country: "Spain", city: "Barcelona", placeName: "Barcelona, Spain" };
  }
  if (lower.includes("les arcs")) {
    return { country: "France", city: "Les Arcs", placeName: "Les Arcs, Savoie, France" };
  }
  if (lower.includes("mont blanc") || lower.includes("chamonix")) {
    return { country: "France", city: "Chamonix", placeName: "Tour du Mont Blanc, France" };
  }
  if (lower.includes("crête") || lower.includes("crete")) {
    return { country: "Greece", city: "Heraklion", placeName: "Crete, Greece" };
  }
  if (lower.includes("paris")) {
    return { country: "France", city: "Paris", placeName: "Paris, France" };
  }
  if (lower.includes("italy") || lower.includes("italie") || lower.includes("rome") || lower.includes("florence") || lower.includes("venice")) {
    return { country: "Italy", city: lower.includes("rome") ? "Rome" : lower.includes("florence") ? "Florence" : "Italy", placeName: "Italy" };
  }
  if (lower.includes("portugal") || lower.includes("lisbon") || lower.includes("porto")) {
    return { country: "Portugal", city: lower.includes("porto") ? "Porto" : "Lisbon", placeName: "Portugal" };
  }
  if (lower.includes("morocco") || lower.includes("maroc") || lower.includes("casablanca") || lower.includes("marrakech")) {
    return { country: "Morocco", city: lower.includes("casablanca") ? "Casablanca" : "Marrakech", placeName: "Morocco" };
  }
  if (lower.includes("lebanon") || lower.includes("liban") || lower.includes("beirut")) {
    return { country: "Lebanon", city: "Beirut", placeName: "Lebanon" };
  }
  if (lower.includes("switzerland") || lower.includes("suisse") || lower.includes("geneve") || lower.includes("geneva")) {
    return { country: "Switzerland", city: "Geneva", placeName: "Switzerland" };
  }
  if (lower.includes("chelles")) {
    return { country: "France", city: "Chelles", placeName: "Chelles, France" };
  }
  return { country: "France", placeName: "France" };
}

function computeRubenAge(year: number, month: number, monthNum?: number): string {
  let mNum = monthNum;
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

function deduceActivities(filename: string, albumName: string): string[] {
  const text = `${filename} ${albumName}`.toLowerCase();
  const acts = new Set<string>();
  if (text.includes("swim") || text.includes("baignade") || text.includes("pool") || text.includes("piscine") || text.includes("beach") || text.includes("plage")) acts.add("swimming");
  if (text.includes("walk") || text.includes("balade") || text.includes("promenade") || text.includes("randonn") || text.includes("hike") || text.includes("trek")) acts.add("walking");
  if (text.includes("hike") || text.includes("trek") || text.includes("mont blanc") || text.includes("randonn")) acts.add("hiking");
  if (text.includes("eat") || text.includes("repas") || text.includes("restaurant") || text.includes("food") || text.includes("diner") || text.includes("lunch")) acts.add("eating");
  if (text.includes("play") || text.includes("joue") || text.includes("game") || text.includes("toy") || text.includes("parc")) acts.add("playing");
  if (text.includes("birthday") || text.includes("anniversaire") || text.includes("fete") || text.includes("party") || text.includes("noel") || text.includes("christmas")) acts.add("celebrating");
  if (text.includes("smile") || text.includes("sourire") || text.includes("laugh") || text.includes("rire") || text.includes("joy")) acts.add("laughing");
  if (text.includes("ski") || text.includes("snow") || text.includes("neige") || text.includes("glisse")) {
    acts.add("skiing");
    acts.add("winter sports");
  }
  if (text.includes("sleep") || text.includes("dort") || text.includes("sommeil") || text.includes("nap")) acts.add("sleeping");
  return Array.from(acts);
}

function deduceObjects(filename: string, albumName: string): string[] {
  const text = `${filename} ${albumName}`.toLowerCase();
  const objs = new Set<string>();
  if (text.includes("water") || text.includes("eau") || text.includes("sea") || text.includes("mer") || text.includes("lake") || text.includes("lac")) objs.add("sea");
  if (text.includes("beach") || text.includes("plage")) objs.add("beach");
  if (text.includes("mountain") || text.includes("montagne") || text.includes("alps") || text.includes("alpes") || text.includes("mont blanc")) objs.add("mountains");
  if (text.includes("nature") || text.includes("garden") || text.includes("jardin") || text.includes("tree") || text.includes("forest") || text.includes("foret")) objs.add("nature");
  if (text.includes("snow") || text.includes("neige")) objs.add("snow");
  if (text.includes("cake") || text.includes("gateau")) objs.add("cake");
  if (text.includes("car") || text.includes("voiture") || text.includes("auto")) objs.add("car");
  return Array.from(objs);
}

/**
 * Ensures `facets.categories` is populated from the index records so category facets always work.
 */
function ensureCategoryFacets(index: SearchIndexData): SearchIndexData {
  if (index.facets?.categories && index.facets.categories.length > 0) {
    return index;
  }

  const catMap = new Map<string, { slug: string; name: string; count: number }>();
  for (const r of index.records || []) {
    if (!r.categorySlug) continue;
    const existing = catMap.get(r.categorySlug);
    if (existing) {
      existing.count++;
    } else {
      catMap.set(r.categorySlug, {
        slug: r.categorySlug,
        name: r.categoryName || r.categorySlug,
        count: 1,
      });
    }
  }

  return {
    ...index,
    facets: {
      ...index.facets,
      categories: Array.from(catMap.values()).sort((a, b) => b.count - a.count),
    },
  };
}

async function buildDynamicSearchIndex(existingRecords?: MediaSearchRecord[]): Promise<SearchIndexData> {
  const portfolio = await scanPortfolioAssets(true);
  const registry = loadPersonRegistry();
  const visionTags = loadVisionTags();
  const visionObjectsMap = visionTags?.objects || visionTags || {};

  const existingMap = new Map<string, MediaSearchRecord>();
  if (existingRecords && Array.isArray(existingRecords)) {
    for (const r of existingRecords) {
      existingMap.set(r.id, r);
      if (r.filename) existingMap.set(r.filename, r);
    }
  }

  const records: MediaSearchRecord[] = [];
  const categoryCounts: Record<string, { name: string; count: number }> = {};
  const personCounts: Record<string, number> = {};
  const locationCounts: Record<string, { type: "country" | "city" | "place"; count: number }> = {};
  const seasonCounts: Record<Season, number> = { Spring: 0, Summer: 0, Autumn: 0, Winter: 0 };
  const yearCounts: Record<number, number> = {};
  const ageCounts: Record<string, number> = {};
  const activityCounts: Record<string, number> = {};
  const objectCounts: Record<string, number> = {};

  const allMedia: MediaItem[] = [];
  for (const cat of portfolio.categories || []) {
    for (const ev of cat.events || []) {
      allMedia.push(...(ev.items || []));
    }
  }

  for (const item of allMedia) {
    let itemYear = 2024;
    let itemMonth = 1;
    let itemDay: number | undefined = undefined;

    if (typeof item.timestamp === "number" && item.timestamp > 0) {
      const d = new Date(item.timestamp);
      if (!isNaN(d.getTime())) {
        itemYear = d.getFullYear();
        itemMonth = d.getMonth() + 1;
        itemDay = d.getDate();
      }
    } else if (item.date) {
      const parsed = Date.parse(item.date);
      if (!isNaN(parsed)) {
        const d = new Date(parsed);
        itemYear = d.getFullYear();
        itemMonth = d.getMonth() + 1;
        itemDay = d.getDate();
      } else {
        const parts = item.date.split("-");
        if (parts.length >= 1 && !isNaN(parseInt(parts[0], 10))) itemYear = parseInt(parts[0], 10);
        if (parts.length >= 2 && !isNaN(parseInt(parts[1], 10))) itemMonth = parseInt(parts[1], 10);
        if (parts.length >= 3 && !isNaN(parseInt(parts[2], 10))) itemDay = parseInt(parts[2], 10);
      }
    }

    const dateObj = new Date(itemYear, itemMonth - 1, itemDay || 1);
    const formattedDate = dateObj.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
      ...(itemDay ? { day: "numeric" } : {}),
    });
    const rawDate = `${itemYear}-${String(itemMonth).padStart(2, "0")}-${String(itemDay || 1).padStart(2, "0")}`;

    if (item.categorySlug) {
      categoryCounts[item.categorySlug] = {
        name: item.categoryName || item.categorySlug,
        count: (categoryCounts[item.categorySlug]?.count || 0) + 1,
      };
    }

    const season = computeSeason(itemMonth, item.eventTitle || "");
    seasonCounts[season] = (seasonCounts[season] || 0) + 1;
    yearCounts[itemYear] = (yearCounts[itemYear] || 0) + 1;

    const location = deduceLocation(item.eventTitle || "", item.categorySlug || "");
    if (location.city) {
      locationCounts[location.city] = {
        type: "city",
        count: (locationCounts[location.city]?.count || 0) + 1,
      };
    }
    if (location.country) {
      locationCounts[location.country] = {
        type: "country",
        count: (locationCounts[location.country]?.count || 0) + 1,
      };
    }

    const existing = existingMap.get(item.id) || existingMap.get(item.filename);
    const personsSet = new Set<string>(existing?.persons || []);
    if (registry?.photoAssignments) {
      const list = registry.photoAssignments[item.id] || registry.photoAssignments[item.filename];
      if (Array.isArray(list)) {
        list.forEach((p: string) => {
          const canonical = p === "Bibi" ? "Ruben" : p;
          personsSet.add(canonical);
        });
      }
    }
    const persons = Array.from(personsSet);
    persons.forEach((p) => {
      personCounts[p] = (personCounts[p] || 0) + 1;
    });

    const ages: PersonAgeRecord[] = [];
    const lowerEvent = (item.eventTitle || "").toLowerCase();
    if (lowerEvent.includes("ruben") || lowerEvent.includes("month_")) {
      const displayAge = computeRubenAge(itemYear, itemMonth);
      ages.push({
        person: "Ruben",
        displayAge,
        ageMonths: (itemYear - 2024) * 12 + (itemMonth - 3) + 1,
      });
      ageCounts[displayAge] = (ageCounts[displayAge] || 0) + 1;
    }

    const activities = Array.from(
      new Set([...(existing?.activities || []), ...deduceActivities(item.filename, item.eventTitle || "")])
    );
    activities.forEach((act) => {
      activityCounts[act] = (activityCounts[act] || 0) + 1;
    });

    const visionRaw = visionObjectsMap?.[item.filename] || visionObjectsMap?.[item.id];
    const visionList: string[] = Array.isArray(visionRaw) ? visionRaw : [];
    const objects = Array.from(
      new Set([...(existing?.objects || []), ...deduceObjects(item.filename, item.eventTitle || ""), ...visionList])
    );
    objects.forEach((obj) => {
      objectCounts[obj] = (objectCounts[obj] || 0) + 1;
    });

    const tokenSet = new Set<string>();
    tokenSet.add(item.type);
    if (item.categorySlug) tokenSet.add(item.categorySlug.toLowerCase());
    if (item.categoryName) tokenSet.add(item.categoryName.toLowerCase());
    persons.forEach((p) => tokenSet.add(p.toLowerCase()));
    if (location.country) tokenSet.add(location.country.toLowerCase());
    if (location.city) tokenSet.add(location.city.toLowerCase());
    tokenSet.add(season.toLowerCase());
    tokenSet.add(String(itemYear));
    ages.forEach((a) => {
      tokenSet.add(a.displayAge.toLowerCase());
      tokenSet.add(`${a.ageMonths}m`);
    });
    activities.forEach((a) => tokenSet.add(a.toLowerCase()));
    objects.forEach((o) => tokenSet.add(o.toLowerCase()));
    if (item.eventTitle) tokenSet.add(item.eventTitle.toLowerCase());
    tokenSet.add(item.filename.toLowerCase());

    records.push({
      id: item.id,
      filename: item.filename,
      title: item.title,
      src: item.src,
      thumbSrc: item.thumbSrc,
      type: item.type,
      categorySlug: item.categorySlug,
      categoryName: item.categoryName,
      eventId: item.eventId,
      eventTitle: item.eventTitle,
      rotation: item.rotation,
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
        rawDate,
      },
      ages,
      searchTokens: Array.from(tokenSet),
    });
  }

  const facets: SearchFacetOptions = {
    categories: Object.entries(categoryCounts)
      .map(([slug, val]) => ({ slug, name: val.name, count: val.count }))
      .sort((a, b) => b.count - a.count),
    persons: Object.entries(personCounts).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    locations: Object.entries(locationCounts).map(([name, val]) => ({ name, type: val.type, count: val.count })).sort((a, b) => b.count - a.count),
    seasons: (["Spring", "Summer", "Autumn", "Winter"] as Season[]).map((s) => ({ season: s, count: seasonCounts[s] || 0 })),
    years: Object.entries(yearCounts).map(([y, count]) => ({ year: parseInt(y, 10), count })).sort((a, b) => b.year - a.year),
    ages: Object.entries(ageCounts).map(([age, count]) => ({ age, count })).sort((a, b) => b.count - a.count),
    activities: Object.entries(activityCounts).map(([activity, count]) => ({ activity, count })).sort((a, b) => b.count - a.count),
    objects: Object.entries(objectCounts).map(([object, count]) => ({ object, count })).sort((a, b) => b.count - a.count),
  };

  const dynamicIndex: SearchIndexData = {
    version: "1.0",
    generatedAt: new Date().toISOString(),
    totalRecords: records.length,
    facets,
    records,
  };

  try {
    const dataDir = path.join(process.cwd(), "public", "data");
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const outPath = path.join(dataDir, "search-index.json");
    const tmpOut = `${outPath}.tmp.${Date.now()}`;
    fs.promises.writeFile(tmpOut, JSON.stringify(dynamicIndex, null, 2), "utf-8")
      .then(() => fs.promises.rename(tmpOut, outPath))
      .catch(() => {});
  } catch {}

  return dynamicIndex;
}

export function clearSearchIndexMemoryCache(): void {
  cachedIndex = null;
  lastLoadedTime = 0;
}

export async function getSearchIndex(forceRefresh = false): Promise<SearchIndexData | null> {
  const now = Date.now();
  const invalidatedAt = getSearchCacheInvalidatedAt();
  const mustReload = forceRefresh || (invalidatedAt > 0 && invalidatedAt > lastLoadedTime);

  if (!mustReload && cachedIndex && now - lastLoadedTime < 300000) {
    return cachedIndex;
  }

  const indexPath = findSearchIndexPath();
  if (indexPath && !mustReload) {
    try {
      const content = await fs.promises.readFile(indexPath, "utf-8");
      cachedIndex = ensureCategoryFacets(JSON.parse(content));
      lastLoadedTime = Date.now();
      return cachedIndex;
    } catch (err) {
      console.error("[search-index-loader] Error loading search index from disk:", err);
    }
  }

  try {
    const dynamicIndex = await buildDynamicSearchIndex(cachedIndex?.records);
    if (dynamicIndex && dynamicIndex.records.length > 0) {
      cachedIndex = ensureCategoryFacets(dynamicIndex);
      lastLoadedTime = Date.now();
      return cachedIndex;
    }
  } catch (err) {
    console.error("[search-index-loader] Error building dynamic search index:", err);
  }

  return cachedIndex;
}

/**
 * Builds the live vocabulary snapshot passed to Gemini so natural language queries map
 * accurately to real people, categories, AI-generated tags, activities, and albums.
 */
export function buildLibraryVocabulary(index: SearchIndexData): LibraryVocabulary {
  const registry = loadPersonRegistry();
  const categoryConfigs = loadCategoryConfigs();
  const configDescBySlug = new Map(categoryConfigs.map((c) => [c.slug, c.description]));

  const registryByName = new Map<string, { aliases?: string[]; relation?: string }>();
  if (Array.isArray(registry?.persons)) {
    for (const p of registry.persons) {
      if (p?.name) {
        registryByName.set(String(p.name).toLowerCase(), {
          aliases: Array.isArray(p.aliases) ? p.aliases : undefined,
          relation: typeof p.relation === "string" ? p.relation : undefined,
        });
      }
    }
  }

  const categoriesMap = new Map<string, { slug: string; name: string; description?: string }>();
  for (const cfg of categoryConfigs) {
    categoriesMap.set(cfg.slug, {
      slug: cfg.slug,
      name: cfg.name,
      description: cfg.description,
    });
  }
  for (const c of index.facets?.categories || []) {
    if (!categoriesMap.has(c.slug)) {
      categoriesMap.set(c.slug, {
        slug: c.slug,
        name: c.name,
        description: configDescBySlug.get(c.slug),
      });
    }
  }

  const persons = (index.facets?.persons || []).map((p) => {
    const meta = registryByName.get(p.name.toLowerCase());
    return {
      name: p.name,
      aliases: meta?.aliases,
      relation: meta?.relation,
    };
  });

  const albumTitles = Array.from(
    new Set((index.records || []).map((r) => r.eventTitle).filter(Boolean))
  );

  return {
    categories: Array.from(categoriesMap.values()),
    persons,
    locations: (index.facets?.locations || []).map((l) => l.name),
    seasons: ["Spring", "Summer", "Autumn", "Winter"],
    years: (index.facets?.years || []).map((y) => y.year),
    ages: (index.facets?.ages || []).map((a) => a.age),
    activities: (index.facets?.activities || []).map((a) => a.activity),
    objects: (index.facets?.objects || []).map((o) => o.object),
    albumTitles,
  };
}
