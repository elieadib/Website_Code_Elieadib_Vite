import {
  MediaSearchRecord,
  SearchIndexData,
  SearchFilterCriteria,
  Season,
  ScoredSearchResult,
  NaturalLanguageInterpretation,
} from "./search-types";

/**
 * Normalizes string for case-insensitive and accent-insensitive comparison.
 */
export function normalize(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Splits query string by semicolons, commas, or quotes.
 * Supports legacy structured syntax: '"Ruben"; "France"; "Chelles"; "3 months old"'
 */
export function parseSearchTokens(input: string): string[] {
  if (!input || !input.trim()) return [];

  if (input.includes(";")) {
    return input
      .split(";")
      .map((part) => part.replace(/^["'\s]+|["'\s]+$/g, "").trim())
      .filter((part) => part.length > 0);
  }

  const tokens: string[] = [];
  const regex = /"([^"]+)"|'([^']+)'|([^\s,!?.;:]+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    const token = match[1] || match[2] || match[3];
    if (token && token.trim()) {
      tokens.push(token.trim());
    }
  }

  return tokens;
}

export const FAMILY_CANONICAL_MAP: Record<string, string> = {
  ruben: "Ruben",
  bibi: "Ruben",
  baby: "Ruben",
  bebe: "Ruben",
  grandson: "Ruben",
  thomas: "Thomas",
  papa: "Thomas",
  daddy: "Thomas",
  father: "Thomas",
  melissa: "Melissa",
  mom: "Melissa",
  mommy: "Melissa",
  maman: "Melissa",
  mother: "Melissa",
  nicole: "Nicole",
  mamie: "Nicole",
  grandma: "Nicole",
  grandmother: "Nicole",
  alicia: "Alicia",
  eva: "Eva",
  lino: "Lino",
  elie: "Elie",
  papy: "Elie",
  grandpa: "Elie",
  grandfather: "Elie",
  "grand-pere": "Elie",
  helene: "Helene Dib",
  "helene dib": "Helene Dib",
  alexandra: "Alexandra Marinakis",
  "alexandra marinakis": "Alexandra Marinakis",
  dave: "Dave Harbath",
  "dave harbath": "Dave Harbath",
  "school friend": "School Friend",
  "school friends": "School Friend",
  copine: "School Friend",
  amie: "School Friend",
  lola: "Lola Marques",
  "lola marques": "Lola Marques",
  melanie: "Melanie Marques",
  "melanie marques": "Melanie Marques",
  yann: "Yann Lecoq",
  "yann lecoq": "Yann Lecoq",
  celine: "Celine Marques",
  "celine marques": "Celine Marques",
};

const STOP_WORDS = new Set([
  // English filler & grammar words
  "a", "an", "the", "of", "in", "on", "at", "to", "for", "with", "by", "from",
  "and", "or", "as", "is", "are", "was", "were", "be", "been", "being",
  "me", "my", "our", "us", "i", "we", "you", "your",
  "show", "find", "search", "get", "give", "see", "view", "look", "looking", "want", "please",
  "all", "any", "some", "every", "most", "many", "few", "more", "very", "really",
  "during", "around", "near", "next", "over", "under", "into", "out", "up", "down", "about",
  "where", "when", "who", "what", "which", "that", "this", "these", "those", "their", "there", "here",
  "memories", "memory", "moments", "moment", "album", "albums", "collection", "collections",
  "shot", "shots", "taken", "captured", "wearing", "holding", "having", "doing", "going",
  "family", "trip", "trips", "day", "days", "time", "times", "fun", "nice", "good", "best", "favorite", "happy",
  // French filler words
  "de", "du", "des", "la", "le", "les", "et", "ou", "avec", "dans", "sur", "en", "au", "aux",
  "pour", "par", "un", "une", "mes", "nos", "mon", "ma", "montre", "moi", "trouve", "chercher",
  "souvenirs", "souvenir", "famille",
]);

const PHOTO_CUE_WORDS = new Set([
  "photo", "photos", "picture", "pictures", "pic", "pics", "image", "images",
  "snapshot", "snapshots", "portrait", "portraits", "selfie", "selfies", "still", "stills",
]);

const VIDEO_CUE_WORDS = new Set([
  "video", "videos", "clip", "clips", "movie", "movies", "film", "films",
  "footage", "recording", "recordings", "drone",
]);

const CATEGORY_PHRASES: { phrases: string[]; slug: string }[] = [
  {
    slug: "kids-photos",
    phrases: ["kids photos", "kid photos", "children photos", "child photos", "baby photos", "kids pictures"],
  },
  {
    slug: "kids-videos",
    phrases: ["kids videos", "kid videos", "children videos", "child videos", "baby videos", "kids clips"],
  },
  {
    slug: "vacation-photos",
    phrases: ["vacation photos", "travel photos", "holiday photos", "holidays photos", "vacation pictures", "vacances photos"],
  },
  {
    slug: "vacation-videos",
    phrases: ["vacation videos", "travel videos", "holiday videos", "drone footage", "drone videos", "road trip videos"],
  },
];

// Multi-word AI tags, activities, people, and places to extract before single-word splitting
const MULTI_WORD_PHRASES = [
  "teddy bear",
  "dining table",
  "potted plant",
  "baseball glove",
  "baseball bat",
  "cell phone",
  "fire hydrant",
  "traffic light",
  "wine glass",
  "hot dog",
  "winter sports",
  "school activities",
  "cutting cake",
  "school friend",
  "school friends",
  "helene dib",
  "alexandra marinakis",
  "dave harbath",
  "lola marques",
  "melanie marques",
  "yann lecoq",
  "celine marques",
  "tour du mont blanc",
  "mont blanc",
  "les arcs",
  "grand-pere",
  "living room",
  "group photo",
  "group photos",
  "road trip",
];

// Concept expansions mapping everyday descriptive words to actual AI vision tags & activities
const CONCEPT_EXPANSIONS: Record<
  string,
  { objects?: string[]; activities?: string[]; seasons?: Season[]; categorySlugs?: string[] }
> = {
  animal: { objects: ["bird", "bear", "sheep", "cow", "elephant", "giraffe", "horse", "dog", "cat"] },
  animals: { objects: ["bird", "bear", "sheep", "cow", "elephant", "giraffe", "horse", "dog", "cat"] },
  wildlife: { objects: ["bird", "bear", "sheep", "cow", "elephant", "giraffe", "horse"] },
  zoo: { objects: ["elephant", "giraffe", "bear", "bird"] },
  farm: { objects: ["cow", "sheep", "horse"] },
  food: {
    objects: [
      "dining table", "bowl", "bottle", "cup", "wine glass", "fork", "knife",
      "banana", "broccoli", "orange", "apple", "hot dog", "cake",
    ],
  },
  meal: { objects: ["dining table", "bowl", "bottle", "cup", "wine glass", "fork", "knife"] },
  dinner: { objects: ["dining table", "bowl", "bottle", "wine glass", "fork", "knife"] },
  lunch: { objects: ["dining table", "bowl", "bottle", "cup"] },
  restaurant: { objects: ["dining table", "chair", "bottle", "wine glass", "cup"] },
  eating: { objects: ["dining table", "bowl", "fork", "knife", "banana", "apple", "hot dog", "cake"] },
  drinks: { objects: ["bottle", "cup", "wine glass"] },
  fruit: { objects: ["banana", "orange", "apple"] },
  ski: { activities: ["skiing", "winter sports"], objects: ["skis", "snow", "snowboard"] },
  skiing: { activities: ["skiing", "winter sports"], objects: ["skis", "snow", "snowboard"] },
  skis: { activities: ["skiing", "winter sports"], objects: ["skis", "snow"] },
  snowboard: { activities: ["skiing", "winter sports"], objects: ["snowboard", "snow"] },
  snowboarding: { activities: ["skiing", "winter sports"], objects: ["snowboard", "snow"] },
  snow: { objects: ["snow", "skis", "snowboard"], activities: ["skiing", "winter sports"] },
  snowy: { objects: ["snow", "skis", "snowboard"], activities: ["skiing", "winter sports"] },
  slopes: { activities: ["skiing", "winter sports"], objects: ["skis", "snow", "mountains"] },
  hike: { activities: ["hiking", "walking"], objects: ["mountains", "nature", "trees", "backpack"] },
  hiking: { activities: ["hiking", "walking"], objects: ["mountains", "nature", "trees", "backpack"] },
  trek: { activities: ["hiking", "walking"], objects: ["mountains", "nature", "trees", "backpack"] },
  trekking: { activities: ["hiking", "walking"], objects: ["mountains", "nature", "trees", "backpack"] },
  walk: { activities: ["walking", "hiking"] },
  walking: { activities: ["walking", "hiking"] },
  mountain: { objects: ["mountains", "nature", "trees"] },
  mountains: { objects: ["mountains", "nature", "trees"] },
  montagne: { objects: ["mountains", "nature", "trees"] },
  alps: { objects: ["mountains", "nature", "trees"], activities: ["hiking", "skiing"] },
  nature: { objects: ["nature", "trees", "mountains", "potted plant", "bird"] },
  outdoor: { objects: ["nature", "trees", "mountains", "bench", "beach", "sea", "kite"] },
  outdoors: { objects: ["nature", "trees", "mountains", "bench", "beach", "sea", "kite"] },
  forest: { objects: ["trees", "nature"] },
  tree: { objects: ["trees", "nature"] },
  trees: { objects: ["trees", "nature"] },
  plant: { objects: ["potted plant", "trees", "nature"] },
  plants: { objects: ["potted plant", "trees", "nature"] },
  beach: { objects: ["beach", "sea", "umbrella", "surfboard", "boat"], activities: ["swimming"] },
  plage: { objects: ["beach", "sea", "umbrella", "surfboard"], activities: ["swimming"] },
  ocean: { objects: ["sea", "beach", "boat", "surfboard"], activities: ["swimming"] },
  sea: { objects: ["sea", "beach", "boat", "surfboard"] },
  mer: { objects: ["sea", "beach", "boat"] },
  water: { objects: ["sea", "beach", "boat", "surfboard"], activities: ["swimming"] },
  swim: { activities: ["swimming"], objects: ["sea", "beach"] },
  swimming: { activities: ["swimming"], objects: ["sea", "beach"] },
  boat: { objects: ["boat", "sea"] },
  boats: { objects: ["boat", "sea"] },
  sailing: { objects: ["boat", "sea"] },
  surf: { objects: ["surfboard", "sea", "beach"] },
  party: { activities: ["celebrating", "ceremony", "cutting cake", "halloween"] },
  celebration: { activities: ["celebrating", "ceremony", "cutting cake"] },
  celebrating: { activities: ["celebrating", "ceremony", "cutting cake"] },
  birthday: { activities: ["celebrating", "cutting cake"] },
  cake: { activities: ["cutting cake", "celebrating"] },
  wedding: { activities: ["ceremony", "celebrating"] },
  ceremony: { activities: ["ceremony"] },
  school: { activities: ["school activities"] },
  halloween: { activities: ["halloween"] },
  play: { activities: ["playing"], objects: ["teddy bear", "kite", "skateboard", "baseball glove"] },
  playing: { activities: ["playing"], objects: ["teddy bear", "kite", "skateboard", "baseball glove"] },
  toy: { objects: ["teddy bear", "kite", "skateboard"] },
  toys: { objects: ["teddy bear", "kite", "skateboard"] },
  indoor: { objects: ["couch", "bed", "chair", "dining table", "potted plant", "vase", "remote"] },
  indoors: { objects: ["couch", "bed", "chair", "dining table", "potted plant", "vase", "remote"] },
  home: { objects: ["couch", "bed", "chair", "dining table", "potted plant", "vase"] },
  furniture: { objects: ["couch", "bed", "chair", "dining table", "bench"] },
  vehicle: { objects: ["car", "truck", "airplane", "boat", "train", "bicycle"] },
  vehicles: { objects: ["car", "truck", "airplane", "boat", "train", "bicycle"] },
  transport: { objects: ["car", "truck", "airplane", "boat", "train", "bicycle"] },
  flight: { objects: ["airplane"] },
  plane: { objects: ["airplane"] },
  bike: { objects: ["bicycle"] },
  cycling: { objects: ["bicycle"] },
  sports: { activities: ["skiing", "winter sports"], objects: ["skis", "snowboard", "skateboard", "surfboard", "baseball glove", "baseball bat"] },
  vacation: { categorySlugs: ["vacation-photos", "vacation-videos"] },
  vacations: { categorySlugs: ["vacation-photos", "vacation-videos"] },
  travel: { categorySlugs: ["vacation-photos", "vacation-videos"] },
  holiday: { categorySlugs: ["vacation-photos", "vacation-videos"] },
  holidays: { categorySlugs: ["vacation-photos", "vacation-videos"] },
  kids: { categorySlugs: ["kids-photos", "kids-videos"] },
  children: { categorySlugs: ["kids-photos", "kids-videos"] },
};

const MONTHS_MAP: Record<string, number> = {
  january: 1, jan: 1, janvier: 1,
  february: 2, feb: 2, fevrier: 2,
  march: 3, mar: 3, mars: 3,
  april: 4, apr: 4, avril: 4,
  may: 5, mai: 5,
  june: 6, jun: 6, juin: 6,
  july: 7, jul: 7, juillet: 7,
  august: 8, aug: 8, aout: 8,
  september: 9, sep: 9, sept: 9, septembre: 9,
  october: 10, oct: 10, octobre: 10,
  november: 11, nov: 11, novembre: 11,
  december: 12, dec: 12, decembre: 12,
};

const SEASONS_MAP: Record<string, Season> = {
  spring: "Spring",
  printemps: "Spring",
  summer: "Summer",
  ete: "Summer",
  autumn: "Autumn",
  fall: "Autumn",
  automne: "Autumn",
  winter: "Winter",
  hiver: "Winter",
};

function stemSimple(word: string): string {
  const n = normalize(word);
  if (n.length <= 3) return n;
  if (n.endsWith("ies") && n.length > 4) return n.slice(0, -3) + "y";
  if (n.endsWith("es") && (n.endsWith("ches") || n.endsWith("shes") || n.endsWith("xes") || n.endsWith("ses"))) {
    return n.slice(0, -2);
  }
  if (n.endsWith("s") && !n.endsWith("ss") && !n.endsWith("is")) return n.slice(0, -1);
  return n;
}

function tagMatches(recordTag: string, queryTag: string): boolean {
  const rt = normalize(recordTag);
  const qt = normalize(queryTag);
  if (!rt || !qt) return false;
  if (rt === qt) return true;
  if (rt.includes(qt) || qt.includes(rt)) return true;
  const rs = stemSimple(rt);
  const qs = stemSimple(qt);
  return rs === qs || rs.includes(qs) || qs.includes(rs);
}

/**
 * Parses a natural language or structured user query string into SearchFilterCriteria.
 */
export function parseCriteriaFromQuery(
  queryString: string,
  searchIndex?: SearchIndexData
): { criteria: SearchFilterCriteria; tokens: string[]; isStructuredSemicolon: boolean } {
  const trimmed = (queryString || "").trim();
  const isStructuredSemicolon = trimmed.includes(";");
  const criteria: SearchFilterCriteria = {
    persons: [],
    activities: [],
    objects: [],
    categorySlugs: [],
    locations: [],
    seasons: [],
    years: [],
    months: [],
    ages: [],
    keywords: [],
  };

  if (!trimmed) {
    return { criteria, tokens: [], isStructuredSemicolon: false };
  }

  const normFull = normalize(trimmed);

  // Detect explicit OR for persons (e.g. "Melissa or Nicole")
  if (/\bor\b|\bou\b/.test(normFull)) {
    criteria.personMatchMode = "any";
  }

  // Group / solo natural cues
  if (/\b(solo|alone|by themselves|single person)\b/.test(normFull)) {
    criteria.minPersonCount = 1;
    criteria.maxPersonCount = 1;
  } else if (/\b(group photo|group photos|everyone|crowd|big group|whole family)\b/.test(normFull)) {
    criteria.minPersonCount = 3;
  } else if (/\b(together|couple)\b/.test(normFull)) {
    criteria.minPersonCount = 2;
  }

  // Decade & year-range cues
  const decadeMatch = normFull.match(/\b(19\d0|20\d0)s\b/);
  if (decadeMatch) {
    const startYear = parseInt(decadeMatch[1], 10);
    criteria.yearFrom = startYear;
    criteria.yearTo = startYear + 9;
  }
  const betweenMatch = normFull.match(/\b(?:between\s+)?(19\d{2}|20\d{2})\s*(?:-|to|and)\s*(19\d{2}|20\d{2})\b/);
  if (betweenMatch) {
    criteria.yearFrom = Math.min(parseInt(betweenMatch[1], 10), parseInt(betweenMatch[2], 10));
    criteria.yearTo = Math.max(parseInt(betweenMatch[1], 10), parseInt(betweenMatch[2], 10));
  }
  const beforeMatch = normFull.match(/\bbefore\s+(19\d{2}|20\d{2})\b/);
  if (beforeMatch) {
    criteria.yearTo = parseInt(beforeMatch[1], 10) - 1;
  }
  const afterMatch = normFull.match(/\b(?:after|since)\s+(19\d{2}|20\d{2})\b/);
  if (afterMatch) {
    criteria.yearFrom = parseInt(afterMatch[1], 10);
  }

  // Track consumed spans in a working string for natural-language phrase extraction
  let workingText = trimmed;
  if (!isStructuredSemicolon) {
    // 1. Category phrases (e.g., "kids photos", "vacation videos")
    for (const catDef of CATEGORY_PHRASES) {
      for (const phrase of catDef.phrases) {
        const re = new RegExp(`\\b${phrase.replace(/\s+/g, "\\s+")}\\b`, "i");
        if (re.test(normalize(workingText))) {
          if (!criteria.categorySlugs!.includes(catDef.slug)) {
            criteria.categorySlugs!.push(catDef.slug);
          }
          workingText = workingText.replace(re, " ");
        }
      }
    }

    // Dynamic category names from searchIndex
    if (searchIndex?.facets?.categories) {
      for (const cat of searchIndex.facets.categories) {
        const normName = normalize(cat.name);
        const re = new RegExp(`\\b${normName.replace(/\s+/g, "\\s+")}\\b`, "i");
        if (re.test(normalize(workingText))) {
          if (!criteria.categorySlugs!.includes(cat.slug)) {
            criteria.categorySlugs!.push(cat.slug);
          }
          workingText = workingText.replace(re, " ");
        }
      }
    }

    // 2. Collective family roles
    if (/\bgrandparents\b/.test(normFull)) {
      criteria.persons!.push("Elie", "Nicole");
      criteria.personMatchMode = "any";
      workingText = workingText.replace(/\bgrandparents\b/gi, " ");
    }
    if (/\bparents\b/.test(normFull)) {
      criteria.persons!.push("Thomas", "Melissa");
      criteria.personMatchMode = "any";
      workingText = workingText.replace(/\bparents\b/gi, " ");
    }
    if (/\bfriends\b/.test(normFull)) {
      criteria.persons!.push("School Friend");
      workingText = workingText.replace(/\bfriends\b/gi, " ");
    }

    // 3. Multi-word phrases (AI vision tags, activities, full names, places)
    const knownObjectsNorm = new Set(searchIndex?.facets?.objects?.map((o) => normalize(o.object)) || []);
    const knownActivitiesNorm = new Set(searchIndex?.facets?.activities?.map((a) => normalize(a.activity)) || []);
    const knownLocationsMap = new Map(
      searchIndex?.facets?.locations?.map((l) => [normalize(l.name), l]) || []
    );

    const allMultiPhrases = Array.from(
      new Set([
        ...MULTI_WORD_PHRASES,
        ...Array.from(knownObjectsNorm).filter((o) => o.includes(" ")),
        ...Array.from(knownActivitiesNorm).filter((a) => a.includes(" ")),
        ...Array.from(knownLocationsMap.keys()).filter((l) => l.includes(" ")),
      ])
    ).sort((a, b) => b.length - a.length);

    for (const phrase of allMultiPhrases) {
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      if (re.test(normalize(workingText))) {
        if (FAMILY_CANONICAL_MAP[phrase]) {
          criteria.persons!.push(FAMILY_CANONICAL_MAP[phrase]);
        } else if (knownObjectsNorm.has(phrase)) {
          const exact = searchIndex?.facets?.objects?.find((o) => normalize(o.object) === phrase)?.object || phrase;
          criteria.objects!.push(exact);
        } else if (knownActivitiesNorm.has(phrase)) {
          const exact = searchIndex?.facets?.activities?.find((a) => normalize(a.activity) === phrase)?.activity || phrase;
          criteria.activities!.push(exact);
        } else if (knownLocationsMap.has(phrase)) {
          criteria.locations!.push(knownLocationsMap.get(phrase)!.name);
        } else if (phrase === "mont blanc" || phrase === "tour du mont blanc") {
          criteria.locations!.push("Chamonix");
          criteria.keywords!.push("mont blanc");
        } else if (phrase === "les arcs") {
          criteria.keywords!.push("les arcs");
        } else if (phrase === "group photo" || phrase === "group photos") {
          criteria.minPersonCount = 3;
          criteria.mediaType = "photo";
        } else if (phrase === "living room") {
          criteria.objects!.push("couch", "chair");
        } else if (phrase === "road trip") {
          criteria.objects!.push("car");
          criteria.categorySlugs!.push("vacation-photos", "vacation-videos");
        }
        workingText = workingText.replace(re, " ");
      }
    }

    // Remove matched range expressions so years aren't double-counted as exact single years
    if (betweenMatch) workingText = workingText.replace(betweenMatch[0], " ");
    if (beforeMatch) workingText = workingText.replace(beforeMatch[0], " ");
    if (afterMatch) workingText = workingText.replace(afterMatch[0], " ");
    if (decadeMatch) workingText = workingText.replace(decadeMatch[0], " ");
  }

  const tokens = parseSearchTokens(workingText);

  const knownPersonsMap = new Map(
    searchIndex?.facets?.persons?.map((p) => [normalize(p.name), p.name]) || []
  );
  const knownLocationsMap = new Map(
    searchIndex?.facets?.locations?.map((l) => [normalize(l.name), l]) || []
  );
  const knownObjectsMap = new Map(
    searchIndex?.facets?.objects?.map((o) => [normalize(o.object), o.object]) || []
  );
  const knownActivitiesMap = new Map(
    searchIndex?.facets?.activities?.map((a) => [normalize(a.activity), a.activity]) || []
  );

  for (const rawToken of tokens) {
    const t = normalize(rawToken);
    if (!t) continue;

    // Skip natural-language filler words (except in strict semicolon mode)
    if (!isStructuredSemicolon && STOP_WORDS.has(t)) {
      continue;
    }

    // Media type cue words
    if (!isStructuredSemicolon && PHOTO_CUE_WORDS.has(t)) {
      if (!criteria.mediaType || criteria.mediaType === "all") {
        criteria.mediaType = "photo";
      }
      continue;
    }
    if (!isStructuredSemicolon && VIDEO_CUE_WORDS.has(t)) {
      if (!criteria.mediaType || criteria.mediaType === "all") {
        criteria.mediaType = "video";
      }
      if (t === "drone") {
        criteria.keywords!.push("dji");
      }
      continue;
    }

    // 1. Season check
    if (SEASONS_MAP[t]) {
      const season = SEASONS_MAP[t];
      criteria.seasons!.push(season);
      criteria.season = season;
      continue;
    }

    // 2. Year check (4-digit number)
    if (/^(19\d{2}|20\d{2})$/.test(t)) {
      const yr = parseInt(t, 10);
      criteria.years!.push(yr);
      if (!criteria.year) criteria.year = yr;
      continue;
    }

    // 3. Month check
    if (MONTHS_MAP[t]) {
      criteria.months!.push(MONTHS_MAP[t]);
      if (!criteria.month) criteria.month = MONTHS_MAP[t];
      continue;
    }

    // 4. Age check
    if (
      t.includes("newborn") ||
      t === "months" ||
      t === "month" ||
      /^\d+\s*m(onths?)?$/i.test(t) ||
      (isStructuredSemicolon && (t.includes("year") || t.includes("old") || t.includes("age")))
    ) {
      criteria.ages!.push(rawToken);
      criteria.age = rawToken;
      continue;
    }

    // 5. Person check (canonical map + live facets)
    if (FAMILY_CANONICAL_MAP[t]) {
      criteria.persons!.push(FAMILY_CANONICAL_MAP[t]);
      continue;
    }
    if (knownPersonsMap.has(t)) {
      criteria.persons!.push(knownPersonsMap.get(t)!);
      continue;
    }

    // 6. Location check
    if (knownLocationsMap.has(t)) {
      const loc = knownLocationsMap.get(t)!;
      criteria.locations!.push(loc.name);
      if (loc.type === "country") criteria.country = loc.name;
      else if (loc.type === "city") criteria.city = loc.name;
      continue;
    }
    // Common French/English location aliases
    if (t === "espagne") {
      criteria.locations!.push("Spain");
      continue;
    }
    if (t === "barcelone") {
      criteria.locations!.push("Barcelona");
      continue;
    }

    // 7. Exact or stemmed AI object / activity facet match
    const stemmed = stemSimple(t);
    const matchedObj =
      knownObjectsMap.get(t) ||
      knownObjectsMap.get(stemmed) ||
      knownObjectsMap.get(`${stemmed}s`);
    const matchedAct =
      knownActivitiesMap.get(t) ||
      knownActivitiesMap.get(stemmed);

    if (matchedObj || matchedAct) {
      if (matchedObj) criteria.objects!.push(matchedObj);
      if (matchedAct) criteria.activities!.push(matchedAct);
      // Also merge concept expansions if defined (e.g. "skiing" -> skis + snow + winter sports)
      if (!isStructuredSemicolon && CONCEPT_EXPANSIONS[t]) {
        const exp = CONCEPT_EXPANSIONS[t];
        if (exp.objects) criteria.objects!.push(...exp.objects);
        if (exp.activities) criteria.activities!.push(...exp.activities);
        if (exp.categorySlugs && criteria.categorySlugs!.length === 0) {
          criteria.categorySlugs!.push(...exp.categorySlugs);
        }
      }
      continue;
    }

    // 8. Concept expansion (e.g. "animals", "food", "snowy", "vacation", "kids", "beach")
    if (!isStructuredSemicolon && CONCEPT_EXPANSIONS[t]) {
      const exp = CONCEPT_EXPANSIONS[t];
      if (exp.objects) criteria.objects!.push(...exp.objects);
      if (exp.activities) criteria.activities!.push(...exp.activities);
      if (exp.seasons) criteria.seasons!.push(...exp.seasons);
      if (exp.categorySlugs) criteria.categorySlugs!.push(...exp.categorySlugs);
      continue;
    }

    // 9. Remaining descriptive keyword
    criteria.keywords!.push(rawToken);
  }

  // Deduplicate arrays
  criteria.persons = Array.from(new Set(criteria.persons));
  criteria.activities = Array.from(new Set(criteria.activities));
  criteria.objects = Array.from(new Set(criteria.objects));
  criteria.categorySlugs = Array.from(new Set(criteria.categorySlugs));
  criteria.locations = Array.from(new Set(criteria.locations));
  criteria.seasons = Array.from(new Set(criteria.seasons));
  criteria.years = Array.from(new Set(criteria.years));
  criteria.months = Array.from(new Set(criteria.months));
  criteria.ages = Array.from(new Set(criteria.ages));
  criteria.keywords = Array.from(new Set(criteria.keywords));

  // If mediaType is photo/video AND categorySlugs contains both photo & video variants from a broad word like "vacation" or "kids", narrow it cleanly
  if (criteria.mediaType && criteria.mediaType !== "all" && criteria.categorySlugs.length > 1) {
    const narrowed = criteria.categorySlugs.filter((slug) =>
      criteria.mediaType === "video" ? slug.includes("video") : slug.includes("photo")
    );
    if (narrowed.length > 0) {
      criteria.categorySlugs = narrowed;
    }
  }

  if (criteria.keywords.length > 0) {
    criteria.freeText = criteria.keywords.join(" ");
  }

  return {
    criteria,
    tokens: isStructuredSemicolon ? parseSearchTokens(trimmed) : tokens,
    isStructuredSemicolon,
  };
}

/**
 * Builds a friendly human explanation for locally parsed natural language criteria.
 */
export function buildLocalInterpretation(
  query: string,
  criteria: SearchFilterCriteria
): NaturalLanguageInterpretation {
  const parts: string[] = [];

  if (criteria.mediaType === "photo") parts.push("photos");
  else if (criteria.mediaType === "video") parts.push("videos");
  else parts.push("memories");

  if (criteria.persons && criteria.persons.length > 0) {
    const joiner = criteria.personMatchMode === "any" ? " or " : " & ";
    parts.push(`with ${criteria.persons.join(joiner)}`);
  }
  if (criteria.activities && criteria.activities.length > 0) {
    parts.push(`doing ${criteria.activities.slice(0, 3).join(", ")}`);
  }
  if (criteria.objects && criteria.objects.length > 0) {
    parts.push(`tagged ${criteria.objects.slice(0, 4).join(", ")}`);
  }
  if (criteria.locations && criteria.locations.length > 0) {
    parts.push(`in ${criteria.locations.join(", ")}`);
  }
  if (criteria.seasons && criteria.seasons.length > 0) {
    parts.push(`during ${criteria.seasons.join("/")}`);
  }
  if (criteria.years && criteria.years.length > 0) {
    parts.push(`from ${criteria.years.join(", ")}`);
  } else if (criteria.yearFrom || criteria.yearTo) {
    parts.push(`from ${criteria.yearFrom || "earlier"}–${criteria.yearTo || "present"}`);
  }
  if (criteria.categorySlugs && criteria.categorySlugs.length > 0) {
    parts.push(`in ${criteria.categorySlugs.map((s) => s.replace(/-/g, " ")).join(", ")}`);
  }
  if (criteria.keywords && criteria.keywords.length > 0) {
    parts.push(`matching "${criteria.keywords.join(" ")}"`);
  }

  return {
    query,
    explanation: `Showing ${parts.join(" ")}`,
    criteria,
    engine: "local",
  };
}

/**
 * Evaluates and ranks media records against multi-dimensional criteria, returning relevance scores
 * and matched AI tags / categories / reasons.
 */
export function searchAndScoreMediaRecords(
  records: MediaSearchRecord[],
  criteria: SearchFilterCriteria,
  options?: { strictTokens?: string[] }
): ScoredSearchResult[] {
  const scored: ScoredSearchResult[] = [];

  const targetPersons = (criteria.persons || []).filter(Boolean);
  const personMatchMode = criteria.personMatchMode || "all";
  const targetCategories = (criteria.categorySlugs || []).map((c) => normalize(c)).filter(Boolean);
  const targetActivities = (criteria.activities || []).filter(Boolean);
  const targetObjects = (criteria.objects || []).filter(Boolean);

  const targetLocations = Array.from(
    new Set(
      [
        ...(criteria.locations || []),
        ...(criteria.country ? [criteria.country] : []),
        ...(criteria.city ? [criteria.city] : []),
      ]
        .map((l) => l.trim())
        .filter(Boolean)
    )
  );

  const targetSeasons = Array.from(
    new Set(
      [...(criteria.seasons || []), ...(criteria.season ? [criteria.season] : [])].filter(Boolean)
    )
  );

  const targetYears = Array.from(
    new Set([...(criteria.years || []), ...(criteria.year ? [criteria.year] : [])].filter(Boolean))
  );

  const targetMonths = Array.from(
    new Set([...(criteria.months || []), ...(criteria.month ? [criteria.month] : [])].filter(Boolean))
  );

  const targetAges = Array.from(
    new Set([...(criteria.ages || []), ...(criteria.age ? [criteria.age] : [])].filter(Boolean))
  );

  const targetKeywords = Array.from(
    new Set(
      [
        ...(criteria.keywords || []),
        ...(criteria.freeText ? parseSearchTokens(criteria.freeText) : []),
      ]
        .map((k) => k.trim())
        .filter(Boolean)
    )
  );

  for (const record of records) {
    let score = 0;
    const matchedReasons: string[] = [];
    const matchedTags: string[] = [];

    // 1. Media type filter
    if (criteria.mediaType && criteria.mediaType !== "all") {
      if (record.type !== criteria.mediaType) continue;
      score += 5;
    }

    // 2. Category filter
    if (targetCategories.length > 0) {
      const recCatSlug = normalize(record.categorySlug);
      const recCatName = normalize(record.categoryName);
      const catMatches = targetCategories.some(
        (c) => recCatSlug === c || recCatName === c || recCatSlug.includes(c) || recCatName.includes(c)
      );
      if (!catMatches) continue;
      score += 18;
      matchedReasons.push(`Category: ${record.categoryName}`);
    }

    // 3. Persons (biometric facial recognition matches)
    if (targetPersons.length > 0) {
      const recordPersonsNorm = record.persons.map((p) => normalize(p));
      const matchedPeople = targetPersons.filter((p) => recordPersonsNorm.includes(normalize(p)));
      if (personMatchMode === "all") {
        if (matchedPeople.length !== targetPersons.length) continue;
      } else {
        if (matchedPeople.length === 0) continue;
      }
      score += matchedPeople.length * 30;
      matchedPeople.forEach((p) => matchedReasons.push(`Person: ${p}`));
    }

    // 4. Person count constraints (solo / group photo)
    if (criteria.minPersonCount !== undefined && record.personCount < criteria.minPersonCount) {
      continue;
    }
    if (criteria.maxPersonCount !== undefined && record.personCount > criteria.maxPersonCount) {
      continue;
    }

    // 5. Location (country, city, placeName)
    if (targetLocations.length > 0) {
      const recCountry = record.location.country ? normalize(record.location.country) : "";
      const recCity = record.location.city ? normalize(record.location.city) : "";
      const recPlace = record.location.placeName ? normalize(record.location.placeName) : "";

      const matchedLocs = targetLocations.filter((loc) => {
        const nl = normalize(loc);
        return recCountry.includes(nl) || recCity.includes(nl) || recPlace.includes(nl);
      });

      if (matchedLocs.length === 0) continue;
      score += matchedLocs.length * 20;
      matchedLocs.forEach((l) => matchedReasons.push(`Location: ${l}`));
    }

    // 6. Season
    if (targetSeasons.length > 0) {
      const recSeason = normalize(record.season);
      const seasonHit = targetSeasons.find((s) => normalize(s) === recSeason);
      if (!seasonHit) continue;
      score += 14;
      matchedReasons.push(`Season: ${record.season}`);
    }

    // 7. Date (Years / Year Range / Months)
    if (targetYears.length > 0) {
      if (!targetYears.includes(record.date.year)) continue;
      score += 14;
      matchedReasons.push(`Year: ${record.date.year}`);
    }
    if (criteria.yearFrom !== undefined && record.date.year < criteria.yearFrom) continue;
    if (criteria.yearTo !== undefined && record.date.year > criteria.yearTo) continue;

    if (targetMonths.length > 0) {
      if (!targetMonths.includes(record.date.month)) continue;
      score += 10;
    }

    // 8. Age milestones
    if (targetAges.length > 0) {
      let ageMatched = false;
      for (const rawAge of targetAges) {
        const targetAge = normalize(rawAge);
        const mMatch = targetAge.match(/(\d+)\s*m/);
        const targetMonthNum = mMatch ? parseInt(mMatch[1], 10) : undefined;

        const hit = record.ages.some((a) => {
          const normDisplay = normalize(a.displayAge);
          if (normDisplay.includes(targetAge) || targetAge.includes(normDisplay)) return true;
          if (targetMonthNum !== undefined && a.ageMonths === targetMonthNum) return true;
          if (targetAge.includes("newborn") && (a.ageMonths === 1 || normDisplay.includes("newborn"))) return true;
          return false;
        });

        if (hit || record.searchTokens.some((tok) => tok.includes(targetAge))) {
          ageMatched = true;
          score += 16;
          matchedReasons.push(`Age: ${rawAge}`);
        }
      }
      if (!ageMatched) continue;
    }

    // 9. AI-Generated Tags (Activities + Objects)
    // When both activities AND objects are supplied (e.g., concept expansion like "skiing" -> activity: skiing + objects: skis/snow),
    // match any record that hits at least one AI tag, and reward records that hit BOTH with a large score bonus!
    const hasActivityCriteria = targetActivities.length > 0;
    const hasObjectCriteria = targetObjects.length > 0;

    if (hasActivityCriteria || hasObjectCriteria) {
      const matchedActs: string[] = [];
      for (const recAct of record.activities) {
        if (targetActivities.some((ta) => tagMatches(recAct, ta))) {
          matchedActs.push(recAct);
        }
      }

      const matchedObjs: string[] = [];
      for (const recObj of record.objects) {
        if (targetObjects.some((to) => tagMatches(recObj, to))) {
          matchedObjs.push(recObj);
        }
      }

      // Also check album title / tokens for activity or object tag mentions
      const titleNorm = normalize(`${record.eventTitle} ${record.title}`);
      const titleTagBonus =
        targetActivities.some((a) => titleNorm.includes(normalize(a))) ||
        targetObjects.some((o) => titleNorm.includes(normalize(o)));

      if (matchedActs.length === 0 && matchedObjs.length === 0 && !titleTagBonus) {
        continue;
      }

      score += matchedActs.length * 24 + matchedObjs.length * 22;
      if (matchedActs.length > 0 && matchedObjs.length > 0) {
        score += 20; // Strong relevance boost when both activity & visual object tag align
      }
      if (titleTagBonus) {
        score += 10;
      }

      for (const a of matchedActs) {
        matchedTags.push(a);
        matchedReasons.push(`Activity: ${a}`);
      }
      for (const o of matchedObjs) {
        matchedTags.push(o);
        matchedReasons.push(`AI Tag: ${o}`);
      }
    }

    // 10. Remaining descriptive keywords
    if (targetKeywords.length > 0) {
      const searchableFields = [
        record.title,
        record.eventTitle,
        record.categoryName,
        record.filename,
        record.location.country || "",
        record.location.city || "",
        record.location.placeName || "",
        ...record.activities,
        ...record.objects,
        ...record.searchTokens,
      ].map((s) => normalize(s));

      let matchedKeywordCount = 0;
      let personViolation = false;

      for (const kw of targetKeywords) {
        const nk = normalize(kw);
        if (!nk || STOP_WORDS.has(nk)) continue;

        // Person keywords must strictly match biometric facial recognition
        if (FAMILY_CANONICAL_MAP[nk]) {
          const canonical = FAMILY_CANONICAL_MAP[nk];
          const hasFace = record.persons.some((p) => normalize(p) === normalize(canonical));
          if (!hasFace) {
            personViolation = true;
            break;
          }
          matchedKeywordCount++;
          score += 25;
          matchedReasons.push(`Person: ${canonical}`);
          continue;
        }

        const stemmedKw = stemSimple(nk);
        const hit = searchableFields.some(
          (field) => field.includes(nk) || (stemmedKw.length >= 3 && field.includes(stemmedKw))
        );
        if (hit) {
          matchedKeywordCount++;
          score += 15;
          matchedReasons.push(`Match: ${kw}`);
        }
      }

      if (personViolation) continue;
      // Require all non-stopword keywords if there are <= 2, or at least half if descriptive phrase has 3+
      const effectiveKwCount = targetKeywords.filter((k) => !STOP_WORDS.has(normalize(k))).length;
      if (effectiveKwCount > 0) {
        const requiredHits = effectiveKwCount <= 2 ? effectiveKwCount : Math.ceil(effectiveKwCount * 0.5);
        if (matchedKeywordCount < requiredHits) continue;
      }
    }

    // 11. Legacy strict semicolon tokens check
    if (options?.strictTokens && options.strictTokens.length > 0) {
      let strictPass = true;
      for (const rawTok of options.strictTokens) {
        const normTok = normalize(rawTok);
        if (FAMILY_CANONICAL_MAP[normTok]) {
          const canonical = FAMILY_CANONICAL_MAP[normTok];
          if (!record.persons.some((p) => normalize(p) === normalize(canonical))) {
            strictPass = false;
            break;
          }
          continue;
        }
        const tokenInRecord = record.searchTokens.some((t) => t.includes(normTok));
        const locInRecord =
          (record.location.country && normalize(record.location.country).includes(normTok)) ||
          (record.location.city && normalize(record.location.city).includes(normTok)) ||
          (record.location.placeName && normalize(record.location.placeName).includes(normTok));
        const seasonInRecord = normalize(record.season).includes(normTok);
        const ageInRecord = record.ages.some((a) => normalize(a.displayAge).includes(normTok));
        if (!tokenInRecord && !locInRecord && !seasonInRecord && !ageInRecord) {
          strictPass = false;
          break;
        }
      }
      if (!strictPass) continue;
    }

    scored.push({
      record,
      score,
      matchedReasons: Array.from(new Set(matchedReasons)),
      matchedTags: Array.from(new Set(matchedTags)),
    });
  }

  // Sort by highest relevance score first, then newest date descending
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (b.record.date.rawDate || "").localeCompare(a.record.date.rawDate || "");
  });

  return scored;
}

/**
 * Backward-compatible wrapper returning filtered MediaSearchRecord[] ranked by relevance.
 */
export function filterMediaRecords(
  records: MediaSearchRecord[],
  criteria: SearchFilterCriteria,
  rawTokens?: string[]
): MediaSearchRecord[] {
  return searchAndScoreMediaRecords(records, criteria, {
    strictTokens: rawTokens,
  }).map((s) => s.record);
}
