/**
 * Engine tính toán nghiệp vụ CRM thuần túy: chuẩn hóa SĐT, che dữ liệu PII, chấm điểm Lead B2B/B2C,
 * dự báo doanh số có trọng số, phát hiện Deal nguội, tính Báo giá & biên lợi nhuận, đánh giá chính sách
 * ngưỡng duyệt động, máy trạng thái vòng đời và chống Formula Injection khi xuất bảng tính.
 *
 * Dependencies: None
 *
 * Ví dụ:
 * ```ts
 * const totals = calculateQuoteTotals([{ quantity: 2, unitPrice: 10_000_000, discountPercent: 5, taxRate: 10 }], 0);
 * const decision = evaluateApprovalPolicy({ policyType: 'QUOTE_DISCOUNT', customerSegment: 'B2B', discountPercent: totals.effectiveDiscountPercent, totalAmount: totals.totalAmount }, rules);
 * ```
 */

export type CrmCustomerSegment = 'B2B' | 'B2C';
export type CrmPolicySegment = 'ALL' | CrmCustomerSegment;
export type CrmLeadRating = 'COLD' | 'WARM' | 'HOT';
export type CrmLeadLifecycleStatus =
  | 'NEW'
  | 'CONTACTED'
  | 'QUALIFIED'
  | 'CONVERTED'
  | 'DISQUALIFIED';
export type CrmQuoteLifecycleStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'SENT'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'SUPERSEDED'
  | 'CANCELLED';
export type CrmContractLifecycleStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'EXPIRED'
  | 'TERMINATED'
  | 'CANCELLED';
export type CrmTicketLifecycleStatus =
  | 'NEW'
  | 'IN_PROGRESS'
  | 'WAITING_CUSTOMER'
  | 'RESOLVED'
  | 'CLOSED'
  | 'CANCELLED';

export type CrmApprovalPolicyType = 'QUOTE_DISCOUNT' | 'CONTRACT_VALUE';
export type CrmApprovalPolicyAction = 'AUTO_APPROVE' | 'REQUIRE_APPROVAL' | 'BLOCK';

export interface LeadScoreInput {
  customerSegment: CrmCustomerSegment;
  hasPhone: boolean;
  hasEmail: boolean;
  hasCompanyName?: boolean;
  hasTaxCode?: boolean;
  hasJobTitle?: boolean;
  estimatedBudget?: number | null;
  sourceCode?: string | null;
  recentActivitiesCount?: number;
}

export interface LeadScoreResult {
  score: number;
  rating: CrmLeadRating;
}

export interface DealRottingResult {
  isRotting: boolean;
  daysSinceActivity: number;
  overdueDays: number;
}

export interface QuoteLineInput {
  quantity: number;
  unitPrice: number;
  costPrice?: number;
  discountPercent?: number;
  taxRate?: number;
}

export interface QuoteLineComputed {
  grossAmount: number;
  discountAmount: number;
  netBeforeExtraDiscount: number;
  taxAmount: number;
  lineTotal: number;
  lineCost: number;
}

export interface QuoteTotalsResult {
  lines: QuoteLineComputed[];
  subtotalAmount: number;
  lineDiscountTotal: number;
  extraDiscountPercent: number;
  extraDiscountAmount: number;
  effectiveDiscountPercent: number;
  taxAmount: number;
  totalAmount: number;
  totalCostAmount: number;
  grossMarginAmount: number;
  grossMarginPercent: number;
}

export interface CrmApprovalPolicyRule {
  code: string;
  name: string;
  policyType: CrmApprovalPolicyType;
  customerSegment: CrmPolicySegment;
  branchId?: number | null;
  productCategory?: string | null;
  minDiscountPercent?: number | null;
  maxDiscountPercent?: number | null;
  minTotalAmount?: number | null;
  maxTotalAmount?: number | null;
  approvalAction: CrmApprovalPolicyAction;
  workflowRequestType?: string | null;
  priorityOrder: number;
  isActive: boolean;
}

export interface CrmApprovalEvaluationContext {
  policyType: CrmApprovalPolicyType;
  customerSegment: CrmCustomerSegment;
  branchId?: number | null;
  productCategories?: readonly string[];
  discountPercent?: number;
  totalAmount: number;
}

export interface CrmApprovalDecision {
  action: CrmApprovalPolicyAction;
  workflowRequestType: string | null;
  matchedPolicyCode: string | null;
  matchedPolicyName: string | null;
  usedFallback: boolean;
}

const HIGH_INTENT_LEAD_SOURCES = new Set(['REFERRAL', 'INBOUND_CALL', 'PARTNER', 'WEBSITE']);
const FORMULA_PREFIX_CHARS = new Set(['=', '+', '-', '@', '\t', '\r']);

const LEAD_TRANSITIONS: Record<CrmLeadLifecycleStatus, readonly CrmLeadLifecycleStatus[]> = {
  NEW: ['CONTACTED', 'QUALIFIED', 'CONVERTED', 'DISQUALIFIED'],
  CONTACTED: ['QUALIFIED', 'CONVERTED', 'DISQUALIFIED'],
  QUALIFIED: ['CONTACTED', 'CONVERTED', 'DISQUALIFIED'],
  CONVERTED: [],
  DISQUALIFIED: ['NEW', 'CONTACTED'],
};

const QUOTE_TRANSITIONS: Record<CrmQuoteLifecycleStatus, readonly CrmQuoteLifecycleStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'APPROVED', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['SENT', 'SUPERSEDED', 'CANCELLED'],
  REJECTED: ['DRAFT', 'SUPERSEDED', 'CANCELLED'],
  SENT: ['ACCEPTED', 'DECLINED', 'EXPIRED', 'SUPERSEDED', 'CANCELLED'],
  ACCEPTED: [],
  DECLINED: ['SUPERSEDED'],
  EXPIRED: ['SUPERSEDED'],
  SUPERSEDED: [],
  CANCELLED: [],
};

const CONTRACT_TRANSITIONS: Record<CrmContractLifecycleStatus, readonly CrmContractLifecycleStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'APPROVED', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
  APPROVED: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['COMPLETED', 'EXPIRED', 'TERMINATED'],
  COMPLETED: [],
  EXPIRED: [],
  TERMINATED: [],
  CANCELLED: [],
};

const TICKET_TRANSITIONS: Record<CrmTicketLifecycleStatus, readonly CrmTicketLifecycleStatus[]> = {
  NEW: ['IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_CUSTOMER', 'RESOLVED', 'CANCELLED'],
  WAITING_CUSTOMER: ['IN_PROGRESS', 'RESOLVED', 'CANCELLED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: ['IN_PROGRESS'],
  CANCELLED: [],
};

function round2(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Chuẩn hóa SĐT Việt Nam/quốc tế về chuỗi số sạch (ví dụ `+84 901-234-567` -> `0901234567`). */
export function normalizeContactPhone(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const digits = raw.replace(/\D+/g, '');
  if (digits.length < 7) {
    return null;
  }
  if (digits.startsWith('84') && digits.length >= 10 && digits.length <= 12) {
    return `0${digits.slice(2)}`;
  }
  return digits.slice(0, 20);
}

/** Che một phần số điện thoại để bảo vệ PII (`0901234567` -> `090***4567`). */
export function maskSensitivePhone(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }
  const trimmed = phone.trim();
  if (trimmed.length <= 6) {
    return '***';
  }
  return `${trimmed.slice(0, 3)}***${trimmed.slice(-4)}`;
}

/** Che một phần email để bảo vệ PII (`nguyen.an@company.vn` -> `ng***@company.vn`). */
export function maskSensitiveEmail(email: string | null | undefined): string | null {
  if (!email) {
    return null;
  }
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) {
    return '***';
  }
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  const prefix = local.length <= 2 ? local[0] ?? '' : local.slice(0, 2);
  return `${prefix}***${domain}`;
}

/** Chấm điểm Lead thuần túy (0..100) và phân loại nhiệt độ COLD / WARM / HOT cho B2B & B2C. */
export function computeLeadScore(input: LeadScoreInput): LeadScoreResult {
  let score = 0;
  if (input.hasPhone) score += 20;
  if (input.hasEmail) score += 15;

  if (input.customerSegment === 'B2B') {
    if (input.hasCompanyName) score += 15;
    if (input.hasTaxCode) score += 10;
    if (input.hasJobTitle) score += 5;
  } else {
    // B2C: kênh liên hệ nhanh (SĐT/Email) quan trọng hơn thông tin công ty
    if (input.hasPhone && input.hasEmail) score += 15;
  }

  const budget = Number(input.estimatedBudget ?? 0);
  if (budget > 0) {
    if (input.customerSegment === 'B2B') {
      score += budget >= 100_000_000 ? 20 : budget >= 20_000_000 ? 15 : 10;
    } else {
      score += budget >= 20_000_000 ? 20 : budget >= 5_000_000 ? 15 : 10;
    }
  }

  const normalizedSource = (input.sourceCode ?? '').trim().toUpperCase();
  if (normalizedSource && HIGH_INTENT_LEAD_SOURCES.has(normalizedSource)) {
    score += 10;
  } else if (normalizedSource) {
    score += 5;
  }

  const activityBonus = Math.min(15, Math.max(0, Math.floor(input.recentActivitiesCount ?? 0)) * 5);
  score += activityBonus;

  const clamped = Math.min(100, Math.max(0, score));
  const rating: CrmLeadRating = clamped >= 70 ? 'HOT' : clamped >= 40 ? 'WARM' : 'COLD';
  return { score: clamped, rating };
}

/** Tính giá trị dự báo có trọng số của Cơ hội (`amount * winProbability / 100`). */
export function computeWeightedDealValue(amount: number, winProbability: number): number {
  const safeAmount = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const safeProb = Math.min(100, Math.max(0, Number.isFinite(winProbability) ? winProbability : 0));
  return round2((safeAmount * safeProb) / 100);
}

/** Đánh giá Deal bị "nguội" (không có tương tác vượt quá `rottingDays` của giai đoạn). */
export function evaluateDealRotting(
  lastActivityAt: Date | string | null | undefined,
  stageEnteredAt: Date | string,
  rottingDays: number | null | undefined,
  now: Date = new Date(),
): DealRottingResult {
  const refRaw = lastActivityAt ?? stageEnteredAt;
  const refDate = refRaw instanceof Date ? refRaw : new Date(refRaw);
  const refMs = refDate.getTime();
  if (!Number.isFinite(refMs)) {
    return { isRotting: false, daysSinceActivity: 0, overdueDays: 0 };
  }
  const diffMs = Math.max(0, now.getTime() - refMs);
  const daysSinceActivity = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (!rottingDays || rottingDays <= 0) {
    return { isRotting: false, daysSinceActivity, overdueDays: 0 };
  }
  const overdueDays = Math.max(0, daysSinceActivity - rottingDays);
  return {
    isRotting: daysSinceActivity > rottingDays,
    daysSinceActivity,
    overdueDays,
  };
}

/** Tính toán đầy đủ bảng kê Báo giá (chiết khấu dòng + chiết khấu tổng + VAT + biên lợi nhuận). */
export function calculateQuoteTotals(
  items: readonly QuoteLineInput[],
  extraDiscountPercentInput = 0,
): QuoteTotalsResult {
  const extraDiscountPercent = Math.min(
    100,
    Math.max(0, Number.isFinite(extraDiscountPercentInput) ? extraDiscountPercentInput : 0),
  );

  let subtotalAmount = 0;
  let lineDiscountTotal = 0;
  let totalCostAmount = 0;

  const baseLines = items.map((item) => {
    const qty = Math.max(0, Number.isFinite(item.quantity) ? item.quantity : 0);
    const unitPrice = Math.max(0, Number.isFinite(item.unitPrice) ? item.unitPrice : 0);
    const costPrice = Math.max(0, Number.isFinite(item.costPrice ?? 0) ? (item.costPrice ?? 0) : 0);
    const discPct = Math.min(100, Math.max(0, Number.isFinite(item.discountPercent ?? 0) ? (item.discountPercent ?? 0) : 0));
    const taxRate = Math.min(100, Math.max(0, Number.isFinite(item.taxRate ?? 0) ? (item.taxRate ?? 0) : 0));

    const grossAmount = round2(qty * unitPrice);
    const discountAmount = round2((grossAmount * discPct) / 100);
    const netBeforeExtraDiscount = round2(Math.max(0, grossAmount - discountAmount));
    const lineCost = round2(qty * costPrice);

    subtotalAmount += grossAmount;
    lineDiscountTotal += discountAmount;
    totalCostAmount += lineCost;

    return {
      grossAmount,
      discountAmount,
      netBeforeExtraDiscount,
      taxRate,
      lineCost,
    };
  });

  subtotalAmount = round2(subtotalAmount);
  lineDiscountTotal = round2(lineDiscountTotal);
  totalCostAmount = round2(totalCostAmount);

  const netAfterLineDiscounts = round2(Math.max(0, subtotalAmount - lineDiscountTotal));
  const extraDiscountAmount = round2((netAfterLineDiscounts * extraDiscountPercent) / 100);

  let taxAmount = 0;
  const lines: QuoteLineComputed[] = baseLines.map((line) => {
    const extraShare =
      netAfterLineDiscounts > 0
        ? (line.netBeforeExtraDiscount / netAfterLineDiscounts) * extraDiscountAmount
        : 0;
    const taxableBase = Math.max(0, line.netBeforeExtraDiscount - extraShare);
    const lineTax = round2((taxableBase * line.taxRate) / 100);
    const lineTotal = round2(taxableBase + lineTax);
    taxAmount += lineTax;

    return {
      grossAmount: line.grossAmount,
      discountAmount: line.discountAmount,
      netBeforeExtraDiscount: line.netBeforeExtraDiscount,
      taxAmount: lineTax,
      lineTotal,
      lineCost: line.lineCost,
    };
  });

  taxAmount = round2(taxAmount);
  const netRevenueBeforeTax = round2(Math.max(0, netAfterLineDiscounts - extraDiscountAmount));
  const totalAmount = round2(netRevenueBeforeTax + taxAmount);
  const totalDiscount = round2(lineDiscountTotal + extraDiscountAmount);
  const effectiveDiscountPercent =
    subtotalAmount > 0 ? round2((totalDiscount / subtotalAmount) * 100) : 0;

  const grossMarginAmount = round2(netRevenueBeforeTax - totalCostAmount);
  const grossMarginPercent =
    netRevenueBeforeTax > 0 ? round2((grossMarginAmount / netRevenueBeforeTax) * 100) : 0;

  return {
    lines,
    subtotalAmount,
    lineDiscountTotal,
    extraDiscountPercent: round2(extraDiscountPercent),
    extraDiscountAmount,
    effectiveDiscountPercent,
    taxAmount,
    totalAmount,
    totalCostAmount,
    grossMarginAmount,
    grossMarginPercent,
  };
}

/**
 * Đánh giá chính sách ngưỡng duyệt linh hoạt theo thứ tự `priorityOrder ASC`.
 * Trả về quy tắc đầu tiên khớp điều kiện (Segment, Branch, Nhóm hàng, % Chiết khấu, Giá trị).
 * Nếu không có quy tắc nào khớp → trả về fallback an toàn `REQUIRE_APPROVAL`.
 */
export function evaluateApprovalPolicy(
  context: CrmApprovalEvaluationContext,
  rules: readonly CrmApprovalPolicyRule[],
): CrmApprovalDecision {
  const discount = Number.isFinite(context.discountPercent ?? 0)
    ? (context.discountPercent ?? 0)
    : 0;
  const amount = Number.isFinite(context.totalAmount) ? context.totalAmount : 0;
  const categories = new Set(
    (context.productCategories ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean),
  );

  const sortedRules = [...rules]
    .filter((r) => r.isActive && r.policyType === context.policyType)
    .sort((a, b) => a.priorityOrder - b.priorityOrder);

  for (const rule of sortedRules) {
    if (rule.customerSegment !== 'ALL' && rule.customerSegment !== context.customerSegment) {
      continue;
    }
    if (
      rule.branchId !== null &&
      rule.branchId !== undefined &&
      context.branchId !== null &&
      context.branchId !== undefined &&
      Number(rule.branchId) !== Number(context.branchId)
    ) {
      continue;
    }
    if (
      rule.branchId !== null &&
      rule.branchId !== undefined &&
      (context.branchId === null || context.branchId === undefined)
    ) {
      continue;
    }
    if (rule.productCategory) {
      const targetCat = rule.productCategory.trim().toUpperCase();
      if (!categories.has(targetCat)) {
        continue;
      }
    }
    if (
      rule.minDiscountPercent !== null &&
      rule.minDiscountPercent !== undefined &&
      discount < Number(rule.minDiscountPercent)
    ) {
      continue;
    }
    if (
      rule.maxDiscountPercent !== null &&
      rule.maxDiscountPercent !== undefined &&
      discount > Number(rule.maxDiscountPercent)
    ) {
      continue;
    }
    if (
      rule.minTotalAmount !== null &&
      rule.minTotalAmount !== undefined &&
      amount < Number(rule.minTotalAmount)
    ) {
      continue;
    }
    if (
      rule.maxTotalAmount !== null &&
      rule.maxTotalAmount !== undefined &&
      amount > Number(rule.maxTotalAmount)
    ) {
      continue;
    }

    return {
      action: rule.approvalAction,
      workflowRequestType: rule.workflowRequestType ?? null,
      matchedPolicyCode: rule.code,
      matchedPolicyName: rule.name,
      usedFallback: false,
    };
  }

  return {
    action: 'REQUIRE_APPROVAL',
    workflowRequestType:
      context.policyType === 'QUOTE_DISCOUNT' ? 'CRM_QUOTE_L1' : 'CRM_CONTRACT_STANDARD',
    matchedPolicyCode: null,
    matchedPolicyName: null,
    usedFallback: true,
  };
}

export function canTransitionLeadStatus(
  from: CrmLeadLifecycleStatus,
  to: CrmLeadLifecycleStatus,
): boolean {
  return LEAD_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionQuoteStatus(
  from: CrmQuoteLifecycleStatus,
  to: CrmQuoteLifecycleStatus,
): boolean {
  return QUOTE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionContractStatus(
  from: CrmContractLifecycleStatus,
  to: CrmContractLifecycleStatus,
): boolean {
  return CONTRACT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionTicketStatus(
  from: CrmTicketLifecycleStatus,
  to: CrmTicketLifecycleStatus,
): boolean {
  return TICKET_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Trung hòa chuỗi bắt đầu bằng ký tự công thức (`=`, `+`, `-`, `@`) để chống CSV/Excel Formula Injection. */
export function sanitizeSpreadsheetCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (str.length === 0) {
    return '';
  }
  const firstChar = str[0] ?? '';
  if (FORMULA_PREFIX_CHARS.has(firstChar)) {
    return `'${str}`;
  }
  return str;
}

/** Sinh mã chứng từ CRM theo chuẩn (`LD-2026-0001`, `BG-2026-0001`, `HDKD-2026-0001`, `CS-202612-0001`). */
export function formatCrmCode(
  prefix: string,
  periodKey: string,
  sequence: number,
  padLength = 4,
): string {
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `${prefix.trim().toUpperCase()}-${periodKey.trim()}-${String(safeSeq).padStart(padLength, '0')}`;
}
