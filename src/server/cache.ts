interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Bounded in-memory cache with per-entry TTL and LRU eviction.
 */
export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  /**
   * Create a bounded TTL cache.
   * @param maxEntries Maximum number of entries before LRU eviction (default: 200).
   * @param ttlMs Time-to-live in milliseconds (default: 5 minutes).
   */
  constructor(maxEntries = 200, ttlMs = 5 * 60 * 1000) {
    if (maxEntries < 1) {
      throw new RangeError('maxEntries must be at least 1');
    }
    if (ttlMs < 1) {
      throw new RangeError('ttlMs must be at least 1');
    }
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  /**
   * Retrieve a cached value if present and unexpired, refreshing its recency.
   */
  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      return undefined;
    }

    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    // Refresh LRU order by re-inserting at the end of Map iteration order
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  /**
   * Store a value with optional custom TTL, evicting expired or least-recently-used entries if full.
   */
  set(key: string, value: T, customTtlMs?: number): void {
    const effectiveTtl = customTtlMs ?? this.ttlMs;
    if (effectiveTtl < 1) {
      return;
    }

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      this.pruneExpired();
      if (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + effectiveTtl,
    });
  }

  /**
   * Remove all entries from the cache.
   */
  clear(): void {
    this.store.clear();
  }

  /**
   * Return the current number of non-expired entries in the cache.
   */
  size(): number {
    this.pruneExpired();
    return this.store.size;
  }

  /**
   * Remove all expired entries and return the number of pruned items.
   */
  pruneExpired(): number {
    const now = Date.now();
    let removed = 0;

    for (const [key, entry] of this.store.entries()) {
      if (now >= entry.expiresAt) {
        this.store.delete(key);
        removed += 1;
      }
    }

    return removed;
  }
}
