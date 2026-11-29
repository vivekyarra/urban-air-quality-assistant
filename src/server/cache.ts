interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Runtime cache performance and capacity metrics.
 */
export interface CacheStats {
  hits: number;
  misses: number;
  evictions: number;
  size: number;
}

/**
 * Result returned by {@link TtlCache.getOrLoad}.
 */
export interface CacheLoadResult<T> {
  value: T;
  cached: boolean;
}

/**
 * Bounded in-memory cache with per-entry TTL, LRU eviction, and in-flight request deduplication.
 */
export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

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
      this.misses += 1;
      return undefined;
    }

    if (Date.now() >= entry.expiresAt) {
      this.store.delete(key);
      this.evictions += 1;
      this.misses += 1;
      return undefined;
    }

    // Refresh LRU order by re-inserting at the end of Map iteration order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  /**
   * Return a cached value or coalesce concurrent misses into a single upstream loader invocation.
   */
  async getOrLoad(
    key: string,
    loader: () => Promise<T>,
    customTtlMs?: number,
  ): Promise<CacheLoadResult<T>> {
    const cachedValue = this.get(key);
    if (cachedValue !== undefined) {
      return { value: cachedValue, cached: true };
    }

    const existingInFlight = this.inFlight.get(key);
    if (existingInFlight) {
      const value = await existingInFlight;
      return { value, cached: false };
    }

    const loadPromise = (async () => {
      const value = await loader();
      this.set(key, value, customTtlMs);
      return value;
    })();

    this.inFlight.set(key, loadPromise);

    try {
      const value = await loadPromise;
      return { value, cached: false };
    } finally {
      if (this.inFlight.get(key) === loadPromise) {
        this.inFlight.delete(key);
      }
    }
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
          this.evictions += 1;
        }
      }
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + effectiveTtl,
    });
  }

  /**
   * Remove all entries and pending in-flight trackers from the cache.
   */
  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }

  /**
   * Return the current number of non-expired entries in the cache.
   */
  size(): number {
    this.pruneExpired();
    return this.store.size;
  }

  /**
   * Return cache hit, miss, eviction, and current size metrics.
   */
  getStats(): CacheStats {
    return {
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      size: this.size(),
    };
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

    this.evictions += removed;
    return removed;
  }
}
