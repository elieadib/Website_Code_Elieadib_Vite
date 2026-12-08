export type MediaType = "photo" | "video";

export interface MediaItem {
  id: string;
  filename: string;
  title: string;
  src: string;
  thumbSrc?: string;
  type: MediaType;
  extension: string;
  sizeBytes?: number;
  date?: string;
  timestamp?: number;
  categorySlug: string;
  categoryName: string;
  eventId: string;
  eventTitle: string;
  aspectRatio?: string;
  gifSrc?: string;
  previewVideoSrc?: string;
  rotation?: number;
}

export interface EventFolder {
  id: string;
  folderName: string;
  title: string;
  subtitle?: string;
  displayAge?: string;
  monthNumber?: number;
  rawDate: string;
  formattedDate: string;
  categorySlug: string;
  categoryName: string;
  coverMedia: MediaItem;
  items: MediaItem[];
  photoCount: number;
  videoCount: number;
  folderThumbSrc?: string;
  folderGifSrc?: string;
  folderPreviewVideoSrc?: string;
}

export interface CategoryConfig {
  id: string;
  name: string;
  slug: string;
  folderName: string;
  description: string;
  type: "photo" | "video" | "mixed";
  icon: string;
  accentColor: string;
  themeClass: string;
  badgeColor: string;
  singleLevel?: boolean;
}

export interface Category extends CategoryConfig {
  events: EventFolder[];
  totalItems: number;
  totalPhotos: number;
  totalVideos: number;
}

export interface PortfolioStats {
  totalCategories: number;
  totalEvents: number;
  totalPhotos: number;
  totalVideos: number;
}

export interface PortfolioData {
  categories: Category[];
  heroMedia: MediaItem[];
  recentEvents: EventFolder[];
  stats: PortfolioStats;
  lastScanned: string;
}

export interface AudioTrack {
  id: string;
  title: string;
  genre: string;
  src: string;
  filename: string;
}
