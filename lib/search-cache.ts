let searchCacheInvalidatedAt = 0;

/**
 * Marks the search index cache as invalidated so that subsequent search queries
 * reload or rebuild the index dynamically.
 */
export function invalidateSearchIndexCache(): void {
  searchCacheInvalidatedAt = Date.now();
}

/**
 * Returns the timestamp (ms) when search index was last invalidated.
 */
export function getSearchCacheInvalidatedAt(): number {
  return searchCacheInvalidatedAt;
}
