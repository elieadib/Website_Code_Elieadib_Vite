"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Link } from "react-router";
import {
  Search,
  X,
  User,
  Users,
  MapPin,
  Calendar,
  Sparkles,
  Sun,
  Snowflake,
  Leaf,
  Flower,
  Clock,
  Cake,
  Activity,
  Box,
  Film,
  Image as ImageIcon,
  Check,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Compass,
  FolderOpen,
  Wand2,
  Loader2,
  AlertCircle,
  Tag,
} from "lucide-react";
import {
  SearchIndexData,
  SearchFilterCriteria,
  Season,
  NaturalLanguageInterpretation,
  ScoredSearchResult,
} from "@/lib/search-types";
import {
  parseCriteriaFromQuery,
  searchAndScoreMediaRecords,
  buildLocalInterpretation,
  normalize,
} from "@/lib/search-engine";
import LightboxModal from "./LightboxModal";
import { MediaItem } from "@/lib/types";
import { usePortfolio } from "./PortfolioProvider";
import { useBackgroundMusic } from "./BackgroundMusicProvider";

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
}

interface DismissedAiFilters {
  categorySlugs: Set<string>;
  persons: Set<string>;
  locations: Set<string>;
  seasons: Set<string>;
  years: Set<number>;
  ages: Set<string>;
  activities: Set<string>;
  objects: Set<string>;
  keywords: Set<string>;
  mediaType: boolean;
  yearRange: boolean;
  personCount: boolean;
}

function createEmptyDismissed(): DismissedAiFilters {
  return {
    categorySlugs: new Set(),
    persons: new Set(),
    locations: new Set(),
    seasons: new Set(),
    years: new Set(),
    ages: new Set(),
    activities: new Set(),
    objects: new Set(),
    keywords: new Set(),
    mediaType: false,
    yearRange: false,
    personCount: false,
  };
}

function applyDismissals(
  criteria: SearchFilterCriteria,
  dismissed: DismissedAiFilters
): SearchFilterCriteria {
  return {
    ...criteria,
    mediaType: dismissed.mediaType ? "all" : criteria.mediaType,
    categorySlugs: criteria.categorySlugs?.filter((c) => !dismissed.categorySlugs.has(c)),
    persons: criteria.persons?.filter((p) => !dismissed.persons.has(p)),
    locations: criteria.locations?.filter((l) => !dismissed.locations.has(l)),
    country: criteria.country && dismissed.locations.has(criteria.country) ? undefined : criteria.country,
    city: criteria.city && dismissed.locations.has(criteria.city) ? undefined : criteria.city,
    seasons: criteria.seasons?.filter((s) => !dismissed.seasons.has(s)),
    season: criteria.season && dismissed.seasons.has(criteria.season) ? undefined : criteria.season,
    years: criteria.years?.filter((y) => !dismissed.years.has(y)),
    year: criteria.year && dismissed.years.has(criteria.year) ? undefined : criteria.year,
    yearFrom: dismissed.yearRange ? undefined : criteria.yearFrom,
    yearTo: dismissed.yearRange ? undefined : criteria.yearTo,
    ages: criteria.ages?.filter((a) => !dismissed.ages.has(a)),
    age: criteria.age && dismissed.ages.has(criteria.age) ? undefined : criteria.age,
    activities: criteria.activities?.filter((a) => !dismissed.activities.has(a)),
    objects: criteria.objects?.filter((o) => !dismissed.objects.has(o)),
    keywords: criteria.keywords?.filter((k) => !dismissed.keywords.has(k)),
    freeText:
      criteria.keywords && criteria.keywords.length > 0
        ? undefined
        : criteria.freeText,
    minPersonCount: dismissed.personCount ? undefined : criteria.minPersonCount,
    maxPersonCount: dismissed.personCount ? undefined : criteria.maxPersonCount,
  };
}

export default function SearchModal({ isOpen, onClose, initialQuery = "" }: SearchModalProps) {
  const [indexData, setIndexData] = useState<SearchIndexData | null>(null);
  const [loading, setLoading] = useState(false);
  const [inputQuery, setInputQuery] = useState(initialQuery);
  const [selectedMediaType, setSelectedMediaType] = useState<"all" | "photo" | "video">("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [selectedPersons, setSelectedPersons] = useState<string[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>("");
  const [selectedSeason, setSelectedSeason] = useState<Season | "">("");
  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [selectedAge, setSelectedAge] = useState<string>("");
  const [selectedActivity, setSelectedActivity] = useState<string>("");
  const [selectedObject, setSelectedObject] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState<number>(60);

  const [filtersOpen, setFiltersOpen] = useState(false);

  // Natural Language AI interpretation state
  const [aiInterpretation, setAiInterpretation] = useState<NaturalLanguageInterpretation | null>(null);
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [dismissedAi, setDismissedAi] = useState<DismissedAiFilters>(createEmptyDismissed);

  // Lightbox view state for search results
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Track media IDs whose thumbnail/image failed to load to display sleek fallback
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(new Set());

  const { data: portfolioData, searchVersion } = usePortfolio();
  const { pauseMusic, resumeMusic } = useBackgroundMusic();
  const inputRef = useRef<HTMLInputElement>(null);
  const loadedVersionRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastAiQueryRef = useRef<string>("");

  // Sync incoming initialQuery whenever SearchModal opens with a preset person or query
  useEffect(() => {
    if (!isOpen) return;
    if (initialQuery && initialQuery.trim()) {
      setInputQuery(initialQuery.trim());
      setAiInterpretation(null);
      setDismissedAi(createEmptyDismissed());
      lastAiQueryRef.current = "";
    }
  }, [isOpen, initialQuery]);

  // Fetch search index once and reuse across opens unless searchVersion updates
  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => inputRef.current?.focus(), 50);

    if (indexData && loadedVersionRef.current === searchVersion) {
      return;
    }

    setLoading(true);
    fetch("/api/search")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        const records = data.records || data.results;
        if (records && Array.isArray(records)) {
          setIndexData({
            version: data.version || "1.0",
            generatedAt: data.generatedAt || new Date().toISOString(),
            totalRecords: data.totalRecords || records.length,
            facets: data.facets || {
              categories: [],
              persons: [],
              locations: [],
              seasons: [],
              years: [],
              ages: [],
              activities: [],
              objects: [],
            },
            records,
          });
          loadedVersionRef.current = searchVersion;
        }
      })
      .catch((err) => console.error("Failed to load search index:", err))
      .finally(() => setLoading(false));
  }, [isOpen, searchVersion, indexData]);

  // Execute server-side Gemini natural language search
  const runNaturalLanguageSearch = useCallback(async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setAiInterpretation(null);
      setAiError(null);
      setIsAiParsing(false);
      lastAiQueryRef.current = "";
      return;
    }

    // Legacy semicolon syntax is already exact structured search; skip AI roundtrip
    if (trimmed.includes(";")) {
      setAiInterpretation(null);
      setAiError(null);
      setIsAiParsing(false);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsAiParsing(true);
    setAiError(null);
    lastAiQueryRef.current = trimmed;

    try {
      const res = await fetch("/api/search/natural", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
        signal: controller.signal,
      });

      const payload = await res.json().catch(() => ({}));

      if (controller.signal.aborted) return;

      if (!res.ok) {
        setAiInterpretation(null);
        setAiError(payload?.error || "AI query interpretation unavailable right now.");
        return;
      }

      if (payload?.interpretation) {
        setAiInterpretation(payload.interpretation as NaturalLanguageInterpretation);
        setDismissedAi(createEmptyDismissed());
        setAiError(null);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setAiInterpretation(null);
      setAiError("Could not reach AI search service. Showing instant smart matches.");
    } finally {
      if (!controller.signal.aborted) {
        setIsAiParsing(false);
      }
    }
  }, []);

  // Debounced auto-trigger for descriptive natural language queries (2+ words)
  useEffect(() => {
    const trimmed = inputQuery.trim();
    if (!isOpen) return;

    if (!trimmed) {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      setAiInterpretation(null);
      setAiError(null);
      setIsAiParsing(false);
      setDismissedAi(createEmptyDismissed());
      lastAiQueryRef.current = "";
      return;
    }

    if (trimmed.includes(";")) {
      setAiInterpretation(null);
      setAiError(null);
      return;
    }

    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    if (wordCount < 2 && trimmed.length < 4) {
      return;
    }

    const timer = setTimeout(() => {
      if (lastAiQueryRef.current !== trimmed) {
        runNaturalLanguageSearch(trimmed);
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [inputQuery, isOpen, runNaturalLanguageSearch]);

  // Cleanup in-flight request on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Reset pagination when search criteria change
  useEffect(() => {
    setVisibleCount(60);
  }, [
    inputQuery,
    selectedCategory,
    selectedPersons,
    selectedLocation,
    selectedSeason,
    selectedYear,
    selectedAge,
    selectedActivity,
    selectedObject,
    selectedMediaType,
    aiInterpretation,
    dismissedAi,
  ]);

  // Sync initial query
  useEffect(() => {
    if (initialQuery) {
      setInputQuery(initialQuery);
    }
  }, [initialQuery]);

  // Keyboard shortcut listener (Escape to close)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === "Escape" && lightboxIndex === null) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, lightboxIndex]);

  // Derive Suggested Tags (popular categories & time-based terms) from portfolio metadata + search index facets
  type SuggestedTagItem =
    | { id: string; kind: "category"; label: string; slug: string; count: number; accentColor?: string }
    | { id: string; kind: "season"; label: Season; count: number }
    | { id: string; kind: "year"; label: string; year: number; count: number }
    | { id: string; kind: "timeframe"; label: string; query: string; count: number };

  const suggestedTags = useMemo<SuggestedTagItem[]>(() => {
    const tags: SuggestedTagItem[] = [];

    // 1. Popular Categories from portfolioData (enriched with indexData counts when local mount is empty)
    const indexCatCounts = new Map<string, { name: string; count: number }>();
    for (const c of indexData?.facets?.categories || []) {
      indexCatCounts.set(c.slug, { name: c.name, count: c.count });
    }

    const categoryEntries: { slug: string; name: string; count: number; accentColor?: string }[] = [];
    const seenSlugs = new Set<string>();

    for (const cat of portfolioData?.categories || []) {
      const idxCount = indexCatCounts.get(cat.slug)?.count || 0;
      const count = cat.totalItems > 0 ? cat.totalItems : idxCount;
      seenSlugs.add(cat.slug);
      categoryEntries.push({
        slug: cat.slug,
        name: cat.name,
        count,
        accentColor: cat.accentColor,
      });
    }

    for (const c of indexData?.facets?.categories || []) {
      if (!seenSlugs.has(c.slug)) {
        categoryEntries.push({ slug: c.slug, name: c.name, count: c.count });
      }
    }

    categoryEntries
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .forEach((c) => {
        tags.push({
          id: `tag-cat-${c.slug}`,
          kind: "category",
          label: c.name,
          slug: c.slug,
          count: c.count,
          accentColor: c.accentColor,
        });
      });

    // 2. Time-based metadata extracted from portfolioData events & media items
    const portfolioYearCounts = new Map<number, number>();
    const portfolioSeasonCounts = new Map<Season, number>();

    const inferSeason = (month: number, title = ""): Season => {
      const lower = title.toLowerCase();
      if (lower.includes("winter") || lower.includes("ski") || lower.includes("hiver")) return "Winter";
      if (lower.includes("summer") || lower.includes("ete") || lower.includes("été")) return "Summer";
      if (lower.includes("autumn") || lower.includes("fall") || lower.includes("automne")) return "Autumn";
      if (lower.includes("spring") || lower.includes("printemps")) return "Spring";
      if (month >= 3 && month <= 5) return "Spring";
      if (month >= 6 && month <= 8) return "Summer";
      if (month >= 9 && month <= 11) return "Autumn";
      return "Winter";
    };

    for (const cat of portfolioData?.categories || []) {
      for (const ev of cat.events || []) {
        const itemCount = ev.items?.length || ev.photoCount + ev.videoCount || 1;
        let evYear: number | null = null;
        let evMonth: number | null = null;

        if (ev.rawDate) {
          const m = ev.rawDate.match(/^(\d{4})-(\d{2})/);
          if (m) {
            evYear = parseInt(m[1], 10);
            evMonth = parseInt(m[2], 10);
          }
        }

        if (ev.items && ev.items.length > 0) {
          for (const item of ev.items) {
            let yr = evYear;
            let mo = evMonth;
            if (typeof item.timestamp === "number" && item.timestamp > 0) {
              const d = new Date(item.timestamp);
              if (!isNaN(d.getTime())) {
                yr = d.getFullYear();
                mo = d.getMonth() + 1;
              }
            }
            if (yr && yr >= 1950 && yr <= 2100) {
              portfolioYearCounts.set(yr, (portfolioYearCounts.get(yr) || 0) + 1);
            }
            if (mo && mo >= 1 && mo <= 12) {
              const s = inferSeason(mo, ev.title);
              portfolioSeasonCounts.set(s, (portfolioSeasonCounts.get(s) || 0) + 1);
            }
          }
        } else if (evYear) {
          portfolioYearCounts.set(evYear, (portfolioYearCounts.get(evYear) || 0) + itemCount);
          if (evMonth) {
            const s = inferSeason(evMonth, ev.title);
            portfolioSeasonCounts.set(s, (portfolioSeasonCounts.get(s) || 0) + itemCount);
          }
        }
      }
    }

    // Fallback/enrich with search index time facets when portfolio events aren't mounted locally
    const effectiveSeasonCounts = new Map<Season, number>(portfolioSeasonCounts);
    if (effectiveSeasonCounts.size === 0) {
      for (const s of indexData?.facets?.seasons || []) {
        if (s.count > 0) effectiveSeasonCounts.set(s.season, s.count);
      }
    }

    const effectiveYearCounts = new Map<number, number>(portfolioYearCounts);
    if (effectiveYearCounts.size === 0) {
      for (const y of indexData?.facets?.years || []) {
        if (y.count > 0) effectiveYearCounts.set(y.year, y.count);
      }
    }

    // Top Seasons (sorted by popularity)
    Array.from(effectiveSeasonCounts.entries())
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .forEach(([season, count]) => {
        tags.push({
          id: `tag-season-${season}`,
          kind: "season",
          label: season,
          count,
        });
      });

    // Popular & Recent Years
    const sortedYears = Array.from(effectiveYearCounts.entries())
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1] || b[0] - a[0]);

    const recentYears = Array.from(effectiveYearCounts.entries())
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[0] - a[0]);

    // Pick top 2 most recent years + top popular years (up to 4 unique years)
    const chosenYearMap = new Map<number, number>();
    for (const [yr, cnt] of recentYears.slice(0, 2)) {
      chosenYearMap.set(yr, cnt);
    }
    for (const [yr, cnt] of sortedYears) {
      if (chosenYearMap.size >= 4) break;
      chosenYearMap.set(yr, cnt);
    }

    Array.from(chosenYearMap.entries())
      .sort((a, b) => b[0] - a[0])
      .forEach(([year, count]) => {
        tags.push({
          id: `tag-year-${year}`,
          kind: "year",
          label: String(year),
          year,
          count,
        });
      });

    // Decade time-based tag when multiple years span a decade (e.g., "2020s", "2000s")
    const decadeCounts = new Map<number, { years: Set<number>; count: number }>();
    for (const [yr, cnt] of Array.from(effectiveYearCounts.entries())) {
      const decade = Math.floor(yr / 10) * 10;
      const entry = decadeCounts.get(decade) || { years: new Set<number>(), count: 0 };
      entry.years.add(yr);
      entry.count += cnt;
      decadeCounts.set(decade, entry);
    }

    Array.from(decadeCounts.entries())
      .filter(([, info]) => info.years.size >= 2)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 2)
      .forEach(([decade, info]) => {
        tags.push({
          id: `tag-decade-${decade}`,
          kind: "timeframe",
          label: `${decade}s`,
          query: `${decade}s`,
          count: info.count,
        });
      });

    return tags;
  }, [portfolioData, indexData]);

  const handleSelectSuggestedTag = useCallback(
    (tag: SuggestedTagItem) => {
      if (tag.kind === "category") {
        setSelectedCategory((prev) => (prev === tag.slug ? "" : tag.slug));
        return;
      }
      if (tag.kind === "season") {
        setSelectedSeason((prev) => (prev === tag.label ? "" : tag.label));
        return;
      }
      if (tag.kind === "year") {
        setSelectedYear((prev) => (prev === tag.year ? undefined : tag.year));
        return;
      }
      if (tag.kind === "timeframe") {
        setInputQuery(tag.query);
        setDismissedAi(createEmptyDismissed());
        runNaturalLanguageSearch(tag.query);
      }
    },
    [runNaturalLanguageSearch]
  );

  // Dynamic example natural language queries grounded in the archive's real facets
  const suggestedQueries = useMemo(() => {
    const suggestions: string[] = [];
    const persons = indexData?.facets?.persons?.map((p) => p.name) || [];
    const locations = indexData?.facets?.locations?.map((l) => l.name) || [];
    const activities = indexData?.facets?.activities?.map((a) => a.activity) || [];
    const objects = indexData?.facets?.objects?.map((o) => o.object) || [];

    if (persons.includes("Melissa") && persons.includes("Elie") && activities.includes("hiking")) {
      suggestions.push("Photos of Melissa and Elie hiking in the mountains");
    } else if (persons.length >= 2) {
      suggestions.push(`Photos of ${persons[0]} and ${persons[1]} together`);
    }

    if (activities.includes("skiing") || objects.includes("snow")) {
      suggestions.push("Skiing in the snow during winter");
    }

    if (locations.includes("Spain")) {
      suggestions.push("Summer holidays in Spain");
    }

    if (persons.includes("Ruben")) {
      suggestions.push("Ruben as a newborn in France");
    }

    if (objects.includes("beach") || objects.includes("sea") || objects.includes("boat")) {
      suggestions.push("Vacation photos by the sea and beach");
    }

    if (objects.some((o) => ["bird", "bear", "sheep", "cow", "elephant"].includes(o))) {
      suggestions.push("Photos with animals and nature");
    }

    if (suggestions.length < 4) {
      suggestions.push("Group photos with friends", "Kids photos with toys");
    }

    return suggestions.slice(0, 6);
  }, [indexData]);

  // Evaluate query (preferring active Gemini interpretation when aligned with inputQuery, else instant local NL parser)
  const { scoredResults, activeInterpretation, activeQueryCriteria } = useMemo(() => {
    if (!indexData) {
      return {
        scoredResults: [] as ScoredSearchResult[],
        activeInterpretation: null as NaturalLanguageInterpretation | null,
        activeQueryCriteria: {} as SearchFilterCriteria,
      };
    }

    const trimmed = inputQuery.trim();
    const isUsingAi = Boolean(aiInterpretation && aiInterpretation.query === trimmed);

    let baseCriteria: SearchFilterCriteria = {};
    let strictTokens: string[] | undefined;
    let interpretation: NaturalLanguageInterpretation | null = null;

    if (trimmed) {
      if (isUsingAi && aiInterpretation) {
        baseCriteria = applyDismissals(aiInterpretation.criteria, dismissedAi);
        interpretation = {
          ...aiInterpretation,
          criteria: baseCriteria,
        };
      } else {
        const parsed = parseCriteriaFromQuery(trimmed, indexData);
        baseCriteria = applyDismissals(parsed.criteria, dismissedAi);
        if (parsed.isStructuredSemicolon) {
          strictTokens = parsed.tokens;
        }
        interpretation = buildLocalInterpretation(trimmed, baseCriteria);
      }
    }

    // Merge manual UI selections on top of query criteria
    const combinedPersons = Array.from(
      new Set([...(baseCriteria.persons || []), ...selectedPersons])
    );
    const combinedCategories = Array.from(
      new Set([
        ...(baseCriteria.categorySlugs || []),
        ...(selectedCategory ? [selectedCategory] : []),
      ])
    );
    const combinedActivities = selectedActivity
      ? Array.from(new Set([...(baseCriteria.activities || []), selectedActivity]))
      : baseCriteria.activities;
    const combinedObjects = selectedObject
      ? Array.from(new Set([...(baseCriteria.objects || []), selectedObject]))
      : baseCriteria.objects;
    const combinedLocations = selectedLocation
      ? Array.from(new Set([...(baseCriteria.locations || []), selectedLocation]))
      : baseCriteria.locations;

    const mergedCriteria: SearchFilterCriteria = {
      ...baseCriteria,
      categorySlugs: combinedCategories,
      persons: combinedPersons,
      personMatchMode:
        selectedPersons.length > 0 ? "all" : baseCriteria.personMatchMode || "all",
      locations: combinedLocations,
      country: selectedLocation || baseCriteria.country,
      city: selectedLocation || baseCriteria.city,
      season: (selectedSeason as Season) || baseCriteria.season,
      seasons: selectedSeason ? [selectedSeason as Season] : baseCriteria.seasons,
      year: selectedYear || baseCriteria.year,
      years: selectedYear ? [selectedYear] : baseCriteria.years,
      age: selectedAge || baseCriteria.age,
      ages: selectedAge ? [selectedAge] : baseCriteria.ages,
      activities: combinedActivities,
      objects: combinedObjects,
      mediaType:
        selectedMediaType !== "all"
          ? selectedMediaType
          : baseCriteria.mediaType || "all",
    };

    const isFilterApplied =
      Boolean(trimmed) ||
      Boolean(selectedCategory) ||
      combinedPersons.length > 0 ||
      Boolean(selectedLocation) ||
      Boolean(selectedSeason) ||
      Boolean(selectedYear) ||
      Boolean(selectedAge) ||
      Boolean(selectedActivity) ||
      Boolean(selectedObject) ||
      selectedMediaType !== "all";

    const scored = isFilterApplied
      ? searchAndScoreMediaRecords(indexData.records, mergedCriteria, { strictTokens })
      : indexData.records.map((record) => ({
          record,
          score: 0,
          matchedReasons: [],
          matchedTags: [],
        }));

    return {
      scoredResults: scored,
      activeInterpretation: interpretation,
      activeQueryCriteria: baseCriteria,
    };
  }, [
    indexData,
    inputQuery,
    aiInterpretation,
    dismissedAi,
    selectedCategory,
    selectedPersons,
    selectedLocation,
    selectedSeason,
    selectedYear,
    selectedAge,
    selectedActivity,
    selectedObject,
    selectedMediaType,
  ]);

  const togglePerson = (name: string) => {
    setSelectedPersons((prev) =>
      prev.includes(name) ? prev.filter((p) => p !== name) : [...prev, name]
    );
  };

  const clearAllFilters = () => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
    setInputQuery("");
    setSelectedCategory("");
    setSelectedPersons([]);
    setSelectedLocation("");
    setSelectedSeason("");
    setSelectedYear(undefined);
    setSelectedAge("");
    setSelectedActivity("");
    setSelectedObject("");
    setSelectedMediaType("all");
    setAiInterpretation(null);
    setAiError(null);
    setIsAiParsing(false);
    setDismissedAi(createEmptyDismissed());
    lastAiQueryRef.current = "";
    inputRef.current?.focus();
  };

  const dismissAiChip = (
    bucket: keyof DismissedAiFilters,
    value?: string | number
  ) => {
    setDismissedAi((prev) => {
      const next: DismissedAiFilters = {
        categorySlugs: new Set(prev.categorySlugs),
        persons: new Set(prev.persons),
        locations: new Set(prev.locations),
        seasons: new Set(prev.seasons),
        years: new Set(prev.years),
        ages: new Set(prev.ages),
        activities: new Set(prev.activities),
        objects: new Set(prev.objects),
        keywords: new Set(prev.keywords),
        mediaType: prev.mediaType,
        yearRange: prev.yearRange,
        personCount: prev.personCount,
      };
      if (bucket === "mediaType") next.mediaType = true;
      else if (bucket === "yearRange") next.yearRange = true;
      else if (bucket === "personCount") next.personCount = true;
      else if (bucket === "years" && typeof value === "number") next.years.add(value);
      else if (typeof value === "string") (next[bucket] as Set<string>).add(value);
      return next;
    });
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runNaturalLanguageSearch(inputQuery);
  };

  const handleSelectSuggestion = (suggestion: string) => {
    setInputQuery(suggestion);
    setDismissedAi(createEmptyDismissed());
    runNaturalLanguageSearch(suggestion);
  };

  const categoryNameBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of indexData?.facets?.categories || []) {
      map.set(c.slug, c.name);
    }
    return map;
  }, [indexData]);

  // Convert search records to Lightbox-compatible MediaItems
  const lightboxItems: MediaItem[] = useMemo(() => {
    return scoredResults.map(({ record: r }) => ({
      id: r.id,
      filename: r.filename,
      title: r.title,
      src: r.src,
      thumbSrc: r.thumbSrc,
      type: r.type,
      extension: r.filename.substring(r.filename.lastIndexOf(".")),
      date: r.date.rawDate,
      categorySlug: r.categorySlug,
      categoryName: r.categoryName,
      eventId: r.eventId,
      eventTitle: r.eventTitle,
      rotation: r.rotation,
    }));
  }, [scoredResults]);

  if (!isOpen) return null;

  const hasActiveFilters =
    Boolean(inputQuery.trim()) ||
    Boolean(selectedCategory) ||
    selectedPersons.length > 0 ||
    Boolean(selectedLocation) ||
    Boolean(selectedSeason) ||
    Boolean(selectedYear) ||
    Boolean(selectedAge) ||
    Boolean(selectedActivity) ||
    Boolean(selectedObject) ||
    selectedMediaType !== "all";

  // Build interpreted chips to display under the search bar when a natural language query is active
  const interpretedChips: {
    key: string;
    label: string;
    tone: string;
    onRemove: () => void;
  }[] = [];

  if (inputQuery.trim() && activeQueryCriteria) {
    if (activeQueryCriteria.mediaType && activeQueryCriteria.mediaType !== "all") {
      interpretedChips.push({
        key: `mt-${activeQueryCriteria.mediaType}`,
        label: activeQueryCriteria.mediaType === "video" ? "Videos only" : "Photos only",
        tone: "bg-sky-500/20 border-sky-400/40 text-sky-200",
        onRemove: () => dismissAiChip("mediaType"),
      });
    }
    for (const slug of activeQueryCriteria.categorySlugs || []) {
      interpretedChips.push({
        key: `cat-${slug}`,
        label: `Category: ${categoryNameBySlug.get(slug) || slug.replace(/-/g, " ")}`,
        tone: "bg-violet-500/20 border-violet-400/40 text-violet-200",
        onRemove: () => dismissAiChip("categorySlugs", slug),
      });
    }
    for (const person of activeQueryCriteria.persons || []) {
      interpretedChips.push({
        key: `per-${person}`,
        label: person,
        tone: "bg-joy-500/20 border-joy-400/40 text-joy-200",
        onRemove: () => dismissAiChip("persons", person),
      });
    }
    for (const loc of activeQueryCriteria.locations || []) {
      interpretedChips.push({
        key: `loc-${loc}`,
        label: loc,
        tone: "bg-emerald-500/20 border-emerald-400/40 text-emerald-200",
        onRemove: () => dismissAiChip("locations", loc),
      });
    }
    for (const season of activeQueryCriteria.seasons || []) {
      interpretedChips.push({
        key: `sea-${season}`,
        label: season,
        tone: "bg-amber-500/20 border-amber-400/40 text-amber-200",
        onRemove: () => dismissAiChip("seasons", season),
      });
    }
    for (const yr of activeQueryCriteria.years || []) {
      interpretedChips.push({
        key: `yr-${yr}`,
        label: String(yr),
        tone: "bg-sky-500/20 border-sky-400/40 text-sky-200",
        onRemove: () => dismissAiChip("years", yr),
      });
    }
    if (activeQueryCriteria.yearFrom || activeQueryCriteria.yearTo) {
      interpretedChips.push({
        key: "yr-range",
        label: `${activeQueryCriteria.yearFrom || "..."}–${activeQueryCriteria.yearTo || "now"}`,
        tone: "bg-sky-500/20 border-sky-400/40 text-sky-200",
        onRemove: () => dismissAiChip("yearRange"),
      });
    }
    for (const age of activeQueryCriteria.ages || []) {
      interpretedChips.push({
        key: `age-${age}`,
        label: age,
        tone: "bg-fuchsia-500/20 border-fuchsia-400/40 text-fuchsia-200",
        onRemove: () => dismissAiChip("ages", age),
      });
    }
    for (const act of activeQueryCriteria.activities || []) {
      interpretedChips.push({
        key: `act-${act}`,
        label: `Activity: ${act}`,
        tone: "bg-indigo-500/20 border-indigo-400/40 text-indigo-200",
        onRemove: () => dismissAiChip("activities", act),
      });
    }
    for (const obj of activeQueryCriteria.objects || []) {
      interpretedChips.push({
        key: `obj-${obj}`,
        label: `Tag: ${obj}`,
        tone: "bg-teal-500/20 border-teal-400/40 text-teal-200",
        onRemove: () => dismissAiChip("objects", obj),
      });
    }
    if (activeQueryCriteria.minPersonCount || activeQueryCriteria.maxPersonCount) {
      const label =
        activeQueryCriteria.maxPersonCount === 1
          ? "Solo shot"
          : `${activeQueryCriteria.minPersonCount}+ people`;
      interpretedChips.push({
        key: "pcount",
        label,
        tone: "bg-rose-500/20 border-rose-400/40 text-rose-200",
        onRemove: () => dismissAiChip("personCount"),
      });
    }
    for (const kw of activeQueryCriteria.keywords || []) {
      interpretedChips.push({
        key: `kw-${kw}`,
        label: `"${kw}"`,
        tone: "bg-white/10 border-white/20 text-slate-200",
        onRemove: () => dismissAiChip("keywords", kw),
      });
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6 overflow-y-auto bg-black/80 backdrop-blur-xl animate-in fade-in duration-200"
        role="dialog"
        aria-modal="true"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-4xl bg-slate-900/95 border border-white/20 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-4 sm:my-8 text-white min-h-[520px] max-h-[90vh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Natural Language Search Header Bar */}
          <form
            onSubmit={handleFormSubmit}
            className="relative p-4 sm:p-5 border-b border-white/10 bg-slate-950/60 flex items-center gap-2.5 sm:gap-3"
          >
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-joy-500/25 to-amber-500/20 border border-joy-500/40 flex items-center justify-center text-joy-400 shrink-0">
              {isAiParsing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Search className="w-5 h-5" />
              )}
            </div>

            <div className="flex-1 relative">
              <input
                ref={inputRef}
                type="text"
                placeholder='Describe a memory: "Melissa and Elie hiking in the mountains" or "skiing in snow"...'
                value={inputQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setInputQuery(next);
                  if (aiInterpretation && aiInterpretation.query !== next.trim()) {
                    setAiInterpretation(null);
                    setDismissedAi(createEmptyDismissed());
                  }
                }}
                className="w-full bg-transparent text-white placeholder-slate-400 text-sm sm:text-base font-medium outline-none pr-8"
              />
              {inputQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setInputQuery("");
                    setAiInterpretation(null);
                    setAiError(null);
                    setDismissedAi(createEmptyDismissed());
                    lastAiQueryRef.current = "";
                    inputRef.current?.focus();
                  }}
                  className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                  title="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* AI Natural Language Search Submit Button */}
            {inputQuery.trim() && !inputQuery.includes(";") && (
              <button
                type="submit"
                disabled={isAiParsing}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-joy-500 to-coral-500 hover:from-joy-600 hover:to-coral-600 text-white shadow-md shadow-joy-500/20 transition-all disabled:opacity-60 shrink-0 cursor-pointer"
                title="Run AI natural language search (Enter)"
              >
                {isAiParsing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{isAiParsing ? "Thinking..." : "AI Search"}</span>
              </button>
            )}

            {/* Filter Drawer Toggle Button */}
            <button
              type="button"
              onClick={() => setFiltersOpen(!filtersOpen)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
                filtersOpen || hasActiveFilters
                  ? "bg-joy-500 text-white border-joy-400"
                  : "bg-white/10 hover:bg-white/15 text-slate-300 border-white/10"
              }`}
              title="Toggle filter drawer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
              {filtersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-rose-500 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </form>

          {/* Suggested Tags (Popular Categories & Time-Based Terms from Portfolio Metadata) when search input is empty */}
          {!inputQuery.trim() && suggestedTags.length > 0 && (
            <div className="px-4 py-2.5 bg-slate-950/65 border-b border-white/10 space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-0.5">
                  <Tag className="w-3 h-3 text-joy-400" />
                  Suggested tags
                </span>
                {suggestedTags.map((tag) => {
                  const isActive =
                    (tag.kind === "category" && selectedCategory === tag.slug) ||
                    (tag.kind === "season" && selectedSeason === tag.label) ||
                    (tag.kind === "year" && selectedYear === tag.year);

                  let IconEl: React.ReactNode = <Tag className="w-3 h-3" />;
                  let baseStyle =
                    "bg-white/5 hover:bg-white/15 border-white/10 text-slate-200 hover:text-white";
                  let activeStyle =
                    "bg-joy-500 border-joy-400 text-white shadow-sm shadow-joy-500/25";

                  if (tag.kind === "category") {
                    IconEl = <FolderOpen className="w-3 h-3 text-violet-300" />;
                    baseStyle =
                      "bg-violet-500/10 hover:bg-violet-500/25 border-violet-400/25 hover:border-violet-400/50 text-violet-200 hover:text-white";
                    activeStyle =
                      "bg-violet-500 border-violet-300 text-white shadow-sm shadow-violet-500/30";
                  } else if (tag.kind === "season") {
                    IconEl =
                      tag.label === "Winter" ? (
                        <Snowflake className="w-3 h-3 text-sky-300" />
                      ) : tag.label === "Autumn" ? (
                        <Leaf className="w-3 h-3 text-orange-300" />
                      ) : tag.label === "Spring" ? (
                        <Flower className="w-3 h-3 text-pink-300" />
                      ) : (
                        <Sun className="w-3 h-3 text-amber-300" />
                      );
                    baseStyle =
                      "bg-amber-500/10 hover:bg-amber-500/25 border-amber-400/25 hover:border-amber-400/50 text-amber-200 hover:text-white";
                    activeStyle =
                      "bg-amber-500 border-amber-300 text-white shadow-sm shadow-amber-500/30";
                  } else if (tag.kind === "year") {
                    IconEl = <Calendar className="w-3 h-3 text-sky-300" />;
                    baseStyle =
                      "bg-sky-500/10 hover:bg-sky-500/25 border-sky-400/25 hover:border-sky-400/50 text-sky-200 hover:text-white";
                    activeStyle =
                      "bg-sky-500 border-sky-300 text-white shadow-sm shadow-sky-500/30";
                  } else if (tag.kind === "timeframe") {
                    IconEl = <Clock className="w-3 h-3 text-emerald-300" />;
                    baseStyle =
                      "bg-emerald-500/10 hover:bg-emerald-500/25 border-emerald-400/25 hover:border-emerald-400/50 text-emerald-200 hover:text-white";
                  }

                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => handleSelectSuggestedTag(tag)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-all cursor-pointer ${
                        isActive ? activeStyle : baseStyle
                      }`}
                      title={
                        tag.kind === "category"
                          ? `Filter by ${tag.label}`
                          : tag.kind === "timeframe"
                          ? `Search memories from the ${tag.label}`
                          : `Filter by ${tag.label}`
                      }
                    >
                      {isActive ? <Check className="w-3 h-3" /> : IconEl}
                      <span>{tag.label}</span>
                      {tag.count > 0 && (
                        <span className="text-[10px] opacity-65">({tag.count})</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Suggested Natural Language Prompts (when no filters are active) */}
              {!hasActiveFilters && suggestedQueries.length > 0 && !loading && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1 border-t border-white/5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-joy-400 shrink-0">
                    <Sparkles className="w-3 h-3" />
                    Try asking:
                  </span>
                  {suggestedQueries.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSelectSuggestion(prompt)}
                      className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-joy-500/20 border border-white/10 hover:border-joy-400/40 text-slate-300 hover:text-white text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* AI Natural Language Understanding Strip */}
          {inputQuery.trim() && (activeInterpretation || isAiParsing || aiError) && (
            <div className="px-4 py-2.5 bg-gradient-to-r from-joy-500/10 via-slate-950/60 to-teal-500/10 border-b border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider shrink-0 border ${
                      activeInterpretation?.engine === "gemini"
                        ? "bg-joy-500/25 border-joy-400/40 text-joy-300"
                        : "bg-white/10 border-white/15 text-slate-300"
                    }`}
                  >
                    {isAiParsing ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-2.5 h-2.5" />
                    )}
                    {isAiParsing
                      ? "Understanding"
                      : activeInterpretation?.engine === "gemini"
                      ? "AI Match"
                      : "Smart Match"}
                  </span>
                  <span className="text-slate-200 truncate text-xs font-medium">
                    {isAiParsing
                      ? "Analyzing your description against AI tags, people & categories..."
                      : activeInterpretation?.explanation}
                  </span>
                </div>
              </div>

              {aiError && (
                <div className="flex items-center gap-1.5 text-[11px] text-amber-300/90">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  <span>{aiError}</span>
                </div>
              )}

              {interpretedChips.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {interpretedChips.map((chip) => (
                    <span
                      key={chip.key}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-medium capitalize ${chip.tone}`}
                    >
                      <span>{chip.label}</span>
                      <button
                        type="button"
                        onClick={chip.onRemove}
                        className="hover:text-white opacity-75 hover:opacity-100 cursor-pointer"
                        title={`Remove ${chip.label}`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Active Manual Filter Pills Strip */}
          <div className="px-4 py-2.5 bg-slate-950/40 border-b border-white/5 flex items-center gap-2 flex-wrap text-xs">
            {/* Media Type Tabs */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/10 border border-white/10">
              <button
                type="button"
                onClick={() => setSelectedMediaType("all")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                  selectedMediaType === "all" ? "bg-joy-500 text-white shadow-sm" : "text-slate-300 hover:text-white"
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setSelectedMediaType("photo")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                  selectedMediaType === "photo" ? "bg-joy-500 text-white shadow-sm" : "text-slate-300 hover:text-white"
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                Photos
              </button>
              <button
                type="button"
                onClick={() => setSelectedMediaType("video")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all flex items-center gap-1 cursor-pointer ${
                  selectedMediaType === "video" ? "bg-joy-500 text-white shadow-sm" : "text-slate-300 hover:text-white"
                }`}
              >
                <Film className="w-3 h-3" />
                Videos
              </button>
            </div>

            {/* Selected Category Pill */}
            {selectedCategory && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-500/25 border border-violet-500/40 text-violet-300 text-xs font-semibold">
                <FolderOpen className="w-3 h-3 text-violet-400" />
                {categoryNameBySlug.get(selectedCategory) || selectedCategory}
                <button type="button" onClick={() => setSelectedCategory("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Person Pills */}
            {selectedPersons.map((p) => (
              <span
                key={p}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-joy-500/25 border border-joy-500/40 text-joy-300 text-xs font-semibold"
              >
                <User className="w-3 h-3 text-joy-400" />
                {p}
                <button type="button" onClick={() => togglePerson(p)} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {/* Selected Location Pill */}
            {selectedLocation && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                <MapPin className="w-3 h-3 text-emerald-400" />
                {selectedLocation}
                <button type="button" onClick={() => setSelectedLocation("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Season Pill */}
            {selectedSeason && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold">
                <Sun className="w-3 h-3 text-amber-400" />
                {selectedSeason}
                <button type="button" onClick={() => setSelectedSeason("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Age Pill */}
            {selectedAge && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-fuchsia-500/25 border border-fuchsia-500/40 text-fuchsia-300 text-xs font-semibold">
                <Cake className="w-3 h-3 text-fuchsia-400" />
                {selectedAge}
                <button type="button" onClick={() => setSelectedAge("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Year Pill */}
            {selectedYear && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-semibold">
                <Calendar className="w-3 h-3 text-sky-400" />
                {selectedYear}
                <button type="button" onClick={() => setSelectedYear(undefined)} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Activity Pill */}
            {selectedActivity && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/25 border border-indigo-500/40 text-indigo-300 text-xs font-semibold">
                <Activity className="w-3 h-3 text-indigo-400" />
                {selectedActivity}
                <button type="button" onClick={() => setSelectedActivity("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {/* Selected Object Pill */}
            {selectedObject && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-500/25 border border-teal-500/40 text-teal-300 text-xs font-semibold">
                <Box className="w-3 h-3 text-teal-400" />
                {selectedObject}
                <button type="button" onClick={() => setSelectedObject("")} className="hover:text-white ml-0.5">
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[11px] text-slate-400 hover:text-rose-400 underline underline-offset-2 ml-auto cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {/* Collapsible Filter Facet Drawer */}
          {filtersOpen && indexData?.facets && (
            <div className="p-4 sm:p-5 bg-slate-950/80 border-b border-white/10 space-y-4 max-h-72 overflow-y-auto no-scrollbar animate-in slide-in-from-top-2 duration-200">
              {/* Categories Selection */}
              {indexData.facets.categories && indexData.facets.categories.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <FolderOpen className="w-3.5 h-3.5 text-violet-400" />
                    <span>Categories</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.categories.map((cat) => {
                      const isSelected = selectedCategory === cat.slug;
                      return (
                        <button
                          key={cat.slug}
                          type="button"
                          onClick={() => setSelectedCategory(isSelected ? "" : cat.slug)}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 border cursor-pointer ${
                            isSelected
                              ? "bg-violet-500 text-white border-violet-400 shadow-md shadow-violet-500/20"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                          <span>{cat.name}</span>
                          <span className="text-[10px] opacity-60">({cat.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Persons Selection (Co-occurrence) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-joy-400" />
                    <span>Persons (Select multiple to find photos together)</span>
                  </div>
                  <Link
                    to="/people"
                    onClick={onClose}
                    className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 transition-colors whitespace-nowrap"
                  >
                    Manage People &amp; Faces
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {indexData.facets.persons.map((p) => {
                    const isSelected = selectedPersons.includes(p.name);
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => togglePerson(p.name)}
                        className={`px-3 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1.5 border cursor-pointer ${
                          isSelected
                            ? "bg-joy-500 text-white border-joy-400 shadow-md shadow-joy-500/20"
                            : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                        <span>{p.name}</span>
                        <span className="text-[10px] opacity-60">({p.count})</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Locations & Seasons Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Locations</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.locations.slice(0, 8).map((loc) => {
                      const isSelected = selectedLocation === loc.name;
                      return (
                        <button
                          key={loc.name}
                          type="button"
                          onClick={() => setSelectedLocation(isSelected ? "" : loc.name)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border cursor-pointer ${
                            isSelected
                              ? "bg-emerald-500 text-white border-emerald-400"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          <span>{loc.name}</span>
                          <span className="text-[10px] opacity-60">({loc.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Seasons</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.seasons.map((s) => {
                      const isSelected = selectedSeason === s.season;
                      return (
                        <button
                          key={s.season}
                          type="button"
                          onClick={() => setSelectedSeason(isSelected ? "" : s.season)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border cursor-pointer ${
                            isSelected
                              ? "bg-amber-500 text-white border-amber-400"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          <span>{s.season}</span>
                          <span className="text-[10px] opacity-60">({s.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Ages & Years Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {indexData.facets.ages.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                      <Cake className="w-3.5 h-3.5 text-fuchsia-400" />
                      <span>Ages &amp; Milestones</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {indexData.facets.ages.slice(0, 8).map((a) => {
                        const isSelected = selectedAge === a.age;
                        return (
                          <button
                            key={a.age}
                            type="button"
                            onClick={() => setSelectedAge(isSelected ? "" : a.age)}
                            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border cursor-pointer ${
                              isSelected
                                ? "bg-fuchsia-500 text-white border-fuchsia-400"
                                : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                            }`}
                          >
                            <span>{a.age}</span>
                            <span className="text-[10px] opacity-60">({a.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-sky-400" />
                    <span>Years</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {indexData.facets.years.map((y) => {
                      const isSelected = selectedYear === y.year;
                      return (
                        <button
                          key={y.year}
                          type="button"
                          onClick={() => setSelectedYear(isSelected ? undefined : y.year)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border cursor-pointer ${
                            isSelected
                              ? "bg-sky-500 text-white border-sky-400"
                              : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                          }`}
                        >
                          <span>{y.year}</span>
                          <span className="text-[10px] opacity-60">({y.count})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* AI-Detected Activities & Objects */}
              {(indexData.facets.activities.length > 0 || indexData.facets.objects.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {indexData.facets.activities.length > 0 && (
                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Activity className="w-3.5 h-3.5 text-indigo-400" />
                        <span>AI Activities</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {indexData.facets.activities.slice(0, 12).map((act) => {
                          const isSelected = selectedActivity === act.activity;
                          return (
                            <button
                              key={act.activity}
                              type="button"
                              onClick={() => setSelectedActivity(isSelected ? "" : act.activity)}
                              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border capitalize cursor-pointer ${
                                isSelected
                                  ? "bg-indigo-500 text-white border-indigo-400"
                                  : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                              }`}
                            >
                              <span>{act.activity}</span>
                              <span className="text-[10px] opacity-60">({act.count})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {indexData.facets.objects.length > 0 && (
                    <div>
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Box className="w-3.5 h-3.5 text-teal-400" />
                        <span>AI Object &amp; Scene Tags</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {indexData.facets.objects.slice(0, 16).map((obj) => {
                          const isSelected = selectedObject === obj.object;
                          return (
                            <button
                              key={obj.object}
                              type="button"
                              onClick={() => setSelectedObject(isSelected ? "" : obj.object)}
                              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all flex items-center gap-1 border capitalize cursor-pointer ${
                                isSelected
                                  ? "bg-teal-500 text-white border-teal-400"
                                  : "bg-white/5 hover:bg-white/15 text-slate-300 border-white/10"
                              }`}
                            >
                              <span>{obj.object}</span>
                              <span className="text-[10px] opacity-60">({obj.count})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Results Header */}
          <div className="px-4 py-2.5 bg-slate-900 flex items-center justify-between text-xs text-slate-400 border-b border-white/5">
            <span className="font-medium">
              Found <strong className="text-white">{scoredResults.length}</strong> matching{" "}
              {scoredResults.length === 1 ? "item" : "items"}
              {hasActiveFilters && scoredResults.length > 0 && (
                <span className="text-slate-500 ml-1.5">• sorted by relevance</span>
              )}
            </span>
            <span className="text-[11px] opacity-60 hidden sm:inline">
              Press Enter for AI search • Click any item to open Lightbox
            </span>
          </div>

          {/* Results Grid Container */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 no-scrollbar min-h-0">
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <Sparkles className="w-8 h-8 text-joy-400 animate-spin mb-3" />
                <span>Loading media index...</span>
              </div>
            ) : scoredResults.length > 0 ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                  {scoredResults.slice(0, visibleCount).map(({ record: item, matchedTags }, idx) => {
                    const matchedTagSet = new Set(matchedTags.map((t) => normalize(t)));
                    const aiTags = Array.from(
                      new Set([...(item.activities || []), ...(item.objects || [])])
                    );
                    // Surface matched AI tags first on the card
                    const sortedAiTags = [...aiTags].sort((a, b) => {
                      const aHit = matchedTagSet.has(normalize(a)) ? 1 : 0;
                      const bHit = matchedTagSet.has(normalize(b)) ? 1 : 0;
                      return bHit - aHit;
                    });

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (item.type === "video") {
                            pauseMusic();
                          }
                          setLightboxIndex(idx);
                        }}
                        className="group relative rounded-2xl overflow-hidden bg-slate-950 border border-white/10 hover:border-joy-400/60 transition-all duration-300 hover:scale-[1.02] cursor-pointer shadow-md hover:shadow-glow flex flex-col justify-between"
                      >
                        {/* Media Thumbnail */}
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/40 flex items-center justify-center">
                          {failedThumbIds.has(item.id) || (item.type === "video" && !item.thumbSrc) ? (
                            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 p-3 text-center select-none">
                              {item.type === "video" ? (
                                <>
                                  <div className="w-10 h-10 rounded-full bg-joy-500/20 border border-joy-500/40 flex items-center justify-center text-joy-400 mb-1.5 shadow-sm">
                                    <Film className="w-5 h-5" />
                                  </div>
                                  <span className="text-[10px] font-medium text-slate-300 line-clamp-1">{item.title}</span>
                                  <span className="text-[9px] text-joy-400/80 font-semibold uppercase tracking-wider mt-0.5">Video</span>
                                </>
                              ) : (
                                <>
                                  <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-slate-400 mb-1.5">
                                    <Sparkles className="w-5 h-5 text-joy-400" />
                                  </div>
                                  <span className="text-[10px] font-medium text-slate-400 line-clamp-1">{item.title}</span>
                                </>
                              )}
                            </div>
                          ) : (
                            <img
                              src={item.thumbSrc || (item.type === "photo" ? item.src : undefined)}
                              alt={item.title}
                              loading="lazy"
                              style={item.rotation ? { transform: `rotate(${item.rotation}deg)` } : undefined}
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                              onError={(e) => {
                                const target = e.currentTarget;
                                if (item.type === "photo" && item.src && target.getAttribute("data-tried-orig") !== "true") {
                                  target.setAttribute("data-tried-orig", "true");
                                  target.src = item.src;
                                } else {
                                  setFailedThumbIds((prev) => new Set(prev).add(item.id));
                                }
                              }}
                            />
                          )}

                          {/* Category Badge */}
                          {item.categoryName && (
                            <span className="absolute top-2 left-2 text-[9px] font-semibold px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-slate-200 border border-white/10 truncate max-w-[70%]">
                              {item.categoryName}
                            </span>
                          )}

                          {/* Video Indicator */}
                          {item.type === "video" && (
                            <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/60 backdrop-blur-md flex items-center justify-center text-white">
                              <Film className="w-3 h-3 text-joy-400" />
                            </div>
                          )}

                          {/* Age Badge */}
                          <div className="absolute bottom-2 left-2 flex items-center gap-1 flex-wrap">
                            {item.ages.length > 0 && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-joy-300 border border-white/10">
                                {item.ages[0].displayAge}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Card Caption Info */}
                        <div className="p-2.5 text-xs bg-slate-950/80 flex-1 flex flex-col justify-between">
                          <div>
                            <h4 className="font-semibold text-white truncate text-[11px] group-hover:text-joy-300 transition-colors">
                              {item.eventTitle || item.title}
                            </h4>

                            <div className="flex items-center justify-between text-[10px] text-slate-400 mt-0.5 gap-1">
                              <span className="truncate">{item.date.formatted}</span>
                              {item.location.city && (
                                <span className="truncate text-slate-400 flex items-center gap-0.5 shrink-0">
                                  <MapPin className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                                  {item.location.city}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Persons & AI Tags */}
                          {(item.persons.length > 0 || sortedAiTags.length > 0) && (
                            <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                              {item.persons.slice(0, 3).map((p) => (
                                <span
                                  key={`p-${p}`}
                                  className="text-[9px] px-1.5 py-0.5 rounded bg-white/10 text-slate-200 font-medium"
                                >
                                  {p}
                                </span>
                              ))}
                              {sortedAiTags.slice(0, 3).map((tag) => {
                                const isMatched = matchedTagSet.has(normalize(tag));
                                return (
                                  <span
                                    key={`t-${tag}`}
                                    className={`inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded capitalize font-medium ${
                                      isMatched
                                        ? "bg-teal-500/25 text-teal-200 border border-teal-400/40"
                                        : "bg-teal-500/10 text-teal-300/80 border border-teal-500/15"
                                    }`}
                                  >
                                    <Tag className="w-2 h-2 opacity-75" />
                                    {tag}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Load More Button */}
                {scoredResults.length > visibleCount && (
                  <div className="flex justify-center mt-6 mb-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + 60)}
                      className="px-6 py-2 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold tracking-wide border border-white/15 transition-all shadow-sm hover:scale-105 cursor-pointer"
                    >
                      Load more ({scoredResults.length - visibleCount} remaining)
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-center max-w-sm mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-slate-400 mb-3">
                  <Compass className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-base text-white">No matching media found</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Try describing the scene differently, removing one of the understood tags above, or clearing filters.
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="mt-4 px-4 py-1.5 rounded-full bg-joy-500 hover:bg-joy-600 text-white text-xs font-semibold shadow-md transition-all cursor-pointer"
                  >
                    Clear All Filters
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox for clicked search result */}
      {lightboxIndex !== null && (
        <LightboxModal
          isOpen={true}
          allowOverSearch={true}
          onClose={() => {
            setLightboxIndex(null);
            resumeMusic();
          }}
          items={lightboxItems}
          initialIndex={lightboxIndex}
        />
      )}
    </>
  );
}
