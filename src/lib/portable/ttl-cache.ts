/**
 * Generic in-memory TTL + LRU + Single-Flight deduplication cache.
 *
 * Dependencies: None
 * Input: TtlCacheOptions ({ ttlMs, maxEntries?, now? })
 * Output: TtlCache<K, V> with get, set, delete, clear, invalidateWhere, getOrLoad, size
 *
 * Example:
 *   const cache = createTtlCache<number, User>({ ttlMs: 30_000, maxEntries: 500 });
 *   const user = await cache.getOrLoad(1, () => fetchUserFromDb(1));
 */

export interface TtlCacheOptions {
  /** Default time-to-live in milliseconds (> 0). */
  ttlMs: number;
  /** Maximum entries retained before evicting oldest (default: 500). */
  maxEntries?: number;
  /** Injectable clock function for deterministic unit tests (default: Date.now). */
  now?: () => number;
}

interface CacheEntry<V> {
  value: V;
  expiresAt: number;
}

export interface TtlCache<K, V> {
  get(key: K): V | undefined;
  set(key: K, value: V, ttlMs?: number): void;
  delete(key: K): boolean;
  clear(): void;
  invalidateWhere(predicate: (key: K, value: V) => boolean): number;
  getOrLoad(
    key: K,
    loader: () => Promise<V>,
    options?: { ttlMs?: number; shouldCache?: (value: V) => boolean },
  ): Promise<V>;
  readonly size: number;
}

export function createTtlCache<K, V>(options: TtlCacheOptions): TtlCache<K, V> {
  const defaultTtlMs = Math.max(1, options.ttlMs);
  const maxEntries = Math.max(1, options.maxEntries ?? 500);
  const nowFn = options.now ?? Date.now;

  const store = new Map<K, CacheEntry<V>>();
  const inFlight = new Map<K, Promise<V>>();

  function evictOverflow(): void {
    while (store.size > maxEntries) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      store.delete(oldestKey);
    }
  }

  function get(key: K): V | undefined {
    const entry = store.get(key);
    if (!entry) {
      return undefined;
    }
    if (nowFn() >= entry.expiresAt) {
      store.delete(key);
      return undefined;
    }
    // Refresh recency for LRU ordering
    store.delete(key);
    store.set(key, entry);
    return entry.value;
  }

  function set(key: K, value: V, ttlMs?: number): void {
    const effectiveTtl = Math.max(1, ttlMs ?? defaultTtlMs);
    store.delete(key);
    store.set(key, {
      value,
      expiresAt: nowFn() + effectiveTtl,
    });
    evictOverflow();
  }

  function del(key: K): boolean {
    inFlight.delete(key);
    return store.delete(key);
  }

  function clear(): void {
    store.clear();
    inFlight.clear();
  }

  function invalidateWhere(predicate: (key: K, value: V) => boolean): number {
    let removed = 0;
    for (const [key, entry] of store.entries()) {
      if (predicate(key, entry.value)) {
        store.delete(key);
        inFlight.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  async function getOrLoad(
    key: K,
    loader: () => Promise<V>,
    loadOptions?: { ttlMs?: number; shouldCache?: (value: V) => boolean },
  ): Promise<V> {
    const cached = get(key);
    if (cached !== undefined) {
      return cached;
    }

    const existingPromise = inFlight.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = loader()
      .then((value) => {
        const shouldCache = loadOptions?.shouldCache ? loadOptions.shouldCache(value) : true;
        if (shouldCache && inFlight.get(key) === promise) {
          set(key, value, loadOptions?.ttlMs);
        }
        return value;
      })
      .finally(() => {
        if (inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });

    inFlight.set(key, promise);
    return promise;
  }

  return {
    get,
    set,
    delete: del,
    clear,
    invalidateWhere,
    getOrLoad,
    get size() {
      return store.size;
    },
  };
}
