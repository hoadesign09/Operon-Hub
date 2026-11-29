/**
 * Pure utilities for SharePoint-style People Picker controls (diacritic-insensitive search,
 * initials avatar generation, and comma-separated name list parsing/formatting).
 *
 * Dependencies: None
 *
 * Example:
 * ```ts
 * const matches = filterPeopleOptions(members, 'nguyen an', 15);
 * const initials = getPersonInitials('Nguyễn Văn An'); // "NA"
 * ```
 */

export interface SearchablePersonLike {
  fullName: string;
  email?: string | null;
  code?: string | null;
  subtitle?: string | null;
  department?: string | null;
  branch?: string | null;
}

const COMBINING_DIACRITICS_REGEX = /[\u0300-\u036f]/g;
const VIETNAMESE_D_LOWER = /đ/g;
const VIETNAMESE_D_UPPER = /Đ/g;
const MULTI_SPACE_REGEX = /\s+/g;

/**
 * Normalizes text for accent-insensitive, case-insensitive comparison
 * (supports Vietnamese diacritics including đ/Đ).
 */
export function normalizePersonSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(VIETNAMESE_D_LOWER, 'd')
    .replace(VIETNAMESE_D_UPPER, 'd')
    .normalize('NFD')
    .replace(COMBINING_DIACRITICS_REGEX, '')
    .toLowerCase()
    .replace(MULTI_SPACE_REGEX, ' ')
    .trim();
}

/**
 * Splits a search query into up to 5 normalized tokens.
 */
export function tokenizePersonQuery(query: string | null | undefined): string[] {
  const normalized = normalizePersonSearchText(query);
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean).slice(0, 5);
}

/**
 * Filters and ranks local person options using multi-token diacritic-insensitive matching.
 * Exact / prefix matches on fullName, code, or email rank first.
 */
export function filterPeopleOptions<T extends SearchablePersonLike>(
  options: readonly T[],
  query: string,
  limit = 20,
): T[] {
  const maxItems = Math.max(1, limit);
  const tokens = tokenizePersonQuery(query);
  if (tokens.length === 0) {
    return options.slice(0, maxItems);
  }

  const fullQuery = tokens.join(' ');
  const scored: Array<{ item: T; score: number }> = [];

  for (const item of options) {
    const nameNorm = normalizePersonSearchText(item.fullName);
    const emailNorm = normalizePersonSearchText(item.email);
    const codeNorm = normalizePersonSearchText(item.code);
    const extraNorm = normalizePersonSearchText(
      [item.subtitle, item.department, item.branch].filter(Boolean).join(' '),
    );
    const haystack = `${nameNorm} ${emailNorm} ${codeNorm} ${extraNorm}`;

    let allMatch = true;
    for (const token of tokens) {
      if (!haystack.includes(token)) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    let score = 0;
    if (nameNorm === fullQuery || codeNorm === fullQuery || emailNorm === fullQuery) {
      score = 100;
    } else if (nameNorm.startsWith(fullQuery) || codeNorm.startsWith(fullQuery)) {
      score = 80;
    } else if (emailNorm.startsWith(fullQuery)) {
      score = 70;
    } else if (tokens.every((t) => nameNorm.includes(t))) {
      score = 60;
    } else {
      score = 30;
    }

    scored.push({ item, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.item.fullName.localeCompare(b.item.fullName, 'vi');
  });

  return scored.slice(0, maxItems).map((entry) => entry.item);
}

/**
 * Returns 1–2 uppercase avatar initials from a person's display name.
 * For multi-word names (e.g. "Nguyễn Văn Minh"), uses first + last word ("NM").
 */
export function getPersonInitials(fullName: string | null | undefined): string {
  const withoutParens = (fullName ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  const cleaned = withoutParens.trim().replace(MULTI_SPACE_REGEX, ' ');
  if (!cleaned) return '?';
  const parts = cleaned
    .split(' ')
    .map((p) => p.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0].charAt(0);
  const last = parts[parts.length - 1].charAt(0);
  return `${first}${last}`.toUpperCase();
}

/**
 * Parses a comma/semicolon/newline-separated string of person names into a deduplicated array.
 */
export function parsePeopleNameList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of raw.split(/[,;\n]+/)) {
    const trimmed = part.trim().replace(MULTI_SPACE_REGEX, ' ');
    if (!trimmed) continue;
    const key = normalizePersonSearchText(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/**
 * Formats an array of person names back into a clean comma-separated string,
 * optionally enforcing a maxLength budget (e.g. VARCHAR(500)).
 */
export function formatPeopleNameList(names: readonly string[], maxLength = 500): string {
  const cleaned: string[] = [];
  const seen = new Set<string>();

  for (const raw of names) {
    const trimmed = raw.trim().replace(MULTI_SPACE_REGEX, ' ');
    if (!trimmed) continue;
    const key = normalizePersonSearchText(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }

  const joined = cleaned.join(', ');
  if (maxLength > 0 && joined.length > maxLength) {
    return joined.slice(0, maxLength).replace(/,\s*$/, '');
  }
  return joined;
}

/**
 * Splits display text into highlighted/non-highlighted segments matching the search query
 * (supports Vietnamese diacritic-insensitive highlight).
 */
export function splitHighlightSegments(
  text: string,
  query: string,
): Array<{ text: string; match: boolean }> {
  if (!text) return [];
  const tokens = tokenizePersonQuery(query);
  if (tokens.length === 0) {
    return [{ text, match: false }];
  }

  const chars = Array.from(text);
  const normChars: string[] = [];
  const indexMap: number[] = [];

  for (let i = 0; i < chars.length; i += 1) {
    const piece = normalizePersonSearchText(chars[i]);
    if (!piece) {
      normChars.push(' ');
      indexMap.push(i);
    } else {
      for (let j = 0; j < piece.length; j += 1) {
        normChars.push(piece[j]);
        indexMap.push(i);
      }
    }
  }

  const normFull = normChars.join('');
  const matchedCharFlags = new Array<boolean>(chars.length).fill(false);

  for (const token of tokens) {
    let startIdx = 0;
    while (startIdx < normFull.length) {
      const found = normFull.indexOf(token, startIdx);
      if (found === -1) break;
      for (let k = found; k < found + token.length; k += 1) {
        const origIdx = indexMap[k];
        if (origIdx !== undefined) {
          matchedCharFlags[origIdx] = true;
        }
      }
      startIdx = found + token.length;
    }
  }

  const segments: Array<{ text: string; match: boolean }> = [];
  let buf = '';
  let currentMatch = matchedCharFlags[0] ?? false;

  for (let i = 0; i < chars.length; i += 1) {
    const flag = matchedCharFlags[i] ?? false;
    if (flag !== currentMatch && buf.length > 0) {
      segments.push({ text: buf, match: currentMatch });
      buf = '';
      currentMatch = flag;
    }
    buf += chars[i];
  }
  if (buf.length > 0) {
    segments.push({ text: buf, match: currentMatch });
  }
  return segments;
}
