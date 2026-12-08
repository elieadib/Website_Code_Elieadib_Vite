import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";
import { NaturalLanguageInterpretation, SearchFilterCriteria, Season } from "./search-types";

export interface LibraryVocabulary {
  categories: { slug: string; name: string; description?: string }[];
  persons: { name: string; aliases?: string[]; relation?: string }[];
  locations: string[];
  seasons: Season[];
  years: number[];
  ages: string[];
  activities: string[];
  objects: string[];
  albumTitles: string[];
}

interface CacheEntry {
  interpretation: NaturalLanguageInterpretation;
  expiresAt: number;
}

const NL_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;
const interpretationCache = new Map<string, CacheEntry>();

let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiSearchError(
      "MISSING_API_KEY",
      "Gemini API key is not configured on the server. Using local smart search instead.",
      503
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedClient;
}

export class GeminiSearchError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 500) {
    super(message);
    this.name = "GeminiSearchError";
    this.code = code;
    this.status = status;
  }
}

const VALID_SEASONS = new Set<Season>(["Spring", "Summer", "Autumn", "Winter"]);

function buildPrompt(query: string, vocab: LibraryVocabulary): string {
  const personLines = vocab.persons
    .map((p) => {
      const details = [
        p.relation ? `relation: ${p.relation}` : "",
        p.aliases && p.aliases.length > 0 ? `aliases: ${p.aliases.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      return details ? `- ${p.name} (${details})` : `- ${p.name}`;
    })
    .join("\n");

  const categoryLines = vocab.categories
    .map((c) => `- slug="${c.slug}" name="${c.name}"${c.description ? ` (${c.description})` : ""}`)
    .join("\n");

  return [
    `User query: "${query}"`,
    "",
    "Library Vocabulary (ONLY select canonical values from these lists when mapping to structured fields):",
    "",
    "Categories:",
    categoryLines || "- none",
    "",
    "People (facial recognition roster):",
    personLines || "- none",
    "",
    `Locations: ${vocab.locations.join(", ") || "none"}`,
    `Seasons: ${vocab.seasons.join(", ")}`,
    `Years in library: ${vocab.years.join(", ") || "none"}`,
    `Age milestones: ${vocab.ages.join(", ") || "none"}`,
    `AI-detected activities: ${vocab.activities.join(", ") || "none"}`,
    `AI-detected object/scene tags: ${vocab.objects.join(", ") || "none"}`,
    `Album titles: ${vocab.albumTitles.slice(0, 60).join(" | ") || "none"}`,
  ].join("\n");
}

const SYSTEM_INSTRUCTION = `You are a semantic search query interpreter for a private family photo & video archive.
Your job is to translate a user's natural language query (in English or French) into structured search filters grounded strictly in the provided Library Vocabulary (people, categories, AI-detected object/scene tags, AI-detected activities, locations, seasons, dates, ages, and album titles).

Rules:
1. Map descriptive concepts and synonyms to the closest matching AI-detected tags and activities from the Library Vocabulary!
   - Example: "animals" / "wildlife" -> objects matching available animals in the list (e.g., ["bird", "bear", "sheep", "cow", "elephant", "giraffe", "horse"]).
   - Example: "snowy slopes" / "winter trip" -> activities ["skiing", "winter sports"], objects ["snow", "skis", "snowboard"], seasons ["Winter"].
   - Example: "ocean" / "seaside" / "by the water" -> objects ["beach", "sea", "boat", "surfboard"], activities ["swimming"].
   - Example: "food" / "dinner" / "meal" -> objects like ["dining table", "bowl", "bottle", "cup", "wine glass", "banana", "broccoli", "orange", "apple", "hot dog"].
   - Example: "mountain trek" / "alps hike" -> activities ["hiking", "walking"], objects ["mountains", "nature", "trees", "backpack"].
2. Map family relationships & nicknames to exact canonical Person names from the roster:
   - "baby" / "grandson" / "bibi" -> "Ruben"
   - "mom" / "maman" -> "Melissa"
   - "dad" / "papa" -> "Thomas"
   - "grandma" / "mamie" -> "Nicole" (or include "Helene Dib" with personMatchMode="any" if general)
   - "grandpa" / "papy" -> "Elie" (or include "Lino" with personMatchMode="any" if general)
   - "friends" -> "School Friend" / "Alexandra Marinakis" / "Dave Harbath" depending on context (use personMatchMode="any" if plural/general).
   - Use personMatchMode="all" when the user wants people TOGETHER ("Melissa and Elie", "with Nicole"), and personMatchMode="any" when the user says "or" or uses a group role ("grandparents", "friends").
3. Set categorySlugs ONLY when the user mentions a category concept (e.g. "kids photos", "vacation videos", "travel photos", "family trips", "drone footage").
4. Set mediaType to "photo" if user specifically asks for photos/pictures/portraits, "video" if user asks for videos/clips/movies/footage, otherwise "all".
5. Handle dates & ranges:
   - Specific year -> years: [2024]
   - Decade or range ("in the 2000s", "before 2020", "recent") -> yearFrom / yearTo.
   - Month names -> months (1-12).
6. Handle group size:
   - "solo" / "alone" -> minPersonCount: 1, maxPersonCount: 1
   - "group photo" / "everyone together" -> minPersonCount: 3
   - "couple" / "two people" -> minPersonCount: 2
7. Only put words into "keywords" if they refer to a specific album title, event, or term NOT already captured by the structured fields. Never put filler words ("photos", "show me", "with", "of", "the", "in") into keywords!
8. Write a brief, friendly 1-sentence "explanation" describing what you are searching for (max 18 words).`;

function sanitizeCriteria(raw: any, vocab: LibraryVocabulary): SearchFilterCriteria {
  const personLookup = new Map(vocab.persons.map((p) => [p.name.toLowerCase(), p.name]));
  const categoryLookup = new Map(vocab.categories.map((c) => [c.slug.toLowerCase(), c.slug]));
  const locationLookup = new Map(vocab.locations.map((l) => [l.toLowerCase(), l]));
  const activityLookup = new Map(vocab.activities.map((a) => [a.toLowerCase(), a]));
  const objectLookup = new Map(vocab.objects.map((o) => [o.toLowerCase(), o]));
  const ageLookup = new Map(vocab.ages.map((a) => [a.toLowerCase(), a]));

  const pickStrings = (arr: unknown, lookup?: Map<string, string>): string[] => {
    if (!Array.isArray(arr)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of arr) {
      if (typeof item !== "string") continue;
      const trimmed = item.trim();
      if (!trimmed) continue;
      const resolved = lookup ? lookup.get(trimmed.toLowerCase()) : trimmed;
      if (resolved && !seen.has(resolved.toLowerCase())) {
        seen.add(resolved.toLowerCase());
        out.push(resolved);
      }
    }
    return out;
  };

  const criteria: SearchFilterCriteria = {};

  const mediaType = raw?.mediaType;
  if (mediaType === "photo" || mediaType === "video" || mediaType === "all") {
    criteria.mediaType = mediaType;
  }

  const categorySlugs = pickStrings(raw?.categorySlugs, categoryLookup);
  if (categorySlugs.length > 0) criteria.categorySlugs = categorySlugs;

  const persons = pickStrings(raw?.persons, personLookup);
  if (persons.length > 0) criteria.persons = persons;

  if (raw?.personMatchMode === "any" || raw?.personMatchMode === "all") {
    criteria.personMatchMode = raw.personMatchMode;
  }

  const locations = pickStrings(raw?.locations, locationLookup);
  if (locations.length > 0) criteria.locations = locations;

  if (Array.isArray(raw?.seasons)) {
    const seasons = raw.seasons
      .filter((s: unknown): s is Season => typeof s === "string" && VALID_SEASONS.has(s as Season));
    if (seasons.length > 0) {
      criteria.seasons = Array.from(new Set(seasons));
    }
  }

  if (Array.isArray(raw?.years)) {
    const years = raw.years
      .map((y: unknown) => (typeof y === "number" ? Math.round(y) : parseInt(String(y), 10)))
      .filter((y: number) => Number.isFinite(y) && y >= 1950 && y <= 2100);
    if (years.length > 0) {
      criteria.years = Array.from(new Set(years));
    }
  }

  if (typeof raw?.yearFrom === "number" && raw.yearFrom >= 1950 && raw.yearFrom <= 2100) {
    criteria.yearFrom = Math.round(raw.yearFrom);
  }
  if (typeof raw?.yearTo === "number" && raw.yearTo >= 1950 && raw.yearTo <= 2100) {
    criteria.yearTo = Math.round(raw.yearTo);
  }

  if (Array.isArray(raw?.months)) {
    const months = raw.months
      .map((m: unknown) => (typeof m === "number" ? Math.round(m) : parseInt(String(m), 10)))
      .filter((m: number) => Number.isFinite(m) && m >= 1 && m <= 12);
    if (months.length > 0) {
      criteria.months = Array.from(new Set(months));
    }
  }

  const ages = pickStrings(raw?.ages, ageLookup);
  if (ages.length > 0) criteria.ages = ages;

  const activities = pickStrings(raw?.activities, activityLookup);
  if (activities.length > 0) criteria.activities = activities;

  const objects = pickStrings(raw?.objects, objectLookup);
  if (objects.length > 0) criteria.objects = objects;

  if (typeof raw?.minPersonCount === "number" && raw.minPersonCount > 0) {
    criteria.minPersonCount = Math.round(raw.minPersonCount);
  }
  if (typeof raw?.maxPersonCount === "number" && raw.maxPersonCount > 0) {
    criteria.maxPersonCount = Math.round(raw.maxPersonCount);
  }

  const keywords = pickStrings(raw?.keywords);
  if (keywords.length > 0) criteria.keywords = keywords;

  return criteria;
}

export async function parseNaturalLanguageQueryWithGemini(
  query: string,
  vocab: LibraryVocabulary
): Promise<NaturalLanguageInterpretation> {
  const normalizedKey = query.trim().toLowerCase().replace(/\s+/g, " ");
  const now = Date.now();
  const cached = interpretationCache.get(normalizedKey);
  if (cached && cached.expiresAt > now) {
    return cached.interpretation;
  }

  const ai = getGeminiClient();

  try {
    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: buildPrompt(query.trim(), vocab),
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            explanation: {
              type: Type.STRING,
              description: "Brief 1-sentence human-friendly summary of how the query was interpreted.",
            },
            mediaType: {
              type: Type.STRING,
              description: 'Media type filter: "all", "photo", or "video".',
            },
            categorySlugs: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Matching category slugs from the provided vocabulary.",
            },
            persons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Canonical person names from the provided roster.",
            },
            personMatchMode: {
              type: Type.STRING,
              description: '"all" for people together in the same photo, or "any" for OR matching.',
            },
            locations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Matching country or city names from the provided vocabulary.",
            },
            seasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Matching seasons from ["Spring", "Summer", "Autumn", "Winter"].',
            },
            years: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
              description: "Specific 4-digit years mentioned or implied.",
            },
            yearFrom: {
              type: Type.INTEGER,
              description: "Optional start year for a date range (e.g. 2000 for 2000s).",
            },
            yearTo: {
              type: Type.INTEGER,
              description: "Optional end year for a date range (e.g. 2009 for 2000s).",
            },
            months: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
              description: "Specific months (1-12).",
            },
            ages: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Matching age milestones from the vocabulary.",
            },
            activities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Matching AI-detected activity tags from the vocabulary.",
            },
            objects: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Matching AI-detected object or scene tags from the vocabulary.",
            },
            minPersonCount: {
              type: Type.INTEGER,
              description: "Optional minimum number of people in the shot (e.g. 3 for group photos).",
            },
            maxPersonCount: {
              type: Type.INTEGER,
              description: "Optional maximum number of people in the shot (e.g. 1 for solo portraits).",
            },
            keywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Specific album names or remaining high-signal descriptive keywords.",
            },
          },
          required: ["explanation", "mediaType"],
        },
      },
    });

    const rawText = (response.text ?? "").trim();
    if (!rawText) {
      throw new GeminiSearchError("EMPTY_RESPONSE", "AI search returned an empty response.", 502);
    }

    const parsed = JSON.parse(rawText);
    const criteria = sanitizeCriteria(parsed, vocab);
    const explanation =
      typeof parsed?.explanation === "string" && parsed.explanation.trim()
        ? parsed.explanation.trim()
        : `Searching for "${query.trim()}"`;

    const interpretation: NaturalLanguageInterpretation = {
      query: query.trim(),
      explanation,
      criteria,
      engine: "gemini",
    };

    // LRU-style eviction
    if (interpretationCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = interpretationCache.keys().next().value;
      if (oldestKey) interpretationCache.delete(oldestKey);
    }
    interpretationCache.set(normalizedKey, {
      interpretation,
      expiresAt: now + NL_CACHE_TTL_MS,
    });

    return interpretation;
  } catch (err: any) {
    if (err instanceof GeminiSearchError) {
      throw err;
    }

    const status = err?.status || err?.code || 500;
    const message = err?.message || "Failed to interpret search query with AI.";

    if (status === 403 || message.includes("PERMISSION_DENIED") || message.includes("API_KEY_INVALID")) {
      throw new GeminiSearchError(
        "API_KEY_INVALID",
        "Gemini API key is invalid or unauthorized. Please check Settings > Secrets.",
        403
      );
    }
    if (status === 429 || message.includes("RESOURCE_EXHAUSTED")) {
      throw new GeminiSearchError(
        "QUOTA_EXCEEDED",
        "AI search quota reached temporarily. Using local smart search in the meantime.",
        429
      );
    }

    throw new GeminiSearchError("GEMINI_ERROR", message, 502);
  }
}
