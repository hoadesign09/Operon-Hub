import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeDatabase, getDb } from '@/config/database';
import { loadAuthContext, type AuthContext } from '@/modules/auth/auth.service';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import {
  getFiscalYearReadiness,
  listFiscalYears,
} from '@/modules/fiscal-years/fiscal-years.service';
import { getAnnualPayrollSummary } from '@/modules/hrm/payroll/payroll.service';
import { listActiveBudgetOptions } from '@/modules/payments/budgets.service';

describe('Multi-Year Live DB Integration (Fiscal Years, Sequences, Budgets & Annual Payroll)', () => {
  let adminAuth: AuthContext;

  beforeAll(async () => {
    try {
      const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void };
      proc.loadEnvFile?.('.env');
    } catch {
      // Env already loaded
    }

    const loadedAdmin = await loadAuthContext(1);
    if (!loadedAdmin) {
      throw new Error('Seeded Super Admin (id=1) is required for live DB integration test.');
    }
    adminAuth = loadedAdmin;
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('xác nhận danh mục năm tài chính & báo cáo sẵn sàng (Readiness) hoạt động trên DB thực', async () => {
    const { items, defaultYear } = await listFiscalYears();
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(defaultYear).toBeGreaterThanOrEqual(2020);

    const readiness = await getFiscalYearReadiness(defaultYear);
    expect(readiness.year).toBe(defaultYear);
    expect(readiness.previousYear).toBe(defaultYear - 1);
    expect(readiness.targetChecklist.activeEmployeesCount).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(readiness.rolloverLogs)).toBe(true);
  });

  it('document_sequences cấp phát tuần tự an toàn, tự reset khi sang năm mới và tôn trọng floorSeq', async () => {
    const db = getDb();
    const testDocType = `TEST_MY06_${Date.now()}`;

    try {
      const seq1 = await db.transaction().execute((trx) =>
        nextDocumentSequence(trx, { docType: testDocType, periodKey: '202701' }),
      );
      const seq2 = await db.transaction().execute((trx) =>
        nextDocumentSequence(trx, { docType: testDocType, periodKey: '202701' }),
      );
      const seqNewYear = await db.transaction().execute((trx) =>
        nextDocumentSequence(trx, { docType: testDocType, periodKey: '202801' }),
      );
      const seqWithFloor = await db.transaction().execute((trx) =>
        nextDocumentSequence(trx, { docType: testDocType, periodKey: '202801', floorSeq: 42 }),
      );

      expect(seq1).toBe(1);
      expect(seq2).toBe(2);
      expect(seqNewYear).toBe(1);
      expect(seqWithFloor).toBe(43);
    } finally {
      await db.deleteFrom('document_sequences').where('doc_type', '=', testDocType).execute();
    }
  });

  it('listActiveBudgetOptions trả quỹ ACTIVE không khóa cứng theo năm và getAnnualPayrollSummary chạy sạch', async () => {
    const budgets = await listActiveBudgetOptions(adminAuth);
    expect(Array.isArray(budgets)).toBe(true);
    for (const b of budgets) {
      expect(typeof b.fiscalYear).toBe('number');
      expect(typeof b.isPriorYear).toBe('boolean');
    }

    const currentYear = new Date().getFullYear();
    const annual = await getAnnualPayrollSummary(adminAuth, {
      year: String(currentYear),
      includeApproved: 'true',
    });
    expect(annual.year).toBe(currentYear);
    expect(Array.isArray(annual.items)).toBe(true);
    expect(annual.totals.employeeCount).toBe(annual.items.length);
  });
});
