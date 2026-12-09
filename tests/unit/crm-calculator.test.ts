import { describe, expect, it } from 'vitest';
import {
  calculateQuoteTotals,
  canTransitionContractStatus,
  canTransitionLeadStatus,
  canTransitionQuoteStatus,
  canTransitionTicketStatus,
  computeLeadScore,
  computeWeightedDealValue,
  evaluateApprovalPolicy,
  evaluateDealRotting,
  formatCrmCode,
  maskSensitiveEmail,
  maskSensitivePhone,
  normalizeContactPhone,
  sanitizeSpreadsheetCell,
  type CrmApprovalPolicyRule,
} from '@/lib/portable/crm-calculator';

describe('portable/crm-calculator', () => {
  it('normalizes Vietnamese phone numbers and masks PII safely', () => {
    expect(normalizeContactPhone('+84 901-234-567')).toBe('0901234567');
    expect(normalizeContactPhone('84988111222')).toBe('0988111222');
    expect(normalizeContactPhone('0909 888 777')).toBe('0909888777');
    expect(normalizeContactPhone('123')).toBeNull();

    expect(maskSensitivePhone('0901234567')).toBe('090***4567');
    expect(maskSensitiveEmail('nguyen.an@operon.vn')).toBe('ng***@operon.vn');
    expect(maskSensitiveEmail('a@b.vn')).toBe('a***@b.vn');
  });

  it('computes Lead scores separately for B2B and B2C profiles', () => {
    const b2bHot = computeLeadScore({
      customerSegment: 'B2B',
      hasPhone: true,
      hasEmail: true,
      hasCompanyName: true,
      hasTaxCode: true,
      hasJobTitle: true,
      estimatedBudget: 150_000_000,
      sourceCode: 'REFERRAL',
      recentActivitiesCount: 2,
    });
    expect(b2bHot.score).toBeGreaterThanOrEqual(85);
    expect(b2bHot.rating).toBe('HOT');

    const b2cWarm = computeLeadScore({
      customerSegment: 'B2C',
      hasPhone: true,
      hasEmail: true,
      estimatedBudget: 6_000_000,
      sourceCode: 'SOCIAL',
      recentActivitiesCount: 0,
    });
    expect(b2cWarm.score).toBe(70);
    expect(b2cWarm.rating).toBe('HOT');

    const b2cCold = computeLeadScore({
      customerSegment: 'B2C',
      hasPhone: true,
      hasEmail: false,
    });
    expect(b2cCold.score).toBe(20);
    expect(b2cCold.rating).toBe('COLD');
  });

  it('calculates weighted deal values and detects rotting deals accurately', () => {
    expect(computeWeightedDealValue(250_000_000, 60)).toBe(150_000_000);
    expect(computeWeightedDealValue(-10, 50)).toBe(0);

    const now = new Date('2026-12-09T10:00:00Z');
    const rotting = evaluateDealRotting('2026-11-25T10:00:00Z', '2026-11-20T10:00:00Z', 7, now);
    expect(rotting.isRotting).toBe(true);
    expect(rotting.daysSinceActivity).toBe(14);
    expect(rotting.overdueDays).toBe(7);

    const healthy = evaluateDealRotting('2026-12-07T10:00:00Z', '2026-11-20T10:00:00Z', 7, now);
    expect(healthy.isRotting).toBe(false);
  });

  it('calculates quotation line totals, 2-tier discounts, VAT and gross margin', () => {
    const totals = calculateQuoteTotals(
      [
        {
          quantity: 2,
          unitPrice: 10_000_000,
          costPrice: 6_000_000,
          discountPercent: 10,
          taxRate: 10,
        },
        {
          quantity: 1,
          unitPrice: 5_000_000,
          costPrice: 3_000_000,
          discountPercent: 0,
          taxRate: 8,
        },
      ],
      5,
    );

    // Subtotal = 25,000,000; Line discount = 2,000,000; Net after line = 23,000,000
    // Extra 5% = 1,150,000; Net revenue before tax = 21,850,000
    // Total discount = 3,150,000 -> effective = 12.6%
    expect(totals.subtotalAmount).toBe(25_000_000);
    expect(totals.lineDiscountTotal).toBe(2_000_000);
    expect(totals.extraDiscountAmount).toBe(1_150_000);
    expect(totals.effectiveDiscountPercent).toBe(12.6);
    expect(totals.totalCostAmount).toBe(15_000_000);
    expect(totals.grossMarginAmount).toBe(6_850_000);
    expect(totals.totalAmount).toBeGreaterThan(21_850_000);
  });

  it('evaluates flexible dynamic approval policies by priority, segment, branch, discount and amount', () => {
    const rules: CrmApprovalPolicyRule[] = [
      {
        code: 'B2C_BLOCK_OVER_25',
        name: 'Chặn chiết khấu B2C > 25%',
        policyType: 'QUOTE_DISCOUNT',
        customerSegment: 'B2C',
        minDiscountPercent: 25.01,
        approvalAction: 'BLOCK',
        workflowRequestType: null,
        priorityOrder: 10,
        isActive: true,
      },
      {
        code: 'B2B_HIGH_VALUE_L2',
        name: 'B2B >= 200tr duyệt 2 cấp',
        policyType: 'QUOTE_DISCOUNT',
        customerSegment: 'B2B',
        minTotalAmount: 200_000_000,
        approvalAction: 'REQUIRE_APPROVAL',
        workflowRequestType: 'CRM_QUOTE_L2',
        priorityOrder: 20,
        isActive: true,
      },
      {
        code: 'ALL_AUTO_UNDER_10',
        name: 'Chiết khấu <= 10% tự phát hành',
        policyType: 'QUOTE_DISCOUNT',
        customerSegment: 'ALL',
        maxDiscountPercent: 10,
        maxTotalAmount: 199_999_999.99,
        approvalAction: 'AUTO_APPROVE',
        workflowRequestType: null,
        priorityOrder: 50,
        isActive: true,
      },
    ];

    const blockedB2C = evaluateApprovalPolicy(
      { policyType: 'QUOTE_DISCOUNT', customerSegment: 'B2C', discountPercent: 30, totalAmount: 5_000_000 },
      rules,
    );
    expect(blockedB2C.action).toBe('BLOCK');
    expect(blockedB2C.matchedPolicyCode).toBe('B2C_BLOCK_OVER_25');

    const highValueB2B = evaluateApprovalPolicy(
      { policyType: 'QUOTE_DISCOUNT', customerSegment: 'B2B', discountPercent: 5, totalAmount: 300_000_000 },
      rules,
    );
    expect(highValueB2B.action).toBe('REQUIRE_APPROVAL');
    expect(highValueB2B.workflowRequestType).toBe('CRM_QUOTE_L2');

    const autoB2C = evaluateApprovalPolicy(
      { policyType: 'QUOTE_DISCOUNT', customerSegment: 'B2C', discountPercent: 8, totalAmount: 10_000_000 },
      rules,
    );
    expect(autoB2C.action).toBe('AUTO_APPROVE');
    expect(autoB2C.usedFallback).toBe(false);

    const fallback = evaluateApprovalPolicy(
      { policyType: 'QUOTE_DISCOUNT', customerSegment: 'B2B', discountPercent: 15, totalAmount: 50_000_000 },
      rules,
    );
    expect(fallback.action).toBe('REQUIRE_APPROVAL');
    expect(fallback.usedFallback).toBe(true);
  });

  it('enforces lifecycle state machines, spreadsheet formula sanitization and code formatting', () => {
    expect(canTransitionLeadStatus('NEW', 'QUALIFIED')).toBe(true);
    expect(canTransitionLeadStatus('CONVERTED', 'NEW')).toBe(false);
    expect(canTransitionQuoteStatus('APPROVED', 'SENT')).toBe(true);
    expect(canTransitionQuoteStatus('ACCEPTED', 'DRAFT')).toBe(false);
    expect(canTransitionContractStatus('APPROVED', 'ACTIVE')).toBe(true);
    expect(canTransitionTicketStatus('WAITING_CUSTOMER', 'IN_PROGRESS')).toBe(true);

    expect(sanitizeSpreadsheetCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
    expect(sanitizeSpreadsheetCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeSpreadsheetCell('Công ty TNHH ABC')).toBe('Công ty TNHH ABC');

    expect(formatCrmCode('BG', '2026', 12)).toBe('BG-2026-0012');
    expect(formatCrmCode('HDKD', '2026', 3)).toBe('HDKD-2026-0003');
  });
});
