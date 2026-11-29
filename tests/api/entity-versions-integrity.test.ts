import { NextRequest } from 'next/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const verifyAccessTokenMock = vi.fn();
const loadAuthContextMock = vi.fn();

vi.mock('@/modules/auth/jwt', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/auth/jwt')>();
  return {
    ...actual,
    verifyAccessToken: (...args: unknown[]) => verifyAccessTokenMock(...args),
  };
});

vi.mock('@/modules/auth/auth.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/modules/auth/auth.service')>();
  return {
    ...actual,
    loadAuthContext: (...args: unknown[]) => loadAuthContextMock(...args),
  };
});

import { closeDatabase, getDb } from '@/config/database';
import { GET as getAuditLogs } from '@/app/api/v1/core/audit-logs/route';
import { GET as exportAuditExcel } from '@/app/api/v1/core/audit-logs/export/route';
import { GET as listVersions } from '@/app/api/v1/core/entity-versions/route';
import { GET as getEntityHistory } from '@/app/api/v1/core/entity-versions/[entityType]/[entityId]/route';
import { GET as compareVersions } from '@/app/api/v1/core/entity-versions/[entityType]/[entityId]/compare/route';
import { POST as verifyIntegrity } from '@/app/api/v1/core/entity-versions/verify/route';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { captureEntityVersion } from '@/modules/audit/entity-versions.service';

const ADMIN_AUTH = {
  userId: 1,
  email: 'admin@operonhub.local',
  fullName: 'Quản trị Hệ thống',
  avatarUrl: null,
  status: 'ACTIVE' as const,
  roles: [],
  permissions: [
    'core.audit_logs.read',
    'core.audit_logs.verify',
    'core.audit_logs.export',
  ],
  dataScope: 'ALL' as const,
  isSuperAdmin: true,
  hasAllBranches: true,
  branchIds: [1],
  branches: [],
};

const EMPLOYEE_AUTH = {
  userId: 999999,
  email: 'employee.test@operonhub.local',
  fullName: 'Nhân viên Kiểm thử',
  avatarUrl: null,
  status: 'ACTIVE' as const,
  roles: [],
  permissions: ['payments.read', 'proposals.read'],
  dataScope: 'OWN' as const,
  isSuperAdmin: false,
  hasAllBranches: false,
  branchIds: [1],
  branches: [],
};

const EMPTY_CTX = { params: Promise.resolve({}) };

describe('Entity Versions, Audit Trail & SHA-256 Data Integrity (DB + API)', () => {
  const testEntityType = 'test_reconciliation_items';
  const testEntityId = `vitest_${Date.now()}`;
  const testEntityCode = 'TEST-VER-001';

  beforeAll(() => {
    try {
      const proc = process as NodeJS.Process & { loadEnvFile?: (path?: string) => void };
      proc.loadEnvFile?.('.env');
    } catch {
      // Ignore if env already loaded
    }
  });

  beforeEach(() => {
    verifyAccessTokenMock.mockReset();
    loadAuthContextMock.mockReset();
  });

  afterAll(async () => {
    try {
      const db = getDb();
      await db
        .deleteFrom('entity_versions')
        .where('entity_type', '=', testEntityType)
        .where('entity_id', '=', testEntityId)
        .execute();
      await db
        .deleteFrom('audit_logs')
        .where('entity_type', '=', testEntityType)
        .where('entity_id', '=', testEntityId)
        .execute();
    } finally {
      await closeDatabase();
    }
  });

  it('enforces 401 and 403 RBAC + Anti-IDOR on version, verify, and export endpoints', async () => {
    const unauthReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions');
    const unauthRes = await listVersions(unauthReq, EMPTY_CTX);
    expect(unauthRes.status).toBe(401);

    verifyAccessTokenMock.mockResolvedValue({ userId: EMPLOYEE_AUTH.userId, email: EMPLOYEE_AUTH.email });
    loadAuthContextMock.mockResolvedValue(EMPLOYEE_AUTH);

    const listReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions', {
      headers: { Authorization: 'Bearer emp-token' },
    });
    expect((await listVersions(listReq, EMPTY_CTX)).status).toBe(403);

    const verifyReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer emp-token' },
      body: JSON.stringify({}),
    });
    expect((await verifyIntegrity(verifyReq, EMPTY_CTX)).status).toBe(403);

    const exportReq = new NextRequest('http://localhost:3000/api/v1/core/audit-logs/export', {
      headers: { Authorization: 'Bearer emp-token' },
    });
    expect((await exportAuditExcel(exportReq, EMPTY_CTX)).status).toBe(403);

    // Anti-IDOR: Employee cannot read version history of core `users` entity
    const idorReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions/users/1', {
      headers: { Authorization: 'Bearer emp-token' },
    });
    const idorRes = await getEntityHistory(idorReq, {
      params: Promise.resolve({ entityType: 'users', entityId: '1' }),
    });
    expect(idorRes.status).toBe(403);
  });

  it('records CREATE -> UPDATE -> CANCEL -> DELETE versions, compares v1 vs v4, exports Excel, and detects DB tampering', async () => {
    // 1. CREATE (v1) via captureEntityVersion — verify sensitive key stripping
    const v1 = await captureEntityVersion({
      userId: 1,
      moduleCode: 'payments',
      actionCode: 'TEST_ITEM_CREATED',
      actionType: 'CREATE',
      entityType: testEntityType,
      entityId: testEntityId,
      entityCode: testEntityCode,
      entityLabel: 'Phiếu đối soát kiểm thử',
      snapshotBefore: null,
      snapshotAfter: {
        code: testEntityCode,
        title: 'Phiếu đối soát kiểm thử',
        status: 'DRAFT',
        totalAmount: 10000000,
        password: 'must-be-stripped',
      },
      ipAddress: '127.0.0.1',
    });
    expect(v1.versionNo).toBe(1);
    expect(v1.checksumSha256).toHaveLength(64);

    // 2. UPDATE (v2) via captureEntityVersion
    const v2 = await captureEntityVersion({
      userId: 1,
      moduleCode: 'payments',
      actionCode: 'TEST_ITEM_UPDATED',
      actionType: 'UPDATE',
      entityType: testEntityType,
      entityId: testEntityId,
      entityCode: testEntityCode,
      entityLabel: 'Phiếu đối soát kiểm thử (đã sửa)',
      snapshotBefore: {
        code: testEntityCode,
        title: 'Phiếu đối soát kiểm thử',
        status: 'DRAFT',
        totalAmount: 10000000,
      },
      snapshotAfter: {
        code: testEntityCode,
        title: 'Phiếu đối soát kiểm thử (đã sửa)',
        status: 'PENDING_APPROVAL',
        totalAmount: 15000000,
      },
      changeReason: 'Cập nhật giá trị theo báo giá chính thức',
      ipAddress: '127.0.0.1',
    });
    expect(v2.versionNo).toBe(2);
    expect(v2.changedFieldsCount).toBe(3);

    // 3. CANCEL (v3) via recordAuditLog Auto-Bridge
    await recordAuditLog({
      userId: 1,
      moduleCode: 'payments',
      action: 'TEST_ITEM_CANCELLED',
      entityType: testEntityType,
      entityId: testEntityId,
      entityCode: testEntityCode,
      entityLabel: 'Phiếu đối soát kiểm thử (đã sửa)',
      oldValues: { status: 'PENDING_APPROVAL', totalAmount: 15000000 },
      newValues: { status: 'CANCELLED', totalAmount: 15000000 },
      changeReason: 'Trùng yêu cầu thanh toán',
      ipAddress: '127.0.0.1',
    });

    // 4. DELETE (v4) via captureEntityVersion
    const v4 = await captureEntityVersion({
      userId: 1,
      moduleCode: 'payments',
      actionCode: 'TEST_ITEM_DELETED',
      actionType: 'DELETE',
      entityType: testEntityType,
      entityId: testEntityId,
      entityCode: testEntityCode,
      entityLabel: 'Phiếu đối soát kiểm thử (đã sửa)',
      snapshotBefore: { status: 'CANCELLED', totalAmount: 15000000 },
      snapshotAfter: { status: 'CANCELLED', totalAmount: 15000000, deletedAt: '2026-11-28T15:00:00.000Z' },
      changeReason: 'Xóa mềm sau khi hủy',
      ipAddress: '127.0.0.1',
    });
    expect(v4.versionNo).toBe(4);

    // Authenticate as Admin for API checks
    verifyAccessTokenMock.mockResolvedValue({ userId: ADMIN_AUTH.userId, email: ADMIN_AUTH.email });
    loadAuthContextMock.mockResolvedValue(ADMIN_AUTH);

    // Query [API-01] audit-logs (all vs latestOnly + entityRef)
    const auditReq = new NextRequest(
      `http://localhost:3000/api/v1/core/audit-logs?entityType=${testEntityType}&entityId=${testEntityId}`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const auditRes = await getAuditLogs(auditReq, EMPTY_CTX);
    const auditJson = await auditRes.json();
    expect(auditRes.status).toBe(200);
    expect(auditJson.data.length).toBe(4);

    const auditLatestReq = new NextRequest(
      `http://localhost:3000/api/v1/core/audit-logs?latestOnly=true&entityType=${testEntityType}&entityRef=${encodeURIComponent(testEntityCode)}`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const auditLatestRes = await getAuditLogs(auditLatestReq, EMPTY_CTX);
    const auditLatestJson = await auditLatestRes.json();
    expect(auditLatestRes.status).toBe(200);
    expect(auditLatestJson.data.length).toBe(1);
    expect(auditLatestJson.data[0].versionNo).toBe(4);
    expect(auditLatestJson.data[0].totalEvents).toBe(4);

    // Query [API-02] entity-versions grouped (latestOnly=true) + entityRef (#id and request code)
    const groupedByIdReq = new NextRequest(
      `http://localhost:3000/api/v1/core/entity-versions?latestOnly=true&entityType=${testEntityType}&entityRef=${encodeURIComponent(`#${testEntityId}`)}`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const groupedByIdRes = await listVersions(groupedByIdReq, EMPTY_CTX);
    const groupedByIdJson = await groupedByIdRes.json();
    expect(groupedByIdRes.status).toBe(200);
    expect(groupedByIdJson.data.length).toBe(1);
    expect(groupedByIdJson.data[0].versionNo).toBe(4);
    expect(groupedByIdJson.data[0].totalVersions).toBe(4);

    const groupedByCodeReq = new NextRequest(
      `http://localhost:3000/api/v1/core/entity-versions?latestOnly=true&entityType=${testEntityType}&entityRef=${encodeURIComponent(testEntityCode)}`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const groupedByCodeRes = await listVersions(groupedByCodeReq, EMPTY_CTX);
    const groupedByCodeJson = await groupedByCodeRes.json();
    expect(groupedByCodeRes.status).toBe(200);
    expect(groupedByCodeJson.data.length).toBe(1);
    expect(groupedByCodeJson.data[0].entityId).toBe(testEntityId);

    // Query [API-03] entity history -> VERIFIED 4/4 and password stripped
    const histReq = new NextRequest(
      `http://localhost:3000/api/v1/core/entity-versions/${testEntityType}/${testEntityId}`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const histRes = await getEntityHistory(histReq, {
      params: Promise.resolve({ entityType: testEntityType, entityId: testEntityId }),
    });
    const histJson = await histRes.json();
    expect(histRes.status).toBe(200);
    expect(histJson.data.entity.totalVersions).toBe(4);
    expect(histJson.data.integrity.status).toBe('VERIFIED');
    const v1Record = histJson.data.versions.find((x: { versionNo: number }) => x.versionNo === 1);
    expect(v1Record.snapshotAfter.password).toBeUndefined();

    // Query [API-04] compare v1 vs v4
    const cmpReq = new NextRequest(
      `http://localhost:3000/api/v1/core/entity-versions/${testEntityType}/${testEntityId}/compare?from=1&to=4`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const cmpRes = await compareVersions(cmpReq, {
      params: Promise.resolve({ entityType: testEntityType, entityId: testEntityId }),
    });
    const cmpJson = await cmpRes.json();
    expect(cmpRes.status).toBe(200);
    expect(cmpJson.data.summary.total).toBeGreaterThanOrEqual(2);

    // Query [API-05] batch verify -> VERIFIED
    const verifyOkReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({ entityType: testEntityType, entityId: testEntityId }),
    });
    const verifyOkJson = await (await verifyIntegrity(verifyOkReq, EMPTY_CTX)).json();
    expect(verifyOkJson.data.status).toBe('VERIFIED');
    expect(verifyOkJson.data.checkedVersions).toBe(4);

    // Query [API-06] Export Excel (.xlsx)
    const exportReq = new NextRequest(
      `http://localhost:3000/api/v1/core/audit-logs/export?mode=versions&entityType=${testEntityType}&entityId=${testEntityId}`,
      { headers: { Authorization: 'Bearer admin-token' } },
    );
    const exportRes = await exportAuditExcel(exportReq, EMPTY_CTX);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get('content-type')).toContain('spreadsheetml');
    const buf = Buffer.from(await exportRes.arrayBuffer());
    expect(buf.byteLength).toBeGreaterThan(2000);

    // TAMPER TEST 1: Modify v2 snapshot directly in DB -> HASH_MISMATCH
    const db = getDb();
    await db
      .updateTable('entity_versions')
      .set({
        snapshot_after: JSON.stringify({
          code: testEntityCode,
          title: 'Dữ liệu bị chỉnh sửa trái phép',
          status: 'PENDING_APPROVAL',
          totalAmount: 999999999,
        }),
      })
      .where('entity_type', '=', testEntityType)
      .where('entity_id', '=', testEntityId)
      .where('version_no', '=', 2)
      .execute();

    const verifyTamperReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({ entityType: testEntityType, entityId: testEntityId }),
    });
    const verifyTamperJson = await (await verifyIntegrity(verifyTamperReq, EMPTY_CTX)).json();
    expect(verifyTamperJson.data.status).toBe('COMPROMISED');
    expect(
      verifyTamperJson.data.issues.some(
        (i: { versionNo: number; issueType: string }) =>
          i.versionNo === 2 && i.issueType === 'HASH_MISMATCH',
      ),
    ).toBe(true);

    // TAMPER TEST 2: Delete v2 directly in DB -> VERSION_GAP + CHAIN_BROKEN on v3
    await db
      .deleteFrom('entity_versions')
      .where('entity_type', '=', testEntityType)
      .where('entity_id', '=', testEntityId)
      .where('version_no', '=', 2)
      .execute();

    const verifyGapReq = new NextRequest('http://localhost:3000/api/v1/core/entity-versions/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({ entityType: testEntityType, entityId: testEntityId }),
    });
    const verifyGapJson = await (await verifyIntegrity(verifyGapReq, EMPTY_CTX)).json();
    expect(verifyGapJson.data.status).toBe('COMPROMISED');
    expect(
      verifyGapJson.data.issues.some(
        (i: { versionNo: number; issueType: string }) =>
          i.versionNo === 3 && i.issueType === 'VERSION_GAP',
      ),
    ).toBe(true);
    expect(
      verifyGapJson.data.issues.some(
        (i: { versionNo: number; issueType: string }) =>
          i.versionNo === 3 && i.issueType === 'CHAIN_BROKEN',
      ),
    ).toBe(true);
  });
});
