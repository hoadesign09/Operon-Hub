/**
 * Engine thuần túy xử lý so sánh phiên bản (deep diff), lọc trường nhạy cảm, tuần tự hóa JSON chuẩn và chuỗi băm toàn vẹn SHA-256.
 *
 * Dependencies: None (Node.js built-in `node:crypto`)
 *
 * Input / Output:
 * - deepSanitizeObject(value, extraSensitiveKeys?) => unknown
 * - canonicalStringify(value) => string
 * - computeObjectDiff(before, after, options?) => { diffFields: FieldDiffEntry[]; changedFieldsCount: number }
 * - summarizeDiffFields(diffFields, maxFields?) => string
 * - classifyAuditActionType(action) => AuditActionCategory
 * - classifyEntityVersionActionType(action) => EntityVersionActionCategory | null
 * - computeVersionChecksum(input) => string (64-char SHA-256 hex)
 * - verifyVersionHashChain(records) => VersionIntegrityReport
 *
 * Ví dụ:
 * ```ts
 * const { diffFields } = computeObjectDiff({ status: 'DRAFT', amount: 100 }, { status: 'APPROVED', amount: 150 });
 * const hash = computeVersionChecksum({
 *   prevChecksum: GENESIS_CHECKSUM,
 *   entityType: 'payment_requests',
 *   entityId: '15',
 *   versionNo: 1,
 *   actionType: 'CREATE',
 *   actionCode: 'PAYMENT_CREATED',
 *   actorId: 1,
 *   createdAtMs: 1732800000000,
 *   snapshotBefore: null,
 *   snapshotAfter: { status: 'DRAFT', amount: 100 },
 * });
 * ```
 */
import { createHash } from 'node:crypto';

export const GENESIS_CHECKSUM = 'GENESIS';

export type EntityVersionActionCategory =
  | 'CREATE'
  | 'UPDATE'
  | 'CANCEL'
  | 'DELETE'
  | 'STATUS_CHANGE';

export type AuditActionCategory = EntityVersionActionCategory | 'AUTH' | 'SYSTEM';

export type FieldDiffKind = 'ADDED' | 'MODIFIED' | 'REMOVED';

export interface FieldDiffEntry {
  path: string;
  kind: FieldDiffKind;
  before: unknown;
  after: unknown;
}

export interface ComputeDiffOptions {
  ignoreKeys?: readonly string[];
  maxDepth?: number;
}

export interface VersionChecksumInput {
  prevChecksum: string;
  entityType: string;
  entityId: string;
  versionNo: number;
  actionType: EntityVersionActionCategory;
  actionCode: string;
  actorId: number | null;
  createdAtMs: number;
  snapshotBefore: unknown;
  snapshotAfter: unknown;
}

export interface VersionChainRecord extends VersionChecksumInput {
  checksumSha256: string;
  entityCode?: string | null;
}

export type VersionIntegrityIssueType = 'VERSION_GAP' | 'CHAIN_BROKEN' | 'HASH_MISMATCH';

export interface VersionIntegrityIssue {
  entityType: string;
  entityId: string;
  entityCode: string | null;
  versionNo: number;
  issueType: VersionIntegrityIssueType;
  expectedChecksum: string;
  actualChecksum: string;
}

export interface VersionIntegrityReport {
  status: 'VERIFIED' | 'COMPROMISED';
  checkedVersions: number;
  validVersions: number;
  compromisedVersions: number;
  issues: VersionIntegrityIssue[];
}

const DEFAULT_SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'currentpassword',
  'newpassword',
  'confirmpassword',
  'refreshtoken',
  'refresh_token',
  'accesstoken',
  'access_token',
  'token',
  'tokenhash',
  'token_hash',
  'secret',
  'secretkey',
  'secret_key',
  'apikey',
  'api_key',
  'otp',
  'otpcode',
  'otp_code',
]);

const DEFAULT_IGNORE_DIFF_KEYS = new Set([
  'updated_at',
  'updatedAt',
  'created_at',
  'createdAt',
]);

const DEFAULT_MAX_DEPTH = 6;
const MAX_SUMMARY_FIELDS = 5;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  if (value instanceof Date) {
    return false;
  }
  return Object.prototype.toString.call(value) === '[object Object]';
}

function normalizeLeafValue(value: unknown): unknown {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return null;
  }
  return value;
}

/**
 * Loại bỏ đệ quy các trường nhạy cảm (mật khẩu, token, secret) trước khi lưu trữ hoặc băm.
 */
export function deepSanitizeObject(
  value: unknown,
  extraSensitiveKeys?: readonly string[],
  depth: number = 0,
): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (depth > DEFAULT_MAX_DEPTH + 4) {
    return '[MAX_DEPTH]';
  }
  if (value instanceof Date || typeof value === 'bigint' || typeof value !== 'object') {
    return normalizeLeafValue(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepSanitizeObject(item, extraSensitiveKeys, depth + 1));
  }

  const sensitiveSet =
    extraSensitiveKeys && extraSensitiveKeys.length > 0
      ? new Set([
          ...DEFAULT_SENSITIVE_KEYS,
          ...extraSensitiveKeys.map((k) => k.toLowerCase()),
        ])
      : DEFAULT_SENSITIVE_KEYS;

  const clean: Record<string, unknown> = {};
  for (const [key, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (sensitiveSet.has(key.toLowerCase())) {
      continue;
    }
    if (rawVal === undefined) {
      continue;
    }
    clean[key] = deepSanitizeObject(rawVal, extraSensitiveKeys, depth + 1);
  }
  return clean;
}

function sortObjectKeysDeep(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date || typeof value === 'bigint' || typeof value !== 'object') {
    return normalizeLeafValue(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sortObjectKeysDeep(item));
  }

  const sorted: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  for (const [key, val] of entries) {
    sorted[key] = sortObjectKeysDeep(val);
  }
  return sorted;
}

/**
 * Tuần tự hóa JSON theo thứ tự khóa từ điển ổn định để đảm bảo SHA-256 hoàn toàn tất định.
 */
export function canonicalStringify(value: unknown): string {
  return JSON.stringify(sortObjectKeysDeep(value));
}

function areValuesEqual(a: unknown, b: unknown): boolean {
  return canonicalStringify(a) === canonicalStringify(b);
}

function collectDiffs(
  before: unknown,
  after: unknown,
  prefix: string,
  ignoreSet: ReadonlySet<string>,
  maxDepth: number,
  depth: number,
  output: FieldDiffEntry[],
): void {
  if (areValuesEqual(before, after)) {
    return;
  }

  const isBeforeObj = isPlainRecord(before);
  const isAfterObj = isPlainRecord(after);

  if (isBeforeObj && isAfterObj && depth < maxDepth) {
    const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
    for (const key of keys) {
      if (ignoreSet.has(key)) {
        continue;
      }
      const nextPath = prefix ? `${prefix}.${key}` : key;
      const hasBefore = Object.prototype.hasOwnProperty.call(before, key) && before[key] !== undefined;
      const hasAfter = Object.prototype.hasOwnProperty.call(after, key) && after[key] !== undefined;

      if (!hasBefore && hasAfter) {
        output.push({ path: nextPath, kind: 'ADDED', before: null, after: after[key] });
        continue;
      }
      if (hasBefore && !hasAfter) {
        output.push({ path: nextPath, kind: 'REMOVED', before: before[key], after: null });
        continue;
      }
      collectDiffs(before[key], after[key], nextPath, ignoreSet, maxDepth, depth + 1, output);
    }
    return;
  }

  if (before === null || before === undefined) {
    if (isAfterObj && prefix === '') {
      for (const key of Object.keys(after).sort()) {
        if (ignoreSet.has(key) || after[key] === undefined) {
          continue;
        }
        output.push({ path: key, kind: 'ADDED', before: null, after: after[key] });
      }
      return;
    }
    output.push({ path: prefix || '$', kind: 'ADDED', before: null, after: after ?? null });
    return;
  }

  if (after === null || after === undefined) {
    if (isBeforeObj && prefix === '') {
      for (const key of Object.keys(before).sort()) {
        if (ignoreSet.has(key) || before[key] === undefined) {
          continue;
        }
        output.push({ path: key, kind: 'REMOVED', before: before[key], after: null });
      }
      return;
    }
    output.push({ path: prefix || '$', kind: 'REMOVED', before, after: null });
    return;
  }

  output.push({ path: prefix || '$', kind: 'MODIFIED', before, after });
}

/**
 * Tính bảng chênh lệch từng trường giữa snapshot trước và snapshot sau.
 */
export function computeObjectDiff(
  before: unknown,
  after: unknown,
  options: ComputeDiffOptions = {},
): { diffFields: FieldDiffEntry[]; changedFieldsCount: number } {
  const ignoreSet =
    options.ignoreKeys && options.ignoreKeys.length > 0
      ? new Set(options.ignoreKeys)
      : DEFAULT_IGNORE_DIFF_KEYS;
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;

  const normalizedBefore = deepSanitizeObject(before);
  const normalizedAfter = deepSanitizeObject(after);
  const diffFields: FieldDiffEntry[] = [];

  collectDiffs(normalizedBefore, normalizedAfter, '', ignoreSet, maxDepth, 0, diffFields);

  return {
    diffFields,
    changedFieldsCount: diffFields.length,
  };
}

/**
 * Tạo chuỗi tóm tắt ngắn các trường thay đổi chính phục vụ hiển thị bảng và xuất Excel.
 */
export function summarizeDiffFields(
  diffFields: readonly FieldDiffEntry[],
  maxFields: number = MAX_SUMMARY_FIELDS,
): string {
  if (diffFields.length === 0) {
    return '';
  }
  const topPaths = diffFields.slice(0, maxFields).map((entry) => entry.path);
  const remaining = diffFields.length - topPaths.length;
  return remaining > 0 ? `${topPaths.join(', ')} (+${remaining})` : topPaths.join(', ');
}

/**
 * Chuẩn hóa mã hành động chi tiết thành nhóm hành động Audit tổng quát.
 */
export function classifyAuditActionType(action: string): AuditActionCategory {
  const upper = action.trim().toUpperCase();
  if (
    upper.includes('LOGIN') ||
    upper.includes('LOGOUT') ||
    upper.includes('AUTH') ||
    upper.includes('TOKEN') ||
    upper.includes('PASSWORD')
  ) {
    return 'AUTH';
  }
  if (upper.includes('CANCEL') || upper.includes('REVOKE') || upper.includes('WITHDRAW')) {
    return 'CANCEL';
  }
  if (upper.includes('DELETE') || upper.includes('REMOVE') || upper.includes('ARCHIVE')) {
    return 'DELETE';
  }
  if (
    upper.includes('CREATE') ||
    upper.includes('ADD_') ||
    upper.endsWith('_ADDED') ||
    upper.includes('IMPORT') ||
    upper.includes('REGISTER') ||
    upper.includes('CHECK_IN') ||
    upper.includes('INIT')
  ) {
    return 'CREATE';
  }
  if (
    upper.includes('SUBMIT') ||
    upper.includes('APPROVE') ||
    upper.includes('REJECT') ||
    upper.includes('DISBURSE') ||
    upper.includes('SETTLE') ||
    upper.includes('REFUND') ||
    upper.includes('LOCK') ||
    upper.includes('UNLOCK') ||
    upper.includes('PUBLISH') ||
    upper.includes('CLOSE') ||
    upper.includes('RESOLVE') ||
    upper.includes('COMPLETE') ||
    upper.includes('START') ||
    upper.includes('PAUSE') ||
    upper.includes('RESUME') ||
    upper.includes('REOPEN') ||
    upper.includes('TERMINATE') ||
    upper.includes('FREEZE') ||
    upper.includes('TRANSFER') ||
    upper.includes('STATUS') ||
    upper.includes('RETURN') ||
    upper.includes('HANDOVER')
  ) {
    return 'STATUS_CHANGE';
  }
  if (
    upper.includes('UPDATE') ||
    upper.includes('EDIT') ||
    upper.includes('ASSIGN') ||
    upper.includes('ADJUST') ||
    upper.includes('MOVE') ||
    upper.includes('REORDER') ||
    upper.includes('SET_') ||
    upper.includes('CHANGE') ||
    upper.includes('CALCULATE') ||
    upper.includes('CHECK_OUT')
  ) {
    return 'UPDATE';
  }
  return 'SYSTEM';
}

/**
 * Chuẩn hóa mã hành động cho bảng entity_versions (trả về null với sự kiện AUTH/SYSTEM không thuộc vòng đời item).
 */
export function classifyEntityVersionActionType(
  action: string,
): EntityVersionActionCategory | null {
  const category = classifyAuditActionType(action);
  if (category === 'AUTH' || category === 'SYSTEM') {
    return null;
  }
  return category;
}

/**
 * Tính mã băm SHA-256 (64 ký tự hex) cho 1 phiên bản trong chuỗi toàn vẹn.
 */
export function computeVersionChecksum(input: VersionChecksumInput): string {
  const normalizedBefore = deepSanitizeObject(input.snapshotBefore);
  const normalizedAfter = deepSanitizeObject(input.snapshotAfter);
  const payload = [
    input.prevChecksum,
    input.entityType,
    input.entityId,
    String(input.versionNo),
    input.actionType,
    input.actionCode,
    input.actorId === null ? 'SYSTEM' : String(input.actorId),
    String(input.createdAtMs),
    canonicalStringify(normalizedBefore),
    canonicalStringify(normalizedAfter),
  ].join('|');

  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

/**
 * Xác thực toàn vẹn chuỗi phiên bản của 1 đối tượng (phát hiện VERSION_GAP, CHAIN_BROKEN, HASH_MISMATCH).
 */
export function verifyVersionHashChain(
  records: readonly VersionChainRecord[],
): VersionIntegrityReport {
  if (records.length === 0) {
    return {
      status: 'VERIFIED',
      checkedVersions: 0,
      validVersions: 0,
      compromisedVersions: 0,
      issues: [],
    };
  }

  const sorted = [...records].sort((a, b) => a.versionNo - b.versionNo);
  const issues: VersionIntegrityIssue[] = [];
  const compromisedVersionNos = new Set<number>();

  let expectedVersionNo = 1;
  let expectedPrevChecksum = GENESIS_CHECKSUM;

  for (const record of sorted) {
    if (record.versionNo !== expectedVersionNo) {
      issues.push({
        entityType: record.entityType,
        entityId: record.entityId,
        entityCode: record.entityCode ?? null,
        versionNo: record.versionNo,
        issueType: 'VERSION_GAP',
        expectedChecksum: `v${expectedVersionNo}`,
        actualChecksum: `v${record.versionNo}`,
      });
      compromisedVersionNos.add(record.versionNo);
    }

    if (record.prevChecksum !== expectedPrevChecksum) {
      issues.push({
        entityType: record.entityType,
        entityId: record.entityId,
        entityCode: record.entityCode ?? null,
        versionNo: record.versionNo,
        issueType: 'CHAIN_BROKEN',
        expectedChecksum: expectedPrevChecksum,
        actualChecksum: record.prevChecksum,
      });
      compromisedVersionNos.add(record.versionNo);
    }

    const recomputed = computeVersionChecksum(record);
    if (recomputed !== record.checksumSha256) {
      issues.push({
        entityType: record.entityType,
        entityId: record.entityId,
        entityCode: record.entityCode ?? null,
        versionNo: record.versionNo,
        issueType: 'HASH_MISMATCH',
        expectedChecksum: recomputed,
        actualChecksum: record.checksumSha256,
      });
      compromisedVersionNos.add(record.versionNo);
    }

    expectedVersionNo = record.versionNo + 1;
    expectedPrevChecksum = record.checksumSha256;
  }

  const compromisedCount = compromisedVersionNos.size;
  return {
    status: issues.length === 0 ? 'VERIFIED' : 'COMPROMISED',
    checkedVersions: sorted.length,
    validVersions: sorted.length - compromisedCount,
    compromisedVersions: compromisedCount,
    issues,
  };
}
