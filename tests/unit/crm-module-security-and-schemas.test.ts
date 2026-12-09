import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AuthContext } from '@/modules/auth/auth.service';
import {
  assertCrmRecordReadable,
  canViewCrmMargin,
  formatContactPii,
  shouldMaskContactPii,
} from '@/modules/crm/crm-access';
import {
  DEFAULT_CRM_APPROVAL_POLICIES,
  DEFAULT_CRM_PIPELINES,
} from '@/modules/crm/crm.constants';
import { createLeadSchema, updateLeadSchema } from '@/modules/crm/leads/leads.schema';
import { upsertApprovalPolicySchema } from '@/modules/crm/policies/approval-policies.service';
import { createQuoteSchema } from '@/modules/crm/quotes/quotes.schema';

function makeAuth(overrides: Partial<AuthContext> = {}): AuthContext {
  return {
    userId: 10,
    email: 'sales.rep@operonhub.local',
    fullName: 'Sales Rep',
    avatarUrl: null,
    status: 'ACTIVE',
    roles: [],
    permissions: ['crm.leads.read', 'crm.accounts.read', 'crm.deals.read', 'crm.quotes.read'],
    dataScope: 'OWN',
    isSuperAdmin: false,
    hasAllBranches: false,
    branchIds: [1],
    branches: [{ id: 1, code: 'HQ', name: 'HQ', isHeadquarters: true }],
    ...overrides,
  };
}

describe('CRM Security, B2B/B2C Separation, Dynamic Policies & Migrations', () => {
  it('enforces independent B2B vs B2C lead validation rules', () => {
    const b2bMissingCompany = createLeadSchema.safeParse({
      customerSegment: 'B2B',
      fullName: 'Nguyen Van A',
      phone: '0901234567',
    });
    expect(b2bMissingCompany.success).toBe(false);

    const b2cNoCompany = createLeadSchema.safeParse({
      customerSegment: 'B2C',
      fullName: 'Tran Thi B',
      phone: '0909888777',
    });
    expect(b2cNoCompany.success).toBe(true);

    const noContactChannel = createLeadSchema.safeParse({
      customerSegment: 'B2C',
      fullName: 'Tran Thi B',
    });
    expect(noContactChannel.success).toBe(false);

    const disqNoReason = updateLeadSchema.safeParse({ status: 'DISQUALIFIED' });
    expect(disqNoReason.success).toBe(false);
  });

  it('enforces Anti-IDOR (404), Branch Isolation, Collaborator access, Margin FLS & PII Masking', () => {
    const salesRep = makeAuth();
    const ownScope = { branchIds: [1], departmentIds: null, ownOnly: true, userId: 10 };

    // Cross-branch -> 404 (never 403)
    expect(() =>
      assertCrmRecordReadable(salesRep, ownScope, { branch_id: 2, owner_user_id: 10 }),
    ).toThrow(/Không tìm thấy/);

    // Same branch, another owner -> 404
    expect(() =>
      assertCrmRecordReadable(salesRep, ownScope, { branch_id: 1, owner_user_id: 99 }),
    ).toThrow(/Không tìm thấy/);

    // Collaborator on shared Deal -> allowed
    expect(() =>
      assertCrmRecordReadable(
        salesRep,
        ownScope,
        { branch_id: 1, owner_user_id: 99 },
        { isCollaborator: true },
      ),
    ).not.toThrow();

    // Field-Level Security: margin hidden from SALES_REP, visible to SALES_MANAGER
    expect(canViewCrmMargin(salesRep)).toBe(false);
    expect(
      canViewCrmMargin(makeAuth({ permissions: ['crm.quotes.view_margin'] })),
    ).toBe(true);

    // PII masking for unowned OWN-scope record
    expect(shouldMaskContactPii(salesRep, 99)).toBe(true);
    expect(shouldMaskContactPii(salesRep, 10)).toBe(false);
    const masked = formatContactPii('0901234567', 'khach@company.vn', true);
    expect(masked.phone).toBe('090***4567');
    expect(masked.email).toBe('kh***@company.vn');
    expect(masked.isPiiMasked).toBe(true);
  });

  it('validates dynamic approval policy schemas & default B2B/B2C seeds', () => {
    expect(DEFAULT_CRM_PIPELINES.some((p) => p.customerSegment === 'B2B')).toBe(true);
    expect(DEFAULT_CRM_PIPELINES.some((p) => p.customerSegment === 'B2C')).toBe(true);
    expect(DEFAULT_CRM_APPROVAL_POLICIES.some((p) => p.customerSegment === 'B2B')).toBe(true);
    expect(DEFAULT_CRM_APPROVAL_POLICIES.some((p) => p.customerSegment === 'B2C')).toBe(true);

    const validPolicy = upsertApprovalPolicySchema.safeParse({
      code: 'CUSTOM_B2B_VIP_18',
      name: 'B2B VIP Discount up to 18%',
      policyType: 'QUOTE_DISCOUNT',
      customerSegment: 'B2B',
      minDiscountPercent: 0,
      maxDiscountPercent: 18,
      approvalAction: 'REQUIRE_APPROVAL',
      workflowRequestType: 'CRM_QUOTE_L1',
      priorityOrder: 15,
    });
    expect(validPolicy.success).toBe(true);

    const emptyQuote = createQuoteSchema.safeParse({
      accountId: 1,
      title: 'Test',
      issueDate: '2026-12-09',
      validUntil: '2026-12-23',
      items: [],
    });
    expect(emptyQuote.success).toBe(false);
  });

  it('verifies all 4 CRM migrations (#31-#34) comply with database-standards.md (UP/DOWN, utf8mb4, DECIMAL, no FLOAT)', () => {
    const migrationFiles = [
      'database/migrations/20261209_000031_init_crm_core_catalog_leads_accounts.sql',
      'database/migrations/20261209_000032_init_crm_deals_quotes_contracts.sql',
      'database/migrations/20261209_000033_init_crm_activities_tickets_attachments_targets.sql',
      'database/migrations/20261209_000034_link_projects_crm_contract_optional.sql',
    ];

    for (const rel of migrationFiles) {
      const sql = readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(sql).toContain('-- UP');
      expect(sql).toContain('-- DOWN');
      expect(sql).not.toMatch(/\bFLOAT\b|\bDOUBLE\b/i);
      if (!rel.includes('000034')) {
        expect(sql).toContain('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
      }
    }
  });

  it('verifies CRM RBAC anti-exfiltration boundaries in seed-core.ts (SALES_REP cannot export, EMPLOYEE has zero CRM perms)', () => {
    const seed = readFileSync(path.resolve(process.cwd(), 'database/seed-core.ts'), 'utf8');
    const salesRepBlock = seed.split('SALES_REP: [')[1]?.split('],')[0] ?? '';
    expect(salesRepBlock).toContain("'crm.leads.write'");
    expect(salesRepBlock).not.toContain("'crm.export'");
    expect(salesRepBlock).not.toContain("'crm.quotes.view_margin'");
    expect(salesRepBlock).not.toContain("'crm.settings.manage'");

    const employeeBlock = seed.split('EMPLOYEE: [')[1]?.split('],')[0] ?? '';
    expect(employeeBlock).not.toContain("'crm.");
  });
});
