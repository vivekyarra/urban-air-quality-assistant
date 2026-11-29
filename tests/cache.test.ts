import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TtlCache } from '../src/server/cache.js';

describe('TtlCache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('validates constructor bounds', () => {
    expect(() => new TtlCache(0, 1000)).toThrow(RangeError);
    expect(() => new TtlCache(10, 0)).toThrow(RangeError);
  });

  it('stores and retrieves values before TTL expires', () => {
    const cache = new TtlCache<string>(10, 5_000);
    cache.set('city:london', 'aqi-42');

    expect(cache.get('city:london')).toBe('aqi-42');
    expect(cache.size()).toBe(1);

    vi.advanceTimersByTime(4_999);
    expect(cache.get('city:london')).toBe('aqi-42');
  });

  it('expires entries once TTL has elapsed', () => {
    const cache = new TtlCache<number>(10, 5_000);
    cache.set('temp', 100);

    vi.advanceTimersByTime(5_000);
    expect(cache.get('temp')).toBeUndefined();
    expect(cache.size()).toBe(0);
  });

  it('supports custom per-entry TTL and ignores non-positive custom TTL', () => {
    const cache = new TtlCache<string>(10, 10_000);
    cache.set('short', 'val', 1_000);
    cache.set('ignored', 'nope', 0);

    expect(cache.get('ignored')).toBeUndefined();
    expect(cache.get('short')).toBe('val');

    vi.advanceTimersByTime(1_000);
    expect(cache.get('short')).toBeUndefined();
  });

  it('evicts the least-recently-used entry when maxEntries is reached', () => {
    const cache = new TtlCache<string>(2, 60_000);
    cache.set('a', '1');
    cache.set('b', '2');

    // Access 'a' so 'b' becomes the least-recently-used key
    expect(cache.get('a')).toBe('1');

    cache.set('c', '3');
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('1');
    expect(cache.get('c')).toBe('3');
  });

  it('prunes expired entries and clears all entries', () => {
    const cache = new TtlCache<string>(5, 1_000);
    cache.set('k1', 'v1', 1_000);
    cache.set('k2', 'v2', 5_000);

    vi.advanceTimersByTime(2_000);
    expect(cache.pruneExpired()).toBe(1);
    expect(cache.get('k1')).toBeUndefined();
    expect(cache.get('k2')).toBe('v2');

    cache.clear();
    expect(cache.size()).toBe(0);
  });
});
