import { sql } from 'kysely';
import { getDb, type CrmLeadStatus, type CrmSegment } from '@/config/database';
import {
  canTransitionLeadStatus,
  computeLeadScore,
  formatCrmCode,
  normalizeContactPhone,
  sanitizeSpreadsheetCell,
} from '@/lib/portable/crm-calculator';
import { buildExcelBuffer } from '@/lib/portable/excel-exporter';
import { parseExcelBuffer } from '@/lib/portable/excel-importer';
import { getCalendarYearBounds, parseOptionalYearParam } from '@/lib/portable/fiscal-year-utils';
import { rankAfter } from '@/lib/portable/fractional-rank';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/portable/pagination';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import {
  assertCrmRecordReadable,
  formatContactPii,
  resolveCrmScope,
  resolveTargetCrmBranchId,
  shouldMaskContactPii,
} from '@/modules/crm/crm-access';
import { CRM_MODULE_CODE } from '@/modules/crm/crm.constants';
import {
  createLeadSchema,
  type AssignLeadsInput,
  type CheckDuplicateLeadInput,
  type ConvertLeadInput,
  type CreateLeadInput,
  type UpdateLeadInput,
} from '@/modules/crm/leads/leads.schema';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import { createNotification } from '@/modules/notifications/notifications.service';
import { AppError } from '@/shared/api-response';

export interface LeadListFilter {
  segment?: string | null;
  status?: string | null;
  rating?: string | null;
  sourceCode?: string | null;
  ownerUserId?: string | null;
  branchId?: string | null;
  year?: string | null;
  search?: string | null;
  page?: string | null;
  limit?: string | null;
}

export interface LeadListItem {
  id: number;
  leadCode: string;
  branchId: number;
  branchName: string | null;
  departmentId: number | null;
  ownerUserId: number | null;
  ownerName: string | null;
  customerSegment: CrmSegment;
  fullName: string;
  companyName: string | null;
  jobTitle: string | null;
  phone: string | null;
  email: string | null;
  zaloId: string | null;
  taxCode: string | null;
  sourceCode: string | null;
  industryCode: string | null;
  rating: 'COLD' | 'WARM' | 'HOT';
  leadScore: number;
  estimatedBudget: number | null;
  status: CrmLeadStatus;
  disqualifiedReason: string | null;
  convertedAccountId: number | null;
  convertedContactId: number | null;
  convertedDealId: number | null;
  convertedAt: string | null;
  lastContactedAt: string | null;
  notes: string | null;
  version: number;
  isPiiMasked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LeadSummaryStats {
  total: number;
  newCount: number;
  contactedCount: number;
  qualifiedCount: number;
  convertedCount: number;
  hotCount: number;
  conversionRate: number;
}

export interface LeadDuplicateHit {
  entityType: 'LEAD' | 'ACCOUNT' | 'CONTACT';
  entityId: number;
  code: string | null;
  name: string;
  matchedBy: 'PHONE' | 'EMAIL' | 'TAX_CODE';
}

function toIsoOrNull(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const date = d instanceof Date ? d : new Date(d);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export async function listLeads(
  auth: AuthContext,
  filter: LeadListFilter,
): Promise<{ items: LeadListItem[]; meta: PaginationMeta; summary: LeadSummaryStats }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const pagination = parsePaginationParams(
    { page: filter.page ?? undefined, limit: filter.limit ?? undefined },
    { maxLimit: 100, defaultLimit: 20 },
  );

  const year = parseOptionalYearParam(filter.year);
  const yearBounds = year ? getCalendarYearBounds(year) : null;

  let baseQuery = db
    .selectFrom('crm_leads as l')
    .leftJoin('branches as b', 'b.id', 'l.branch_id')
    .leftJoin('users as u', 'u.id', 'l.owner_user_id')
    .where('l.deleted_at', 'is', null);

  if (scope.branchIds !== null) {
    baseQuery = baseQuery.where('l.branch_id', 'in', scope.branchIds);
  }
  if (filter.branchId) {
    const reqBranch = Number(filter.branchId);
    if (Number.isInteger(reqBranch) && reqBranch > 0) {
      assertBranchAccess(auth, reqBranch);
      baseQuery = baseQuery.where('l.branch_id', '=', reqBranch);
    }
  }
  if (scope.ownOnly) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([eb('l.owner_user_id', '=', scope.userId), eb('l.created_by', '=', scope.userId)]),
    );
  } else if (scope.departmentIds !== null) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        ...(scope.departmentIds!.length > 0
          ? [eb('l.department_id', 'in', scope.departmentIds!)]
          : []),
        eb('l.owner_user_id', '=', scope.userId),
        eb('l.created_by', '=', scope.userId),
      ]),
    );
  }

  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    baseQuery = baseQuery.where('l.customer_segment', '=', filter.segment);
  }
  if (filter.status && ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'DISQUALIFIED'].includes(filter.status)) {
    baseQuery = baseQuery.where('l.status', '=', filter.status as CrmLeadStatus);
  }
  if (filter.rating && ['COLD', 'WARM', 'HOT'].includes(filter.rating)) {
    baseQuery = baseQuery.where('l.rating', '=', filter.rating as 'COLD' | 'WARM' | 'HOT');
  }
  if (filter.sourceCode?.trim()) {
    baseQuery = baseQuery.where('l.source_code', '=', filter.sourceCode.trim());
  }
  if (filter.ownerUserId) {
    const oid = Number(filter.ownerUserId);
    if (Number.isInteger(oid) && oid > 0) {
      baseQuery = baseQuery.where('l.owner_user_id', '=', oid);
    }
  }
  if (yearBounds) {
    baseQuery = baseQuery
      .where('l.created_at', '>=', yearBounds.startUtc)
      .where('l.created_at', '<=', yearBounds.endUtc);
  }
  if (filter.search?.trim()) {
    const q = `%${filter.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('l.lead_code', 'like', q),
        eb('l.full_name', 'like', q),
        eb('l.company_name', 'like', q),
        eb('l.phone', 'like', q),
        eb('l.email', 'like', q),
        eb('l.tax_code', 'like', q),
      ]),
    );
  }

  const [countRow, summaryRow, rows] = await Promise.all([
    baseQuery.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    baseQuery
      .select([
        sql<number>`COUNT(*)`.as('total'),
        sql<number>`SUM(CASE WHEN l.status = 'NEW' THEN 1 ELSE 0 END)`.as('new_count'),
        sql<number>`SUM(CASE WHEN l.status = 'CONTACTED' THEN 1 ELSE 0 END)`.as('contacted_count'),
        sql<number>`SUM(CASE WHEN l.status = 'QUALIFIED' THEN 1 ELSE 0 END)`.as('qualified_count'),
        sql<number>`SUM(CASE WHEN l.status = 'CONVERTED' THEN 1 ELSE 0 END)`.as('converted_count'),
        sql<number>`SUM(CASE WHEN l.rating = 'HOT' AND l.status NOT IN ('CONVERTED', 'DISQUALIFIED') THEN 1 ELSE 0 END)`.as('hot_count'),
      ])
      .executeTakeFirst(),
    baseQuery
      .select([
        'l.id',
        'l.lead_code',
        'l.branch_id',
        'b.name as branch_name',
        'l.department_id',
        'l.owner_user_id',
        'u.full_name as owner_name',
        'l.customer_segment',
        'l.full_name',
        'l.company_name',
        'l.job_title',
        'l.phone',
        'l.email',
        'l.zalo_id',
        'l.tax_code',
        'l.source_code',
        'l.industry_code',
        'l.rating',
        'l.lead_score',
        'l.estimated_budget',
        'l.status',
        'l.disqualified_reason',
        'l.converted_account_id',
        'l.converted_contact_id',
        'l.converted_deal_id',
        'l.converted_at',
        'l.last_contacted_at',
        'l.notes',
        'l.version',
        'l.created_at',
        'l.updated_at',
      ])
      .orderBy('l.created_at', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const total = Number(countRow?.total ?? 0);
  const convertedCount = Number(summaryRow?.converted_count ?? 0);
  const summary: LeadSummaryStats = {
    total,
    newCount: Number(summaryRow?.new_count ?? 0),
    contactedCount: Number(summaryRow?.contacted_count ?? 0),
    qualifiedCount: Number(summaryRow?.qualified_count ?? 0),
    convertedCount,
    hotCount: Number(summaryRow?.hot_count ?? 0),
    conversionRate: total > 0 ? Math.round((convertedCount / total) * 1000) / 10 : 0,
  };

  const items: LeadListItem[] = rows.map((r) => {
    const mask = shouldMaskContactPii(auth, r.owner_user_id);
    const pii = formatContactPii(r.phone, r.email, mask);
    return {
      id: Number(r.id),
      leadCode: r.lead_code,
      branchId: Number(r.branch_id),
      branchName: r.branch_name ?? null,
      departmentId: r.department_id ? Number(r.department_id) : null,
      ownerUserId: r.owner_user_id ? Number(r.owner_user_id) : null,
      ownerName: r.owner_name ?? null,
      customerSegment: r.customer_segment,
      fullName: r.full_name,
      companyName: r.company_name ?? null,
      jobTitle: r.job_title ?? null,
      phone: pii.phone,
      email: pii.email,
      zaloId: mask ? null : (r.zalo_id ?? null),
      taxCode: r.tax_code ?? null,
      sourceCode: r.source_code ?? null,
      industryCode: r.industry_code ?? null,
      rating: r.rating,
      leadScore: Number(r.lead_score ?? 0),
      estimatedBudget: r.estimated_budget !== null ? Number(r.estimated_budget) : null,
      status: r.status,
      disqualifiedReason: r.disqualified_reason ?? null,
      convertedAccountId: r.converted_account_id ? Number(r.converted_account_id) : null,
      convertedContactId: r.converted_contact_id ? Number(r.converted_contact_id) : null,
      convertedDealId: r.converted_deal_id ? Number(r.converted_deal_id) : null,
      convertedAt: toIsoOrNull(r.converted_at),
      lastContactedAt: toIsoOrNull(r.last_contacted_at),
      notes: r.notes ?? null,
      version: Number(r.version ?? 1),
      isPiiMasked: pii.isPiiMasked,
      createdAt: toIsoOrNull(r.created_at) ?? new Date().toISOString(),
      updatedAt: toIsoOrNull(r.updated_at) ?? new Date().toISOString(),
    };
  });

  return {
    items,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    summary,
  };
}

export async function checkLeadDuplicates(
  auth: AuthContext,
  input: CheckDuplicateLeadInput,
): Promise<LeadDuplicateHit[]> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const normPhone = normalizeContactPhone(input.phone);
  const normEmail = input.email?.trim().toLowerCase() || null;
  const normTax = input.taxCode?.trim() || null;

  if (!normPhone && !normEmail && !normTax) {
    return [];
  }

  const hits: LeadDuplicateHit[] = [];

  // 1. Check active leads
  let leadQuery = db
    .selectFrom('crm_leads')
    .select(['id', 'lead_code', 'full_name', 'company_name', 'normalized_phone', 'email', 'tax_code'])
    .where('deleted_at', 'is', null)
    .where('status', '!=', 'CONVERTED');

  if (scope.branchIds !== null) {
    leadQuery = leadQuery.where('branch_id', 'in', scope.branchIds);
  }
  if (input.excludeLeadId) {
    leadQuery = leadQuery.where('id', '!=', input.excludeLeadId);
  }
  leadQuery = leadQuery.where((eb) => {
    const conds = [];
    if (normPhone) conds.push(eb('normalized_phone', '=', normPhone));
    if (normEmail) conds.push(eb('email', '=', normEmail));
    if (normTax) conds.push(eb('tax_code', '=', normTax));
    return eb.or(conds);
  });

  const leadRows = await leadQuery.limit(10).execute();
  for (const r of leadRows) {
    const matchedBy =
      normPhone && r.normalized_phone === normPhone
        ? 'PHONE'
        : normTax && r.tax_code === normTax
          ? 'TAX_CODE'
          : 'EMAIL';
    hits.push({
      entityType: 'LEAD',
      entityId: Number(r.id),
      code: r.lead_code,
      name: r.company_name ? `${r.full_name} (${r.company_name})` : r.full_name,
      matchedBy,
    });
  }

  // 2. Check accounts
  let accQuery = db
    .selectFrom('crm_accounts')
    .select(['id', 'account_code', 'name', 'normalized_phone', 'email', 'tax_code'])
    .where('deleted_at', 'is', null);

  if (scope.branchIds !== null) {
    accQuery = accQuery.where('branch_id', 'in', scope.branchIds);
  }
  accQuery = accQuery.where((eb) => {
    const conds = [];
    if (normPhone) conds.push(eb('normalized_phone', '=', normPhone));
    if (normEmail) conds.push(eb('email', '=', normEmail));
    if (normTax) conds.push(eb('tax_code', '=', normTax));
    return eb.or(conds);
  });

  const accRows = await accQuery.limit(10).execute();
  for (const r of accRows) {
    const matchedBy =
      normTax && r.tax_code === normTax
        ? 'TAX_CODE'
        : normPhone && r.normalized_phone === normPhone
          ? 'PHONE'
          : 'EMAIL';
    hits.push({
      entityType: 'ACCOUNT',
      entityId: Number(r.id),
      code: r.account_code,
      name: r.name,
      matchedBy,
    });
  }

  // 3. Check contacts (phone/email)
  if (normPhone || normEmail) {
    let ctQuery = db
      .selectFrom('crm_contacts')
      .select(['id', 'full_name', 'normalized_phone', 'email'])
      .where('deleted_at', 'is', null);
    if (scope.branchIds !== null) {
      ctQuery = ctQuery.where('branch_id', 'in', scope.branchIds);
    }
    ctQuery = ctQuery.where((eb) => {
      const conds = [];
      if (normPhone) conds.push(eb('normalized_phone', '=', normPhone));
      if (normEmail) conds.push(eb('email', '=', normEmail));
      return eb.or(conds);
    });
    const ctRows = await ctQuery.limit(10).execute();
    for (const r of ctRows) {
      hits.push({
        entityType: 'CONTACT',
        entityId: Number(r.id),
        code: null,
        name: r.full_name,
        matchedBy: normPhone && r.normalized_phone === normPhone ? 'PHONE' : 'EMAIL',
      });
    }
  }

  return hits;
}

export async function getLeadDetail(auth: AuthContext, id: number): Promise<LeadListItem> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const row = await db
    .selectFrom('crm_leads as l')
    .leftJoin('branches as b', 'b.id', 'l.branch_id')
    .leftJoin('users as u', 'u.id', 'l.owner_user_id')
    .select([
      'l.id',
      'l.lead_code',
      'l.branch_id',
      'b.name as branch_name',
      'l.department_id',
      'l.owner_user_id',
      'u.full_name as owner_name',
      'l.customer_segment',
      'l.full_name',
      'l.company_name',
      'l.job_title',
      'l.phone',
      'l.email',
      'l.zalo_id',
      'l.tax_code',
      'l.source_code',
      'l.industry_code',
      'l.rating',
      'l.lead_score',
      'l.estimated_budget',
      'l.status',
      'l.disqualified_reason',
      'l.converted_account_id',
      'l.converted_contact_id',
      'l.converted_deal_id',
      'l.converted_at',
      'l.last_contacted_at',
      'l.notes',
      'l.version',
      'l.created_by',
      'l.created_at',
      'l.updated_at',
    ])
    .where('l.id', '=', id)
    .where('l.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Khách hàng tiềm năng (Lead).', 404);
  }

  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(row.branch_id),
    department_id: row.department_id ? Number(row.department_id) : null,
    owner_user_id: row.owner_user_id ? Number(row.owner_user_id) : null,
    created_by: row.created_by ? Number(row.created_by) : null,
  });

  const mask = shouldMaskContactPii(auth, row.owner_user_id);
  const pii = formatContactPii(row.phone, row.email, mask);

  return {
    id: Number(row.id),
    leadCode: row.lead_code,
    branchId: Number(row.branch_id),
    branchName: row.branch_name ?? null,
    departmentId: row.department_id ? Number(row.department_id) : null,
    ownerUserId: row.owner_user_id ? Number(row.owner_user_id) : null,
    ownerName: row.owner_name ?? null,
    customerSegment: row.customer_segment,
    fullName: row.full_name,
    companyName: row.company_name ?? null,
    jobTitle: row.job_title ?? null,
    phone: pii.phone,
    email: pii.email,
    zaloId: mask ? null : (row.zalo_id ?? null),
    taxCode: row.tax_code ?? null,
    sourceCode: row.source_code ?? null,
    industryCode: row.industry_code ?? null,
    rating: row.rating,
    leadScore: Number(row.lead_score ?? 0),
    estimatedBudget: row.estimated_budget !== null ? Number(row.estimated_budget) : null,
    status: row.status,
    disqualifiedReason: row.disqualified_reason ?? null,
    convertedAccountId: row.converted_account_id ? Number(row.converted_account_id) : null,
    convertedContactId: row.converted_contact_id ? Number(row.converted_contact_id) : null,
    convertedDealId: row.converted_deal_id ? Number(row.converted_deal_id) : null,
    convertedAt: toIsoOrNull(row.converted_at),
    lastContactedAt: toIsoOrNull(row.last_contacted_at),
    notes: row.notes ?? null,
    version: Number(row.version ?? 1),
    isPiiMasked: pii.isPiiMasked,
    createdAt: toIsoOrNull(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIsoOrNull(row.updated_at) ?? new Date().toISOString(),
  };
}

export async function createLead(
  input: CreateLeadInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<LeadListItem> {
  const db = getDb();
  const branchId = resolveTargetCrmBranchId(auth, input.branchId);
  const ownerUserId = input.ownerUserId ?? auth.userId;
  const emailNorm = input.email?.trim().toLowerCase() || null;
  const phoneNorm = normalizeContactPhone(input.phone);

  const scored = computeLeadScore({
    customerSegment: input.customerSegment,
    hasPhone: Boolean(phoneNorm),
    hasEmail: Boolean(emailNorm),
    hasCompanyName: Boolean(input.companyName?.trim()),
    hasTaxCode: Boolean(input.taxCode?.trim()),
    hasJobTitle: Boolean(input.jobTitle?.trim()),
    estimatedBudget: input.estimatedBudget ?? null,
    sourceCode: input.sourceCode ?? null,
  });

  const periodKey = String(new Date().getFullYear());

  const createdId = await db.transaction().execute(async (trx) => {
    const seq = await nextDocumentSequence(trx, {
      docType: 'CRM_LEAD',
      periodKey,
    });
    const leadCode = formatCrmCode('LD', periodKey, seq);

    const res = await trx
      .insertInto('crm_leads')
      .values({
        lead_code: leadCode,
        branch_id: branchId,
        department_id: input.departmentId ?? null,
        owner_user_id: ownerUserId,
        customer_segment: input.customerSegment,
        full_name: input.fullName,
        company_name: input.customerSegment === 'B2B' ? (input.companyName ?? null) : null,
        job_title: input.jobTitle ?? null,
        phone: input.phone ?? null,
        normalized_phone: phoneNorm,
        email: emailNorm,
        zalo_id: input.zaloId ?? null,
        tax_code: input.customerSegment === 'B2B' ? (input.taxCode ?? null) : null,
        source_code: input.sourceCode ?? null,
        industry_code: input.customerSegment === 'B2B' ? (input.industryCode ?? null) : null,
        rating: scored.rating,
        lead_score: scored.score,
        estimated_budget: input.estimatedBudget ?? null,
        status: 'NEW',
        disqualified_reason: null,
        converted_account_id: null,
        converted_contact_id: null,
        converted_deal_id: null,
        converted_at: null,
        last_contacted_at: null,
        notes: input.notes ?? null,
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const newId = Number(res.insertId);
    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_LEAD_CREATED',
      entityType: 'crm_leads',
      entityId: String(newId),
      newValues: { leadCode, customerSegment: input.customerSegment, fullName: input.fullName, ownerUserId },
      ipAddress,
      trx,
    });

    return newId;
  });

  if (ownerUserId !== auth.userId) {
    await createNotification({
      userId: ownerUserId,
      type: 'INFO',
      title: 'Bạn được giao Khách hàng tiềm năng mới',
      message: `${auth.fullName} đã giao Lead ${input.fullName} (${input.customerSegment}) cho bạn.`,
      linkUrl: '/crm/leads',
    }).catch(() => undefined);
  }

  return getLeadDetail(auth, createdId);
}

export async function updateLead(
  id: number,
  input: UpdateLeadInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<LeadListItem> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const existing = await db
    .selectFrom('crm_leads')
    .select([
      'id',
      'lead_code',
      'branch_id',
      'department_id',
      'owner_user_id',
      'customer_segment',
      'full_name',
      'company_name',
      'job_title',
      'phone',
      'email',
      'tax_code',
      'source_code',
      'estimated_budget',
      'status',
      'version',
      'created_by',
    ])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Lead.', 404);
  }
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    department_id: existing.department_id ? Number(existing.department_id) : null,
    owner_user_id: existing.owner_user_id ? Number(existing.owner_user_id) : null,
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  if (existing.status === 'CONVERTED') {
    throw new AppError('LEAD_ALREADY_CONVERTED', 'Lead đã chuyển đổi thành khách hàng, không thể chỉnh sửa.', 409);
  }
  if (input.version !== undefined && Number(existing.version) !== input.version) {
    throw new AppError('VERSION_CONFLICT', 'Dữ liệu Lead đã bị thay đổi bởi người khác. Vui lòng tải lại.', 409);
  }
  if (input.status && input.status !== existing.status && !canTransitionLeadStatus(existing.status, input.status)) {
    throw new AppError('INVALID_STATUS_TRANSITION', `Không thể chuyển trạng thái Lead từ ${existing.status} sang ${input.status}.`, 400);
  }

  const nextSegment = input.customerSegment ?? existing.customer_segment;
  const nextPhone = input.phone !== undefined ? input.phone : existing.phone;
  const nextEmail = input.email !== undefined ? (input.email?.trim().toLowerCase() || null) : existing.email;
  const nextCompany = input.companyName !== undefined ? input.companyName : existing.company_name;
  const nextTax = input.taxCode !== undefined ? input.taxCode : existing.tax_code;
  const nextJobTitle = input.jobTitle !== undefined ? input.jobTitle : existing.job_title;
  const nextBudget = input.estimatedBudget !== undefined ? input.estimatedBudget : (existing.estimated_budget !== null ? Number(existing.estimated_budget) : null);
  const nextSource = input.sourceCode !== undefined ? input.sourceCode : existing.source_code;

  const scored = computeLeadScore({
    customerSegment: nextSegment,
    hasPhone: Boolean(normalizeContactPhone(nextPhone)),
    hasEmail: Boolean(nextEmail),
    hasCompanyName: Boolean(nextCompany?.trim()),
    hasTaxCode: Boolean(nextTax?.trim()),
    hasJobTitle: Boolean(nextJobTitle?.trim()),
    estimatedBudget: nextBudget,
    sourceCode: nextSource,
  });

  await db
    .updateTable('crm_leads')
    .set({
      customer_segment: nextSegment,
      full_name: input.fullName ?? existing.full_name,
      company_name: nextSegment === 'B2B' ? (nextCompany ?? null) : null,
      job_title: nextJobTitle ?? null,
      phone: nextPhone ?? null,
      normalized_phone: normalizeContactPhone(nextPhone),
      email: nextEmail,
      zalo_id: input.zaloId !== undefined ? input.zaloId : undefined,
      tax_code: nextSegment === 'B2B' ? (nextTax ?? null) : null,
      source_code: nextSource ?? null,
      industry_code: input.industryCode !== undefined ? input.industryCode : undefined,
      estimated_budget: nextBudget,
      owner_user_id: input.ownerUserId !== undefined ? input.ownerUserId : undefined,
      status: input.status ?? existing.status,
      disqualified_reason: input.status === 'DISQUALIFIED' ? (input.disqualifiedReason ?? null) : (input.disqualifiedReason !== undefined ? input.disqualifiedReason : undefined),
      notes: input.notes !== undefined ? input.notes : undefined,
      rating: scored.rating,
      lead_score: scored.score,
      last_contacted_at: input.status === 'CONTACTED' ? new Date() : undefined,
      version: Number(existing.version) + 1,
      updated_by: auth.userId,
    })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_LEAD_UPDATED',
    entityType: 'crm_leads',
    entityId: String(id),
    oldValues: { status: existing.status, ownerUserId: existing.owner_user_id },
    newValues: { status: input.status ?? existing.status, ownerUserId: input.ownerUserId ?? existing.owner_user_id },
    ipAddress,
  });

  return getLeadDetail(auth, id);
}

export async function deleteLead(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const existing = await db
    .selectFrom('crm_leads')
    .select(['id', 'lead_code', 'branch_id', 'department_id', 'owner_user_id', 'created_by', 'status'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Lead.', 404);
  }
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    department_id: existing.department_id ? Number(existing.department_id) : null,
    owner_user_id: existing.owner_user_id ? Number(existing.owner_user_id) : null,
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  if (existing.status === 'CONVERTED') {
    throw new AppError('LEAD_CONVERTED_LOCKED', 'Không thể xóa Lead đã chuyển đổi thành Khách hàng.', 409);
  }

  await db
    .updateTable('crm_leads')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_LEAD_DELETED',
    entityType: 'crm_leads',
    entityId: String(id),
    oldValues: { leadCode: existing.lead_code },
    ipAddress,
  });
}

export async function assignLeads(
  input: AssignLeadsInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ updatedCount: number }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const leads = await db
    .selectFrom('crm_leads')
    .select(['id', 'branch_id', 'department_id', 'owner_user_id', 'created_by', 'status'])
    .where('id', 'in', input.leadIds)
    .where('deleted_at', 'is', null)
    .execute();

  const eligible = leads.filter((l) => {
    if (l.status === 'CONVERTED') return false;
    try {
      assertCrmRecordReadable(auth, scope, {
        branch_id: Number(l.branch_id),
        department_id: l.department_id ? Number(l.department_id) : null,
        owner_user_id: l.owner_user_id ? Number(l.owner_user_id) : null,
        created_by: l.created_by ? Number(l.created_by) : null,
      });
      return true;
    } catch {
      return false;
    }
  });

  if (eligible.length === 0) {
    throw new AppError('NO_ELIGIBLE_LEADS', 'Không có Lead hợp lệ nào để phân bổ.', 400);
  }

  let targets: number[] = [];
  if (input.mode === 'MANUAL' && input.ownerUserId) {
    targets = [input.ownerUserId];
  } else if (input.candidateUserIds && input.candidateUserIds.length > 0) {
    const counts = await db
      .selectFrom('crm_leads')
      .select(['owner_user_id', sql<number>`COUNT(*)`.as('cnt')])
      .where('owner_user_id', 'in', input.candidateUserIds)
      .where('status', 'not in', ['CONVERTED', 'DISQUALIFIED'])
      .where('deleted_at', 'is', null)
      .groupBy('owner_user_id')
      .execute();

    const loadMap = new Map<number, number>();
    for (const uid of input.candidateUserIds) loadMap.set(uid, 0);
    for (const c of counts) {
      if (c.owner_user_id) loadMap.set(Number(c.owner_user_id), Number(c.cnt));
    }
    targets = [...input.candidateUserIds].sort(
      (a, b) => (loadMap.get(a) ?? 0) - (loadMap.get(b) ?? 0),
    );
  }

  await db.transaction().execute(async (trx) => {
    for (let i = 0; i < eligible.length; i++) {
      const lead = eligible[i]!;
      const assigneeId = targets[i % targets.length]!;
      await trx
        .updateTable('crm_leads')
        .set({ owner_user_id: assigneeId, updated_by: auth.userId })
        .where('id', '=', Number(lead.id))
        .execute();
    }
    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_LEADS_ASSIGNED',
      entityType: 'crm_leads',
      entityId: eligible.map((e) => e.id).join(','),
      newValues: { mode: input.mode, targets, count: eligible.length },
      ipAddress,
      trx,
    });
  });

  return { updatedCount: eligible.length };
}

/**
 * Chuyển đổi Lead 1-Click nguyên tử (Atomic Transaction):
 * Tạo/Gắn Account (B2B CORPORATE hoặc B2C INDIVIDUAL) + Contact chính + (tùy chọn) Deal
 * và tự động chuyển toàn bộ lịch sử crm_activities từ Lead sang Account/Deal.
 */
export async function convertLead(
  id: number,
  input: ConvertLeadInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ accountId: number; contactId: number; dealId: number | null }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const periodKey = String(new Date().getFullYear());

  return db.transaction().execute(async (trx) => {
    const lead = await trx
      .selectFrom('crm_leads')
      .select([
        'id',
        'lead_code',
        'branch_id',
        'department_id',
        'owner_user_id',
        'customer_segment',
        'full_name',
        'company_name',
        'job_title',
        'phone',
        'normalized_phone',
        'email',
        'zalo_id',
        'tax_code',
        'source_code',
        'industry_code',
        'estimated_budget',
        'status',
        'notes',
        'created_by',
      ])
      .where('id', '=', id)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!lead) {
      throw new AppError('NOT_FOUND', 'Không tìm thấy Lead.', 404);
    }
    assertCrmRecordReadable(auth, scope, {
      branch_id: Number(lead.branch_id),
      department_id: lead.department_id ? Number(lead.department_id) : null,
      owner_user_id: lead.owner_user_id ? Number(lead.owner_user_id) : null,
      created_by: lead.created_by ? Number(lead.created_by) : null,
    });

    if (lead.status === 'CONVERTED') {
      throw new AppError('LEAD_ALREADY_CONVERTED', 'Lead này đã được chuyển đổi trước đó.', 409);
    }
    if (lead.status === 'DISQUALIFIED') {
      throw new AppError('LEAD_DISQUALIFIED', 'Không thể chuyển đổi Lead đã bị loại. Hãy mở lại trước.', 400);
    }

    const ownerUserId = lead.owner_user_id ? Number(lead.owner_user_id) : auth.userId;
    let accountId: number;

    if (input.existingAccountId) {
      const existingAcc = await trx
        .selectFrom('crm_accounts')
        .select(['id', 'branch_id', 'customer_segment'])
        .where('id', '=', input.existingAccountId)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!existingAcc) {
        throw new AppError('ACCOUNT_NOT_FOUND', 'Khách hàng liên kết không tồn tại.', 404);
      }
      assertBranchAccess(auth, Number(existingAcc.branch_id));
      if (existingAcc.customer_segment !== lead.customer_segment) {
        throw new AppError(
          'SEGMENT_MISMATCH',
          `Không thể chuyển đổi Lead ${lead.customer_segment} vào Khách hàng ${existingAcc.customer_segment}.`,
          400,
        );
      }
      accountId = Number(existingAcc.id);
    } else {
      const accSeq = await nextDocumentSequence(trx, { docType: 'CRM_ACCOUNT', periodKey });
      const accountCode = formatCrmCode('KH', periodKey, accSeq);
      const isB2B = lead.customer_segment === 'B2B';
      const accName =
        input.accountName?.trim() ||
        (isB2B ? lead.company_name?.trim() || lead.full_name : lead.full_name);

      const accRes = await trx
        .insertInto('crm_accounts')
        .values({
          account_code: accountCode,
          branch_id: Number(lead.branch_id),
          department_id: lead.department_id ? Number(lead.department_id) : null,
          parent_account_id: null,
          owner_user_id: ownerUserId,
          customer_segment: lead.customer_segment,
          account_type: isB2B ? 'CORPORATE' : 'INDIVIDUAL',
          name: accName,
          short_name: null,
          tax_code: isB2B ? (lead.tax_code ?? null) : null,
          industry_code: isB2B ? (lead.industry_code ?? null) : null,
          company_size: null,
          tier: 'STANDARD',
          status: 'PROSPECT',
          phone: lead.phone ?? null,
          normalized_phone: lead.normalized_phone ?? null,
          email: lead.email ?? null,
          zalo_id: lead.zalo_id ?? null,
          preferred_channel: lead.zalo_id ? 'ZALO' : 'PHONE',
          date_of_birth: null,
          gender: null,
          website: null,
          billing_address: null,
          shipping_address: null,
          city: null,
          source_code: lead.source_code ?? null,
          notes: lead.notes ?? null,
          last_activity_at: new Date(),
          version: 1,
          created_by: auth.userId,
          updated_by: auth.userId,
          deleted_at: null,
        })
        .executeTakeFirstOrThrow();
      accountId = Number(accRes.insertId);
    }

    const ctRes = await trx
      .insertInto('crm_contacts')
      .values({
        account_id: accountId,
        branch_id: Number(lead.branch_id),
        full_name: lead.full_name,
        salutation: null,
        job_title: lead.job_title ?? null,
        department_name: null,
        buying_role: 'DECISION_MAKER',
        is_primary: input.existingAccountId ? 0 : 1,
        phone: lead.phone ?? null,
        normalized_phone: lead.normalized_phone ?? null,
        email: lead.email ?? null,
        zalo_id: lead.zalo_id ?? null,
        birthday: null,
        do_not_contact: 0,
        notes: null,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();
    const contactId = Number(ctRes.insertId);

    let dealId: number | null = null;
    if (input.createDeal) {
      let pipelineId = input.pipelineId ?? null;
      if (!pipelineId) {
        const defPl = await trx
          .selectFrom('crm_pipelines')
          .select(['id'])
          .where('customer_segment', '=', lead.customer_segment)
          .where('is_active', '=', 1)
          .where('deleted_at', 'is', null)
          .orderBy('is_default', 'desc')
          .orderBy('sort_order', 'asc')
          .executeTakeFirst();
        if (!defPl) {
          throw new AppError('PIPELINE_NOT_FOUND', `Chưa cấu hình Pipeline cho phân khúc ${lead.customer_segment}.`, 400);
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
        throw new AppError('STAGE_NOT_FOUND', 'Không tìm thấy giai đoạn mở đầu hợp lệ trong Pipeline.', 400);
      }

      const lastDeal = await trx
        .selectFrom('crm_deals')
        .select(['sort_rank'])
        .where('stage_id', '=', Number(stage.id))
        .where('deleted_at', 'is', null)
        .orderBy('sort_rank', 'desc')
        .executeTakeFirst();

      const dealSeq = await nextDocumentSequence(trx, { docType: 'CRM_DEAL', periodKey });
      const dealCode = formatCrmCode('CH', periodKey, dealSeq);
      const dealTitle =
        input.dealTitle?.trim() ||
        `Cơ hội ${lead.customer_segment} — ${lead.company_name || lead.full_name}`;
      const dealAmount =
        input.dealAmount !== undefined
          ? input.dealAmount
          : lead.estimated_budget !== null
            ? Number(lead.estimated_budget)
            : 0;

      const dealRes = await trx
        .insertInto('crm_deals')
        .values({
          deal_code: dealCode,
          branch_id: Number(lead.branch_id),
          department_id: lead.department_id ? Number(lead.department_id) : null,
          customer_segment: lead.customer_segment,
          pipeline_id: pipelineId,
          stage_id: Number(stage.id),
          account_id: accountId,
          primary_contact_id: contactId,
          owner_user_id: ownerUserId,
          title: dealTitle,
          description: lead.notes ?? null,
          amount: dealAmount,
          currency: 'VND',
          win_probability: Number(stage.win_probability ?? 0),
          expected_close_date: input.expectedCloseDate ?? null,
          actual_close_date: null,
          status: 'OPEN',
          lost_reason_code: null,
          lost_note: null,
          competitor_name: null,
          source_code: lead.source_code ?? null,
          sort_rank: rankAfter(lastDeal?.sort_rank ?? null),
          last_activity_at: new Date(),
          linked_project_id: null,
          version: 1,
          created_by: auth.userId,
          updated_by: auth.userId,
          deleted_at: null,
        })
        .executeTakeFirstOrThrow();
      dealId = Number(dealRes.insertId);

      await trx
        .insertInto('crm_deal_members')
        .values({
          deal_id: dealId,
          user_id: ownerUserId,
          member_role: 'OWNER',
          added_by: auth.userId,
        })
        .execute();
    }

    // Chuyển toàn bộ lịch sử hoạt động từ Lead sang Account / Contact / Deal
    await trx
      .updateTable('crm_activities')
      .set({
        account_id: accountId,
        contact_id: contactId,
        deal_id: dealId,
        updated_by: auth.userId,
      })
      .where('lead_id', '=', id)
      .where('deleted_at', 'is', null)
      .execute();

    // Đánh dấu Lead CONVERTED
    await trx
      .updateTable('crm_leads')
      .set({
        status: 'CONVERTED',
        converted_account_id: accountId,
        converted_contact_id: contactId,
        converted_deal_id: dealId,
        converted_at: new Date(),
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .execute();

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_LEAD_CONVERTED',
      entityType: 'crm_leads',
      entityId: String(id),
      newValues: { accountId, contactId, dealId, customerSegment: lead.customer_segment },
      ipAddress,
      trx,
    });

    return { accountId, contactId, dealId };
  });
}

export interface LeadImportPreviewResult {
  totalRows: number;
  validCount: number;
  duplicateCount: number;
  errorCount: number;
  createdCount: number;
  errors: { rowNumber: number; message: string }[];
  duplicates: { rowNumber: number; fullName: string; reason: string }[];
}

export async function importLeadsFromExcel(
  buffer: Buffer,
  segment: CrmSegment,
  commit: boolean,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<LeadImportPreviewResult> {
  const parsed = await parseExcelBuffer(buffer, { maxRows: 500 });
  const validPayloads: CreateLeadInput[] = [];
  const errors: { rowNumber: number; message: string }[] = [];
  const duplicates: { rowNumber: number; fullName: string; reason: string }[] = [];

  for (let i = 0; i < parsed.rows.length; i++) {
    const raw = parsed.rows[i]?.values ?? {};
    const rowNumber = parsed.rows[i]?.rowNumber ?? i + 2;
    const candidate = {
      customerSegment: segment,
      fullName: String(raw['Họ tên'] ?? raw['full_name'] ?? raw['fullName'] ?? '').trim(),
      companyName: String(raw['Công ty'] ?? raw['company_name'] ?? raw['companyName'] ?? '').trim() || null,
      jobTitle: String(raw['Chức danh'] ?? raw['job_title'] ?? '').trim() || null,
      phone: String(raw['SĐT'] ?? raw['phone'] ?? '').trim() || null,
      email: String(raw['Email'] ?? raw['email'] ?? '').trim() || null,
      zaloId: String(raw['Zalo'] ?? raw['zalo_id'] ?? '').trim() || null,
      taxCode: String(raw['MST'] ?? raw['tax_code'] ?? '').trim() || null,
      sourceCode: String(raw['Nguồn'] ?? raw['source_code'] ?? 'WEBSITE').trim() || 'WEBSITE',
      estimatedBudget: raw['Ngân sách'] ?? raw['estimated_budget'] ?? null,
      notes: String(raw['Ghi chú'] ?? raw['notes'] ?? '').trim() || null,
    };

    const validated = createLeadSchema.safeParse(candidate);
    if (!validated.success) {
      errors.push({
        rowNumber,
        message: validated.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.',
      });
      continue;
    }

    const dupHits = await checkLeadDuplicates(auth, {
      phone: validated.data.phone,
      email: validated.data.email,
      taxCode: validated.data.taxCode,
    });
    if (dupHits.length > 0) {
      duplicates.push({
        rowNumber,
        fullName: validated.data.fullName,
        reason: `Trùng ${dupHits[0]!.matchedBy} với ${dupHits[0]!.entityType} (${dupHits[0]!.name})`,
      });
      continue;
    }

    validPayloads.push(validated.data);
  }

  let createdCount = 0;
  if (commit && validPayloads.length > 0) {
    for (const payload of validPayloads) {
      await createLead(payload, auth, ipAddress);
      createdCount += 1;
    }
    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_LEADS_IMPORTED',
      entityType: 'crm_leads',
      entityId: `IMPORT_${segment}`,
      newValues: { segment, createdCount, duplicateCount: duplicates.length, errorCount: errors.length },
      ipAddress,
    });
  }

  return {
    totalRows: parsed.rows.length,
    validCount: validPayloads.length,
    duplicateCount: duplicates.length,
    errorCount: errors.length,
    createdCount,
    errors: errors.slice(0, 50),
    duplicates: duplicates.slice(0, 50),
  };
}

export async function exportLeadsToExcel(
  auth: AuthContext,
  filter: LeadListFilter,
  ipAddress: string | null,
): Promise<Buffer> {
  const result = await listLeads(auth, { ...filter, page: '1', limit: '100' });
  const rows = result.items.map((item) => ({
    leadCode: sanitizeSpreadsheetCell(item.leadCode),
    segment: item.customerSegment,
    fullName: sanitizeSpreadsheetCell(item.fullName),
    companyName: sanitizeSpreadsheetCell(item.companyName ?? ''),
    phone: sanitizeSpreadsheetCell(item.phone ?? ''),
    email: sanitizeSpreadsheetCell(item.email ?? ''),
    sourceCode: sanitizeSpreadsheetCell(item.sourceCode ?? ''),
    rating: item.rating,
    leadScore: item.leadScore,
    estimatedBudget: item.estimatedBudget ?? 0,
    status: item.status,
    ownerName: sanitizeSpreadsheetCell(item.ownerName ?? ''),
  }));

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_LEADS_EXPORTED',
    entityType: 'crm_leads',
    entityId: 'EXPORT',
    newValues: { filter, rowCount: rows.length },
    ipAddress,
  });

  return buildExcelBuffer(
    rows,
    [
      { header: 'Mã Lead', key: 'leadCode', width: 16 },
      { header: 'Phân khúc', key: 'segment', width: 12 },
      { header: 'Họ tên', key: 'fullName', width: 24 },
      { header: 'Công ty', key: 'companyName', width: 28 },
      { header: 'SĐT', key: 'phone', width: 16 },
      { header: 'Email', key: 'email', width: 26 },
      { header: 'Nguồn', key: 'sourceCode', width: 16 },
      { header: 'Nhiệt độ', key: 'rating', width: 12 },
      { header: 'Điểm', key: 'leadScore', width: 10 },
      { header: 'Ngân sách dự kiến', key: 'estimatedBudget', width: 20 },
      { header: 'Trạng thái', key: 'status', width: 16 },
      { header: 'Phụ trách', key: 'ownerName', width: 22 },
    ],
    { sheetName: 'CRM_Leads' },
  );
}
