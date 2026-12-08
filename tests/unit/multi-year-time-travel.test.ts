import { describe, expect, it } from 'vitest';
import {
  canMutateInFiscalYearStatus,
  doesRangeOverlapYear,
  getCalendarYearBounds,
  isLeapYear,
  parseOptionalYearParam,
  shiftIsoDateByYears,
  splitDateRangeByYear,
} from '@/lib/portable/fiscal-year-utils';
import {
  calculateLeaveDays,
  calculateLeaveYearSplits,
  computeSeniorityBonusDays,
} from '@/modules/hrm/requests/leave-calculator';

describe('Multi-Year Time-Travel Verification (2026 -> 2027 -> 2028 Leap Year)', () => {
  it('chuyển đổi ranh giới năm dương lịch & xử lý an toàn ngày 29/02 năm nhuận', () => {
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(2028)).toBe(true);

    const b2026 = getCalendarYearBounds(2026);
    const b2027 = getCalendarYearBounds(2027);
    expect(b2026).toMatchObject({
      year: 2026,
      code: 'FY2026',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(b2027).toMatchObject({
      year: 2027,
      code: 'FY2027',
      startDate: '2027-01-01',
      endDate: '2027-12-31',
    });

    // Ngày 29/02/2028 dịch +1 năm sang 2029 (không nhuận) -> 2029-02-28
    expect(shiftIsoDateByYears('2028-02-29', 1)).toBe('2029-02-28');
    // Ngày 29/02/2028 dịch +4 năm sang 2032 (nhuận) -> giữ nguyên 2032-02-29
    expect(shiftIsoDateByYears('2028-02-29', 4)).toBe('2032-02-29');
    // Lễ dương lịch 30/04 & 02/09 dịch +1 năm
    expect(shiftIsoDateByYears('2026-04-30', 1)).toBe('2027-04-30');
    expect(shiftIsoDateByYears('2026-09-02', 1)).toBe('2027-09-02');

    expect(parseOptionalYearParam('2027')).toBe(2027);
    expect(parseOptionalYearParam('all')).toBeNull();
    expect(parseOptionalYearParam('')).toBeNull();
    expect(parseOptionalYearParam('1999')).toBeNull();
  });

  it('tách chính xác đơn nghỉ phép vắt giao thừa 2026-12-30 -> 2027-01-04 và 2027-12-31 -> 2028-01-03 (Phương án A)', () => {
    // Kịch bản 1: 2026-12-30 (T4, PM) -> 2027-01-04 (T2, AM), có lễ 2027-01-01 (T6)
    const splits1 = calculateLeaveYearSplits(
      {
        startDate: '2026-12-30',
        endDate: '2027-01-04',
        startSession: 'PM',
        endSession: 'AM',
      },
      { holidays: ['2027-01-01'] },
    );
    expect(splits1.map((s) => ({ year: s.year, days: s.days }))).toEqual([
      { year: 2026, days: 1.5 },
      { year: 2027, days: 0.5 },
    ]);
    expect(
      calculateLeaveDays(
        {
          startDate: '2026-12-30',
          endDate: '2027-01-04',
          startSession: 'PM',
          endSession: 'AM',
        },
        { holidays: ['2027-01-01'] },
      ),
    ).toBe(2);

    // Kịch bản 2: 2027-12-31 (T6, FULL) -> 2028-01-03 (T2, FULL), bỏ T7/CN
    const splits2 = calculateLeaveYearSplits({
      startDate: '2027-12-31',
      endDate: '2028-01-03',
      startSession: 'FULL',
      endSession: 'FULL',
    });
    expect(splits2.map((s) => ({ year: s.year, days: s.days }))).toEqual([
      { year: 2027, days: 1 },
      { year: 2028, days: 1 },
    ]);

    // Kịch bản 3: tách khoảng ngày trải 3 năm 2026 -> 2028
    const segs3 = splitDateRangeByYear('2026-12-31', '2028-01-02');
    expect(segs3).toEqual([
      { year: 2026, startDate: '2026-12-31', endDate: '2026-12-31' },
      { year: 2027, startDate: '2027-01-01', endDate: '2027-12-31' },
      { year: 2028, startDate: '2028-01-01', endDate: '2028-01-02' },
    ]);

    // Thâm niên tăng thêm +1 ngày khi chạm mốc đủ 5 năm vào 2027
    expect(computeSeniorityBonusDays('2022-06-01', 2026)).toBe(0);
    expect(computeSeniorityBonusDays('2022-06-01', 2027)).toBe(1);
  });

  it('quy tắc overlap cho Dự án & Hợp đồng vắt năm (không ẩn dữ liệu đang hiệu lực)', () => {
    // Dự án chạy từ Q4/2026 đến Q2/2027
    expect(doesRangeOverlapYear('2026-10-01', '2027-06-30', 2025)).toBe(false);
    expect(doesRangeOverlapYear('2026-10-01', '2027-06-30', 2026)).toBe(true);
    expect(doesRangeOverlapYear('2026-10-01', '2027-06-30', 2027)).toBe(true);
    expect(doesRangeOverlapYear('2026-10-01', '2027-06-30', 2028)).toBe(false);

    // Hợp đồng không xác định thời hạn (endDate = null) ký năm 2025 -> luôn hiển thị 2025, 2026, 2027...
    expect(doesRangeOverlapYear('2025-03-15', null, 2024)).toBe(false);
    expect(doesRangeOverlapYear('2025-03-15', null, 2025)).toBe(true);
    expect(doesRangeOverlapYear('2025-03-15', null, 2027)).toBe(true);
    expect(doesRangeOverlapYear('2025-03-15', null, 2028)).toBe(true);
  });

  it('thực thi chính sách khóa năm HRM (OPEN / SOFT_CLOSED / LOCKED) đúng phân quyền', () => {
    expect(canMutateInFiscalYearStatus('OPEN', { isPrivileged: false })).toEqual({
      allowed: true,
      reasonCode: 'OPEN',
    });
    expect(canMutateInFiscalYearStatus('SOFT_CLOSED', { isPrivileged: false })).toEqual({
      allowed: false,
      reasonCode: 'SOFT_CLOSED_RESTRICTED',
    });
    expect(canMutateInFiscalYearStatus('SOFT_CLOSED', { isPrivileged: true })).toEqual({
      allowed: true,
      reasonCode: 'OPEN',
    });
    expect(canMutateInFiscalYearStatus('LOCKED', { isPrivileged: false })).toEqual({
      allowed: false,
      reasonCode: 'FISCAL_YEAR_LOCKED',
    });
    expect(canMutateInFiscalYearStatus('LOCKED', { isPrivileged: true })).toEqual({
      allowed: false,
      reasonCode: 'FISCAL_YEAR_LOCKED',
    });
  });
});
