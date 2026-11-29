import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TtlCache } from '../src/server/cache.js';

describe('TtlCache efficiency and deduplication', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('maintains bounded memory and accurate stats under 1,500 rapid insertions and lookups', () => {
    const maxEntries = 100;
    const totalInsertions = 1_500;
    const cache = new TtlCache<number>(maxEntries, 60_000);

    for (let i = 0; i < totalInsertions; i += 1) {
      cache.set(`key:${i}`, i);
      expect(cache.size()).toBeLessThanOrEqual(maxEntries);
    }

    // Most recent 100 keys should be present (hits)
    for (let i = totalInsertions - maxEntries; i < totalInsertions; i += 1) {
      expect(cache.get(`key:${i}`)).toBe(i);
    }

    // Oldest 50 keys should have been evicted (misses)
    for (let i = 0; i < 50; i += 1) {
      expect(cache.get(`key:${i}`)).toBeUndefined();
    }

    const stats = cache.getStats();
    expect(stats).toEqual({
      hits: 100,
      misses: 50,
      evictions: totalInsertions - maxEntries,
      size: maxEntries,
    });
  });

  it('tracks TTL expirations in evictions and misses', () => {
    const cache = new TtlCache<string>(50, 1_000);
    cache.set('ephemeral:1', 'a');
    cache.set('ephemeral:2', 'b');

    expect(cache.get('ephemeral:1')).toBe('a');

    vi.advanceTimersByTime(1_000);
    expect(cache.get('ephemeral:1')).toBeUndefined();
    expect(cache.pruneExpired()).toBe(1);

    expect(cache.getStats()).toEqual({
      hits: 1,
      misses: 1,
      evictions: 2,
      size: 0,
    });
  });

  it('coalesces 10 concurrent getOrLoad calls into a single loader invocation', async () => {
    const cache = new TtlCache<string>(50, 60_000);
    let resolveLoader!: (value: string) => void;
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    const pending = Array.from({ length: 10 }, () => cache.getOrLoad('city:tokyo', loader));
    expect(loader).toHaveBeenCalledTimes(1);

    resolveLoader('aqi:28');
    const results = await Promise.all(pending);

    expect(loader).toHaveBeenCalledTimes(1);
    for (const result of results) {
      expect(result).toEqual({ value: 'aqi:28', cached: false });
    }

    // Subsequent call is served directly from cache
    const cachedResult = await cache.getOrLoad('city:tokyo', loader);
    expect(cachedResult).toEqual({ value: 'aqi:28', cached: true });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('cleans up in-flight state on loader failure so subsequent calls can retry', async () => {
    const cache = new TtlCache<string>(50, 60_000);
    const loader = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('upstream timeout'))
      .mockResolvedValueOnce('recovered');

    await expect(cache.getOrLoad('city:delhi', loader)).rejects.toThrow('upstream timeout');

    const retryResult = await cache.getOrLoad('city:delhi', loader);
    expect(retryResult).toEqual({ value: 'recovered', cached: false });
    expect(loader).toHaveBeenCalledTimes(2);
  });
});
