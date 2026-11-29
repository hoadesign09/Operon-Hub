import { describe, expect, it } from 'vitest';
import {
  GENESIS_CHECKSUM,
  canonicalStringify,
  classifyAuditActionType,
  classifyEntityVersionActionType,
  computeObjectDiff,
  computeVersionChecksum,
  deepSanitizeObject,
  summarizeDiffFields,
  verifyVersionHashChain,
  type VersionChainRecord,
} from '@/lib/portable/version-diff';

describe('portable/version-diff', () => {
  it('recursively strips sensitive keys without mutating input', () => {
    const raw = {
      email: 'user@operonhub.local',
      password: 'secret-value',
      nested: {
        refreshToken: 'tok-123',
        access_token: 'acc-456',
        keep: 'safe',
      },
      items: [{ otp_code: '999999', name: 'Line 1' }],
    };

    const sanitized = deepSanitizeObject(raw) as Record<string, unknown>;
    expect(sanitized.password).toBeUndefined();
    expect((sanitized.nested as Record<string, unknown>).refreshToken).toBeUndefined();
    expect((sanitized.nested as Record<string, unknown>).access_token).toBeUndefined();
    expect((sanitized.nested as Record<string, unknown>).keep).toBe('safe');
    expect((sanitized.items as Array<Record<string, unknown>>)[0]).toEqual({ name: 'Line 1' });
    expect(raw.password).toBe('secret-value');
  });

  it('produces identical canonical JSON regardless of key order', () => {
    const a = { z: 1, a: { c: true, b: [3, 2, 1] } };
    const b = { a: { b: [3, 2, 1], c: true }, z: 1 };
    expect(canonicalStringify(a)).toBe(canonicalStringify(b));
  });

  it('computes deep diffs accurately across ADDED, MODIFIED, REMOVED fields', () => {
    const before = {
      title: 'Đề nghị thanh toán tháng 11',
      status: 'DRAFT',
      amount: 10000000,
      vendor: { name: 'NCC A', taxCode: '0101' },
      note: 'Ghi chú cũ',
      updated_at: '2026-11-28T00:00:00.000Z',
    };
    const after = {
      title: 'Đề nghị thanh toán tháng 11',
      status: 'PENDING_APPROVAL',
      amount: 12500000,
      vendor: { name: 'NCC A', taxCode: '0102' },
      budgetCode: 'BUD-2026-IT',
      updated_at: '2026-11-28T01:00:00.000Z',
    };

    const { diffFields, changedFieldsCount } = computeObjectDiff(before, after);
    expect(changedFieldsCount).toBe(5);
    expect(diffFields).toEqual([
      { path: 'amount', kind: 'MODIFIED', before: 10000000, after: 12500000 },
      { path: 'budgetCode', kind: 'ADDED', before: null, after: 'BUD-2026-IT' },
      { path: 'note', kind: 'REMOVED', before: 'Ghi chú cũ', after: null },
      { path: 'status', kind: 'MODIFIED', before: 'DRAFT', after: 'PENDING_APPROVAL' },
      { path: 'vendor.taxCode', kind: 'MODIFIED', before: '0101', after: '0102' },
    ]);
    expect(summarizeDiffFields(diffFields, 3)).toBe('amount, budgetCode, note (+2)');
  });

  it('classifies audit action codes consistently', () => {
    expect(classifyAuditActionType('PAYMENT_CREATED')).toBe('CREATE');
    expect(classifyAuditActionType('PAYMENT_UPDATED')).toBe('UPDATE');
    expect(classifyAuditActionType('PAYMENT_CANCELLED')).toBe('CANCEL');
    expect(classifyAuditActionType('PAYMENT_DELETED')).toBe('DELETE');
    expect(classifyAuditActionType('PAYMENT_DISBURSED')).toBe('STATUS_CHANGE');
    expect(classifyAuditActionType('LOGIN_SUCCESS')).toBe('AUTH');
    expect(classifyEntityVersionActionType('LOGIN_SUCCESS')).toBeNull();
    expect(classifyEntityVersionActionType('PROPOSAL_CANCELLED')).toBe('CANCEL');
  });

  it('builds and verifies valid SHA-256 version hash chain', () => {
    const v1Base = {
      prevChecksum: GENESIS_CHECKSUM,
      entityType: 'payment_requests',
      entityId: '99',
      entityCode: 'PAY-202611-0099',
      versionNo: 1,
      actionType: 'CREATE' as const,
      actionCode: 'PAYMENT_CREATED',
      actorId: 1,
      createdAtMs: 1732800000000,
      snapshotBefore: null,
      snapshotAfter: { status: 'DRAFT', totalAmount: 5000000 },
    };
    const v1: VersionChainRecord = { ...v1Base, checksumSha256: computeVersionChecksum(v1Base) };

    const v2Base = {
      prevChecksum: v1.checksumSha256,
      entityType: 'payment_requests',
      entityId: '99',
      entityCode: 'PAY-202611-0099',
      versionNo: 2,
      actionType: 'UPDATE' as const,
      actionCode: 'PAYMENT_UPDATED',
      actorId: 1,
      createdAtMs: 1732800060000,
      snapshotBefore: { status: 'DRAFT', totalAmount: 5000000 },
      snapshotAfter: { status: 'DRAFT', totalAmount: 6500000 },
    };
    const v2: VersionChainRecord = { ...v2Base, checksumSha256: computeVersionChecksum(v2Base) };

    const v3Base = {
      prevChecksum: v2.checksumSha256,
      entityType: 'payment_requests',
      entityId: '99',
      entityCode: 'PAY-202611-0099',
      versionNo: 3,
      actionType: 'CANCEL' as const,
      actionCode: 'PAYMENT_CANCELLED',
      actorId: 2,
      createdAtMs: 1732800120000,
      snapshotBefore: { status: 'DRAFT', totalAmount: 6500000 },
      snapshotAfter: { status: 'CANCELLED', totalAmount: 6500000 },
    };
    const v3: VersionChainRecord = { ...v3Base, checksumSha256: computeVersionChecksum(v3Base) };

    const validReport = verifyVersionHashChain([v3, v1, v2]);
    expect(validReport.status).toBe('VERIFIED');
    expect(validReport.checkedVersions).toBe(3);
    expect(validReport.validVersions).toBe(3);
    expect(validReport.issues).toEqual([]);

    // Tamper snapshot in v2 -> detects HASH_MISMATCH
    const tamperedV2: VersionChainRecord = {
      ...v2,
      snapshotAfter: { status: 'DRAFT', totalAmount: 99999999 },
    };
    const tamperedReport = verifyVersionHashChain([v1, tamperedV2, v3]);
    expect(tamperedReport.status).toBe('COMPROMISED');
    expect(tamperedReport.issues.some((i) => i.issueType === 'HASH_MISMATCH' && i.versionNo === 2)).toBe(true);

    // Delete v2 -> detects VERSION_GAP and CHAIN_BROKEN on v3
    const gapReport = verifyVersionHashChain([v1, v3]);
    expect(gapReport.status).toBe('COMPROMISED');
    expect(gapReport.issues.some((i) => i.issueType === 'VERSION_GAP' && i.versionNo === 3)).toBe(true);
    expect(gapReport.issues.some((i) => i.issueType === 'CHAIN_BROKEN' && i.versionNo === 3)).toBe(true);
  });
});
