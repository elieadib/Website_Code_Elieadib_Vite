export type Season = "Spring" | "Summer" | "Autumn" | "Winter";

export interface PersonAgeRecord {
  person: string;
  displayAge: string;
  ageMonths?: number;
  ageYears?: number;
}

export interface MediaLocation {
  country?: string;
  city?: string;
  placeName?: string;
  latitude?: number;
  longitude?: number;
}

export interface MediaDateRecord {
  year: number;
  month: number;
  day?: number;
  formatted: string;
  rawDate: string;
}

export interface MediaSearchRecord {
  id: string;
  src: string;
  thumbSrc?: string;
  filename: string;
  title: string;
  type: "photo" | "video";
  categorySlug: string;
  categoryName: string;
  eventId: string;
  eventTitle: string;
  rotation?: number;

  // 1 & 8: Persons & Co-occurrence
  persons: string[];
  personCount: number;

  // 2: Activities
  activities: string[];

  // 3: Objects & Scenes (AI-generated vision tags)
  objects: string[];

  // 4: Location
  location: MediaLocation;

  // 5: Season
  season: Season;

  // 6: Date
  date: MediaDateRecord;

  // 7: Age
  ages: PersonAgeRecord[];

  // Flat normalized tokens for rapid searching
  searchTokens: string[];
}

export interface SearchFilterCriteria {
  persons?: string[];
  personMatchMode?: "all" | "any";
  activities?: string[];
  objects?: string[];
  categorySlugs?: string[];
  country?: string;
  city?: string;
  locations?: string[];
  season?: Season;
  seasons?: Season[];
  year?: number;
  years?: number[];
  yearFrom?: number;
  yearTo?: number;
  month?: number;
  months?: number[];
  age?: string;
  ages?: string[];
  minPersonCount?: number;
  maxPersonCount?: number;
  keywords?: string[];
  freeText?: string;
  mediaType?: "all" | "photo" | "video";
}

export interface SearchFacetOptions {
  categories?: { slug: string; name: string; count: number }[];
  persons: { name: string; count: number }[];
  locations: { name: string; type: "country" | "city" | "place"; count: number }[];
  seasons: { season: Season; count: number }[];
  years: { year: number; count: number }[];
  ages: { age: string; count: number }[];
  activities: { activity: string; count: number }[];
  objects: { object: string; count: number }[];
}

export interface SearchIndexData {
  version: string;
  generatedAt: string;
  totalRecords: number;
  facets: SearchFacetOptions;
  records: MediaSearchRecord[];
}

export interface NaturalLanguageInterpretation {
  query: string;
  explanation: string;
  criteria: SearchFilterCriteria;
  engine: "gemini" | "local";
}

export interface ScoredSearchResult {
  record: MediaSearchRecord;
  score: number;
  matchedReasons: string[];
  matchedTags: string[];
}
