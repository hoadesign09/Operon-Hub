'use client';

import { createTtlCache } from '@/lib/portable/ttl-cache';

const DEFAULT_REFERENCE_TTL_MS = 60_000;
const MAX_REFERENCE_ENTRIES = 100;

const referenceCache = createTtlCache<string, unknown>({
  ttlMs: DEFAULT_REFERENCE_TTL_MS,
  maxEntries: MAX_REFERENCE_ENTRIES,
});

export interface FetchCachedJsonOptions {
  ttlMs?: number;
  bypassCache?: boolean;
}

/**
 * Fetch JSON from a shared reference endpoint with TTL caching and single-flight deduplication.
 * Intentionally avoids binding a single mount's AbortSignal to the shared in-flight request so
 * React StrictMode double-mounts and concurrent callers share 1 HTTP request cleanly.
 */
export async function fetchCachedJson<T>(
  url: string,
  options?: FetchCachedJsonOptions,
): Promise<T> {
  if (options?.bypassCache) {
    referenceCache.delete(url);
  }

  const result = await referenceCache.getOrLoad(
    url,
    async () => {
      const res = await fetch(url);
      const json = (await res.json().catch(() => null)) as T | null;
      if (!res.ok || json === null) {
        const errMsg =
          (json as { error?: { message?: string } } | null)?.error?.message ??
          `Request failed (${res.status})`;
        throw new Error(errMsg);
      }
      return json;
    },
    {
      ttlMs: options?.ttlMs ?? DEFAULT_REFERENCE_TTL_MS,
      shouldCache: (val) => val !== null && val !== undefined,
    },
  );

  return result as T;
}

/**
 * Invalidate cached reference entries. Pass a URL prefix (e.g. '/api/v1/hrm/org/departments')
 * to clear matching entries, or omit to clear the entire client reference cache.
 */
export function invalidateReferenceCache(urlPrefix?: string): void {
  if (!urlPrefix) {
    referenceCache.clear();
    return;
  }
  referenceCache.invalidateWhere((key) => key.startsWith(urlPrefix));
}
