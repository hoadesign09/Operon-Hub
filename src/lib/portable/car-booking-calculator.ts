/**
 * Pure Fleet & Car Booking calculation engine (booking codes, schedule conflicts with buffer,
 * lifecycle state machine, trip odometer/cost settlement, and compliance alerts).
 *
 * Dependencies: None
 *
 * Example:
 * ```ts
 * const code = formatCarBookingCode('202611', 7); // "CAR-202611-0007"
 * const conflict = hasScheduleConflict(slots, start, end, 15);
 * const settlement = computeTripSettlement({ startOdometerKm: 12000, endOdometerKm: 12145, fuelCost: 350000, tollCost: 120000 });
 * ```
 */

export type CarBookingLifecycleStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'DISPATCHED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type ComplianceAlertLevel =
  | 'EXPIRED'
  | 'CRITICAL_15D'
  | 'WARNING_30D'
  | 'MAINTENANCE_DUE'
  | 'OK';

export interface TimeWindowValidationOptions {
  allowPast?: boolean;
  pastGraceMinutes?: number;
  minDurationMinutes?: number;
  maxDurationDays?: number;
}

export interface TimeWindowValidationResult {
  valid: boolean;
  code?:
    | 'INVALID_DATE'
    | 'END_BEFORE_START'
    | 'PAST_START_TIME'
    | 'DURATION_TOO_SHORT'
    | 'DURATION_TOO_LONG';
  durationMinutes: number;
  tripDays: number;
}

export interface ScheduledSlot {
  id: number;
  bookingCode?: string | null;
  startTime: Date | string;
  endTime: Date | string;
}

export interface ScheduleConflictResult<T extends ScheduledSlot = ScheduledSlot> {
  hasConflict: boolean;
  conflictingSlot: T | null;
}

export interface TripSettlementInput {
  startOdometerKm: number;
  endOdometerKm: number;
  fuelCost?: number | null;
  tollCost?: number | null;
  parkingCost?: number | null;
  otherCost?: number | null;
}

export interface TripSettlementResult {
  actualDistanceKm: number;
  fuelCost: number;
  tollCost: number;
  parkingCost: number;
  otherCost: number;
  totalCost: number;
}

export interface ComplianceAlertInput {
  registrationExpiryDate?: Date | string | null;
  insuranceExpiryDate?: Date | string | null;
  licenseExpiryDate?: Date | string | null;
  nextMaintenanceDate?: Date | string | null;
  currentOdometerKm?: number | null;
  nextMaintenanceKm?: number | null;
  now?: Date;
}

export interface ComplianceAlertDetail {
  level: ComplianceAlertLevel;
  reasons: Array<
    | 'REGISTRATION_EXPIRED'
    | 'REGISTRATION_SOON'
    | 'INSURANCE_EXPIRED'
    | 'INSURANCE_SOON'
    | 'LICENSE_EXPIRED'
    | 'LICENSE_SOON'
    | 'MAINTENANCE_DATE_OVERDUE'
    | 'MAINTENANCE_DATE_SOON'
    | 'MAINTENANCE_KM_OVERDUE'
    | 'MAINTENANCE_KM_SOON'
  >;
  nearestDaysLeft: number | null;
}

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

const ALLOWED_STATUS_TRANSITIONS: Record<
  CarBookingLifecycleStatus,
  readonly CarBookingLifecycleStatus[]
> = {
  DRAFT: ['PENDING_APPROVAL', 'DISPATCHED', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['DISPATCHED', 'CANCELLED'],
  DISPATCHED: ['DISPATCHED', 'IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

function toTimestampMs(value: Date | string): number {
  if (value instanceof Date) {
    return value.getTime();
  }
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  return new Date(normalized).getTime();
}

function roundTwoDecimals(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toDayStartUtcMs(value: Date | string): number | null {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }
    return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const datePart = trimmed.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (match) {
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate());
}

/**
 * Formats a standardized car booking code: CAR-YYYYMM-NNNN.
 */
export function formatCarBookingCode(yearMonth: string, sequence: number): string {
  const cleanYm = yearMonth.replace(/[^0-9]/g, '').slice(0, 6);
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `CAR-${cleanYm}-${String(safeSeq).padStart(4, '0')}`;
}

/**
 * Validates booking start/end window against anti-past, min duration, and max duration rules.
 */
export function validateCarBookingTimeWindow(
  startTime: Date | string,
  endTime: Date | string,
  now: Date = new Date(),
  options: TimeWindowValidationOptions = {},
): TimeWindowValidationResult {
  const startMs = toTimestampMs(startTime);
  const endMs = toTimestampMs(endTime);

  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    return { valid: false, code: 'INVALID_DATE', durationMinutes: 0, tripDays: 0 };
  }

  if (endMs <= startMs) {
    return { valid: false, code: 'END_BEFORE_START', durationMinutes: 0, tripDays: 0 };
  }

  const durationMinutes = Math.round((endMs - startMs) / MS_PER_MINUTE);
  const tripDays = Math.max(1, Math.ceil((endMs - startMs) / MS_PER_DAY));
  const minDurationMinutes = options.minDurationMinutes ?? 30;
  const maxDurationDays = options.maxDurationDays ?? 30;
  const pastGraceMinutes = options.pastGraceMinutes ?? 5;

  if (!options.allowPast && startMs < now.getTime() - pastGraceMinutes * MS_PER_MINUTE) {
    return { valid: false, code: 'PAST_START_TIME', durationMinutes, tripDays };
  }

  if (durationMinutes < minDurationMinutes) {
    return { valid: false, code: 'DURATION_TOO_SHORT', durationMinutes, tripDays };
  }

  if (endMs - startMs > maxDurationDays * MS_PER_DAY) {
    return { valid: false, code: 'DURATION_TOO_LONG', durationMinutes, tripDays };
  }

  return { valid: true, durationMinutes, tripDays };
}

/**
 * Checks whether a target booking slot overlaps any existing slot, accounting for turnaround buffer.
 */
export function hasScheduleConflict<T extends ScheduledSlot>(
  existingSlots: readonly T[],
  targetStart: Date | string,
  targetEnd: Date | string,
  bufferMinutes: number = 15,
): ScheduleConflictResult<T> {
  const targetStartMs = toTimestampMs(targetStart);
  const targetEndMs = toTimestampMs(targetEnd);
  if (Number.isNaN(targetStartMs) || Number.isNaN(targetEndMs)) {
    return { hasConflict: false, conflictingSlot: null };
  }

  const bufferMs = Math.max(0, bufferMinutes) * MS_PER_MINUTE;
  const windowStart = targetStartMs - bufferMs;
  const windowEnd = targetEndMs + bufferMs;

  for (const slot of existingSlots) {
    const slotStartMs = toTimestampMs(slot.startTime);
    const slotEndMs = toTimestampMs(slot.endTime);
    if (Number.isNaN(slotStartMs) || Number.isNaN(slotEndMs)) {
      continue;
    }
    if (slotStartMs < windowEnd && slotEndMs > windowStart) {
      return { hasConflict: true, conflictingSlot: slot };
    }
  }

  return { hasConflict: false, conflictingSlot: null };
}

/**
 * Checks whether transitioning a car booking from one lifecycle status to another is allowed.
 */
export function canTransitionCarBookingStatus(
  from: CarBookingLifecycleStatus,
  to: CarBookingLifecycleStatus,
): boolean {
  return ALLOWED_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Computes actual trip distance and normalized total cost from odometer readings and expenses.
 */
export function computeTripSettlement(input: TripSettlementInput): TripSettlementResult {
  const startKm = Math.max(0, Math.floor(input.startOdometerKm));
  const endKm = Math.max(0, Math.floor(input.endOdometerKm));
  if (endKm < startKm) {
    throw new RangeError('endOdometerKm must be greater than or equal to startOdometerKm');
  }

  const actualDistanceKm = endKm - startKm;
  const fuelCost = roundTwoDecimals(Number(input.fuelCost ?? 0));
  const tollCost = roundTwoDecimals(Number(input.tollCost ?? 0));
  const parkingCost = roundTwoDecimals(Number(input.parkingCost ?? 0));
  const otherCost = roundTwoDecimals(Number(input.otherCost ?? 0));
  const totalCost = roundTwoDecimals(fuelCost + tollCost + parkingCost + otherCost);

  return {
    actualDistanceKm,
    fuelCost,
    tollCost,
    parkingCost,
    otherCost,
    totalCost,
  };
}

/**
 * Evaluates vehicle/driver compliance alert severity across registration, insurance, license, and maintenance thresholds.
 */
export function evaluateComplianceAlert(input: ComplianceAlertInput): ComplianceAlertDetail {
  const now = input.now ?? new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const reasons: ComplianceAlertDetail['reasons'] = [];
  let severityRank = 0; // 0=OK, 1=WARNING_30D, 2=MAINTENANCE_DUE, 3=CRITICAL_15D, 4=EXPIRED
  let nearestDaysLeft: number | null = null;

  const inspectDate = (
    raw: Date | string | null | undefined,
    expiredReason: ComplianceAlertDetail['reasons'][number],
    soonReason: ComplianceAlertDetail['reasons'][number],
  ) => {
    if (!raw) {
      return;
    }
    const targetMs = toDayStartUtcMs(raw);
    if (targetMs === null) {
      return;
    }
    const daysLeft = Math.floor((targetMs - todayUtcMs) / MS_PER_DAY);
    if (nearestDaysLeft === null || daysLeft < nearestDaysLeft) {
      nearestDaysLeft = daysLeft;
    }
    if (daysLeft < 0) {
      reasons.push(expiredReason);
      severityRank = Math.max(severityRank, 4);
    } else if (daysLeft <= 15) {
      reasons.push(soonReason);
      severityRank = Math.max(severityRank, 3);
    } else if (daysLeft <= 30) {
      reasons.push(soonReason);
      severityRank = Math.max(severityRank, 1);
    }
  };

  inspectDate(input.registrationExpiryDate, 'REGISTRATION_EXPIRED', 'REGISTRATION_SOON');
  inspectDate(input.insuranceExpiryDate, 'INSURANCE_EXPIRED', 'INSURANCE_SOON');
  inspectDate(input.licenseExpiryDate, 'LICENSE_EXPIRED', 'LICENSE_SOON');
  inspectDate(input.nextMaintenanceDate, 'MAINTENANCE_DATE_OVERDUE', 'MAINTENANCE_DATE_SOON');

  if (
    typeof input.currentOdometerKm === 'number' &&
    typeof input.nextMaintenanceKm === 'number' &&
    input.nextMaintenanceKm > 0
  ) {
    const kmLeft = input.nextMaintenanceKm - input.currentOdometerKm;
    if (kmLeft <= 0) {
      reasons.push('MAINTENANCE_KM_OVERDUE');
      severityRank = Math.max(severityRank, 4);
    } else if (kmLeft <= 500) {
      reasons.push('MAINTENANCE_KM_SOON');
      severityRank = Math.max(severityRank, 2);
    }
  }

  let level: ComplianceAlertLevel = 'OK';
  if (severityRank >= 4) {
    level = 'EXPIRED';
  } else if (severityRank === 3) {
    level = 'CRITICAL_15D';
  } else if (severityRank === 2) {
    level = 'MAINTENANCE_DUE';
  } else if (severityRank === 1) {
    level = 'WARNING_30D';
  }

  return {
    level,
    reasons,
    nearestDaysLeft,
  };
}
