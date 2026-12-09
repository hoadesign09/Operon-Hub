import { sql } from 'kysely';
import { getDb, type CrmDealStatus, type CrmSegment } from '@/config/database';
import {
  computeWeightedDealValue,
  evaluateDealRotting,
  formatCrmCode,
  sanitizeSpreadsheetCell,
} from '@/lib/portable/crm-calculator';
import { buildExcelBuffer } from '@/lib/portable/excel-exporter';
import { getCalendarYearBounds, parseOptionalYearParam } from '@/lib/portable/fiscal-year-utils';
import { rankAfter, rankBetween } from '@/lib/portable/fractional-rank';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/portable/pagination';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { captureEntityVersion } from '@/modules/audit/entity-versions.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import {
  assertCrmRecordReadable,
  resolveCrmScope,
  resolveTargetCrmBranchId,
} from '@/modules/crm/crm-access';
import { CRM_MODULE_CODE } from '@/modules/crm/crm.constants';
import type {
  CreateDealInput,
  CreatePipelineInput,
  DealMemberInput,
  MoveDealStageInput,
  UpdateDealInput,
} from '@/modules/crm/deals/deals.schema';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import { AppError } from '@/shared/api-response';

export interface PipelineWithStages {
  id: number;
  code: string;
  customerSegment: CrmSegment;
  name: string;
  nameEn: string | null;
  description: string | null;
  isDefault: boolean;
  isActive: boolean;
  stages: {
    id: number;
    code: string;
    name: string;
    nameEn: string | null;
    stageType: 'OPEN' | 'WON' | 'LOST';
    winProbability: number;
    rottingDays: number | null;
    colorHex: string;
    sortOrder: number;
  }[];
}

export interface DealCardItem {
  id: number;
  dealCode: string;
  branchId: number;
  customerSegment: CrmSegment;
  pipelineId: number;
  stageId: number;
  stageName: string;
  stageType: 'OPEN' | 'WON' | 'LOST';
  accountId: number;
  accountName: string;
  primaryContactId: number | null;
  ownerUserId: number;
  ownerName: string | null;
  title: string;
  amount: number;
  weightedAmount: number;
  winProbability: number;
  expectedCloseDate: string | null;
  actualCloseDate: string | null;
  status: CrmDealStatus;
  lostReasonCode: string | null;
  sortRank: string;
  isRotting: boolean;
  daysSinceActivity: number;
  linkedProjectId: number | null;
  version: number;
  createdAt: string;
}

export interface DealListFilter {
  segment?: string | null;
  pipelineId?: string | null;
  status?: string | null;
  ownerUserId?: string | null;
  branchId?: string | null;
  accountId?: string | null;
  year?: string | null;
  search?: string | null;
  page?: string | null;
  limit?: string | null;
}

function toDateStr(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

export async function listPipelines(segment?: string | null): Promise<PipelineWithStages[]> {
  const db = getDb();
  let plQuery = db
    .selectFrom('crm_pipelines')
    .select(['id', 'code', 'customer_segment', 'name', 'name_en', 'description', 'is_default', 'is_active'])
    .where('deleted_at', 'is', null)
    .where('is_active', '=', 1);

  if (segment === 'B2B' || segment === 'B2C') {
    plQuery = plQuery.where('customer_segment', '=', segment);
  }

  const pipelines = await plQuery.orderBy('sort_order', 'asc').execute();
  if (pipelines.length === 0) return [];

  const stages = await db
    .selectFrom('crm_pipeline_stages')
    .select([
      'id',
      'pipeline_id',
      'code',
      'name',
      'name_en',
      'stage_type',
      'win_probability',
      'rotting_days',
      'color_hex',
      'sort_order',
    ])
    .where(
      'pipeline_id',
      'in',
      pipelines.map((p) => Number(p.id)),
    )
    .where('deleted_at', 'is', null)
    .where('is_active', '=', 1)
    .orderBy('sort_order', 'asc')
    .execute();

  const stageMap = new Map<number, PipelineWithStages['stages']>();
  for (const s of stages) {
    const pid = Number(s.pipeline_id);
    const list = stageMap.get(pid) ?? [];
    list.push({
      id: Number(s.id),
      code: s.code,
      name: s.name,
      nameEn: s.name_en ?? null,
      stageType: s.stage_type,
      winProbability: Number(s.win_probability ?? 0),
      rottingDays: s.rotting_days !== null ? Number(s.rotting_days) : null,
      colorHex: s.color_hex,
      sortOrder: Number(s.sort_order),
    });
    stageMap.set(pid, list);
  }

  return pipelines.map((p) => ({
    id: Number(p.id),
    code: p.code,
    customerSegment: p.customer_segment,
    name: p.name,
    nameEn: p.name_en ?? null,
    description: p.description ?? null,
    isDefault: Number(p.is_default) === 1,
    isActive: Number(p.is_active) === 1,
    stages: stageMap.get(Number(p.id)) ?? [],
  }));
}

export async function createPipeline(
  input: CreatePipelineInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<PipelineWithStages> {
  const db = getDb();
  const id = await db.transaction().execute(async (trx) => {
    if (input.isDefault) {
      await trx
        .updateTable('crm_pipelines')
        .set({ is_default: 0, updated_by: auth.userId })
        .where('customer_segment', '=', input.customerSegment)
        .where('deleted_at', 'is', null)
        .execute();
    }

    const res = await trx
      .insertInto('crm_pipelines')
      .values({
        code: input.code,
        customer_segment: input.customerSegment,
        name: input.name,
        name_en: input.nameEn ?? null,
        description: input.description ?? null,
        is_default: input.isDefault ? 1 : 0,
        is_active: 1,
        sort_order: 10,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const pid = Number(res.insertId);
    for (let i = 0; i < input.stages.length; i++) {
      const st = input.stages[i]!;
      await trx
        .insertInto('crm_pipeline_stages')
        .values({
          pipeline_id: pid,
          code: st.code,
          name: st.name,
          name_en: st.nameEn ?? null,
          stage_type: st.stageType,
          win_probability: st.winProbability,
          rotting_days: st.rottingDays ?? null,
          color_hex: st.colorHex,
          sort_order: st.sortOrder || i + 1,
          is_active: 1,
          created_by: auth.userId,
          updated_by: auth.userId,
          deleted_at: null,
        })
        .execute();
    }

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_PIPELINE_CREATED',
      entityType: 'crm_pipelines',
      entityId: String(pid),
      newValues: { code: input.code, customerSegment: input.customerSegment, name: input.name },
      ipAddress,
      trx,
    });

    return pid;
  });

  const all = await listPipelines(input.customerSegment);
  const found = all.find((p) => p.id === id);
  if (!found) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Pipeline vừa tạo.', 404);
  }
  return found;
}

export async function listDeals(
  auth: AuthContext,
  filter: DealListFilter,
): Promise<{ items: DealCardItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const pagination = parsePaginationParams(
    { page: filter.page ?? undefined, limit: filter.limit ?? undefined },
    { maxLimit: 100, defaultLimit: 50 },
  );

  const year = parseOptionalYearParam(filter.year);
  const yearBounds = year ? getCalendarYearBounds(year) : null;

  let memberDealIds: number[] = [];
  if (scope.ownOnly || scope.departmentIds !== null) {
    const memberRows = await db
      .selectFrom('crm_deal_members')
      .select(['deal_id'])
      .where('user_id', '=', scope.userId)
      .execute();
    memberDealIds = memberRows.map((m) => Number(m.deal_id));
  }

  let baseQuery = db
    .selectFrom('crm_deals as d')
    .innerJoin('crm_accounts as a', 'a.id', 'd.account_id')
    .innerJoin('crm_pipeline_stages as s', 's.id', 'd.stage_id')
    .leftJoin('users as u', 'u.id', 'd.owner_user_id')
    .where('d.deleted_at', 'is', null);

  if (scope.branchIds !== null) {
    baseQuery = baseQuery.where('d.branch_id', 'in', scope.branchIds);
  }
  if (filter.branchId) {
    const reqBranch = Number(filter.branchId);
    if (Number.isInteger(reqBranch) && reqBranch > 0) {
      assertBranchAccess(auth, reqBranch);
      baseQuery = baseQuery.where('d.branch_id', '=', reqBranch);
    }
  }
  if (scope.ownOnly) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('d.owner_user_id', '=', scope.userId),
        eb('d.created_by', '=', scope.userId),
        ...(memberDealIds.length > 0 ? [eb('d.id', 'in', memberDealIds)] : []),
      ]),
    );
  } else if (scope.departmentIds !== null) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        ...(scope.departmentIds!.length > 0
          ? [eb('d.department_id', 'in', scope.departmentIds!)]
          : []),
        eb('d.owner_user_id', '=', scope.userId),
        eb('d.created_by', '=', scope.userId),
        ...(memberDealIds.length > 0 ? [eb('d.id', 'in', memberDealIds)] : []),
      ]),
    );
  }

  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    baseQuery = baseQuery.where('d.customer_segment', '=', filter.segment);
  }
  if (filter.pipelineId) {
    const pid = Number(filter.pipelineId);
    if (Number.isInteger(pid) && pid > 0) {
      baseQuery = baseQuery.where('d.pipeline_id', '=', pid);
    }
  }
  if (filter.status && ['OPEN', 'WON', 'LOST'].includes(filter.status)) {
    baseQuery = baseQuery.where('d.status', '=', filter.status as CrmDealStatus);
  }
  if (filter.ownerUserId) {
    const oid = Number(filter.ownerUserId);
    if (Number.isInteger(oid) && oid > 0) {
      baseQuery = baseQuery.where('d.owner_user_id', '=', oid);
    }
  }
  if (filter.accountId) {
    const aid = Number(filter.accountId);
    if (Number.isInteger(aid) && aid > 0) {
      baseQuery = baseQuery.where('d.account_id', '=', aid);
    }
  }
  if (yearBounds) {
    // Multi-year rule: OPEN deals always stay visible across years; closed deals filtered by year
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('d.status', '=', 'OPEN'),
        eb.and([
          eb('d.created_at', '>=', yearBounds.startUtc),
          eb('d.created_at', '<=', yearBounds.endUtc),
        ]),
      ]),
    );
  }
  if (filter.search?.trim()) {
    const q = `%${filter.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([eb('d.deal_code', 'like', q), eb('d.title', 'like', q), eb('a.name', 'like', q)]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    baseQuery
      .select([
        'd.id',
        'd.deal_code',
        'd.branch_id',
        'd.customer_segment',
        'd.pipeline_id',
        'd.stage_id',
        's.name as stage_name',
        's.stage_type',
        's.rotting_days',
        'd.account_id',
        'a.name as account_name',
        'd.primary_contact_id',
        'd.owner_user_id',
        'u.full_name as owner_name',
        'd.title',
        'd.amount',
        'd.win_probability',
        'd.expected_close_date',
        'd.actual_close_date',
        'd.status',
        'd.lost_reason_code',
        'd.sort_rank',
        'd.stage_entered_at',
        'd.last_activity_at',
        'd.linked_project_id',
        'd.version',
        'd.created_at',
      ])
      .orderBy('d.sort_rank', 'asc')
      .orderBy('d.created_at', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const now = new Date();
  const items: DealCardItem[] = rows.map((r) => {
    const amount = Number(r.amount ?? 0);
    const prob = Number(r.win_probability ?? 0);
    const rotting =
      r.status === 'OPEN'
        ? evaluateDealRotting(r.last_activity_at, r.stage_entered_at, r.rotting_days, now)
        : { isRotting: false, daysSinceActivity: 0, overdueDays: 0 };

    return {
      id: Number(r.id),
      dealCode: r.deal_code,
      branchId: Number(r.branch_id),
      customerSegment: r.customer_segment,
      pipelineId: Number(r.pipeline_id),
      stageId: Number(r.stage_id),
      stageName: r.stage_name,
      stageType: r.stage_type,
      accountId: Number(r.account_id),
      accountName: r.account_name,
      primaryContactId: r.primary_contact_id ? Number(r.primary_contact_id) : null,
      ownerUserId: Number(r.owner_user_id),
      ownerName: r.owner_name ?? null,
      title: r.title,
      amount,
      weightedAmount: computeWeightedDealValue(amount, prob),
      winProbability: prob,
      expectedCloseDate: toDateStr(r.expected_close_date),
      actualCloseDate: toDateStr(r.actual_close_date),
      status: r.status,
      lostReasonCode: r.lost_reason_code ?? null,
      sortRank: r.sort_rank,
      isRotting: rotting.isRotting,
      daysSinceActivity: rotting.daysSinceActivity,
      linkedProjectId: r.linked_project_id ? Number(r.linked_project_id) : null,
      version: Number(r.version ?? 1),
      createdAt: (r.created_at instanceof Date ? r.created_at : new Date(r.created_at)).toISOString(),
    };
  });

  return {
    items,
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getDealDetail(auth: AuthContext, id: number): Promise<DealCardItem> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const row = await db
    .selectFrom('crm_deals as d')
    .innerJoin('crm_accounts as a', 'a.id', 'd.account_id')
    .innerJoin('crm_pipeline_stages as s', 's.id', 'd.stage_id')
    .leftJoin('users as u', 'u.id', 'd.owner_user_id')
    .select([
      'd.id',
      'd.deal_code',
      'd.branch_id',
      'd.department_id',
      'd.customer_segment',
      'd.pipeline_id',
      'd.stage_id',
      's.name as stage_name',
      's.stage_type',
      's.rotting_days',
      'd.account_id',
      'a.name as account_name',
      'd.primary_contact_id',
      'd.owner_user_id',
      'u.full_name as owner_name',
      'd.title',
      'd.amount',
      'd.win_probability',
      'd.expected_close_date',
      'd.actual_close_date',
      'd.status',
      'd.lost_reason_code',
      'd.sort_rank',
      'd.stage_entered_at',
      'd.last_activity_at',
      'd.linked_project_id',
      'd.version',
      'd.created_by',
      'd.created_at',
    ])
    .where('d.id', '=', id)
    .where('d.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Cơ hội bán hàng.', 404);
  }

  const memberRow = await db
    .selectFrom('crm_deal_members')
    .select(['user_id'])
    .where('deal_id', '=', id)
    .where('user_id', '=', auth.userId)
    .executeTakeFirst();

  assertCrmRecordReadable(
    auth,
    scope,
    {
      branch_id: Number(row.branch_id),
      department_id: row.department_id ? Number(row.department_id) : null,
      owner_user_id: Number(row.owner_user_id),
      created_by: row.created_by ? Number(row.created_by) : null,
    },
    { isCollaborator: Boolean(memberRow) },
  );

  const amount = Number(row.amount ?? 0);
  const prob = Number(row.win_probability ?? 0);
  const rotting =
    row.status === 'OPEN'
      ? evaluateDealRotting(row.last_activity_at, row.stage_entered_at, row.rotting_days)
      : { isRotting: false, daysSinceActivity: 0, overdueDays: 0 };

  return {
    id: Number(row.id),
    dealCode: row.deal_code,
    branchId: Number(row.branch_id),
    customerSegment: row.customer_segment,
    pipelineId: Number(row.pipeline_id),
    stageId: Number(row.stage_id),
    stageName: row.stage_name,
    stageType: row.stage_type,
    accountId: Number(row.account_id),
    accountName: row.account_name,
    primaryContactId: row.primary_contact_id ? Number(row.primary_contact_id) : null,
    ownerUserId: Number(row.owner_user_id),
    ownerName: row.owner_name ?? null,
    title: row.title,
    amount,
    weightedAmount: computeWeightedDealValue(amount, prob),
    winProbability: prob,
    expectedCloseDate: toDateStr(row.expected_close_date),
    actualCloseDate: toDateStr(row.actual_close_date),
    status: row.status,
    lostReasonCode: row.lost_reason_code ?? null,
    sortRank: row.sort_rank,
    isRotting: rotting.isRotting,
    daysSinceActivity: rotting.daysSinceActivity,
    linkedProjectId: row.linked_project_id ? Number(row.linked_project_id) : null,
    version: Number(row.version ?? 1),
    createdAt: (row.created_at instanceof Date ? row.created_at : new Date(row.created_at)).toISOString(),
  };
}

export async function createDeal(
  input: CreateDealInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<DealCardItem> {
  const db = getDb();
  const branchId = resolveTargetCrmBranchId(auth, input.branchId);
  const ownerUserId = input.ownerUserId ?? auth.userId;
  const periodKey = String(new Date().getFullYear());

  const acc = await db
    .selectFrom('crm_accounts')
    .select(['id', 'branch_id', 'customer_segment'])
    .where('id', '=', input.accountId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!acc) {
    throw new AppError('ACCOUNT_NOT_FOUND', 'Không tìm thấy Khách hàng liên kết.', 404);
  }
  assertBranchAccess(auth, Number(acc.branch_id));

  const segment = acc.customer_segment;

  const newId = await db.transaction().execute(async (trx) => {
    let pipelineId = input.pipelineId ?? null;
    if (pipelineId) {
      const explicitPl = await trx
        .selectFrom('crm_pipelines')
        .select(['id', 'customer_segment'])
        .where('id', '=', pipelineId)
        .where('is_active', '=', 1)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!explicitPl) {
        throw new AppError('PIPELINE_NOT_FOUND', 'Không tìm thấy Pipeline đã chọn.', 404);
      }
      if (explicitPl.customer_segment !== segment) {
        throw new AppError(
          'SEGMENT_MISMATCH',
          `Pipeline thuộc phân khúc ${explicitPl.customer_segment}, không khớp với Khách hàng ${segment}.`,
          400,
        );
      }
    } else {
      const defPl = await trx
        .selectFrom('crm_pipelines')
        .select(['id'])
        .where('customer_segment', '=', segment)
        .where('is_active', '=', 1)
        .where('deleted_at', 'is', null)
        .orderBy('is_default', 'desc')
        .orderBy('sort_order', 'asc')
        .executeTakeFirst();
      if (!defPl) {
        throw new AppError('PIPELINE_NOT_FOUND', `Chưa có Pipeline hoạt động cho ${segment}.`, 400);
      }
      pipelineId = Number(defPl.id);
    }

    const stage = input.stageId
      ? await trx
          .selectFrom('crm_pipeline_stages')
          .select(['id', 'win_probability'])
          .where('id', '=', input.stageId)
          .where('pipeline_id', '=', pipelineId)
          .where('deleted_at', 'is', null)
          .executeTakeFirst()
      : await trx
          .selectFrom('crm_pipeline_stages')
          .select(['id', 'win_probability'])
          .where('pipeline_id', '=', pipelineId)
          .where('stage_type', '=', 'OPEN')
          .where('is_active', '=', 1)
          .where('deleted_at', 'is', null)
          .orderBy('sort_order', 'asc')
          .executeTakeFirst();

    if (!stage) {
      throw new AppError('STAGE_NOT_FOUND', 'Không tìm thấy giai đoạn hợp lệ.', 400);
    }

    const lastDeal = await trx
      .selectFrom('crm_deals')
      .select(['sort_rank'])
      .where('stage_id', '=', Number(stage.id))
      .where('deleted_at', 'is', null)
      .orderBy('sort_rank', 'desc')
      .executeTakeFirst();

    const seq = await nextDocumentSequence(trx, { docType: 'CRM_DEAL', periodKey });
    const dealCode = formatCrmCode('CH', periodKey, seq);

    const res = await trx
      .insertInto('crm_deals')
      .values({
        deal_code: dealCode,
        branch_id: branchId,
        department_id: input.departmentId ?? null,
        customer_segment: segment,
        pipeline_id: pipelineId,
        stage_id: Number(stage.id),
        account_id: input.accountId,
        primary_contact_id: input.primaryContactId ?? null,
        owner_user_id: ownerUserId,
        title: input.title,
        description: input.description ?? null,
        amount: input.amount,
        currency: 'VND',
        win_probability: Number(stage.win_probability ?? 0),
        expected_close_date: input.expectedCloseDate || null,
        actual_close_date: null,
        status: 'OPEN',
        lost_reason_code: null,
        lost_note: null,
        competitor_name: null,
        source_code: input.sourceCode ?? null,
        sort_rank: rankAfter(lastDeal?.sort_rank ?? null),
        last_activity_at: new Date(),
        linked_project_id: null,
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const id = Number(res.insertId);
    await trx
      .insertInto('crm_deal_members')
      .values({
        deal_id: id,
        user_id: ownerUserId,
        member_role: 'OWNER',
        added_by: auth.userId,
      })
      .execute();

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_DEAL_CREATED',
        entityType: 'crm_deals',
        entityId: id,
        entityCode: dealCode,
        entityLabel: input.title,
        snapshotBefore: null,
        snapshotAfter: { dealCode, title: input.title, amount: input.amount, stageId: Number(stage.id), customerSegment: segment },
        ipAddress,
      },
      trx,
    );

    return id;
  });

  return getDealDetail(auth, newId);
}

export async function moveDealStage(
  id: number,
  input: MoveDealStageInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<DealCardItem> {
  const db = getDb();
  const current = await getDealDetail(auth, id);

  if (input.version !== undefined && current.version !== input.version) {
    throw new AppError('VERSION_CONFLICT', 'Cơ hội vừa được cập nhật bởi người khác. Vui lòng tải lại.', 409);
  }

  const targetStage = await db
    .selectFrom('crm_pipeline_stages')
    .select(['id', 'pipeline_id', 'name', 'stage_type', 'win_probability'])
    .where('id', '=', input.stageId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!targetStage || Number(targetStage.pipeline_id) !== current.pipelineId) {
    throw new AppError('INVALID_STAGE', 'Giai đoạn đích không thuộc Pipeline của Cơ hội này.', 400);
  }

  if (targetStage.stage_type === 'LOST' && !input.lostReasonCode?.trim()) {
    throw new AppError('LOST_REASON_REQUIRED', 'Vui lòng chọn Lý do thua khi đóng cơ hội LOST.', 400);
  }

  const nextStatus: CrmDealStatus =
    targetStage.stage_type === 'WON'
      ? 'WON'
      : targetStage.stage_type === 'LOST'
        ? 'LOST'
        : 'OPEN';
  const nextRank = rankBetween(input.prevRank ?? null, input.nextRank ?? null);
  const nextAmount = input.actualAmount !== undefined ? input.actualAmount : current.amount;

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('crm_deals')
      .set({
        stage_id: Number(targetStage.id),
        status: nextStatus,
        win_probability: Number(targetStage.win_probability ?? 0),
        amount: nextAmount,
        sort_rank: nextRank,
        stage_entered_at: new Date(),
        last_activity_at: new Date(),
        actual_close_date: nextStatus !== 'OPEN' ? new Date().toISOString().slice(0, 10) : null,
        lost_reason_code: nextStatus === 'LOST' ? (input.lostReasonCode ?? null) : null,
        lost_note: nextStatus === 'LOST' ? (input.lostNote ?? null) : null,
        competitor_name: nextStatus === 'LOST' ? (input.competitorName ?? null) : null,
        version: current.version + 1,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .execute();

    if (nextStatus === 'WON') {
      await trx
        .updateTable('crm_accounts')
        .set({ status: 'ACTIVE', last_activity_at: new Date(), updated_by: auth.userId })
        .where('id', '=', current.accountId)
        .execute();
    }

    await trx
      .insertInto('crm_activities')
      .values({
        branch_id: current.branchId,
        activity_type: 'SYSTEM_LOG',
        subject: `Chuyển giai đoạn: ${current.stageName} → ${targetStage.name}`,
        description: nextStatus === 'LOST' ? (input.lostNote ?? input.lostReasonCode ?? null) : null,
        status: 'COMPLETED',
        due_at: null,
        completed_at: new Date(),
        duration_minutes: null,
        call_outcome: null,
        lead_id: null,
        account_id: current.accountId,
        contact_id: current.primaryContactId,
        deal_id: id,
        contract_id: null,
        assigned_to_user_id: auth.userId,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .execute();

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_DEAL_STAGE_MOVED',
        entityType: 'crm_deals',
        entityId: id,
        entityCode: current.dealCode,
        entityLabel: current.title,
        snapshotBefore: { stageId: current.stageId, status: current.status, amount: current.amount },
        snapshotAfter: { stageId: Number(targetStage.id), status: nextStatus, amount: nextAmount },
        ipAddress,
      },
      trx,
    );
  });

  return getDealDetail(auth, id);
}

export async function updateDeal(
  id: number,
  input: UpdateDealInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<DealCardItem> {
  const db = getDb();
  const current = await getDealDetail(auth, id);
  if (input.version !== undefined && current.version !== input.version) {
    throw new AppError('VERSION_CONFLICT', 'Cơ hội đã bị thay đổi. Vui lòng tải lại.', 409);
  }

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('crm_deals')
      .set({
        title: input.title ?? current.title,
        description: input.description !== undefined ? input.description : undefined,
        amount: input.amount !== undefined ? input.amount : current.amount,
        win_probability: input.winProbability !== undefined ? input.winProbability : current.winProbability,
        expected_close_date: input.expectedCloseDate !== undefined ? (input.expectedCloseDate || null) : undefined,
        owner_user_id: input.ownerUserId !== undefined && input.ownerUserId ? input.ownerUserId : undefined,
        version: current.version + 1,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .execute();

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_DEAL_UPDATED',
        entityType: 'crm_deals',
        entityId: id,
        entityCode: current.dealCode,
        entityLabel: input.title ?? current.title,
        snapshotBefore: { title: current.title, amount: current.amount },
        snapshotAfter: { title: input.title ?? current.title, amount: input.amount ?? current.amount },
        changeReason: input.changeReason ?? null,
        ipAddress,
      },
      trx,
    );
  });

  return getDealDetail(auth, id);
}

export async function deleteDeal(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  const current = await getDealDetail(auth, id);
  await db
    .updateTable('crm_deals')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_DEAL_DELETED',
    entityType: 'crm_deals',
    entityId: String(id),
    oldValues: { dealCode: current.dealCode, title: current.title },
    ipAddress,
  });
}

export async function addDealMember(
  dealId: number,
  input: DealMemberInput,
  auth: AuthContext,
): Promise<void> {
  await getDealDetail(auth, dealId);
  const db = getDb();
  await db
    .insertInto('crm_deal_members')
    .values({
      deal_id: dealId,
      user_id: input.userId,
      member_role: input.memberRole,
      added_by: auth.userId,
    })
    .onDuplicateKeyUpdate({ member_role: input.memberRole })
    .execute();
}

export async function exportDealsToExcel(
  auth: AuthContext,
  filter: DealListFilter,
  ipAddress: string | null,
): Promise<Buffer> {
  const result = await listDeals(auth, { ...filter, page: '1', limit: '100' });
  const rows = result.items.map((d) => ({
    dealCode: sanitizeSpreadsheetCell(d.dealCode),
    segment: d.customerSegment,
    title: sanitizeSpreadsheetCell(d.title),
    accountName: sanitizeSpreadsheetCell(d.accountName),
    stageName: sanitizeSpreadsheetCell(d.stageName),
    amount: d.amount,
    winProbability: d.winProbability,
    weightedAmount: d.weightedAmount,
    status: d.status,
    expectedCloseDate: d.expectedCloseDate ?? '',
    ownerName: sanitizeSpreadsheetCell(d.ownerName ?? ''),
  }));

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_DEALS_EXPORTED',
    entityType: 'crm_deals',
    entityId: 'EXPORT',
    newValues: { filter, rowCount: rows.length },
    ipAddress,
  });

  return buildExcelBuffer(
    rows,
    [
      { header: 'Mã Cơ hội', key: 'dealCode', width: 16 },
      { header: 'Phân khúc', key: 'segment', width: 12 },
      { header: 'Tên Cơ hội', key: 'title', width: 32 },
      { header: 'Khách hàng', key: 'accountName', width: 28 },
      { header: 'Giai đoạn', key: 'stageName', width: 22 },
      { header: 'Giá trị (₫)', key: 'amount', width: 18 },
      { header: 'Xác suất (%)', key: 'winProbability', width: 14 },
      { header: 'Dự báo trọng số', key: 'weightedAmount', width: 18 },
      { header: 'Trạng thái', key: 'status', width: 12 },
      { header: 'Dự kiến chốt', key: 'expectedCloseDate', width: 14 },
      { header: 'Phụ trách', key: 'ownerName', width: 22 },
    ],
    { sheetName: 'CRM_Deals' },
  );
}
