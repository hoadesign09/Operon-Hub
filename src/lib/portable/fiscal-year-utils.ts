/**
 * Pure multi-year & calendar fiscal-year helpers (bounds, range splitting, overlap, leap-year shifting, mutation guard).
 * Dependencies: None
 * Input/Output: Plain ISO YYYY-MM-DD strings, integer years (2020-2100), and status enums -> deterministic results.
 * Example:
 *   const bounds = getCalendarYearBounds(2026);
 *   const splits = splitDateRangeByYear('2026-12-30', '2027-01-03');
 */

export const MIN_SUPPORTED_YEAR = 2020;
export const MAX_SUPPORTED_YEAR = 2100;

export type PortableFiscalYearStatus = 'OPEN' | 'SOFT_CLOSED' | 'LOCKED';

export interface CalendarYearBounds {
  year: number;
  code: string;
  startDate: string;
  endDate: string;
  startDateTime: string;
  endDateTime: string;
  startUtc: Date;
  endUtc: Date;
}

export interface YearlyDateSegment {
  year: number;
  startDate: string;
  endDate: string;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function isValidSupportedYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_SUPPORTED_YEAR && year <= MAX_SUPPORTED_YEAR;
}

export function parseOptionalYearParam(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const normalized = String(raw).trim().toLowerCase();
  if (normalized === '' || normalized === 'all') {
    return null;
  }
  if (!/^\d{4}$/.test(normalized)) {
    return null;
  }
  const parsed = Number(normalized);
  return isValidSupportedYear(parsed) ? parsed : null;
}

export function formatFiscalYearCode(year: number): string {
  return `FY${year}`;
}

export function getCalendarYearBounds(year: number): CalendarYearBounds {
  if (!isValidSupportedYear(year)) {
    throw new RangeError(`Year ${year} is outside supported range (${MIN_SUPPORTED_YEAR}-${MAX_SUPPORTED_YEAR}).`);
  }
  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;
  return {
    year,
    code: formatFiscalYearCode(year),
    startDate,
    endDate,
    startDateTime: `${startDate} 00:00:00`,
    endDateTime: `${endDate} 23:59:59`,
    startUtc: new Date(`${startDate}T00:00:00.000Z`),
    endUtc: new Date(`${endDate}T23:59:59.999Z`),
  };
}

export function parseIsoDateParts(isoDate: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Splits an inclusive ISO date range (YYYY-MM-DD..YYYY-MM-DD) into per-calendar-year segments.
 */
export function splitDateRangeByYear(startDate: string, endDate: string): YearlyDateSegment[] {
  const start = parseIsoDateParts(startDate);
  const end = parseIsoDateParts(endDate);
  if (!start || !end) {
    throw new RangeError('Invalid ISO date format (expected YYYY-MM-DD).');
  }
  if (startDate > endDate) {
    throw new RangeError('startDate must be less than or equal to endDate.');
  }

  const segments: YearlyDateSegment[] = [];
  for (let y = start.year; y <= end.year; y += 1) {
    const segStart = y === start.year ? startDate : `${y}-01-01`;
    const segEnd = y === end.year ? endDate : `${y}-12-31`;
    segments.push({ year: y, startDate: segStart, endDate: segEnd });
  }
  return segments;
}

/**
 * Checks whether an entity spanning [startDate, endDate] overlaps with the given calendar year.
 * Null/undefined startDate means unbounded start; null/undefined endDate means open-ended/ongoing.
 */
export function doesRangeOverlapYear(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  year: number,
): boolean {
  const bounds = getCalendarYearBounds(year);
  if (startDate && startDate > bounds.endDate) {
    return false;
  }
  if (endDate && endDate < bounds.startDate) {
    return false;
  }
  return true;
}

/**
 * Shifts an ISO date by deltaYears safely, clamping Feb 29 to Feb 28 on non-leap target years.
 */
export function shiftIsoDateByYears(isoDate: string, deltaYears: number): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    throw new RangeError(`Invalid ISO date: ${isoDate}`);
  }
  const targetYear = parts.year + deltaYears;
  const targetDay =
    parts.month === 2 && parts.day === 29 && !isLeapYear(targetYear) ? 28 : parts.day;
  return `${targetYear}-${pad2(parts.month)}-${pad2(targetDay)}`;
}

/**
 * Evaluates whether a mutation in a period-governed module (e.g., HRM Attendance/Payroll/Leave)
 * is allowed under the fiscal year's closing status.
 */
export function canMutateInFiscalYearStatus(
  status: PortableFiscalYearStatus | null | undefined,
  options?: { isPrivileged?: boolean },
): { allowed: boolean; reasonCode: 'OPEN' | 'SOFT_CLOSED_RESTRICTED' | 'FISCAL_YEAR_LOCKED' } {
  if (!status || status === 'OPEN') {
    return { allowed: true, reasonCode: 'OPEN' };
  }
  if (status === 'SOFT_CLOSED') {
    return options?.isPrivileged
      ? { allowed: true, reasonCode: 'OPEN' }
      : { allowed: false, reasonCode: 'SOFT_CLOSED_RESTRICTED' };
  }
  return { allowed: false, reasonCode: 'FISCAL_YEAR_LOCKED' };
}
