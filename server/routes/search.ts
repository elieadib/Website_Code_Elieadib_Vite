import { Hono } from "hono";
import fs from "fs";
import path from "path";
import type { SearchFilterCriteria, Season } from "@/lib/search-types";
import { parseCriteriaFromQuery, searchAndScoreMediaRecords } from "@/lib/search-engine";
import {
  getSearchIndex,
  clearSearchIndexMemoryCache,
  buildLibraryVocabulary,
} from "@/lib/search-index-loader";
import { parseNaturalLanguageQueryWithGemini, GeminiSearchError } from "@/lib/gemini";

const searchRoutes = new Hono();

let isSearchIndexForkRunning = false;

// ============================================================
// GET /api/search
// ============================================================
searchRoutes.get("/", async (c) => {
  const forceRefresh = c.req.query("refresh") === "true";
  if (forceRefresh) {
    clearSearchIndexMemoryCache();
    if (!isSearchIndexForkRunning) {
      try {
        const scriptPath = path.join(process.cwd(), "scripts", "generate-search-index.js");
        if (fs.existsSync(scriptPath)) {
          const { fork } = await import("child_process");
          isSearchIndexForkRunning = true;
          const child = fork(scriptPath, [], { stdio: "ignore" });
          child.on("exit", () => {
            isSearchIndexForkRunning = false;
          });
          child.on("error", () => {
            isSearchIndexForkRunning = false;
          });
        }
      } catch (err) {
        isSearchIndexForkRunning = false;
        console.error("[api/search] Failed to regenerate search index on refresh:", err);
      }
    }
  }

  const query = c.req.query("q") || "";
  const category = c.req.query("category");
  const person = c.req.query("person");
  const country = c.req.query("country");
  const city = c.req.query("city");
  const season = (c.req.query("season") as Season | undefined) || null;
  const year = c.req.query("year");
  const month = c.req.query("month");
  const age = c.req.query("age");
  const activity = c.req.query("activity");
  const object = c.req.query("object");
  const mediaType = (c.req.query("mediaType") as "all" | "photo" | "video" | undefined) || null;

  const index = await getSearchIndex(forceRefresh);

  if (!index) {
    return c.json({
      version: "1.0",
      generatedAt: new Date().toISOString(),
      totalRecords: 0,
      total: 0,
      facets: {
        categories: [],
        persons: [],
        locations: [],
        seasons: [],
        years: [],
        ages: [],
        activities: [],
        objects: [],
      },
      records: [],
      message: "Search index not yet generated",
    });
  }

  const {
    criteria: parsedCriteria,
    tokens: rawTokens,
    isStructuredSemicolon,
  } = parseCriteriaFromQuery(query, index);

  const effectiveCriteria: SearchFilterCriteria = {
    ...parsedCriteria,
    mediaType: mediaType && mediaType !== "all" ? mediaType : parsedCriteria.mediaType || "all",
  };

  if (category) {
    effectiveCriteria.categorySlugs = Array.from(
      new Set([...(effectiveCriteria.categorySlugs || []), category])
    );
  }
  if (person) {
    effectiveCriteria.persons = Array.from(
      new Set([...(effectiveCriteria.persons || []), person])
    );
  }
  if (country) effectiveCriteria.country = country;
  if (city) effectiveCriteria.city = city;
  if (season) effectiveCriteria.season = season;
  if (year) {
    const parsedYear = parseInt(year, 10);
    if (!Number.isNaN(parsedYear)) effectiveCriteria.year = parsedYear;
  }
  if (month) {
    const parsedMonth = parseInt(month, 10);
    if (!Number.isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12) {
      effectiveCriteria.month = parsedMonth;
    }
  }
  if (age) effectiveCriteria.age = age;
  if (activity) {
    effectiveCriteria.activities = Array.from(
      new Set([...(effectiveCriteria.activities || []), activity])
    );
  }
  if (object) {
    effectiveCriteria.objects = Array.from(
      new Set([...(effectiveCriteria.objects || []), object])
    );
  }

  const isSearchActive =
    Boolean(query.trim()) ||
    Boolean(category) ||
    Boolean(person) ||
    Boolean(country) ||
    Boolean(city) ||
    Boolean(season) ||
    Boolean(year) ||
    Boolean(month) ||
    Boolean(age) ||
    Boolean(activity) ||
    Boolean(object) ||
    Boolean(mediaType && mediaType !== "all");

  const scored = isSearchActive
    ? searchAndScoreMediaRecords(index.records, effectiveCriteria, {
        strictTokens: isStructuredSemicolon ? rawTokens : undefined,
      })
    : index.records.map((record) => ({
        record,
        score: 0,
        matchedReasons: [],
        matchedTags: [],
      }));

  return c.json({
    version: index.version || "1.0",
    generatedAt: index.generatedAt || new Date().toISOString(),
    totalRecords: index.totalRecords || index.records.length,
    total: scored.length,
    facets: index.facets,
    records: scored.map((s) => s.record),
    activeCriteria: effectiveCriteria,
    rawTokens,
  });
});

// ============================================================
// POST /api/search/natural
// ============================================================
interface NaturalSearchRequestBody {
  query?: string;
  filters?: Partial<SearchFilterCriteria>;
}

function mergeCriteria(
  aiCriteria: SearchFilterCriteria,
  manualFilters?: Partial<SearchFilterCriteria>
): SearchFilterCriteria {
  if (!manualFilters) return aiCriteria;

  const mergeList = (a?: string[], b?: string[]) => {
    const out = Array.from(new Set([...(a || []), ...(b || [])].filter(Boolean)));
    return out.length > 0 ? out : undefined;
  };

  return {
    ...aiCriteria,
    mediaType:
      manualFilters.mediaType && manualFilters.mediaType !== "all"
        ? manualFilters.mediaType
        : aiCriteria.mediaType || "all",
    categorySlugs: mergeList(aiCriteria.categorySlugs, manualFilters.categorySlugs),
    persons: mergeList(aiCriteria.persons, manualFilters.persons),
    personMatchMode:
      manualFilters.persons && manualFilters.persons.length > 0
        ? "all"
        : aiCriteria.personMatchMode,
    locations: mergeList(aiCriteria.locations, manualFilters.locations),
    country: manualFilters.country || aiCriteria.country,
    city: manualFilters.city || aiCriteria.city,
    season: manualFilters.season || aiCriteria.season,
    seasons: manualFilters.season ? [manualFilters.season] : aiCriteria.seasons,
    year: manualFilters.year || aiCriteria.year,
    years: manualFilters.year ? [manualFilters.year] : aiCriteria.years,
    age: manualFilters.age || aiCriteria.age,
    ages: manualFilters.age ? [manualFilters.age] : aiCriteria.ages,
    activities: mergeList(aiCriteria.activities, manualFilters.activities),
    objects: mergeList(aiCriteria.objects, manualFilters.objects),
  };
}

searchRoutes.post("/natural", async (c) => {
  try {
    const body = (await c.req.json().catch(() => ({}))) as NaturalSearchRequestBody;
    const query = typeof body.query === "string" ? body.query.trim() : "";

    if (!query) {
      return c.json({ error: "Please provide a search query." }, 400);
    }

    if (query.length > 300) {
      return c.json({ error: "Search query is too long (max 300 characters)." }, 400);
    }

    const index = await getSearchIndex(false);
    if (!index) {
      return c.json({ error: "Search index is not ready yet." }, 503);
    }

    const vocab = buildLibraryVocabulary(index);
    const interpretation = await parseNaturalLanguageQueryWithGemini(query, vocab);
    const mergedCriteria = mergeCriteria(interpretation.criteria, body.filters);
    const scored = searchAndScoreMediaRecords(index.records, mergedCriteria);

    const matchesById: Record<
      string,
      { score: number; matchedReasons: string[]; matchedTags: string[] }
    > = {};
    for (const item of scored) {
      matchesById[item.record.id] = {
        score: item.score,
        matchedReasons: item.matchedReasons,
        matchedTags: item.matchedTags,
      };
    }

    return c.json({
      interpretation,
      effectiveCriteria: mergedCriteria,
      total: scored.length,
      records: scored.map((s) => s.record),
      matchesById,
    });
  } catch (err: any) {
    if (err instanceof GeminiSearchError) {
      return c.json({ error: err.message, code: err.code }, err.status as any);
    }

    console.error("[api/search/natural] Unexpected error:", err);
    return c.json({ error: "Failed to process natural language search." }, 500);
  }
});

export default searchRoutes;
