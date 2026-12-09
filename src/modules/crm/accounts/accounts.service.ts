import { sql } from 'kysely';
import { getDb, type CrmAccountStatus, type CrmAccountTier, type CrmSegment } from '@/config/database';
import {
  formatCrmCode,
  normalizeContactPhone,
  sanitizeSpreadsheetCell,
} from '@/lib/portable/crm-calculator';
import { buildExcelBuffer } from '@/lib/portable/excel-exporter';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/portable/pagination';
import { wouldCreateCycle } from '@/lib/portable/tree-utils';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { captureEntityVersion } from '@/modules/audit/entity-versions.service';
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
import type {
  CreateAccountInput,
  CreateContactInput,
  TransferAccountOwnerInput,
  UpdateAccountInput,
  UpdateContactInput,
} from '@/modules/crm/accounts/accounts.schema';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import { AppError } from '@/shared/api-response';

export interface AccountListFilter {
  segment?: string | null;
  status?: string | null;
  tier?: string | null;
  ownerUserId?: string | null;
  branchId?: string | null;
  search?: string | null;
  page?: string | null;
  limit?: string | null;
}

export interface AccountListItem {
  id: number;
  accountCode: string;
  branchId: number;
  branchName: string | null;
  parentAccountId: number | null;
  ownerUserId: number;
  ownerName: string | null;
  customerSegment: CrmSegment;
  accountType: 'CORPORATE' | 'INDIVIDUAL';
  name: string;
  shortName: string | null;
  taxCode: string | null;
  industryCode: string | null;
  companySize: string | null;
  tier: CrmAccountTier;
  status: CrmAccountStatus;
  phone: string | null;
  email: string | null;
  zaloId: string | null;
  preferredChannel: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  website: string | null;
  billingAddress: string | null;
  shippingAddress: string | null;
  city: string | null;
  sourceCode: string | null;
  notes: string | null;
  lastActivityAt: string | null;
  version: number;
  isPiiMasked: boolean;
  createdAt: string;
}

export interface ContactItem {
  id: number;
  accountId: number;
  fullName: string;
  salutation: string | null;
  jobTitle: string | null;
  departmentName: string | null;
  buyingRole: string;
  isPrimary: boolean;
  phone: string | null;
  email: string | null;
  zaloId: string | null;
  birthday: string | null;
  doNotContact: boolean;
  notes: string | null;
}

export interface Account360Detail extends AccountListItem {
  parentAccountName: string | null;
  subsidiaries: { id: number; accountCode: string; name: string; status: string }[];
  contacts: ContactItem[];
  metrics: {
    lifetimeValue: number;
    openPipelineValue: number;
    outstandingReceivables: number;
    openDealsCount: number;
    activeContractsCount: number;
    openTicketsCount: number;
  };
  recentDeals: { id: number; dealCode: string; title: string; amount: number; status: string; expectedCloseDate: string | null }[];
  recentQuotes: { id: number; quoteCode: string; title: string; totalAmount: number; status: string; validUntil: string }[];
  recentContracts: { id: number; contractCode: string; title: string; contractValue: number; paidValue: number; status: string; endDate: string | null }[];
  recentActivities: { id: number; activityType: string; subject: string; description: string | null; status: string; dueAt: string | null; createdAt: string }[];
  recentTickets: { id: number; ticketCode: string; subject: string; priority: string; status: string; slaStatus: string; createdAt: string }[];
}

function toDateStr(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  return Number.isFinite(val.getTime()) ? val.toISOString().slice(0, 10) : null;
}

function toIsoStr(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

export async function listAccounts(
  auth: AuthContext,
  filter: AccountListFilter,
): Promise<{ items: AccountListItem[]; meta: PaginationMeta }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const pagination = parsePaginationParams(
    { page: filter.page ?? undefined, limit: filter.limit ?? undefined },
    { maxLimit: 100, defaultLimit: 20 },
  );

  let baseQuery = db
    .selectFrom('crm_accounts as a')
    .leftJoin('branches as b', 'b.id', 'a.branch_id')
    .leftJoin('users as u', 'u.id', 'a.owner_user_id')
    .where('a.deleted_at', 'is', null);

  if (scope.branchIds !== null) {
    baseQuery = baseQuery.where('a.branch_id', 'in', scope.branchIds);
  }
  if (filter.branchId) {
    const reqBranch = Number(filter.branchId);
    if (Number.isInteger(reqBranch) && reqBranch > 0) {
      assertBranchAccess(auth, reqBranch);
      baseQuery = baseQuery.where('a.branch_id', '=', reqBranch);
    }
  }
  if (scope.ownOnly) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([eb('a.owner_user_id', '=', scope.userId), eb('a.created_by', '=', scope.userId)]),
    );
  } else if (scope.departmentIds !== null) {
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        ...(scope.departmentIds!.length > 0
          ? [eb('a.department_id', 'in', scope.departmentIds!)]
          : []),
        eb('a.owner_user_id', '=', scope.userId),
        eb('a.created_by', '=', scope.userId),
      ]),
    );
  }

  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    baseQuery = baseQuery.where('a.customer_segment', '=', filter.segment);
  }
  if (filter.status && ['PROSPECT', 'ACTIVE', 'AT_RISK', 'INACTIVE', 'BLACKLISTED'].includes(filter.status)) {
    baseQuery = baseQuery.where('a.status', '=', filter.status as CrmAccountStatus);
  }
  if (filter.tier && ['STANDARD', 'SILVER', 'GOLD', 'VIP', 'STRATEGIC'].includes(filter.tier)) {
    baseQuery = baseQuery.where('a.tier', '=', filter.tier as CrmAccountTier);
  }
  if (filter.ownerUserId) {
    const oid = Number(filter.ownerUserId);
    if (Number.isInteger(oid) && oid > 0) {
      baseQuery = baseQuery.where('a.owner_user_id', '=', oid);
    }
  }
  if (filter.search?.trim()) {
    const q = `%${filter.search.trim()}%`;
    baseQuery = baseQuery.where((eb) =>
      eb.or([
        eb('a.account_code', 'like', q),
        eb('a.name', 'like', q),
        eb('a.short_name', 'like', q),
        eb('a.tax_code', 'like', q),
        eb('a.phone', 'like', q),
        eb('a.email', 'like', q),
      ]),
    );
  }

  const [countRow, rows] = await Promise.all([
    baseQuery.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    baseQuery
      .select([
        'a.id',
        'a.account_code',
        'a.branch_id',
        'b.name as branch_name',
        'a.parent_account_id',
        'a.owner_user_id',
        'u.full_name as owner_name',
        'a.customer_segment',
        'a.account_type',
        'a.name',
        'a.short_name',
        'a.tax_code',
        'a.industry_code',
        'a.company_size',
        'a.tier',
        'a.status',
        'a.phone',
        'a.email',
        'a.zalo_id',
        'a.preferred_channel',
        'a.date_of_birth',
        'a.gender',
        'a.website',
        'a.billing_address',
        'a.shipping_address',
        'a.city',
        'a.source_code',
        'a.notes',
        'a.last_activity_at',
        'a.version',
        'a.created_at',
      ])
      .orderBy('a.created_at', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const total = Number(countRow?.total ?? 0);
  const items: AccountListItem[] = rows.map((r) => {
    const mask = shouldMaskContactPii(auth, r.owner_user_id);
    const pii = formatContactPii(r.phone, r.email, mask);
    return {
      id: Number(r.id),
      accountCode: r.account_code,
      branchId: Number(r.branch_id),
      branchName: r.branch_name ?? null,
      parentAccountId: r.parent_account_id ? Number(r.parent_account_id) : null,
      ownerUserId: Number(r.owner_user_id),
      ownerName: r.owner_name ?? null,
      customerSegment: r.customer_segment,
      accountType: r.account_type,
      name: r.name,
      shortName: r.short_name ?? null,
      taxCode: r.tax_code ?? null,
      industryCode: r.industry_code ?? null,
      companySize: r.company_size ?? null,
      tier: r.tier,
      status: r.status,
      phone: pii.phone,
      email: pii.email,
      zaloId: mask ? null : (r.zalo_id ?? null),
      preferredChannel: r.preferred_channel ?? null,
      dateOfBirth: toDateStr(r.date_of_birth),
      gender: r.gender ?? null,
      website: r.website ?? null,
      billingAddress: r.billing_address ?? null,
      shippingAddress: r.shipping_address ?? null,
      city: r.city ?? null,
      sourceCode: r.source_code ?? null,
      notes: r.notes ?? null,
      lastActivityAt: toIsoStr(r.last_activity_at),
      version: Number(r.version ?? 1),
      isPiiMasked: pii.isPiiMasked,
      createdAt: toIsoStr(r.created_at) ?? new Date().toISOString(),
    };
  });

  return {
    items,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

export async function getAccountDetail(auth: AuthContext, id: number): Promise<Account360Detail> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const row = await db
    .selectFrom('crm_accounts as a')
    .leftJoin('branches as b', 'b.id', 'a.branch_id')
    .leftJoin('users as u', 'u.id', 'a.owner_user_id')
    .leftJoin('crm_accounts as pa', 'pa.id', 'a.parent_account_id')
    .select([
      'a.id',
      'a.account_code',
      'a.branch_id',
      'b.name as branch_name',
      'a.department_id',
      'a.parent_account_id',
      'pa.name as parent_account_name',
      'a.owner_user_id',
      'u.full_name as owner_name',
      'a.customer_segment',
      'a.account_type',
      'a.name',
      'a.short_name',
      'a.tax_code',
      'a.industry_code',
      'a.company_size',
      'a.tier',
      'a.status',
      'a.phone',
      'a.email',
      'a.zalo_id',
      'a.preferred_channel',
      'a.date_of_birth',
      'a.gender',
      'a.website',
      'a.billing_address',
      'a.shipping_address',
      'a.city',
      'a.source_code',
      'a.notes',
      'a.last_activity_at',
      'a.version',
      'a.created_by',
      'a.created_at',
    ])
    .where('a.id', '=', id)
    .where('a.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy hồ sơ Khách hàng.', 404);
  }

  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(row.branch_id),
    department_id: row.department_id ? Number(row.department_id) : null,
    owner_user_id: Number(row.owner_user_id),
    created_by: row.created_by ? Number(row.created_by) : null,
  });

  const mask = shouldMaskContactPii(auth, row.owner_user_id);
  const pii = formatContactPii(row.phone, row.email, mask);

  const [subsidiaries, contacts, deals, quotes, contracts, activities, tickets] = await Promise.all([
    db
      .selectFrom('crm_accounts')
      .select(['id', 'account_code', 'name', 'status'])
      .where('parent_account_id', '=', id)
      .where('deleted_at', 'is', null)
      .limit(50)
      .execute(),
    db
      .selectFrom('crm_contacts')
      .select([
        'id',
        'account_id',
        'full_name',
        'salutation',
        'job_title',
        'department_name',
        'buying_role',
        'is_primary',
        'phone',
        'email',
        'zalo_id',
        'birthday',
        'do_not_contact',
        'notes',
      ])
      .where('account_id', '=', id)
      .where('deleted_at', 'is', null)
      .orderBy('is_primary', 'desc')
      .orderBy('created_at', 'asc')
      .execute(),
    db
      .selectFrom('crm_deals')
      .select(['id', 'deal_code', 'title', 'amount', 'status', 'expected_close_date'])
      .where('account_id', '=', id)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .limit(20)
      .execute(),
    db
      .selectFrom('crm_quotes')
      .select(['id', 'quote_code', 'title', 'total_amount', 'status', 'valid_until'])
      .where('account_id', '=', id)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .limit(20)
      .execute(),
    db
      .selectFrom('crm_contracts')
      .select(['id', 'contract_code', 'title', 'contract_value', 'paid_value', 'status', 'end_date'])
      .where('account_id', '=', id)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .limit(20)
      .execute(),
    db
      .selectFrom('crm_activities')
      .select(['id', 'activity_type', 'subject', 'description', 'status', 'due_at', 'created_at'])
      .where('account_id', '=', id)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .limit(30)
      .execute(),
    db
      .selectFrom('crm_tickets')
      .select(['id', 'ticket_code', 'subject', 'priority', 'status', 'sla_status', 'created_at'])
      .where('account_id', '=', id)
      .where('deleted_at', 'is', null)
      .orderBy('created_at', 'desc')
      .limit(20)
      .execute(),
  ]);

  let lifetimeValue = 0;
  let outstandingReceivables = 0;
  let activeContractsCount = 0;
  for (const c of contracts) {
    const val = Number(c.contract_value ?? 0);
    const paid = Number(c.paid_value ?? 0);
    if (c.status === 'ACTIVE' || c.status === 'COMPLETED') {
      lifetimeValue += val;
      outstandingReceivables += Math.max(0, val - paid);
    }
    if (c.status === 'ACTIVE') activeContractsCount += 1;
  }

  let openPipelineValue = 0;
  let openDealsCount = 0;
  for (const d of deals) {
    if (d.status === 'OPEN') {
      openPipelineValue += Number(d.amount ?? 0);
      openDealsCount += 1;
    }
  }

  const openTicketsCount = tickets.filter((t) =>
    ['NEW', 'IN_PROGRESS', 'WAITING_CUSTOMER'].includes(t.status),
  ).length;

  return {
    id: Number(row.id),
    accountCode: row.account_code,
    branchId: Number(row.branch_id),
    branchName: row.branch_name ?? null,
    parentAccountId: row.parent_account_id ? Number(row.parent_account_id) : null,
    parentAccountName: row.parent_account_name ?? null,
    ownerUserId: Number(row.owner_user_id),
    ownerName: row.owner_name ?? null,
    customerSegment: row.customer_segment,
    accountType: row.account_type,
    name: row.name,
    shortName: row.short_name ?? null,
    taxCode: row.tax_code ?? null,
    industryCode: row.industry_code ?? null,
    companySize: row.company_size ?? null,
    tier: row.tier,
    status: row.status,
    phone: pii.phone,
    email: pii.email,
    zaloId: mask ? null : (row.zalo_id ?? null),
    preferredChannel: row.preferred_channel ?? null,
    dateOfBirth: toDateStr(row.date_of_birth),
    gender: row.gender ?? null,
    website: row.website ?? null,
    billingAddress: row.billing_address ?? null,
    shippingAddress: row.shipping_address ?? null,
    city: row.city ?? null,
    sourceCode: row.source_code ?? null,
    notes: row.notes ?? null,
    lastActivityAt: toIsoStr(row.last_activity_at),
    version: Number(row.version ?? 1),
    isPiiMasked: pii.isPiiMasked,
    createdAt: toIsoStr(row.created_at) ?? new Date().toISOString(),
    subsidiaries: subsidiaries.map((s) => ({
      id: Number(s.id),
      accountCode: s.account_code,
      name: s.name,
      status: s.status,
    })),
    contacts: contacts.map((c) => {
      const cPii = formatContactPii(c.phone, c.email, mask);
      return {
        id: Number(c.id),
        accountId: Number(c.account_id),
        fullName: c.full_name,
        salutation: c.salutation ?? null,
        jobTitle: c.job_title ?? null,
        departmentName: c.department_name ?? null,
        buyingRole: c.buying_role,
        isPrimary: Number(c.is_primary) === 1,
        phone: cPii.phone,
        email: cPii.email,
        zaloId: mask ? null : (c.zalo_id ?? null),
        birthday: toDateStr(c.birthday),
        doNotContact: Number(c.do_not_contact) === 1,
        notes: c.notes ?? null,
      };
    }),
    metrics: {
      lifetimeValue,
      openPipelineValue,
      outstandingReceivables,
      openDealsCount,
      activeContractsCount,
      openTicketsCount,
    },
    recentDeals: deals.map((d) => ({
      id: Number(d.id),
      dealCode: d.deal_code,
      title: d.title,
      amount: Number(d.amount ?? 0),
      status: d.status,
      expectedCloseDate: toDateStr(d.expected_close_date),
    })),
    recentQuotes: quotes.map((q) => ({
      id: Number(q.id),
      quoteCode: q.quote_code,
      title: q.title,
      totalAmount: Number(q.total_amount ?? 0),
      status: q.status,
      validUntil: toDateStr(q.valid_until) ?? '',
    })),
    recentContracts: contracts.map((c) => ({
      id: Number(c.id),
      contractCode: c.contract_code,
      title: c.title,
      contractValue: Number(c.contract_value ?? 0),
      paidValue: Number(c.paid_value ?? 0),
      status: c.status,
      endDate: toDateStr(c.end_date),
    })),
    recentActivities: activities.map((a) => ({
      id: Number(a.id),
      activityType: a.activity_type,
      subject: a.subject,
      description: a.description ?? null,
      status: a.status,
      dueAt: toIsoStr(a.due_at),
      createdAt: toIsoStr(a.created_at) ?? new Date().toISOString(),
    })),
    recentTickets: tickets.map((t) => ({
      id: Number(t.id),
      ticketCode: t.ticket_code,
      subject: t.subject,
      priority: t.priority,
      status: t.status,
      slaStatus: t.sla_status,
      createdAt: toIsoStr(t.created_at) ?? new Date().toISOString(),
    })),
  };
}

export async function createAccount(
  input: CreateAccountInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<Account360Detail> {
  const db = getDb();
  const branchId = resolveTargetCrmBranchId(auth, input.branchId);
  const ownerUserId = input.ownerUserId ?? auth.userId;
  const isB2B = input.customerSegment === 'B2B';
  const periodKey = String(new Date().getFullYear());

  const newId = await db.transaction().execute(async (trx) => {
    const seq = await nextDocumentSequence(trx, { docType: 'CRM_ACCOUNT', periodKey });
    const accountCode = formatCrmCode('KH', periodKey, seq);

    const res = await trx
      .insertInto('crm_accounts')
      .values({
        account_code: accountCode,
        branch_id: branchId,
        department_id: input.departmentId ?? null,
        parent_account_id: isB2B ? (input.parentAccountId ?? null) : null,
        owner_user_id: ownerUserId,
        customer_segment: input.customerSegment,
        account_type: isB2B ? 'CORPORATE' : 'INDIVIDUAL',
        name: input.name,
        short_name: input.shortName ?? null,
        tax_code: isB2B ? (input.taxCode ?? null) : null,
        industry_code: isB2B ? (input.industryCode ?? null) : null,
        company_size: isB2B ? (input.companySize ?? null) : null,
        tier: input.tier,
        status: input.status,
        phone: input.phone ?? null,
        normalized_phone: normalizeContactPhone(input.phone),
        email: input.email?.trim().toLowerCase() || null,
        zalo_id: input.zaloId ?? null,
        preferred_channel: input.preferredChannel ?? 'PHONE',
        date_of_birth: !isB2B && input.dateOfBirth ? input.dateOfBirth : null,
        gender: !isB2B ? (input.gender ?? null) : null,
        website: isB2B ? (input.website ?? null) : null,
        billing_address: input.billingAddress ?? null,
        shipping_address: input.shippingAddress ?? null,
        city: input.city ?? null,
        source_code: input.sourceCode ?? null,
        notes: input.notes ?? null,
        last_activity_at: new Date(),
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const id = Number(res.insertId);

    // Đối với B2C Cá nhân: tự động tạo Contact 1-1 đồng bộ để dùng ngay trên Deal/Quote/Contract
    if (!isB2B) {
      await trx
        .insertInto('crm_contacts')
        .values({
          account_id: id,
          branch_id: branchId,
          full_name: input.name,
          salutation: null,
          job_title: null,
          department_name: null,
          buying_role: 'DECISION_MAKER',
          is_primary: 1,
          phone: input.phone ?? null,
          normalized_phone: normalizeContactPhone(input.phone),
          email: input.email?.trim().toLowerCase() || null,
          zalo_id: input.zaloId ?? null,
          birthday: input.dateOfBirth || null,
          do_not_contact: 0,
          notes: null,
          created_by: auth.userId,
          updated_by: auth.userId,
          deleted_at: null,
        })
        .execute();
    }

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_ACCOUNT_CREATED',
        entityType: 'crm_accounts',
        entityId: id,
        entityCode: accountCode,
        entityLabel: input.name,
        snapshotBefore: null,
        snapshotAfter: { accountCode, name: input.name, customerSegment: input.customerSegment, tier: input.tier, status: input.status, ownerUserId },
        ipAddress,
      },
      trx,
    );

    return id;
  });

  return getAccountDetail(auth, newId);
}

export async function updateAccount(
  id: number,
  input: UpdateAccountInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<Account360Detail> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const existing = await db
    .selectFrom('crm_accounts')
    .select([
      'id',
      'account_code',
      'branch_id',
      'department_id',
      'parent_account_id',
      'owner_user_id',
      'customer_segment',
      'name',
      'tax_code',
      'tier',
      'status',
      'phone',
      'email',
      'version',
      'created_by',
    ])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy hồ sơ Khách hàng.', 404);
  }
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    department_id: existing.department_id ? Number(existing.department_id) : null,
    owner_user_id: Number(existing.owner_user_id),
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  if (input.version !== undefined && Number(existing.version) !== input.version) {
    throw new AppError('VERSION_CONFLICT', 'Hồ sơ khách hàng vừa được người khác cập nhật. Vui lòng tải lại.', 409);
  }

  if (input.parentAccountId !== undefined && input.parentAccountId !== null) {
    const allNodes = await db
      .selectFrom('crm_accounts')
      .select(['id', 'parent_account_id'])
      .where('deleted_at', 'is', null)
      .execute();
    const cycle = wouldCreateCycle(
      allNodes.map((n) => ({
        id: Number(n.id),
        parentId: n.parent_account_id ? Number(n.parent_account_id) : null,
      })),
      id,
      input.parentAccountId,
    );
    if (cycle) {
      throw new AppError('CYCLE_DETECTED', 'Không thể gắn Công ty mẹ tạo vòng lặp phân cấp.', 400);
    }
  }

  const nextPhone = input.phone !== undefined ? input.phone : existing.phone;
  const nextEmail = input.email !== undefined ? (input.email?.trim().toLowerCase() || null) : existing.email;

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('crm_accounts')
      .set({
        parent_account_id: input.parentAccountId !== undefined ? input.parentAccountId : undefined,
        name: input.name ?? existing.name,
        short_name: input.shortName !== undefined ? input.shortName : undefined,
        tax_code: input.taxCode !== undefined ? input.taxCode : undefined,
        industry_code: input.industryCode !== undefined ? input.industryCode : undefined,
        company_size: input.companySize !== undefined ? input.companySize : undefined,
        tier: input.tier ?? existing.tier,
        status: input.status ?? existing.status,
        phone: nextPhone ?? null,
        normalized_phone: normalizeContactPhone(nextPhone),
        email: nextEmail,
        zalo_id: input.zaloId !== undefined ? input.zaloId : undefined,
        preferred_channel: input.preferredChannel !== undefined ? input.preferredChannel : undefined,
        date_of_birth: input.dateOfBirth !== undefined ? (input.dateOfBirth || null) : undefined,
        gender: input.gender !== undefined ? input.gender : undefined,
        website: input.website !== undefined ? input.website : undefined,
        billing_address: input.billingAddress !== undefined ? input.billingAddress : undefined,
        shipping_address: input.shippingAddress !== undefined ? input.shippingAddress : undefined,
        city: input.city !== undefined ? input.city : undefined,
        notes: input.notes !== undefined ? input.notes : undefined,
        version: Number(existing.version) + 1,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .execute();

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_ACCOUNT_UPDATED',
        entityType: 'crm_accounts',
        entityId: id,
        entityCode: existing.account_code,
        entityLabel: input.name ?? existing.name,
        snapshotBefore: { name: existing.name, tier: existing.tier, status: existing.status, taxCode: existing.tax_code },
        snapshotAfter: { name: input.name ?? existing.name, tier: input.tier ?? existing.tier, status: input.status ?? existing.status, taxCode: input.taxCode ?? existing.tax_code },
        changeReason: input.changeReason ?? null,
        ipAddress,
      },
      trx,
    );
  });

  return getAccountDetail(auth, id);
}

export async function deleteAccount(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const existing = await db
    .selectFrom('crm_accounts')
    .select(['id', 'account_code', 'name', 'branch_id', 'department_id', 'owner_user_id', 'created_by'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Khách hàng.', 404);
  }
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    department_id: existing.department_id ? Number(existing.department_id) : null,
    owner_user_id: Number(existing.owner_user_id),
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  const [openDeal, activeContract] = await Promise.all([
    db
      .selectFrom('crm_deals')
      .select(['id'])
      .where('account_id', '=', id)
      .where('status', '=', 'OPEN')
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
    db
      .selectFrom('crm_contracts')
      .select(['id'])
      .where('account_id', '=', id)
      .where('status', '=', 'ACTIVE')
      .where('deleted_at', 'is', null)
      .executeTakeFirst(),
  ]);

  if (openDeal || activeContract) {
    throw new AppError(
      'ACCOUNT_HAS_ACTIVE_RECORDS',
      'Không thể lưu trữ Khách hàng đang có Cơ hội mở hoặc Hợp đồng còn hiệu lực.',
      409,
    );
  }

  await db
    .updateTable('crm_accounts')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_ACCOUNT_DELETED',
    entityType: 'crm_accounts',
    entityId: String(id),
    oldValues: { accountCode: existing.account_code, name: existing.name },
    ipAddress,
  });
}

export async function transferAccountOwner(
  id: number,
  input: TransferAccountOwnerInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<Account360Detail> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const existing = await db
    .selectFrom('crm_accounts')
    .select(['id', 'account_code', 'name', 'branch_id', 'department_id', 'owner_user_id', 'created_by'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Khách hàng.', 404);
  }
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    department_id: existing.department_id ? Number(existing.department_id) : null,
    owner_user_id: Number(existing.owner_user_id),
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('crm_accounts')
      .set({ owner_user_id: input.newOwnerUserId, updated_by: auth.userId })
      .where('id', '=', id)
      .execute();

    if (input.transferOpenDeals) {
      await trx
        .updateTable('crm_deals')
        .set({ owner_user_id: input.newOwnerUserId, updated_by: auth.userId })
        .where('account_id', '=', id)
        .where('status', '=', 'OPEN')
        .where('deleted_at', 'is', null)
        .execute();
    }

    if (input.transferPlannedActivities) {
      await trx
        .updateTable('crm_activities')
        .set({ assigned_to_user_id: input.newOwnerUserId, updated_by: auth.userId })
        .where('account_id', '=', id)
        .where('status', '=', 'PLANNED')
        .where('deleted_at', 'is', null)
        .execute();
    }

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_ACCOUNT_OWNER_TRANSFERRED',
        entityType: 'crm_accounts',
        entityId: id,
        entityCode: existing.account_code,
        entityLabel: existing.name,
        snapshotBefore: { ownerUserId: Number(existing.owner_user_id) },
        snapshotAfter: { ownerUserId: input.newOwnerUserId },
        changeReason: input.reason,
        ipAddress,
      },
      trx,
    );
  });

  return getAccountDetail(auth, id);
}

export async function createContact(
  input: CreateContactInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ContactItem> {
  const db = getDb();
  const account = await getAccountDetail(auth, input.accountId);

  const newId = await db.transaction().execute(async (trx) => {
    if (input.isPrimary) {
      await trx
        .updateTable('crm_contacts')
        .set({ is_primary: 0, updated_by: auth.userId })
        .where('account_id', '=', input.accountId)
        .where('deleted_at', 'is', null)
        .execute();
    }

    const res = await trx
      .insertInto('crm_contacts')
      .values({
        account_id: input.accountId,
        branch_id: account.branchId,
        full_name: input.fullName,
        salutation: input.salutation ?? null,
        job_title: input.jobTitle ?? null,
        department_name: input.departmentName ?? null,
        buying_role: input.buyingRole,
        is_primary: input.isPrimary ? 1 : 0,
        phone: input.phone ?? null,
        normalized_phone: normalizeContactPhone(input.phone),
        email: input.email?.trim().toLowerCase() || null,
        zalo_id: input.zaloId ?? null,
        birthday: input.birthday || null,
        do_not_contact: input.doNotContact ? 1 : 0,
        notes: input.notes ?? null,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_CONTACT_CREATED',
      entityType: 'crm_contacts',
      entityId: String(res.insertId),
      newValues: { accountId: input.accountId, fullName: input.fullName, buyingRole: input.buyingRole },
      ipAddress,
      trx,
    });

    return Number(res.insertId);
  });

  const refreshed = await getAccountDetail(auth, input.accountId);
  const found = refreshed.contacts.find((c) => c.id === newId);
  if (!found) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy người liên hệ vừa tạo.', 404);
  }
  return found;
}

export async function updateContact(
  id: number,
  input: UpdateContactInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ContactItem> {
  const db = getDb();
  const existing = await db
    .selectFrom('crm_contacts')
    .select(['id', 'account_id', 'branch_id', 'phone', 'email'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy người liên hệ.', 404);
  }
  await getAccountDetail(auth, Number(existing.account_id));

  await db.transaction().execute(async (trx) => {
    if (input.isPrimary) {
      await trx
        .updateTable('crm_contacts')
        .set({ is_primary: 0, updated_by: auth.userId })
        .where('account_id', '=', Number(existing.account_id))
        .where('id', '!=', id)
        .where('deleted_at', 'is', null)
        .execute();
    }

    const nextPhone = input.phone !== undefined ? input.phone : existing.phone;
    await trx
      .updateTable('crm_contacts')
      .set({
        full_name: input.fullName,
        salutation: input.salutation !== undefined ? input.salutation : undefined,
        job_title: input.jobTitle !== undefined ? input.jobTitle : undefined,
        department_name: input.departmentName !== undefined ? input.departmentName : undefined,
        buying_role: input.buyingRole,
        is_primary: input.isPrimary !== undefined ? (input.isPrimary ? 1 : 0) : undefined,
        phone: input.phone !== undefined ? input.phone : undefined,
        normalized_phone: input.phone !== undefined ? normalizeContactPhone(nextPhone) : undefined,
        email: input.email !== undefined ? (input.email?.trim().toLowerCase() || null) : undefined,
        zalo_id: input.zaloId !== undefined ? input.zaloId : undefined,
        birthday: input.birthday !== undefined ? (input.birthday || null) : undefined,
        do_not_contact: input.doNotContact !== undefined ? (input.doNotContact ? 1 : 0) : undefined,
        notes: input.notes !== undefined ? input.notes : undefined,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .execute();

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_CONTACT_UPDATED',
      entityType: 'crm_contacts',
      entityId: String(id),
      newValues: { fullName: input.fullName, buyingRole: input.buyingRole },
      ipAddress,
      trx,
    });
  });

  const refreshed = await getAccountDetail(auth, Number(existing.account_id));
  const found = refreshed.contacts.find((c) => c.id === id);
  if (!found) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy người liên hệ.', 404);
  }
  return found;
}

export async function deleteContact(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  const existing = await db
    .selectFrom('crm_contacts')
    .select(['id', 'account_id', 'full_name'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy người liên hệ.', 404);
  }
  await getAccountDetail(auth, Number(existing.account_id));

  await db
    .updateTable('crm_contacts')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_CONTACT_DELETED',
    entityType: 'crm_contacts',
    entityId: String(id),
    oldValues: { fullName: existing.full_name },
    ipAddress,
  });
}

export async function exportAccountsToExcel(
  auth: AuthContext,
  filter: AccountListFilter,
  ipAddress: string | null,
): Promise<Buffer> {
  const result = await listAccounts(auth, { ...filter, page: '1', limit: '100' });
  const rows = result.items.map((a) => ({
    accountCode: sanitizeSpreadsheetCell(a.accountCode),
    segment: a.customerSegment,
    name: sanitizeSpreadsheetCell(a.name),
    taxCode: sanitizeSpreadsheetCell(a.taxCode ?? ''),
    tier: a.tier,
    status: a.status,
    phone: sanitizeSpreadsheetCell(a.phone ?? ''),
    email: sanitizeSpreadsheetCell(a.email ?? ''),
    city: sanitizeSpreadsheetCell(a.city ?? ''),
    ownerName: sanitizeSpreadsheetCell(a.ownerName ?? ''),
  }));

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_ACCOUNTS_EXPORTED',
    entityType: 'crm_accounts',
    entityId: 'EXPORT',
    newValues: { filter, rowCount: rows.length },
    ipAddress,
  });

  return buildExcelBuffer(
    rows,
    [
      { header: 'Mã KH', key: 'accountCode', width: 16 },
      { header: 'Phân khúc', key: 'segment', width: 12 },
      { header: 'Tên Khách hàng', key: 'name', width: 32 },
      { header: 'MST', key: 'taxCode', width: 16 },
      { header: 'Phân hạng', key: 'tier', width: 14 },
      { header: 'Trạng thái', key: 'status', width: 14 },
      { header: 'SĐT', key: 'phone', width: 16 },
      { header: 'Email', key: 'email', width: 26 },
      { header: 'Tỉnh/Thành', key: 'city', width: 18 },
      { header: 'Phụ trách', key: 'ownerName', width: 22 },
    ],
    { sheetName: 'CRM_Accounts' },
  );
}
