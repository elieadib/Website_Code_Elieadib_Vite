import { Category, MediaItem } from "./types";

/**
 * Fisher-Yates array shuffle
 */
export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Fairly interleaves and shuffles media items across ALL event subfolders
 * under a single category so every event subfolder is evenly and randomly represented.
 */
export function getInterleavedCategoryMedia(category: Category): MediaItem[] {
  if (!category.events || category.events.length === 0) return [];

  // Filter events with items
  const validEvents = category.events.filter((e) => e.items && e.items.length > 0);
  if (validEvents.length === 0) return [];
  if (validEvents.length === 1) {
    return shuffleArray(validEvents[0].items);
  }

  // Shuffle each event pool individually, then shuffle the initial event order
  const pools = shuffleArray(validEvents).map((e) => shuffleArray(e.items));

  // Round-robin interleave across all event folders
  const interleaved: MediaItem[] = [];
  let round = 0;
  let hasMore = true;

  while (hasMore) {
    hasMore = false;
    for (const pool of pools) {
      if (round < pool.length) {
        interleaved.push(pool[round]);
        hasMore = true;
      }
    }
    round++;
  }

  return interleaved;
}

/**
 * Fairly interleaves photos from ALL events across ALL categories for the main site background
 */
export function getInterleavedGlobalHeroPhotos(categories: Category[]): MediaItem[] {
  const eventPhotoPools: MediaItem[][] = [];

  for (const cat of categories) {
    for (const ev of cat.events) {
      const photos = ev.items.filter(
        (i) =>
          i.type === "photo" &&
          !i.filename.toLowerCase().includes("icon") &&
          !i.filename.toLowerCase().includes("avatar")
      );
      if (photos.length > 0) {
        eventPhotoPools.push(shuffleArray(photos));
      }
    }
  }

  if (eventPhotoPools.length === 0) return [];

  // Shuffle the event pools
  const shuffledPools = shuffleArray(eventPhotoPools);

  const result: MediaItem[] = [];
  let round = 0;
  let hasMore = true;

  while (hasMore) {
    hasMore = false;
    for (const pool of shuffledPools) {
      if (round < pool.length) {
        result.push(pool[round]);
        hasMore = true;
      }
    }
    round++;
  }

  return result;
}

/**
 * Resolves a human-readable Album Name & 4-digit Year for a media item
 * without falling back to raw camera/NAS filenames (e.g. "Image 009", "C251").
 */
export function getMediaAlbumYearLabel(item: MediaItem): {
  albumName: string;
  year: string | null;
} {
  let albumName = (item.eventTitle || "").trim();
  if (!albumName || /^(?:\d{4}\s+)?20xx$/i.test(albumName)) {
    albumName = (item.categoryName || "").trim();
  }

  let year: string | null = null;
  if (item.date) {
    const match = item.date.match(/\b(19\d{2}|20\d{2})\b/);
    if (match) year = match[1];
  }
  if (!year && typeof item.timestamp === "number" && item.timestamp > 0) {
    const y = new Date(item.timestamp).getFullYear();
    if (y >= 1970 && y <= 2100) year = String(y);
  }
  if (!year && item.eventId) {
    const match = item.eventId.match(/(?:^|\D)(19\d{2}|20\d{2})(?:\D|$)/);
    if (match) year = match[1];
  }
  if (!year && albumName) {
    const match = albumName.match(/\b(19\d{2}|20\d{2})\b/);
    if (match) year = match[1];
  }

  return {
    albumName: albumName || "Collection",
    year,
  };
}
