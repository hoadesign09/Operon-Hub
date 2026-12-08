import { type Kysely, type Transaction } from 'kysely';
import {
  getDb,
  type AuditLogActionType,
  type DatabaseSchema,
  type EntityVersionActionType,
} from '@/config/database';
import {
  getCalendarYearBounds,
  parseOptionalYearParam,
} from '@/lib/portable/fiscal-year-utils';
import {
  buildPaginationMeta,
  parsePaginationParams,
  type PaginationMeta,
} from '@/lib/portable/pagination';
import {
  GENESIS_CHECKSUM,
  classifyAuditActionType,
  classifyEntityVersionActionType,
  computeObjectDiff,
  computeVersionChecksum,
  deepSanitizeObject,
  summarizeDiffFields,
  verifyVersionHashChain,
  type FieldDiffEntry,
  type VersionChainRecord,
  type VersionIntegrityIssue,
  type VersionIntegrityReport,
} from '@/lib/portable/version-diff';
import type { AuthContext } from '@/modules/auth/auth.service';
import { getBranchScopeIds } from '@/modules/auth/branch-scope';
import { AppError } from '@/shared/api-response';

export type DbExecutor = Kysely<DatabaseSchema> | Transaction<DatabaseSchema>;

export interface CaptureEntityVersionInput {
  userId: number | null;
  moduleCode: string;
  actionCode: string;
  actionType?: EntityVersionActionType;
  entityType: string;
  entityId: string | number;
  entityCode?: string | null;
  entityLabel?: string | null;
  snapshotBefore?: unknown;
  snapshotAfter?: unknown;
  changeReason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  auditOldValues?: Record<string, unknown> | null;
  auditNewValues?: Record<string, unknown> | null;
}

export interface CaptureEntityVersionResult {
  auditLogId: number;
  versionId: number;
  versionNo: number;
  checksumSha256: string;
  changedFieldsCount: number;
}

export interface EntityVersionListItem {
  id: number;
  auditLogId: number | null;
  moduleCode: string;
  entityType: string;
  entityId: string;
  entityCode: string | null;
  entityLabel: string | null;
  versionNo: number;
  totalVersions?: number;
  actionType: EntityVersionActionType;
  actionCode: string;
  actorId: number | null;
  actorName: string | null;
  actorEmail: string | null;
  changedFieldsCount: number;
  changeSummary: string | null;
  changeReason: string | null;
  checksumShort: string;
  checksumSha256: string;
  prevChecksum: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface EntityVersionDetailItem extends EntityVersionListItem {
  diffFields: FieldDiffEntry[];
  snapshotBefore: unknown;
  snapshotAfter: unknown;
  userAgent: string | null;
  requestId: string | null;
}

export interface EntityVersionListFilter {
  page?: string | null;
  limit?: string | null;
  moduleCode?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  entityCode?: string | null;
  /** Lọc nhanh theo ID (#9, 9) hoặc mã phiếu / request number (PAY-2026-001...) */
  entityRef?: string | null;
  /** Chỉ trả về 1 bản ghi phiên bản mới nhất cho mỗi đối tượng (entity_type, entity_id) */
  latestOnly?: boolean | string | null;
  actionType?: string | null;
  actorId?: string | null;
  search?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  year?: string | null;
}

export interface EntityHistoryResponse {
  entity: {
    entityType: string;
    entityId: string;
    entityCode: string | null;
    entityLabel: string | null;
    moduleCode: string | null;
    latestVersionNo: number;
    totalVersions: number;
  };
  integrity: VersionIntegrityReport;
  versions: EntityVersionDetailItem[];
  meta: PaginationMeta;
}

export interface EntityVersionCompareResponse {
  entityType: string;
  entityId: string;
  entityCode: string | null;
  entityLabel: string | null;
  fromVersion: {
    versionNo: number;
    actionType: EntityVersionActionType;
    actionCode: string;
    actorName: string | null;
    createdAt: string;
  };
  toVersion: {
    versionNo: number;
    actionType: EntityVersionActionType;
    actionCode: string;
    actorName: string | null;
    createdAt: string;
  };
  summary: {
    added: number;
    modified: number;
    removed: number;
    total: number;
  };
  diffFields: FieldDiffEntry[];
}

export interface BatchVerifyInput {
  moduleCode?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  maxEntities?: number;
}

export interface BatchVerifyResult {
  status: 'VERIFIED' | 'COMPROMISED';
  checkedEntities: number;
  checkedVersions: number;
  validVersions: number;
  compromisedVersions: number;
  issues: VersionIntegrityIssue[];
  verifiedAt: string;
}

const VALID_VERSION_ACTION_TYPES = new Set<EntityVersionActionType>([
  'CREATE',
  'UPDATE',
  'CANCEL',
  'DELETE',
  'STATUS_CHANGE',
]);

const MAX_ENTITY_LABEL_LEN = 255;
const MAX_ENTITY_CODE_LEN = 80;
const MAX_SUMMARY_LEN = 500;
const MAX_VERIFY_ENTITIES = 500;
const DEFAULT_VERIFY_ENTITIES = 200;

function truncateNullable(value: string | null | undefined, maxLen: number): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function parseJsonSafe(raw: unknown): unknown {
  if (raw === null || raw === undefined) {
    return null;
  }
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }
  return raw;
}

function parseDiffFields(raw: unknown): FieldDiffEntry[] {
  const parsed = parseJsonSafe(raw);
  return Array.isArray(parsed) ? (parsed as FieldDiffEntry[]) : [];
}

function extractCodeFromSnapshot(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return null;
  }
  const rec = snapshot as Record<string, unknown>;
  const candidates = [
    'code',
    'paymentCode',
    'payment_code',
    'proposalCode',
    'proposal_code',
    'budgetCode',
    'budget_code',
    'ticketCode',
    'ticket_code',
    'employeeCode',
    'employee_code',
    'contractCode',
    'contract_code',
    'contractNumber',
    'contract_number',
    'projectCode',
    'project_code',
    'taskKey',
    'task_key',
    'periodCode',
    'period_code',
    'assetCode',
    'asset_code',
  ];
  for (const key of candidates) {
    const val = rec[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return truncateNullable(val, MAX_ENTITY_CODE_LEN);
    }
  }
  return null;
}

function extractLabelFromSnapshot(snapshot: unknown): string | null {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    return null;
  }
  const rec = snapshot as Record<string, unknown>;
  const candidates = [
    'title',
    'name',
    'fullName',
    'full_name',
    'subject',
    'email',
    'periodName',
    'period_name',
  ];
  for (const key of candidates) {
    const val = rec[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return truncateNullable(val, MAX_ENTITY_LABEL_LEN);
    }
  }
  return null;
}

function resolveVersionActionType(
  explicit: EntityVersionActionType | undefined,
  actionCode: string,
): EntityVersionActionType {
  if (explicit && VALID_VERSION_ACTION_TYPES.has(explicit)) {
    return explicit;
  }
  return classifyEntityVersionActionType(actionCode) ?? 'UPDATE';
}

function parseDateBoundary(raw: string | null | undefined, endOfDay: boolean): Date | null {
  if (!raw || raw.trim().length === 0) {
    return null;
  }
  const trimmed = raw.trim();
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : trimmed;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function executeCaptureInTransaction(
  trx: Transaction<DatabaseSchema>,
  input: CaptureEntityVersionInput,
): Promise<CaptureEntityVersionResult> {
  const entityIdStr = String(input.entityId);
  const actionType = resolveVersionActionType(input.actionType, input.actionCode);
  const safeBefore =
    input.snapshotBefore === undefined ? null : deepSanitizeObject(input.snapshotBefore);
  const safeAfter =
    input.snapshotAfter === undefined ? null : deepSanitizeObject(input.snapshotAfter);

  const { diffFields, changedFieldsCount } = computeObjectDiff(safeBefore, safeAfter);
  const changeSummary = truncateNullable(summarizeDiffFields(diffFields), MAX_SUMMARY_LEN);

  const entityCode =
    truncateNullable(input.entityCode, MAX_ENTITY_CODE_LEN) ??
    extractCodeFromSnapshot(safeAfter) ??
    extractCodeFromSnapshot(safeBefore);
  const entityLabel =
    truncateNullable(input.entityLabel, MAX_ENTITY_LABEL_LEN) ??
    extractLabelFromSnapshot(safeAfter) ??
    extractLabelFromSnapshot(safeBefore);

  // Lock latest version row to prevent version_no race condition and preserve strict chain ordering
  const latest = await trx
    .selectFrom('entity_versions')
    .select(['version_no', 'checksum_sha256', 'entity_code', 'entity_label'])
    .where('entity_type', '=', input.entityType)
    .where('entity_id', '=', entityIdStr)
    .orderBy('version_no', 'desc')
    .limit(1)
    .forUpdate()
    .executeTakeFirst();

  const versionNo = latest ? Number(latest.version_no) + 1 : 1;
  const prevChecksum = latest ? latest.checksum_sha256 : GENESIS_CHECKSUM;
  const resolvedCode = entityCode ?? latest?.entity_code ?? null;
  const resolvedLabel = entityLabel ?? latest?.entity_label ?? null;
  const createdAtMs = Date.now();

  const checksumSha256 = computeVersionChecksum({
    prevChecksum,
    entityType: input.entityType,
    entityId: entityIdStr,
    versionNo,
    actionType,
    actionCode: input.actionCode,
    actorId: input.userId,
    createdAtMs,
    snapshotBefore: safeBefore,
    snapshotAfter: safeAfter,
  });

  const safeAuditOld =
    input.auditOldValues !== undefined
      ? deepSanitizeObject(input.auditOldValues)
      : safeBefore;
  const safeAuditNew =
    input.auditNewValues !== undefined
      ? deepSanitizeObject(input.auditNewValues)
      : safeAfter;

  const auditActionType: AuditLogActionType =
    actionType ?? classifyAuditActionType(input.actionCode);

  const auditInsert = await trx
    .insertInto('audit_logs')
    .values({
      user_id: input.userId,
      module_code: input.moduleCode,
      action: input.actionCode,
      action_type: auditActionType,
      entity_type: input.entityType,
      entity_id: entityIdStr,
      entity_code: resolvedCode,
      version_no: versionNo,
      old_values: safeAuditOld !== null ? JSON.stringify(safeAuditOld) : null,
      new_values: safeAuditNew !== null ? JSON.stringify(safeAuditNew) : null,
      change_reason: truncateNullable(input.changeReason, 500),
      ip_address: input.ipAddress ?? null,
      request_id: truncateNullable(input.requestId, 64),
      user_agent: truncateNullable(input.userAgent, 255),
    })
    .executeTakeFirst();

  const auditLogId = Number(auditInsert.insertId ?? 0);

  const versionInsert = await trx
    .insertInto('entity_versions')
    .values({
      audit_log_id: auditLogId > 0 ? auditLogId : null,
      module_code: input.moduleCode,
      entity_type: input.entityType,
      entity_id: entityIdStr,
      entity_code: resolvedCode,
      entity_label: resolvedLabel,
      version_no: versionNo,
      action_type: actionType,
      action_code: input.actionCode,
      actor_id: input.userId,
      snapshot_before: safeBefore !== null ? JSON.stringify(safeBefore) : null,
      snapshot_after: safeAfter !== null ? JSON.stringify(safeAfter) : null,
      diff_fields: JSON.stringify(diffFields),
      changed_fields_count: changedFieldsCount,
      change_summary: changeSummary,
      change_reason: input.changeReason?.trim() || null,
      ip_address: input.ipAddress ?? null,
      user_agent: truncateNullable(input.userAgent, 255),
      request_id: truncateNullable(input.requestId, 64),
      prev_checksum: prevChecksum,
      checksum_sha256: checksumSha256,
      created_at_ms: createdAtMs,
    })
    .executeTakeFirst();

  return {
    auditLogId,
    versionId: Number(versionInsert.insertId ?? 0),
    versionNo,
    checksumSha256,
    changedFieldsCount,
  };
}

/**
 * Ghi nhận đồng bộ 1 phiên bản bất biến (`entity_versions`) kèm nhật ký kiểm toán (`audit_logs`)
 * và chuỗi băm toàn vẹn SHA-256 trong cùng transaction.
 */
export async function captureEntityVersion(
  input: CaptureEntityVersionInput,
  executor?: DbExecutor,
): Promise<CaptureEntityVersionResult> {
  if (executor && executor.isTransaction) {
    return executeCaptureInTransaction(executor as Transaction<DatabaseSchema>, input);
  }
  const db = (executor as Kysely<DatabaseSchema> | undefined) ?? getDb();
  return db.transaction().execute((trx) => executeCaptureInTransaction(trx, input));
}

function parseBooleanFlag(raw: boolean | string | null | undefined): boolean {
  if (typeof raw === 'boolean') {
    return raw;
  }
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  }
  return false;
}

function normalizeEntityRef(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const stripped = raw.trim().replace(/^#+/, '').trim();
  return stripped.length > 0 ? stripped : null;
}

/**
 * Tra cứu danh sách lịch sử phiên bản toàn hệ thống có phân trang & bộ lọc đa chiều.
 * Hỗ trợ `latestOnly=true` để gom mỗi đối tượng (entity_type, entity_id) thành đúng 1 dòng phiên bản mới nhất.
 */
export async function listEntityVersions(
  filter: EntityVersionListFilter,
  auth?: Pick<AuthContext, 'userId' | 'hasAllBranches' | 'branchIds'>,
): Promise<{ items: EntityVersionListItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const branchScopeIds = auth ? getBranchScopeIds(auth) : null;
  const pagination = parsePaginationParams(
    { page: filter.page, limit: filter.limit },
    { defaultLimit: 20, maxLimit: 100 },
  );
  const isLatestOnly = parseBooleanFlag(filter.latestOnly);
  const normalizedRef = normalizeEntityRef(filter.entityRef);
  const trimmedModule = filter.moduleCode?.trim() || null;
  const trimmedEntityType = filter.entityType?.trim() || null;
  const trimmedEntityId = filter.entityId?.trim() || null;
  const trimmedEntityCode = filter.entityCode?.trim() || null;
  const normalizedAction = filter.actionType?.trim().toUpperCase() as EntityVersionActionType | undefined;
  const parsedActor = filter.actorId?.trim() ? Number(filter.actorId.trim()) : NaN;
  const parsedYear = parseOptionalYearParam(filter.year);
  const yearBounds = parsedYear !== null ? getCalendarYearBounds(parsedYear) : null;
  const fromDate = parseDateBoundary(filter.dateFrom, false) ?? yearBounds?.startUtc ?? null;
  const toDate = parseDateBoundary(filter.dateTo, true) ?? yearBounds?.endUtc ?? null;
  const searchKeyword = filter.search?.trim() ? `%${filter.search.trim()}%` : null;

  if (isLatestOnly) {
    let aggBuilder = db
      .selectFrom('entity_versions as ev_agg')
      .select((eb) => [
        'ev_agg.entity_type as agg_entity_type',
        'ev_agg.entity_id as agg_entity_id',
        eb.fn.max<number>('ev_agg.version_no').as('latest_version_no'),
        eb.fn.count<number>('ev_agg.id').as('total_versions'),
      ]);

    if (trimmedModule) {
      aggBuilder = aggBuilder.where('ev_agg.module_code', '=', trimmedModule);
    }
    if (trimmedEntityType) {
      aggBuilder = aggBuilder.where('ev_agg.entity_type', '=', trimmedEntityType);
    }
    if (trimmedEntityId) {
      aggBuilder = aggBuilder.where('ev_agg.entity_id', '=', trimmedEntityId);
    }
    if (trimmedEntityCode) {
      aggBuilder = aggBuilder.where('ev_agg.entity_code', 'like', `%${trimmedEntityCode}%`);
    }
    if (normalizedRef) {
      const refLike = `%${normalizedRef}%`;
      aggBuilder = aggBuilder.where((eb) =>
        eb.or([
          eb('ev_agg.entity_id', '=', normalizedRef),
          eb('ev_agg.entity_code', 'like', refLike),
        ]),
      );
    }
    if (fromDate) {
      aggBuilder = aggBuilder.where('ev_agg.created_at', '>=', fromDate);
    }
    if (toDate) {
      aggBuilder = aggBuilder.where('ev_agg.created_at', '<=', toDate);
    }
    if (auth && branchScopeIds !== null) {
      aggBuilder = aggBuilder.where((eb) =>
        eb.or([
          eb('ev_agg.actor_id', '=', auth.userId),
          eb.exists(
            eb
              .selectFrom('employees')
              .select('employees.id')
              .whereRef('employees.user_id', '=', 'ev_agg.actor_id')
              .where('employees.deleted_at', 'is', null)
              .where('employees.branch_id', 'in', branchScopeIds),
          ),
        ]),
      );
    }

    const latestAgg = aggBuilder
      .groupBy(['ev_agg.entity_type', 'ev_agg.entity_id'])
      .as('latest_agg');

    let groupedQuery = db
      .selectFrom('entity_versions')
      .innerJoin(latestAgg, (join) =>
        join
          .onRef('entity_versions.entity_type', '=', 'latest_agg.agg_entity_type')
          .onRef('entity_versions.entity_id', '=', 'latest_agg.agg_entity_id')
          .onRef('entity_versions.version_no', '=', 'latest_agg.latest_version_no'),
      )
      .leftJoin('users', 'users.id', 'entity_versions.actor_id');

    if (trimmedModule) {
      groupedQuery = groupedQuery.where('entity_versions.module_code', '=', trimmedModule);
    }
    if (trimmedEntityType) {
      groupedQuery = groupedQuery.where('entity_versions.entity_type', '=', trimmedEntityType);
    }
    if (trimmedEntityId) {
      groupedQuery = groupedQuery.where('entity_versions.entity_id', '=', trimmedEntityId);
    }
    if (trimmedEntityCode) {
      groupedQuery = groupedQuery.where('entity_versions.entity_code', 'like', `%${trimmedEntityCode}%`);
    }
    if (normalizedRef) {
      const refLike = `%${normalizedRef}%`;
      groupedQuery = groupedQuery.where((eb) =>
        eb.or([
          eb('entity_versions.entity_id', '=', normalizedRef),
          eb('entity_versions.entity_code', 'like', refLike),
        ]),
      );
    }
    if (normalizedAction && VALID_VERSION_ACTION_TYPES.has(normalizedAction)) {
      groupedQuery = groupedQuery.where('entity_versions.action_type', '=', normalizedAction);
    }
    if (Number.isInteger(parsedActor) && parsedActor > 0) {
      groupedQuery = groupedQuery.where('entity_versions.actor_id', '=', parsedActor);
    }
    if (fromDate) {
      groupedQuery = groupedQuery.where('entity_versions.created_at', '>=', fromDate);
    }
    if (toDate) {
      groupedQuery = groupedQuery.where('entity_versions.created_at', '<=', toDate);
    }
    if (auth && branchScopeIds !== null) {
      groupedQuery = groupedQuery.where((eb) =>
        eb.or([
          eb('entity_versions.actor_id', '=', auth.userId),
          eb.exists(
            eb
              .selectFrom('employees')
              .select('employees.id')
              .whereRef('employees.user_id', '=', 'entity_versions.actor_id')
              .where('employees.deleted_at', 'is', null)
              .where('employees.branch_id', 'in', branchScopeIds),
          ),
        ]),
      );
    }
    if (searchKeyword) {
      groupedQuery = groupedQuery.where((eb) =>
        eb.or([
          eb('entity_versions.entity_code', 'like', searchKeyword),
          eb('entity_versions.entity_label', 'like', searchKeyword),
          eb('entity_versions.entity_type', 'like', searchKeyword),
          eb('entity_versions.entity_id', 'like', searchKeyword),
          eb('entity_versions.action_code', 'like', searchKeyword),
          eb('entity_versions.change_summary', 'like', searchKeyword),
          eb('entity_versions.change_reason', 'like', searchKeyword),
          eb('users.full_name', 'like', searchKeyword),
          eb('users.email', 'like', searchKeyword),
        ]),
      );
    }

    const [countRow, rows] = await Promise.all([
      groupedQuery
        .select((eb) => eb.fn.count<number>('entity_versions.id').as('total'))
        .executeTakeFirst(),
      groupedQuery
        .select([
          'entity_versions.id',
          'entity_versions.audit_log_id',
          'entity_versions.module_code',
          'entity_versions.entity_type',
          'entity_versions.entity_id',
          'entity_versions.entity_code',
          'entity_versions.entity_label',
          'entity_versions.version_no',
          'latest_agg.total_versions',
          'entity_versions.action_type',
          'entity_versions.action_code',
          'entity_versions.actor_id',
          'users.full_name as actor_name',
          'users.email as actor_email',
          'entity_versions.changed_fields_count',
          'entity_versions.change_summary',
          'entity_versions.change_reason',
          'entity_versions.prev_checksum',
          'entity_versions.checksum_sha256',
          'entity_versions.ip_address',
          'entity_versions.created_at',
        ])
        .orderBy('entity_versions.created_at', 'desc')
        .orderBy('entity_versions.id', 'desc')
        .limit(pagination.limit)
        .offset(pagination.offset)
        .execute(),
    ]);
    const total = Number(countRow?.total ?? 0);

    const items: EntityVersionListItem[] = rows.map((row) => ({
      id: Number(row.id),
      auditLogId: row.audit_log_id !== null ? Number(row.audit_log_id) : null,
      moduleCode: row.module_code,
      entityType: row.entity_type,
      entityId: row.entity_id,
      entityCode: row.entity_code ?? null,
      entityLabel: row.entity_label ?? null,
      versionNo: Number(row.version_no),
      totalVersions: Number(row.total_versions ?? row.version_no),
      actionType: row.action_type,
      actionCode: row.action_code,
      actorId: row.actor_id !== null ? Number(row.actor_id) : null,
      actorName: row.actor_name ?? null,
      actorEmail: row.actor_email ?? null,
      changedFieldsCount: Number(row.changed_fields_count ?? 0),
      changeSummary: row.change_summary ?? null,
      changeReason: row.change_reason ?? null,
      checksumShort: row.checksum_sha256.slice(0, 12),
      checksumSha256: row.checksum_sha256,
      prevChecksum: row.prev_checksum,
      ipAddress: row.ip_address ?? null,
      createdAt: new Date(row.created_at).toISOString(),
    }));

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  }

  let baseQuery = db
    .selectFrom('entity_versions')
    .leftJoin('users', 'users.id', 'entity_versions.actor_id');

  if (trimmedModule) {
    baseQuery = baseQuery.where('entity_versions.module_code', '=', trimmedModule);
  }
  if (trimmedEntityType) {
    baseQuery = baseQuery.where('entity_versions.entity_type', '=', trimmedEntityType);
  }
  if (trimmedEntityId) {
    baseQuery = baseQuery.where('entity_versions.entity_id', '=', trimmedEntityId);
  }
  if (trimmedEntityCode) {
    baseQuery = baseQuery.where('entity_versions.entity_code', 'like', `%${trimmedEntityCode}%`);
  }
  if (normalizedRef) {
    const refLike = `%${normalizedRef}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('entity_versions.entity_id', '=', normalizedRef),
        eb('entity_versions.entity_code', 'like', refLike),
      ]),
    );
  }
  if (normalizedAction && VALID_VERSION_ACTION_TYPES.has(normalizedAction)) {
    baseQuery = baseQuery.where('entity_versions.action_type', '=', normalizedAction);
  }
  if (Number.isInteger(parsedActor) && parsedActor > 0) {
    baseQuery = baseQuery.where('entity_versions.actor_id', '=', parsedActor);
  }
  if (fromDate) {
    baseQuery = baseQuery.where('entity_versions.created_at', '>=', fromDate);
  }
  if (toDate) {
    baseQuery = baseQuery.where('entity_versions.created_at', '<=', toDate);
  }
  if (auth && branchScopeIds !== null) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('entity_versions.actor_id', '=', auth.userId),
        eb.exists(
          eb
            .selectFrom('employees')
            .select('employees.id')
            .whereRef('employees.user_id', '=', 'entity_versions.actor_id')
            .where('employees.deleted_at', 'is', null)
            .where('employees.branch_id', 'in', branchScopeIds),
        ),
      ]),
    );
  }
  if (searchKeyword) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('entity_versions.entity_code', 'like', searchKeyword),
        eb('entity_versions.entity_label', 'like', searchKeyword),
        eb('entity_versions.entity_type', 'like', searchKeyword),
        eb('entity_versions.entity_id', 'like', searchKeyword),
        eb('entity_versions.action_code', 'like', searchKeyword),
        eb('entity_versions.change_summary', 'like', searchKeyword),
        eb('entity_versions.change_reason', 'like', searchKeyword),
        eb('users.full_name', 'like', searchKeyword),
        eb('users.email', 'like', searchKeyword),
      ]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery
      .select((eb) => eb.fn.count<number>('entity_versions.id').as('total'))
      .executeTakeFirst(),
    baseQuery
      .select([
        'entity_versions.id',
        'entity_versions.audit_log_id',
        'entity_versions.module_code',
        'entity_versions.entity_type',
        'entity_versions.entity_id',
        'entity_versions.entity_code',
        'entity_versions.entity_label',
        'entity_versions.version_no',
        'entity_versions.action_type',
        'entity_versions.action_code',
        'entity_versions.actor_id',
        'users.full_name as actor_name',
        'users.email as actor_email',
        'entity_versions.changed_fields_count',
        'entity_versions.change_summary',
        'entity_versions.change_reason',
        'entity_versions.prev_checksum',
        'entity_versions.checksum_sha256',
        'entity_versions.ip_address',
        'entity_versions.created_at',
      ])
      .orderBy('entity_versions.created_at', 'desc')
      .orderBy('entity_versions.id', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);
  const total = Number(countRow?.total ?? 0);

  const items: EntityVersionListItem[] = rows.map((row) => ({
    id: Number(row.id),
    auditLogId: row.audit_log_id !== null ? Number(row.audit_log_id) : null,
    moduleCode: row.module_code,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityCode: row.entity_code ?? null,
    entityLabel: row.entity_label ?? null,
    versionNo: Number(row.version_no),
    actionType: row.action_type,
    actionCode: row.action_code,
    actorId: row.actor_id !== null ? Number(row.actor_id) : null,
    actorName: row.actor_name ?? null,
    actorEmail: row.actor_email ?? null,
    changedFieldsCount: Number(row.changed_fields_count ?? 0),
    changeSummary: row.change_summary ?? null,
    changeReason: row.change_reason ?? null,
    checksumShort: row.checksum_sha256.slice(0, 12),
    checksumSha256: row.checksum_sha256,
    prevChecksum: row.prev_checksum,
    ipAddress: row.ip_address ?? null,
    createdAt: new Date(row.created_at).toISOString(),
  }));

  return {
    items,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

/**
 * Đọc toàn bộ chuỗi phiên bản của 1 đối tượng cụ thể kèm trạng thái xác thực chuỗi băm SHA-256.
 */
export async function getEntityVersionHistory(
  entityType: string,
  entityId: string,
  options: {
    page?: string | null;
    limit?: string | null;
    includeSnapshots?: boolean;
  } = {},
): Promise<EntityHistoryResponse> {
  const db = getDb();
  const pagination = parsePaginationParams(
    { page: options.page, limit: options.limit },
    { defaultLimit: 50, maxLimit: 100 },
  );
  const includeSnapshots = options.includeSnapshots !== false;

  const allChainRows = await db
    .selectFrom('entity_versions')
    .leftJoin('users', 'users.id', 'entity_versions.actor_id')
    .select([
      'entity_versions.id',
      'entity_versions.audit_log_id',
      'entity_versions.module_code',
      'entity_versions.entity_type',
      'entity_versions.entity_id',
      'entity_versions.entity_code',
      'entity_versions.entity_label',
      'entity_versions.version_no',
      'entity_versions.action_type',
      'entity_versions.action_code',
      'entity_versions.actor_id',
      'users.full_name as actor_name',
      'users.email as actor_email',
      'entity_versions.snapshot_before',
      'entity_versions.snapshot_after',
      'entity_versions.diff_fields',
      'entity_versions.changed_fields_count',
      'entity_versions.change_summary',
      'entity_versions.change_reason',
      'entity_versions.ip_address',
      'entity_versions.user_agent',
      'entity_versions.request_id',
      'entity_versions.prev_checksum',
      'entity_versions.checksum_sha256',
      'entity_versions.created_at_ms',
      'entity_versions.created_at',
    ])
    .where('entity_versions.entity_type', '=', entityType)
    .where('entity_versions.entity_id', '=', entityId)
    .orderBy('entity_versions.version_no', 'asc')
    .execute();

  const chainRecords: VersionChainRecord[] = allChainRows.map((row) => ({
    prevChecksum: row.prev_checksum,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityCode: row.entity_code ?? null,
    versionNo: Number(row.version_no),
    actionType: row.action_type,
    actionCode: row.action_code,
    actorId: row.actor_id !== null ? Number(row.actor_id) : null,
    createdAtMs: Number(row.created_at_ms),
    snapshotBefore: parseJsonSafe(row.snapshot_before),
    snapshotAfter: parseJsonSafe(row.snapshot_after),
    checksumSha256: row.checksum_sha256,
  }));

  const integrity = verifyVersionHashChain(chainRecords);
  const total = allChainRows.length;
  const latestRow = total > 0 ? allChainRows[total - 1] : null;

  // Return newest first for timeline UI
  const descRows = [...allChainRows].reverse();
  const pagedRows = descRows.slice(pagination.offset, pagination.offset + pagination.limit);

  const versions: EntityVersionDetailItem[] = pagedRows.map((row) => ({
    id: Number(row.id),
    auditLogId: row.audit_log_id !== null ? Number(row.audit_log_id) : null,
    moduleCode: row.module_code,
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityCode: row.entity_code ?? null,
    entityLabel: row.entity_label ?? null,
    versionNo: Number(row.version_no),
    actionType: row.action_type,
    actionCode: row.action_code,
    actorId: row.actor_id !== null ? Number(row.actor_id) : null,
    actorName: row.actor_name ?? null,
    actorEmail: row.actor_email ?? null,
    changedFieldsCount: Number(row.changed_fields_count ?? 0),
    changeSummary: row.change_summary ?? null,
    changeReason: row.change_reason ?? null,
    checksumShort: row.checksum_sha256.slice(0, 12),
    checksumSha256: row.checksum_sha256,
    prevChecksum: row.prev_checksum,
    ipAddress: row.ip_address ?? null,
    userAgent: row.user_agent ?? null,
    requestId: row.request_id ?? null,
    diffFields: parseDiffFields(row.diff_fields),
    snapshotBefore: includeSnapshots ? parseJsonSafe(row.snapshot_before) : null,
    snapshotAfter: includeSnapshots ? parseJsonSafe(row.snapshot_after) : null,
    createdAt: new Date(row.created_at).toISOString(),
  }));

  return {
    entity: {
      entityType,
      entityId,
      entityCode: latestRow?.entity_code ?? null,
      entityLabel: latestRow?.entity_label ?? null,
      moduleCode: latestRow?.module_code ?? null,
      latestVersionNo: latestRow ? Number(latestRow.version_no) : 0,
      totalVersions: total,
    },
    integrity,
    versions,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

/**
 * So sánh chéo 2 phiên bản bất kỳ của cùng 1 đối tượng.
 */
export async function compareEntityVersions(
  entityType: string,
  entityId: string,
  fromVersionNo: number,
  toVersionNo: number,
): Promise<EntityVersionCompareResponse> {
  if (
    !Number.isInteger(fromVersionNo) ||
    fromVersionNo < 1 ||
    !Number.isInteger(toVersionNo) ||
    toVersionNo < 1
  ) {
    throw new AppError('INVALID_VERSION_RANGE', 'Số phiên bản so sánh không hợp lệ.', 400);
  }
  if (fromVersionNo === toVersionNo) {
    throw new AppError(
      'IDENTICAL_VERSIONS',
      'Vui lòng chọn 2 phiên bản khác nhau để so sánh.',
      400,
    );
  }

  const db = getDb();
  const rows = await db
    .selectFrom('entity_versions')
    .leftJoin('users', 'users.id', 'entity_versions.actor_id')
    .select([
      'entity_versions.version_no',
      'entity_versions.entity_code',
      'entity_versions.entity_label',
      'entity_versions.action_type',
      'entity_versions.action_code',
      'users.full_name as actor_name',
      'entity_versions.snapshot_before',
      'entity_versions.snapshot_after',
      'entity_versions.created_at',
    ])
    .where('entity_versions.entity_type', '=', entityType)
    .where('entity_versions.entity_id', '=', entityId)
    .where('entity_versions.version_no', 'in', [fromVersionNo, toVersionNo])
    .execute();

  const fromRow = rows.find((r) => Number(r.version_no) === fromVersionNo);
  const toRow = rows.find((r) => Number(r.version_no) === toVersionNo);

  if (!fromRow || !toRow) {
    throw new AppError('VERSION_NOT_FOUND', 'Không tìm thấy phiên bản cần so sánh.', 404);
  }

  const fromSnapshot =
    parseJsonSafe(fromRow.snapshot_after) ?? parseJsonSafe(fromRow.snapshot_before);
  const toSnapshot = parseJsonSafe(toRow.snapshot_after) ?? parseJsonSafe(toRow.snapshot_before);
  const { diffFields } = computeObjectDiff(fromSnapshot, toSnapshot);

  let added = 0;
  let modified = 0;
  let removed = 0;
  for (const entry of diffFields) {
    if (entry.kind === 'ADDED') added += 1;
    else if (entry.kind === 'MODIFIED') modified += 1;
    else if (entry.kind === 'REMOVED') removed += 1;
  }

  return {
    entityType,
    entityId,
    entityCode: toRow.entity_code ?? fromRow.entity_code ?? null,
    entityLabel: toRow.entity_label ?? fromRow.entity_label ?? null,
    fromVersion: {
      versionNo: Number(fromRow.version_no),
      actionType: fromRow.action_type,
      actionCode: fromRow.action_code,
      actorName: fromRow.actor_name ?? null,
      createdAt: new Date(fromRow.created_at).toISOString(),
    },
    toVersion: {
      versionNo: Number(toRow.version_no),
      actionType: toRow.action_type,
      actionCode: toRow.action_code,
      actorName: toRow.actor_name ?? null,
      createdAt: new Date(toRow.created_at).toISOString(),
    },
    summary: {
      added,
      modified,
      removed,
      total: diffFields.length,
    },
    diffFields,
  };
}

/**
 * Quét kiểm tra tính toàn vẹn chuỗi băm SHA-256 trên 1 đối tượng hoặc hàng loạt đối tượng.
 */
export async function verifyEntityVersionsIntegrity(
  input: BatchVerifyInput = {},
): Promise<BatchVerifyResult> {
  const db = getDb();
  const maxEntities = Math.min(
    MAX_VERIFY_ENTITIES,
    Math.max(1, Math.trunc(input.maxEntities ?? DEFAULT_VERIFY_ENTITIES)),
  );

  let entityQuery = db
    .selectFrom('entity_versions')
    .select(['entity_type', 'entity_id'])
    .distinct();

  if (input.moduleCode?.trim()) {
    entityQuery = entityQuery.where('module_code', '=', input.moduleCode.trim());
  }
  if (input.entityType?.trim()) {
    entityQuery = entityQuery.where('entity_type', '=', input.entityType.trim());
  }
  if (input.entityId?.trim()) {
    entityQuery = entityQuery.where('entity_id', '=', input.entityId.trim());
  }
  const fromDate = parseDateBoundary(input.dateFrom, false);
  if (fromDate) {
    entityQuery = entityQuery.where('created_at', '>=', fromDate);
  }
  const toDate = parseDateBoundary(input.dateTo, true);
  if (toDate) {
    entityQuery = entityQuery.where('created_at', '<=', toDate);
  }

  const targetEntities = await entityQuery.limit(maxEntities).execute();

  const VERIFY_BATCH_CHUNK_SIZE = 50;

  let checkedVersions = 0;
  let validVersions = 0;
  let compromisedVersions = 0;
  const allIssues: VersionIntegrityIssue[] = [];

  for (let offset = 0; offset < targetEntities.length; offset += VERIFY_BATCH_CHUNK_SIZE) {
    const chunk = targetEntities.slice(offset, offset + VERIFY_BATCH_CHUNK_SIZE);
    const chunkRows = await db
      .selectFrom('entity_versions')
      .select([
        'entity_type',
        'entity_id',
        'entity_code',
        'version_no',
        'action_type',
        'action_code',
        'actor_id',
        'snapshot_before',
        'snapshot_after',
        'prev_checksum',
        'checksum_sha256',
        'created_at_ms',
      ])
      .where((eb) =>
        eb.or(
          chunk.map((target) =>
            eb.and([
              eb('entity_type', '=', target.entity_type),
              eb('entity_id', '=', target.entity_id),
            ]),
          ),
        ),
      )
      .orderBy('entity_type', 'asc')
      .orderBy('entity_id', 'asc')
      .orderBy('version_no', 'asc')
      .execute();

    const rowsByTarget = new Map<string, typeof chunkRows>();
    for (const row of chunkRows) {
      const key = `${row.entity_type}\0${row.entity_id}`;
      const list = rowsByTarget.get(key);
      if (list) {
        list.push(row);
      } else {
        rowsByTarget.set(key, [row]);
      }
    }

    for (const target of chunk) {
      const rows = rowsByTarget.get(`${target.entity_type}\0${target.entity_id}`) ?? [];
      const chainRecords: VersionChainRecord[] = rows.map((row) => ({
        prevChecksum: row.prev_checksum,
        entityType: row.entity_type,
        entityId: row.entity_id,
        entityCode: row.entity_code ?? null,
        versionNo: Number(row.version_no),
        actionType: row.action_type,
        actionCode: row.action_code,
        actorId: row.actor_id !== null ? Number(row.actor_id) : null,
        createdAtMs: Number(row.created_at_ms),
        snapshotBefore: parseJsonSafe(row.snapshot_before),
        snapshotAfter: parseJsonSafe(row.snapshot_after),
        checksumSha256: row.checksum_sha256,
      }));

      const report = verifyVersionHashChain(chainRecords);
      checkedVersions += report.checkedVersions;
      validVersions += report.validVersions;
      compromisedVersions += report.compromisedVersions;
      if (report.issues.length > 0) {
        allIssues.push(...report.issues);
      }
    }
  }

  return {
    status: allIssues.length === 0 ? 'VERIFIED' : 'COMPROMISED',
    checkedEntities: targetEntities.length,
    checkedVersions,
    validVersions,
    compromisedVersions,
    issues: allIssues,
    verifiedAt: new Date().toISOString(),
  };
}
