import { describe, expect, it, vi } from 'vitest';
import { createTtlCache } from '@/lib/portable/ttl-cache';

describe('createTtlCache (portable)', () => {
  it('caches values until TTL expires and supports LRU eviction', () => {
    let now = 1_000;
    const cache = createTtlCache<string, number>({
      ttlMs: 500,
      maxEntries: 2,
      now: () => now,
    });

    cache.set('a', 1);
    cache.set('b', 2);
    expect(cache.get('a')).toBe(1); // 'a' becomes most recently used
    cache.set('c', 3); // evicts 'b'

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(1);
    expect(cache.get('c')).toBe(3);

    now += 500;
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBeUndefined();
  });

  it('deduplicates concurrent in-flight getOrLoad calls (single-flight)', async () => {
    const cache = createTtlCache<number, string>({ ttlMs: 10_000 });
    const loader = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      return 'loaded-value';
    });

    const results = await Promise.all([
      cache.getOrLoad(1, loader),
      cache.getOrLoad(1, loader),
      cache.getOrLoad(1, loader),
    ]);

    expect(results).toEqual(['loaded-value', 'loaded-value', 'loaded-value']);
    expect(loader).toHaveBeenCalledTimes(1);

    // Subsequent call hits cache directly
    const cached = await cache.getOrLoad(1, loader);
    expect(cached).toBe('loaded-value');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('respects shouldCache=false and clears in-flight on error', async () => {
    const cache = createTtlCache<string, string | null>({ ttlMs: 10_000 });
    const nullLoader = vi.fn(async () => null);

    const v1 = await cache.getOrLoad('missing', nullLoader, {
      shouldCache: (v) => v !== null,
    });
    const v2 = await cache.getOrLoad('missing', nullLoader, {
      shouldCache: (v) => v !== null,
    });
    expect(v1).toBeNull();
    expect(v2).toBeNull();
    expect(nullLoader).toHaveBeenCalledTimes(2);

    let failOnce = true;
    const flakyLoader = vi.fn(async () => {
      if (failOnce) {
        failOnce = false;
        throw new Error('transient');
      }
      return 'ok';
    });

    await expect(cache.getOrLoad('flaky', flakyLoader)).rejects.toThrow('transient');
    await expect(cache.getOrLoad('flaky', flakyLoader)).resolves.toBe('ok');
    expect(flakyLoader).toHaveBeenCalledTimes(2);
  });

  it('supports delete, clear, and invalidateWhere', () => {
    const cache = createTtlCache<string, { role: string }>({ ttlMs: 10_000 });
    cache.set('u1', { role: 'ADMIN' });
    cache.set('u2', { role: 'STAFF' });
    cache.set('u3', { role: 'ADMIN' });

    const removed = cache.invalidateWhere((_k, v) => v.role === 'ADMIN');
    expect(removed).toBe(2);
    expect(cache.size).toBe(1);
    expect(cache.get('u2')).toEqual({ role: 'STAFF' });

    cache.delete('u2');
    expect(cache.size).toBe(0);
  });

  it('does not cache stale values if delete() or clear() runs mid-flight', async () => {
    const cache = createTtlCache<number, string>({ ttlMs: 10_000 });
    let resolveLoader!: (value: string) => void;
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveLoader = resolve;
        }),
    );

    const pending = cache.getOrLoad(42, loader);
    cache.delete(42);
    resolveLoader('stale-before-revoke');

    const result = await pending;
    expect(result).toBe('stale-before-revoke');
    expect(cache.get(42)).toBeUndefined();
    expect(cache.size).toBe(0);
  });
});
