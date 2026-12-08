import { describe, expect, it } from 'vitest';
import {
  canMutateInFiscalYearStatus,
  doesRangeOverlapYear,
  formatFiscalYearCode,
  getCalendarYearBounds,
  isLeapYear,
  parseIsoDateParts,
  parseOptionalYearParam,
  shiftIsoDateByYears,
  splitDateRangeByYear,
} from '@/lib/portable/fiscal-year-utils';

describe('portable/fiscal-year-utils', () => {
  it('computes calendar year bounds and fiscal year code accurately', () => {
    const bounds = getCalendarYearBounds(2026);
    expect(bounds.code).toBe('FY2026');
    expect(bounds.startDate).toBe('2026-01-01');
    expect(bounds.endDate).toBe('2026-12-31');
    expect(bounds.startDateTime).toBe('2026-01-01 00:00:00');
    expect(bounds.endDateTime).toBe('2026-12-31 23:59:59');
    expect(formatFiscalYearCode(2027)).toBe('FY2027');
    expect(() => getCalendarYearBounds(1999)).toThrow(RangeError);
  });

  it('parses optional year query parameters safely with backward compatibility', () => {
    expect(parseOptionalYearParam('2026')).toBe(2026);
    expect(parseOptionalYearParam(2027)).toBe(2027);
    expect(parseOptionalYearParam('')).toBeNull();
    expect(parseOptionalYearParam('all')).toBeNull();
    expect(parseOptionalYearParam('ALL')).toBeNull();
    expect(parseOptionalYearParam(null)).toBeNull();
    expect(parseOptionalYearParam(undefined)).toBeNull();
    expect(parseOptionalYearParam('abc')).toBeNull();
    expect(parseOptionalYearParam('1990')).toBeNull();
  });

  it('splits cross-year date ranges into per-year inclusive segments', () => {
    expect(splitDateRangeByYear('2026-12-30', '2027-01-03')).toEqual([
      { year: 2026, startDate: '2026-12-30', endDate: '2026-12-31' },
      { year: 2027, startDate: '2027-01-01', endDate: '2027-01-03' },
    ]);

    expect(splitDateRangeByYear('2026-05-01', '2026-05-05')).toEqual([
      { year: 2026, startDate: '2026-05-01', endDate: '2026-05-05' },
    ]);

    expect(() => splitDateRangeByYear('2027-01-02', '2026-12-31')).toThrow(RangeError);
  });

  it('detects range overlap with calendar years (including ongoing projects/contracts)', () => {
    expect(doesRangeOverlapYear('2026-10-01', '2027-03-15', 2026)).toBe(true);
    expect(doesRangeOverlapYear('2026-10-01', '2027-03-15', 2027)).toBe(true);
    expect(doesRangeOverlapYear('2026-10-01', '2027-03-15', 2028)).toBe(false);
    expect(doesRangeOverlapYear('2025-01-01', null, 2027)).toBe(true);
    expect(doesRangeOverlapYear(null, '2025-12-31', 2026)).toBe(false);
  });

  it('shifts ISO dates across leap and non-leap years without invalid Feb 29', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(parseIsoDateParts('2028-02-29')).toEqual({ year: 2028, month: 2, day: 29 });
    expect(parseIsoDateParts('2027-02-29')).toBeNull();
    expect(shiftIsoDateByYears('2028-02-29', 1)).toBe('2029-02-28');
    expect(shiftIsoDateByYears('2026-04-30', 1)).toBe('2027-04-30');
  });

  it('enforces mutation permissions for OPEN, SOFT_CLOSED and LOCKED fiscal years', () => {
    expect(canMutateInFiscalYearStatus('OPEN')).toEqual({ allowed: true, reasonCode: 'OPEN' });
    expect(canMutateInFiscalYearStatus('SOFT_CLOSED', { isPrivileged: false })).toEqual({
      allowed: false,
      reasonCode: 'SOFT_CLOSED_RESTRICTED',
    });
    expect(canMutateInFiscalYearStatus('SOFT_CLOSED', { isPrivileged: true })).toEqual({
      allowed: true,
      reasonCode: 'OPEN',
    });
    expect(canMutateInFiscalYearStatus('LOCKED', { isPrivileged: true })).toEqual({
      allowed: false,
      reasonCode: 'FISCAL_YEAR_LOCKED',
    });
  });
});
