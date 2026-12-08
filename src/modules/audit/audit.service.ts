import { sql } from 'kysely';
import { getDb, type AuditLogActionType } from '@/config/database';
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
  classifyAuditActionType,
  classifyEntityVersionActionType,
  deepSanitizeObject,
} from '@/lib/portable/version-diff';
import {
  captureEntityVersion,
  type DbExecutor,
} from '@/modules/audit/entity-versions.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { getBranchScopeIds } from '@/modules/auth/branch-scope';

export interface RecordAuditLogInput {
  userId: number | null;
  moduleCode: string;
  action: string;
  actionType?: AuditLogActionType;
  entityType: string;
  entityId?: string | number | null;
  entityCode?: string | null;
  entityLabel?: string | null;
  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  changeReason?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  skipAutoVersion?: boolean;
  trx?: DbExecutor;
}

export interface AuditLogItem {
  id: number;
  userId: number | null;
  actorName: string | null;
  actorEmail: string | null;
  moduleCode: string;
  action: string;
  actionType: AuditLogActionType;
  entityType: string;
  entityId: string | null;
  entityCode: string | null;
  versionNo: number | null;
  totalEvents?: number;
  changeReason: string | null;
  oldValues: unknown;
  newValues: unknown;
  ipAddress: string | null;
  requestId: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface ListAuditLogsQuery {
  page?: string | null;
  limit?: string | null;
  moduleCode?: string | null;
  action?: string | null;
  actionType?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  entityCode?: string | null;
  entityRef?: string | null;
  latestOnly?: boolean | string | null;
  actorId?: string | null;
  search?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  year?: string | null;
}

const VALID_AUDIT_ACTION_TYPES = new Set<AuditLogActionType>([
  'CREATE',
  'UPDATE',
  'CANCEL',
  'DELETE',
  'STATUS_CHANGE',
  'AUTH',
  'SYSTEM',
]);

function parseJsonColumn(raw: unknown): unknown {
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

/**
 * Ghi nhật ký kiểm toán hệ thống.
 * Tự động kích hoạt Auto-Bridge sang `entity_versions` (kèm chuỗi băm SHA-256)
 * đối với mọi thao tác thay đổi dữ liệu có `entityId` (CREATE/UPDATE/CANCEL/DELETE/STATUS_CHANGE).
 */
export async function recordAuditLog(input: RecordAuditLogInput): Promise<void> {
  const safeOld =
    input.oldValues !== undefined && input.oldValues !== null
      ? (deepSanitizeObject(input.oldValues) as Record<string, unknown>)
      : null;
  const safeNew =
    input.newValues !== undefined && input.newValues !== null
      ? (deepSanitizeObject(input.newValues) as Record<string, unknown>)
      : null;

  const hasEntityId =
    input.entityId !== undefined && input.entityId !== null && String(input.entityId).trim() !== '';

  const resolvedVersionAction =
    input.actionType &&
    input.actionType !== 'AUTH' &&
    input.actionType !== 'SYSTEM'
      ? input.actionType
      : classifyEntityVersionActionType(input.action);

  // Tier 2 Auto-Bridge: Tự động ghi đồng bộ cả audit_logs + entity_versions nguyên tử
  if (!input.skipAutoVersion && hasEntityId && resolvedVersionAction !== null) {
    await captureEntityVersion(
      {
        userId: input.userId,
        moduleCode: input.moduleCode,
        actionCode: input.action,
        actionType: resolvedVersionAction,
        entityType: input.entityType,
        entityId: input.entityId as string | number,
        entityCode: input.entityCode,
        entityLabel: input.entityLabel,
        snapshotBefore: safeOld,
        snapshotAfter: safeNew,
        changeReason: input.changeReason,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        requestId: input.requestId,
        auditOldValues: safeOld,
        auditNewValues: safeNew,
      },
      input.trx,
    );
    return;
  }

  const executor = input.trx ?? getDb();
  const auditActionType = input.actionType ?? classifyAuditActionType(input.action);

  await executor
    .insertInto('audit_logs')
    .values({
      user_id: input.userId,
      module_code: input.moduleCode,
      action: input.action,
      action_type: auditActionType,
      entity_type: input.entityType,
      entity_id: hasEntityId ? String(input.entityId) : null,
      entity_code: input.entityCode?.trim() || null,
      version_no: null,
      old_values: safeOld ? JSON.stringify(safeOld) : null,
      new_values: safeNew ? JSON.stringify(safeNew) : null,
      change_reason: input.changeReason?.trim() ? input.changeReason.trim().slice(0, 500) : null,
      ip_address: input.ipAddress ?? null,
      request_id: input.requestId?.trim() ? input.requestId.trim().slice(0, 64) : null,
      user_agent: input.userAgent?.trim() ? input.userAgent.trim().slice(0, 255) : null,
    })
    .execute();
}

function parseBooleanFlag(raw: boolean | string | null | undefined): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const normalized = raw.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  }
  return false;
}

function normalizeEntityRef(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const stripped = raw.trim().replace(/^#+/, '').trim();
  return stripped.length > 0 ? stripped : null;
}

export async function listAuditLogs(
  query: ListAuditLogsQuery,
  auth?: Pick<AuthContext, 'userId' | 'hasAllBranches' | 'branchIds'>,
): Promise<{ items: AuditLogItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const branchScopeIds = auth ? getBranchScopeIds(auth) : null;
  const pagination = parsePaginationParams(
    { page: query.page, limit: query.limit },
    { defaultLimit: 20, maxLimit: 100 },
  );
  const isLatestOnly = parseBooleanFlag(query.latestOnly);
  const normalizedRef = normalizeEntityRef(query.entityRef);
  const trimmedModule = query.moduleCode?.trim() || null;
  const trimmedAction = query.action?.trim() || null;
  const normalizedActionType = query.actionType?.trim().toUpperCase() as
    | AuditLogActionType
    | undefined;
  const trimmedEntityType = query.entityType?.trim() || null;
  const trimmedEntityId = query.entityId?.trim() || null;
  const trimmedEntityCode = query.entityCode?.trim() || null;
  const parsedActor = query.actorId?.trim() ? Number(query.actorId.trim()) : NaN;
  const parsedYear = parseOptionalYearParam(query.year);
  const yearBounds = parsedYear !== null ? getCalendarYearBounds(parsedYear) : null;
  const fromDate = parseDateBoundary(query.dateFrom, false) ?? yearBounds?.startUtc ?? null;
  const toDate = parseDateBoundary(query.dateTo, true) ?? yearBounds?.endUtc ?? null;
  const searchKw = query.search?.trim() ? `%${query.search.trim()}%` : null;

  if (isLatestOnly) {
    let aggQuery = db
      .selectFrom('audit_logs as al_agg')
      .select((eb) => [
        eb.fn.max<number>('al_agg.id').as('latest_id'),
        eb.fn.count<number>('al_agg.id').as('total_events'),
      ]);

    if (trimmedModule) {
      aggQuery = aggQuery.where('al_agg.module_code', '=', trimmedModule);
    }
    if (trimmedEntityType) {
      aggQuery = aggQuery.where('al_agg.entity_type', '=', trimmedEntityType);
    }
    if (trimmedEntityId) {
      aggQuery = aggQuery.where('al_agg.entity_id', '=', trimmedEntityId);
    }
    if (trimmedEntityCode) {
      aggQuery = aggQuery.where('al_agg.entity_code', 'like', `%${trimmedEntityCode}%`);
    }
    if (normalizedRef) {
      const refLike = `%${normalizedRef}%`;
      aggQuery = aggQuery.where((eb) =>
        eb.or([
          eb('al_agg.entity_id', '=', normalizedRef),
          eb('al_agg.entity_code', 'like', refLike),
        ]),
      );
    }
    if (normalizedActionType && VALID_AUDIT_ACTION_TYPES.has(normalizedActionType)) {
      aggQuery = aggQuery.where('al_agg.action_type', '=', normalizedActionType);
    }
    if (fromDate) {
      aggQuery = aggQuery.where('al_agg.created_at', '>=', fromDate);
    }
    if (toDate) {
      aggQuery = aggQuery.where('al_agg.created_at', '<=', toDate);
    }
    if (auth && branchScopeIds !== null) {
      aggQuery = aggQuery.where((eb) =>
        eb.or([
          eb('al_agg.user_id', '=', auth.userId),
          eb.exists(
            eb
              .selectFrom('employees')
              .select('employees.id')
              .whereRef('employees.user_id', '=', 'al_agg.user_id')
              .where('employees.deleted_at', 'is', null)
              .where('employees.branch_id', 'in', branchScopeIds),
          ),
        ]),
      );
    }

    const latestAgg = aggQuery
      .groupBy([
        'al_agg.entity_type',
        sql`CASE WHEN al_agg.entity_id IS NOT NULL AND al_agg.entity_id <> '' THEN al_agg.entity_id ELSE CONCAT('__row_', al_agg.id) END`,
      ])
      .as('latest_audit_agg');

    let groupedQuery = db
      .selectFrom('audit_logs')
      .innerJoin(latestAgg, 'latest_audit_agg.latest_id', 'audit_logs.id')
      .leftJoin('users', 'users.id', 'audit_logs.user_id');

    if (trimmedModule) {
      groupedQuery = groupedQuery.where('audit_logs.module_code', '=', trimmedModule);
    }
    if (trimmedAction) {
      groupedQuery = groupedQuery.where('audit_logs.action', 'like', `%${trimmedAction}%`);
    }
    if (normalizedActionType && VALID_AUDIT_ACTION_TYPES.has(normalizedActionType)) {
      groupedQuery = groupedQuery.where('audit_logs.action_type', '=', normalizedActionType);
    }
    if (trimmedEntityType) {
      groupedQuery = groupedQuery.where('audit_logs.entity_type', '=', trimmedEntityType);
    }
    if (trimmedEntityId) {
      groupedQuery = groupedQuery.where('audit_logs.entity_id', '=', trimmedEntityId);
    }
    if (trimmedEntityCode) {
      groupedQuery = groupedQuery.where('audit_logs.entity_code', 'like', `%${trimmedEntityCode}%`);
    }
    if (normalizedRef) {
      const refLike = `%${normalizedRef}%`;
      groupedQuery = groupedQuery.where((eb) =>
        eb.or([
          eb('audit_logs.entity_id', '=', normalizedRef),
          eb('audit_logs.entity_code', 'like', refLike),
        ]),
      );
    }
    if (Number.isInteger(parsedActor) && parsedActor > 0) {
      groupedQuery = groupedQuery.where('audit_logs.user_id', '=', parsedActor);
    }
    if (fromDate) {
      groupedQuery = groupedQuery.where('audit_logs.created_at', '>=', fromDate);
    }
    if (toDate) {
      groupedQuery = groupedQuery.where('audit_logs.created_at', '<=', toDate);
    }
    if (auth && branchScopeIds !== null) {
      groupedQuery = groupedQuery.where((eb) =>
        eb.or([
          eb('audit_logs.user_id', '=', auth.userId),
          eb.exists(
            eb
              .selectFrom('employees')
              .select('employees.id')
              .whereRef('employees.user_id', '=', 'audit_logs.user_id')
              .where('employees.deleted_at', 'is', null)
              .where('employees.branch_id', 'in', branchScopeIds),
          ),
        ]),
      );
    }
    if (searchKw) {
      groupedQuery = groupedQuery.where((eb) =>
        eb.or([
          eb('audit_logs.action', 'like', searchKw),
          eb('audit_logs.entity_type', 'like', searchKw),
          eb('audit_logs.entity_id', 'like', searchKw),
          eb('audit_logs.entity_code', 'like', searchKw),
          eb('audit_logs.change_reason', 'like', searchKw),
          eb('users.full_name', 'like', searchKw),
          eb('users.email', 'like', searchKw),
        ]),
      );
    }

    const [countRow, rows] = await Promise.all([
      groupedQuery
        .select((eb) => eb.fn.count<number>('audit_logs.id').as('total'))
        .executeTakeFirst(),
      groupedQuery
        .select([
          'audit_logs.id',
          'audit_logs.user_id',
          'users.full_name as actor_name',
          'users.email as actor_email',
          'audit_logs.module_code',
          'audit_logs.action',
          'audit_logs.action_type',
          'audit_logs.entity_type',
          'audit_logs.entity_id',
          'audit_logs.entity_code',
          'audit_logs.version_no',
          'latest_audit_agg.total_events',
          'audit_logs.change_reason',
          'audit_logs.old_values',
          'audit_logs.new_values',
          'audit_logs.ip_address',
          'audit_logs.request_id',
          'audit_logs.user_agent',
          'audit_logs.created_at',
        ])
        .orderBy('audit_logs.created_at', 'desc')
        .orderBy('audit_logs.id', 'desc')
        .limit(pagination.limit)
        .offset(pagination.offset)
        .execute(),
    ]);
    const total = Number(countRow?.total ?? 0);

    const items: AuditLogItem[] = rows.map((row) => ({
      id: Number(row.id),
      userId: row.user_id !== null ? Number(row.user_id) : null,
      actorName: row.actor_name ?? null,
      actorEmail: row.actor_email ?? null,
      moduleCode: row.module_code,
      action: row.action,
      actionType: row.action_type ?? classifyAuditActionType(row.action),
      entityType: row.entity_type,
      entityId: row.entity_id,
      entityCode: row.entity_code ?? null,
      versionNo:
        row.version_no !== null && row.version_no !== undefined ? Number(row.version_no) : null,
      totalEvents: Number(row.total_events ?? 1),
      changeReason: row.change_reason ?? null,
      oldValues: parseJsonColumn(row.old_values),
      newValues: parseJsonColumn(row.new_values),
      ipAddress: row.ip_address,
      requestId: row.request_id ?? null,
      userAgent: row.user_agent ?? null,
      createdAt: new Date(row.created_at).toISOString(),
    }));

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  }

  let baseQuery = db
    .selectFrom('audit_logs')
    .leftJoin('users', 'users.id', 'audit_logs.user_id');

  if (trimmedModule) {
    baseQuery = baseQuery.where('audit_logs.module_code', '=', trimmedModule);
  }
  if (trimmedAction) {
    baseQuery = baseQuery.where('audit_logs.action', 'like', `%${trimmedAction}%`);
  }
  if (normalizedActionType && VALID_AUDIT_ACTION_TYPES.has(normalizedActionType)) {
    baseQuery = baseQuery.where('audit_logs.action_type', '=', normalizedActionType);
  }
  if (trimmedEntityType) {
    baseQuery = baseQuery.where('audit_logs.entity_type', '=', trimmedEntityType);
  }
  if (trimmedEntityId) {
    baseQuery = baseQuery.where('audit_logs.entity_id', '=', trimmedEntityId);
  }
  if (trimmedEntityCode) {
    baseQuery = baseQuery.where('audit_logs.entity_code', 'like', `%${trimmedEntityCode}%`);
  }
  if (normalizedRef) {
    const refLike = `%${normalizedRef}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('audit_logs.entity_id', '=', normalizedRef),
        eb('audit_logs.entity_code', 'like', refLike),
      ]),
    );
  }
  if (Number.isInteger(parsedActor) && parsedActor > 0) {
    baseQuery = baseQuery.where('audit_logs.user_id', '=', parsedActor);
  }
  if (fromDate) {
    baseQuery = baseQuery.where('audit_logs.created_at', '>=', fromDate);
  }
  if (toDate) {
    baseQuery = baseQuery.where('audit_logs.created_at', '<=', toDate);
  }
  if (auth && branchScopeIds !== null) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('audit_logs.user_id', '=', auth.userId),
        eb.exists(
          eb
            .selectFrom('employees')
            .select('employees.id')
            .whereRef('employees.user_id', '=', 'audit_logs.user_id')
            .where('employees.deleted_at', 'is', null)
            .where('employees.branch_id', 'in', branchScopeIds),
        ),
      ]),
    );
  }
  if (searchKw) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('audit_logs.action', 'like', searchKw),
        eb('audit_logs.entity_type', 'like', searchKw),
        eb('audit_logs.entity_id', 'like', searchKw),
        eb('audit_logs.entity_code', 'like', searchKw),
        eb('audit_logs.change_reason', 'like', searchKw),
        eb('users.full_name', 'like', searchKw),
        eb('users.email', 'like', searchKw),
      ]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery
      .select((eb) => eb.fn.count<number>('audit_logs.id').as('total'))
      .executeTakeFirst(),
    baseQuery
      .select([
        'audit_logs.id',
        'audit_logs.user_id',
        'users.full_name as actor_name',
        'users.email as actor_email',
        'audit_logs.module_code',
        'audit_logs.action',
        'audit_logs.action_type',
        'audit_logs.entity_type',
        'audit_logs.entity_id',
        'audit_logs.entity_code',
        'audit_logs.version_no',
        'audit_logs.change_reason',
        'audit_logs.old_values',
        'audit_logs.new_values',
        'audit_logs.ip_address',
        'audit_logs.request_id',
        'audit_logs.user_agent',
        'audit_logs.created_at',
      ])
      .orderBy('audit_logs.created_at', 'desc')
      .orderBy('audit_logs.id', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);
  const total = Number(countRow?.total ?? 0);

  const items: AuditLogItem[] = rows.map((row) => ({
    id: Number(row.id),
    userId: row.user_id !== null ? Number(row.user_id) : null,
    actorName: row.actor_name ?? null,
    actorEmail: row.actor_email ?? null,
    moduleCode: row.module_code,
    action: row.action,
    actionType: row.action_type ?? classifyAuditActionType(row.action),
    entityType: row.entity_type,
    entityId: row.entity_id,
    entityCode: row.entity_code ?? null,
    versionNo: row.version_no !== null && row.version_no !== undefined ? Number(row.version_no) : null,
    changeReason: row.change_reason ?? null,
    oldValues: parseJsonColumn(row.old_values),
    newValues: parseJsonColumn(row.new_values),
    ipAddress: row.ip_address,
    requestId: row.request_id ?? null,
    userAgent: row.user_agent ?? null,
    createdAt: new Date(row.created_at).toISOString(),
  }));

  return {
    items,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}
