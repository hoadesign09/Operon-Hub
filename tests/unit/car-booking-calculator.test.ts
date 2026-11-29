import { describe, expect, it } from 'vitest';
import {
  canTransitionCarBookingStatus,
  computeTripSettlement,
  evaluateComplianceAlert,
  formatCarBookingCode,
  hasScheduleConflict,
  validateCarBookingTimeWindow,
} from '@/lib/portable/car-booking-calculator';

describe('car-booking-calculator (portable pure engine)', () => {
  it('formats car booking code with zero-padded sequence', () => {
    expect(formatCarBookingCode('202611', 1)).toBe('CAR-202611-0001');
    expect(formatCarBookingCode('2026-11', 42)).toBe('CAR-202611-0042');
    expect(formatCarBookingCode('202612', 12345)).toBe('CAR-202612-12345');
  });

  it('validates time windows including anti-past, min duration and max duration', () => {
    const now = new Date('2026-11-29T08:00:00.000Z');

    expect(
      validateCarBookingTimeWindow(
        '2026-11-29T09:00:00.000Z',
        '2026-11-29T11:30:00.000Z',
        now,
      ),
    ).toEqual({ valid: true, durationMinutes: 150, tripDays: 1 });

    expect(
      validateCarBookingTimeWindow(
        '2026-11-29T07:00:00.000Z',
        '2026-11-29T09:00:00.000Z',
        now,
      ).code,
    ).toBe('PAST_START_TIME');

    expect(
      validateCarBookingTimeWindow(
        '2026-11-29T07:00:00.000Z',
        '2026-11-29T09:00:00.000Z',
        now,
        { allowPast: true },
      ).valid,
    ).toBe(true);

    expect(
      validateCarBookingTimeWindow(
        '2026-11-29T09:00:00.000Z',
        '2026-11-29T09:20:00.000Z',
        now,
      ).code,
    ).toBe('DURATION_TOO_SHORT');

    expect(
      validateCarBookingTimeWindow(
        '2026-11-29T09:00:00.000Z',
        '2027-01-15T09:00:00.000Z',
        now,
      ).code,
    ).toBe('DURATION_TOO_LONG');

    expect(
      validateCarBookingTimeWindow(
        '2026-11-29T10:00:00.000Z',
        '2026-11-29T09:00:00.000Z',
        now,
      ).code,
    ).toBe('END_BEFORE_START');
  });

  it('detects schedule conflicts respecting turnaround buffer minutes', () => {
    const existing = [
      {
        id: 10,
        bookingCode: 'CAR-202611-0010',
        startTime: '2026-11-30 09:00:00',
        endTime: '2026-11-30 11:00:00',
      },
    ];

    // Direct overlap
    expect(
      hasScheduleConflict(existing, '2026-11-30 10:00:00', '2026-11-30 12:00:00', 15).hasConflict,
    ).toBe(true);

    // Within 15-minute turnaround buffer after end
    expect(
      hasScheduleConflict(existing, '2026-11-30 11:10:00', '2026-11-30 13:00:00', 15).hasConflict,
    ).toBe(true);

    // Exactly at 15-minute buffer boundary -> allowed (not strictly overlapping)
    expect(
      hasScheduleConflict(existing, '2026-11-30 11:15:00', '2026-11-30 13:00:00', 15).hasConflict,
    ).toBe(false);

    // Within 15-minute turnaround buffer before start
    expect(
      hasScheduleConflict(existing, '2026-11-30 07:30:00', '2026-11-30 08:50:00', 15).hasConflict,
    ).toBe(true);
  });

  it('enforces strict lifecycle transitions', () => {
    expect(canTransitionCarBookingStatus('DRAFT', 'PENDING_APPROVAL')).toBe(true);
    expect(canTransitionCarBookingStatus('DRAFT', 'DISPATCHED')).toBe(true);
    expect(canTransitionCarBookingStatus('PENDING_APPROVAL', 'APPROVED')).toBe(true);
    expect(canTransitionCarBookingStatus('APPROVED', 'DISPATCHED')).toBe(true);
    expect(canTransitionCarBookingStatus('DISPATCHED', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionCarBookingStatus('IN_PROGRESS', 'COMPLETED')).toBe(true);

    expect(canTransitionCarBookingStatus('COMPLETED', 'CANCELLED')).toBe(false);
    expect(canTransitionCarBookingStatus('IN_PROGRESS', 'CANCELLED')).toBe(false);
    expect(canTransitionCarBookingStatus('REJECTED', 'DISPATCHED')).toBe(false);
    expect(canTransitionCarBookingStatus('CANCELLED', 'APPROVED')).toBe(false);
  });

  it('computes trip distance and total cost accurately', () => {
    const res = computeTripSettlement({
      startOdometerKm: 18414,
      endOdometerKm: 18450,
      fuelCost: 120000,
      tollCost: 30000.5,
      parkingCost: 49999.5,
      otherCost: 15000,
    });
    expect(res).toEqual({
      actualDistanceKm: 36,
      fuelCost: 120000,
      tollCost: 30000.5,
      parkingCost: 49999.5,
      otherCost: 15000,
      totalCost: 215000,
    });

    expect(() =>
      computeTripSettlement({ startOdometerKm: 20000, endOdometerKm: 19950 }),
    ).toThrow(RangeError);
  });

  it('evaluates compliance alerts for expiry dates and maintenance mileage', () => {
    const now = new Date('2026-11-29T00:00:00.000Z');

    expect(
      evaluateComplianceAlert({
        registrationExpiryDate: '2026-11-20',
        now,
      }).level,
    ).toBe('EXPIRED');

    expect(
      evaluateComplianceAlert({
        insuranceExpiryDate: '2026-12-10',
        now,
      }).level,
    ).toBe('CRITICAL_15D');

    expect(
      evaluateComplianceAlert({
        licenseExpiryDate: '2026-12-25',
        now,
      }).level,
    ).toBe('WARNING_30D');

    expect(
      evaluateComplianceAlert({
        currentOdometerKm: 44680,
        nextMaintenanceKm: 45000,
        now,
      }).level,
    ).toBe('MAINTENANCE_DUE');

    expect(
      evaluateComplianceAlert({
        registrationExpiryDate: '2027-06-01',
        insuranceExpiryDate: '2027-06-01',
        currentOdometerKm: 10000,
        nextMaintenanceKm: 15000,
        now,
      }).level,
    ).toBe('OK');
  });
});
