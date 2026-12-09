import { sql } from 'kysely';
import { getDb, type CrmQuoteStatus, type CrmSegment } from '@/config/database';
import {
  calculateQuoteTotals,
  canTransitionQuoteStatus,
  formatCrmCode,
} from '@/lib/portable/crm-calculator';
import { formatVND } from '@/lib/portable/currency-utils';
import { getCalendarYearBounds, parseOptionalYearParam } from '@/lib/portable/fiscal-year-utils';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/portable/pagination';
import { amountToEnglishWords, amountToVietnameseWords } from '@/lib/portable/payment-calculator';
import { buildStructuredPdfDocument, generatePdfBuffer } from '@/lib/portable/pdf-generator';
import {
  createApprovalRequest,
  notifyApprovalRequestCreated,
} from '@/modules/approvals/approvals.service';
import { ensureApprovalHooksRegistered } from '@/modules/approvals/register-module-hooks';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { captureEntityVersion } from '@/modules/audit/entity-versions.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import {
  assertCrmRecordReadable,
  canViewCrmMargin,
  resolveCrmScope,
  resolveTargetCrmBranchId,
} from '@/modules/crm/crm-access';
import {
  CRM_MODULE_CODE,
  CRM_QUOTE_ENTITY_TYPE,
  CRM_QUOTE_WORKFLOW_L1,
} from '@/modules/crm/crm.constants';
import { evaluateCrmApprovalPolicyFromDb } from '@/modules/crm/policies/approval-policies.service';
import type {
  CreateProductInput,
  CreateQuoteInput,
  QuoteStatusActionInput,
  UpdateProductInput,
} from '@/modules/crm/quotes/quotes.schema';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import { AppError } from '@/shared/api-response';

export interface ProductDto {
  id: number;
  sku: string;
  name: string;
  nameEn: string | null;
  categoryName: string;
  applicableSegment: 'ALL' | 'B2B' | 'B2C';
  billingCycle: 'ONE_TIME' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  unit: string;
  unitPrice: number;
  costPrice?: number | null;
  defaultTaxRate: number;
  description: string | null;
  isActive: boolean;
}

export interface QuoteItemDto {
  id: number;
  productId: number | null;
  lineNo: number;
  itemName: string;
  categoryName: string | null;
  description: string | null;
  unit: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
  costPriceSnapshot?: number;
}

export interface QuoteDetailDto {
  id: number;
  quoteCode: string;
  quoteGroupCode: string;
  versionNo: number;
  branchId: number;
  customerSegment: CrmSegment;
  accountId: number;
  accountName: string;
  accountTaxCode: string | null;
  accountAddress: string | null;
  contactId: number | null;
  dealId: number | null;
  ownerUserId: number;
  ownerName: string | null;
  title: string;
  status: CrmQuoteStatus;
  issueDate: string;
  validUntil: string;
  subtotalAmount: number;
  lineDiscountTotal: number;
  extraDiscountPercent: number;
  extraDiscountAmount: number;
  effectiveDiscountPercent: number;
  taxAmount: number;
  totalAmount: number;
  totalCostAmount?: number;
  grossMarginAmount?: number;
  grossMarginPercent?: number;
  paymentTerms: string | null;
  deliveryTerms: string | null;
  notes: string | null;
  matchedPolicyCode: string | null;
  approvalRequestId: number | null;
  rejectionReason: string | null;
  version: number;
  items: QuoteItemDto[];
  createdAt: string;
}

function toDateStr(d: Date | string | null | undefined): string {
  if (!d) return '';
  if (typeof d === 'string') return d.slice(0, 10);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : '';
}

export async function listProducts(
  auth: AuthContext,
  filter: { segment?: string | null; category?: string | null; search?: string | null; activeOnly?: boolean },
): Promise<ProductDto[]> {
  const db = getDb();
  const showMargin = canViewCrmMargin(auth);

  let q = db
    .selectFrom('crm_products')
    .select([
      'id',
      'sku',
      'name',
      'name_en',
      'category_name',
      'applicable_segment',
      'billing_cycle',
      'unit',
      'unit_price',
      'cost_price',
      'default_tax_rate',
      'description',
      'is_active',
    ])
    .where('deleted_at', 'is', null);

  if (filter.activeOnly !== false) {
    q = q.where('is_active', '=', 1);
  }
  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    q = q.where((eb) =>
      eb.or([eb('applicable_segment', '=', 'ALL'), eb('applicable_segment', '=', filter.segment as 'B2B' | 'B2C')]),
    );
  }
  if (filter.category?.trim()) {
    q = q.where('category_name', '=', filter.category.trim());
  }
  if (filter.search?.trim()) {
    const s = `%${filter.search.trim()}%`;
    q = q.where((eb) => eb.or([eb('sku', 'like', s), eb('name', 'like', s), eb('name_en', 'like', s)]));
  }

  const rows = await q.orderBy('category_name', 'asc').orderBy('name', 'asc').limit(200).execute();
  return rows.map((r) => {
    const base: ProductDto = {
      id: Number(r.id),
      sku: r.sku,
      name: r.name,
      nameEn: r.name_en ?? null,
      categoryName: r.category_name,
      applicableSegment: r.applicable_segment,
      billingCycle: r.billing_cycle,
      unit: r.unit,
      unitPrice: Number(r.unit_price),
      defaultTaxRate: Number(r.default_tax_rate),
      description: r.description ?? null,
      isActive: Number(r.is_active) === 1,
    };
    if (showMargin) {
      base.costPrice = r.cost_price !== null ? Number(r.cost_price) : null;
    }
    return base;
  });
}

export async function createProduct(
  input: CreateProductInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ProductDto> {
  const db = getDb();
  const res = await db
    .insertInto('crm_products')
    .values({
      sku: input.sku,
      name: input.name,
      name_en: input.nameEn ?? null,
      category_name: input.categoryName,
      applicable_segment: input.applicableSegment,
      billing_cycle: input.billingCycle,
      unit: input.unit,
      unit_price: input.unitPrice,
      cost_price: input.costPrice ?? null,
      default_tax_rate: input.defaultTaxRate,
      description: input.description ?? null,
      is_active: input.isActive ? 1 : 0,
      created_by: auth.userId,
      updated_by: auth.userId,
      deleted_at: null,
    })
    .executeTakeFirstOrThrow();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_PRODUCT_CREATED',
    entityType: 'crm_products',
    entityId: String(res.insertId),
    newValues: { sku: input.sku, name: input.name, unitPrice: input.unitPrice },
    ipAddress,
  });

  const all = await listProducts(auth, { activeOnly: false });
  const found = all.find((p) => p.id === Number(res.insertId));
  if (!found) throw new AppError('NOT_FOUND', 'Không tìm thấy sản phẩm vừa tạo.', 404);
  return found;
}

export async function updateProduct(
  id: number,
  input: UpdateProductInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ProductDto> {
  const db = getDb();
  await db
    .updateTable('crm_products')
    .set({
      sku: input.sku,
      name: input.name,
      name_en: input.nameEn !== undefined ? input.nameEn : undefined,
      category_name: input.categoryName,
      applicable_segment: input.applicableSegment,
      billing_cycle: input.billingCycle,
      unit: input.unit,
      unit_price: input.unitPrice,
      cost_price: input.costPrice !== undefined ? input.costPrice : undefined,
      default_tax_rate: input.defaultTaxRate,
      description: input.description !== undefined ? input.description : undefined,
      is_active: input.isActive !== undefined ? (input.isActive ? 1 : 0) : undefined,
      updated_by: auth.userId,
    })
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_PRODUCT_UPDATED',
    entityType: 'crm_products',
    entityId: String(id),
    newValues: input as Record<string, unknown>,
    ipAddress,
  });

  const all = await listProducts(auth, { activeOnly: false });
  const found = all.find((p) => p.id === id);
  if (!found) throw new AppError('NOT_FOUND', 'Không tìm thấy sản phẩm.', 404);
  return found;
}

export async function deleteProduct(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  await db
    .updateTable('crm_products')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_PRODUCT_DELETED',
    entityType: 'crm_products',
    entityId: String(id),
    ipAddress,
  });
}

export async function listQuotes(
  auth: AuthContext,
  filter: {
    segment?: string | null;
    status?: string | null;
    accountId?: string | null;
    dealId?: string | null;
    branchId?: string | null;
    year?: string | null;
    search?: string | null;
    page?: string | null;
    limit?: string | null;
  },
): Promise<{ items: Omit<QuoteDetailDto, 'items'>[]; meta: PaginationMeta }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const showMargin = canViewCrmMargin(auth);
  const pagination = parsePaginationParams(
    { page: filter.page ?? undefined, limit: filter.limit ?? undefined },
    { maxLimit: 100, defaultLimit: 20 },
  );

  const year = parseOptionalYearParam(filter.year);
  const yearBounds = year ? getCalendarYearBounds(year) : null;

  let q = db
    .selectFrom('crm_quotes as qt')
    .innerJoin('crm_accounts as a', 'a.id', 'qt.account_id')
    .leftJoin('users as u', 'u.id', 'qt.owner_user_id')
    .where('qt.deleted_at', 'is', null);

  if (scope.branchIds !== null) {
    q = q.where('qt.branch_id', 'in', scope.branchIds);
  }
  if (filter.branchId) {
    const bid = Number(filter.branchId);
    if (Number.isInteger(bid) && bid > 0) {
      assertBranchAccess(auth, bid);
      q = q.where('qt.branch_id', '=', bid);
    }
  }
  if (scope.ownOnly) {
    q = q.where((eb) =>
      eb.or([eb('qt.owner_user_id', '=', scope.userId), eb('qt.created_by', '=', scope.userId)]),
    );
  } else if (scope.departmentIds !== null) {
    q = q.where((eb) =>
      eb.or([
        ...(scope.departmentIds!.length > 0 ? [eb('qt.department_id', 'in', scope.departmentIds!)] : []),
        eb('qt.owner_user_id', '=', scope.userId),
        eb('qt.created_by', '=', scope.userId),
      ]),
    );
  }

  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    q = q.where('qt.customer_segment', '=', filter.segment);
  }
  if (filter.status) {
    q = q.where('qt.status', '=', filter.status as CrmQuoteStatus);
  }
  if (filter.accountId && Number(filter.accountId) > 0) {
    q = q.where('qt.account_id', '=', Number(filter.accountId));
  }
  if (filter.dealId && Number(filter.dealId) > 0) {
    q = q.where('qt.deal_id', '=', Number(filter.dealId));
  }
  if (yearBounds) {
    q = q
      .where('qt.created_at', '>=', yearBounds.startUtc)
      .where('qt.created_at', '<=', yearBounds.endUtc);
  }
  if (filter.search?.trim()) {
    const s = `%${filter.search.trim()}%`;
    q = q.where((eb) => eb.or([eb('qt.quote_code', 'like', s), eb('qt.title', 'like', s), eb('a.name', 'like', s)]));
  }

  const [countRow, rows] = await Promise.all([
    q.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    q
      .select([
        'qt.id',
        'qt.quote_code',
        'qt.quote_group_code',
        'qt.version_no',
        'qt.branch_id',
        'qt.customer_segment',
        'qt.account_id',
        'a.name as account_name',
        'a.tax_code as account_tax_code',
        'a.billing_address as account_address',
        'qt.contact_id',
        'qt.deal_id',
        'qt.owner_user_id',
        'u.full_name as owner_name',
        'qt.title',
        'qt.status',
        'qt.issue_date',
        'qt.valid_until',
        'qt.subtotal_amount',
        'qt.line_discount_total',
        'qt.extra_discount_percent',
        'qt.extra_discount_amount',
        'qt.effective_discount_percent',
        'qt.tax_amount',
        'qt.total_amount',
        'qt.total_cost_amount',
        'qt.payment_terms',
        'qt.delivery_terms',
        'qt.notes',
        'qt.matched_policy_code',
        'qt.approval_request_id',
        'qt.rejection_reason',
        'qt.version',
        'qt.created_at',
      ])
      .orderBy('qt.created_at', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const items = rows.map((r) => {
    const netRev = Math.max(0, Number(r.subtotal_amount) - Number(r.line_discount_total) - Number(r.extra_discount_amount));
    const cost = Number(r.total_cost_amount ?? 0);
    const base: Omit<QuoteDetailDto, 'items'> = {
      id: Number(r.id),
      quoteCode: r.quote_code,
      quoteGroupCode: r.quote_group_code,
      versionNo: Number(r.version_no),
      branchId: Number(r.branch_id),
      customerSegment: r.customer_segment,
      accountId: Number(r.account_id),
      accountName: r.account_name,
      accountTaxCode: r.account_tax_code ?? null,
      accountAddress: r.account_address ?? null,
      contactId: r.contact_id ? Number(r.contact_id) : null,
      dealId: r.deal_id ? Number(r.deal_id) : null,
      ownerUserId: Number(r.owner_user_id),
      ownerName: r.owner_name ?? null,
      title: r.title,
      status: r.status,
      issueDate: toDateStr(r.issue_date),
      validUntil: toDateStr(r.valid_until),
      subtotalAmount: Number(r.subtotal_amount),
      lineDiscountTotal: Number(r.line_discount_total),
      extraDiscountPercent: Number(r.extra_discount_percent),
      extraDiscountAmount: Number(r.extra_discount_amount),
      effectiveDiscountPercent: Number(r.effective_discount_percent),
      taxAmount: Number(r.tax_amount),
      totalAmount: Number(r.total_amount),
      paymentTerms: r.payment_terms ?? null,
      deliveryTerms: r.delivery_terms ?? null,
      notes: r.notes ?? null,
      matchedPolicyCode: r.matched_policy_code ?? null,
      approvalRequestId: r.approval_request_id ? Number(r.approval_request_id) : null,
      rejectionReason: r.rejection_reason ?? null,
      version: Number(r.version ?? 1),
      createdAt: (r.created_at instanceof Date ? r.created_at : new Date(r.created_at)).toISOString(),
    };
    if (showMargin) {
      base.totalCostAmount = cost;
      base.grossMarginAmount = Math.round((netRev - cost) * 100) / 100;
      base.grossMarginPercent = netRev > 0 ? Math.round(((netRev - cost) / netRev) * 10000) / 100 : 0;
    }
    return base;
  });

  return {
    items,
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getQuoteDetail(auth: AuthContext, id: number): Promise<QuoteDetailDto> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const showMargin = canViewCrmMargin(auth);

  const row = await db
    .selectFrom('crm_quotes as qt')
    .innerJoin('crm_accounts as a', 'a.id', 'qt.account_id')
    .leftJoin('users as u', 'u.id', 'qt.owner_user_id')
    .select([
      'qt.id',
      'qt.quote_code',
      'qt.quote_group_code',
      'qt.version_no',
      'qt.branch_id',
      'qt.department_id',
      'qt.customer_segment',
      'qt.account_id',
      'a.name as account_name',
      'a.tax_code as account_tax_code',
      'a.billing_address as account_address',
      'qt.contact_id',
      'qt.deal_id',
      'qt.owner_user_id',
      'u.full_name as owner_name',
      'qt.title',
      'qt.status',
      'qt.issue_date',
      'qt.valid_until',
      'qt.subtotal_amount',
      'qt.line_discount_total',
      'qt.extra_discount_percent',
      'qt.extra_discount_amount',
      'qt.effective_discount_percent',
      'qt.tax_amount',
      'qt.total_amount',
      'qt.total_cost_amount',
      'qt.payment_terms',
      'qt.delivery_terms',
      'qt.notes',
      'qt.matched_policy_code',
      'qt.approval_request_id',
      'qt.rejection_reason',
      'qt.version',
      'qt.created_by',
      'qt.created_at',
    ])
    .where('qt.id', '=', id)
    .where('qt.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!row) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy Báo giá.', 404);
  }
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(row.branch_id),
    department_id: row.department_id ? Number(row.department_id) : null,
    owner_user_id: Number(row.owner_user_id),
    created_by: row.created_by ? Number(row.created_by) : null,
  });

  const itemRows = await db
    .selectFrom('crm_quote_items')
    .select([
      'id',
      'product_id',
      'line_no',
      'item_name',
      'category_name',
      'description',
      'unit',
      'quantity',
      'unit_price',
      'cost_price_snapshot',
      'discount_percent',
      'discount_amount',
      'tax_rate',
      'tax_amount',
      'line_total',
    ])
    .where('quote_id', '=', id)
    .orderBy('line_no', 'asc')
    .execute();

  const netRev = Math.max(0, Number(row.subtotal_amount) - Number(row.line_discount_total) - Number(row.extra_discount_amount));
  const cost = Number(row.total_cost_amount ?? 0);

  const dto: QuoteDetailDto = {
    id: Number(row.id),
    quoteCode: row.quote_code,
    quoteGroupCode: row.quote_group_code,
    versionNo: Number(row.version_no),
    branchId: Number(row.branch_id),
    customerSegment: row.customer_segment,
    accountId: Number(row.account_id),
    accountName: row.account_name,
    accountTaxCode: row.account_tax_code ?? null,
    accountAddress: row.account_address ?? null,
    contactId: row.contact_id ? Number(row.contact_id) : null,
    dealId: row.deal_id ? Number(row.deal_id) : null,
    ownerUserId: Number(row.owner_user_id),
    ownerName: row.owner_name ?? null,
    title: row.title,
    status: row.status,
    issueDate: toDateStr(row.issue_date),
    validUntil: toDateStr(row.valid_until),
    subtotalAmount: Number(row.subtotal_amount),
    lineDiscountTotal: Number(row.line_discount_total),
    extraDiscountPercent: Number(row.extra_discount_percent),
    extraDiscountAmount: Number(row.extra_discount_amount),
    effectiveDiscountPercent: Number(row.effective_discount_percent),
    taxAmount: Number(row.tax_amount),
    totalAmount: Number(row.total_amount),
    paymentTerms: row.payment_terms ?? null,
    deliveryTerms: row.delivery_terms ?? null,
    notes: row.notes ?? null,
    matchedPolicyCode: row.matched_policy_code ?? null,
    approvalRequestId: row.approval_request_id ? Number(row.approval_request_id) : null,
    rejectionReason: row.rejection_reason ?? null,
    version: Number(row.version ?? 1),
    createdAt: (row.created_at instanceof Date ? row.created_at : new Date(row.created_at)).toISOString(),
    items: itemRows.map((it) => {
      const mapped: QuoteItemDto = {
        id: Number(it.id),
        productId: it.product_id ? Number(it.product_id) : null,
        lineNo: Number(it.line_no),
        itemName: it.item_name,
        categoryName: it.category_name ?? null,
        description: it.description ?? null,
        unit: it.unit,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unit_price),
        discountPercent: Number(it.discount_percent),
        discountAmount: Number(it.discount_amount),
        taxRate: Number(it.tax_rate),
        taxAmount: Number(it.tax_amount),
        lineTotal: Number(it.line_total),
      };
      if (showMargin) {
        mapped.costPriceSnapshot = Number(it.cost_price_snapshot ?? 0);
      }
      return mapped;
    }),
  };

  if (showMargin) {
    dto.totalCostAmount = cost;
    dto.grossMarginAmount = Math.round((netRev - cost) * 100) / 100;
    dto.grossMarginPercent = netRev > 0 ? Math.round(((netRev - cost) / netRev) * 10000) / 100 : 0;
  }

  return dto;
}

export async function createQuote(
  input: CreateQuoteInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<QuoteDetailDto> {
  const db = getDb();
  const branchId = resolveTargetCrmBranchId(auth, input.branchId);
  const acc = await db
    .selectFrom('crm_accounts')
    .select(['id', 'branch_id', 'customer_segment', 'department_id'])
    .where('id', '=', input.accountId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!acc) throw new AppError('ACCOUNT_NOT_FOUND', 'Không tìm thấy Khách hàng.', 404);
  assertBranchAccess(auth, Number(acc.branch_id));

  // Snapshot cost price from catalog if productId provided
  const productIds = input.items.map((i) => i.productId).filter((v): v is number => Boolean(v));
  const productMap = new Map<number, { costPrice: number; categoryName: string }>();
  if (productIds.length > 0) {
    const prods = await db
      .selectFrom('crm_products')
      .select(['id', 'cost_price', 'category_name'])
      .where('id', 'in', productIds)
      .execute();
    for (const p of prods) {
      productMap.set(Number(p.id), {
        costPrice: Number(p.cost_price ?? 0),
        categoryName: p.category_name,
      });
    }
  }

  const computed = calculateQuoteTotals(
    input.items.map((it) => ({
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      costPrice: it.productId ? (productMap.get(it.productId)?.costPrice ?? 0) : 0,
      discountPercent: it.discountPercent,
      taxRate: it.taxRate,
    })),
    input.extraDiscountPercent,
  );

  const periodKey = String(new Date().getFullYear());

  const newId = await db.transaction().execute(async (trx) => {
    const seq = await nextDocumentSequence(trx, { docType: 'CRM_QUOTE', periodKey });
    const quoteCode = formatCrmCode('BG', periodKey, seq);

    const res = await trx
      .insertInto('crm_quotes')
      .values({
        quote_code: quoteCode,
        quote_group_code: quoteCode,
        version_no: 1,
        branch_id: branchId,
        department_id: acc.department_id ? Number(acc.department_id) : null,
        customer_segment: acc.customer_segment,
        account_id: input.accountId,
        contact_id: input.contactId ?? null,
        deal_id: input.dealId ?? null,
        owner_user_id: auth.userId,
        title: input.title,
        status: 'DRAFT',
        issue_date: input.issueDate,
        valid_until: input.validUntil,
        subtotal_amount: computed.subtotalAmount,
        line_discount_total: computed.lineDiscountTotal,
        extra_discount_percent: computed.extraDiscountPercent,
        extra_discount_amount: computed.extraDiscountAmount,
        effective_discount_percent: computed.effectiveDiscountPercent,
        tax_amount: computed.taxAmount,
        total_amount: computed.totalAmount,
        total_cost_amount: computed.totalCostAmount,
        payment_terms: input.paymentTerms ?? null,
        delivery_terms: input.deliveryTerms ?? null,
        notes: input.notes ?? null,
        matched_policy_code: null,
        approval_request_id: null,
        approved_at: null,
        sent_at: null,
        accepted_at: null,
        rejection_reason: null,
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const quoteId = Number(res.insertId);
    for (let i = 0; i < input.items.length; i++) {
      const it = input.items[i]!;
      const comp = computed.lines[i]!;
      const cat = it.categoryName || (it.productId ? productMap.get(it.productId)?.categoryName : null) || null;
      await trx
        .insertInto('crm_quote_items')
        .values({
          quote_id: quoteId,
          product_id: it.productId ?? null,
          line_no: i + 1,
          item_name: it.itemName,
          category_name: cat,
          description: it.description ?? null,
          unit: it.unit,
          quantity: it.quantity,
          unit_price: it.unitPrice,
          cost_price_snapshot: it.productId ? (productMap.get(it.productId)?.costPrice ?? 0) : 0,
          discount_percent: it.discountPercent,
          discount_amount: comp.discountAmount,
          tax_rate: it.taxRate,
          tax_amount: comp.taxAmount,
          line_total: comp.lineTotal,
        })
        .execute();
    }

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: 'CRM_QUOTE_CREATED',
        entityType: 'crm_quotes',
        entityId: quoteId,
        entityCode: quoteCode,
        entityLabel: input.title,
        snapshotBefore: null,
        snapshotAfter: {
          quoteCode,
          customerSegment: acc.customer_segment,
          totalAmount: computed.totalAmount,
          effectiveDiscountPercent: computed.effectiveDiscountPercent,
        },
        ipAddress,
      },
      trx,
    );

    return quoteId;
  });

  return getQuoteDetail(auth, newId);
}

/**
 * Gửi duyệt hoặc tự phát hành Báo giá dựa trên Chính sách Ngưỡng duyệt Động (`crm_approval_policies`).
 */
export async function submitQuote(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ quote: QuoteDetailDto; policyDecision: string; matchedPolicyCode: string | null }> {
  ensureApprovalHooksRegistered();
  const db = getDb();
  const quote = await getQuoteDetail(auth, id);

  if (quote.status !== 'DRAFT' && quote.status !== 'REJECTED') {
    throw new AppError('INVALID_STATE', 'Chỉ có thể gửi duyệt Báo giá ở trạng thái Nháp hoặc Bị từ chối.', 400);
  }

  const categories = Array.from(
    new Set(quote.items.map((i) => i.categoryName).filter((c): c is string => Boolean(c))),
  );
  const decision = await evaluateCrmApprovalPolicyFromDb({
    policyType: 'QUOTE_DISCOUNT',
    customerSegment: quote.customerSegment,
    branchId: quote.branchId,
    productCategories: categories,
    discountPercent: quote.effectiveDiscountPercent,
    totalAmount: quote.totalAmount,
  });

  if (decision.action === 'BLOCK') {
    throw new AppError(
      'POLICY_BLOCKED',
      `Báo giá bị chặn theo chính sách "${decision.matchedPolicyName ?? decision.matchedPolicyCode}". Vui lòng điều chỉnh mức chiết khấu.`,
      403,
    );
  }

  let approvalRequestId: number | null = null;

  await db.transaction().execute(async (trx) => {
    if (decision.action === 'AUTO_APPROVE') {
      await trx
        .updateTable('crm_quotes')
        .set({
          status: 'APPROVED',
          matched_policy_code: decision.matchedPolicyCode,
          approved_at: new Date(),
          version: quote.version + 1,
          updated_by: auth.userId,
        })
        .where('id', '=', id)
        .execute();
    } else {
      const reqType = decision.workflowRequestType || CRM_QUOTE_WORKFLOW_L1;
      const appRes = await createApprovalRequest(
        {
          moduleCode: CRM_MODULE_CODE,
          requestType: reqType,
          entityType: CRM_QUOTE_ENTITY_TYPE,
          entityId: id,
          branchId: quote.branchId,
          requesterId: auth.userId,
          title: `Duyệt Báo giá ${quote.quoteCode} — ${quote.accountName}`,
          summary: `Phân khúc ${quote.customerSegment} · Giá trị ${formatVND(quote.totalAmount)} · Chiết khấu ${quote.effectiveDiscountPercent}%`,
          evalContext: { amount: quote.totalAmount },
        },
        trx,
      );
      approvalRequestId = appRes.approvalRequestId;

      await trx
        .updateTable('crm_quotes')
        .set({
          status: 'PENDING_APPROVAL',
          matched_policy_code: decision.matchedPolicyCode,
          approval_request_id: approvalRequestId,
          version: quote.version + 1,
          updated_by: auth.userId,
        })
        .where('id', '=', id)
        .execute();
    }

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: decision.action === 'AUTO_APPROVE' ? 'CRM_QUOTE_AUTO_APPROVED' : 'CRM_QUOTE_SUBMITTED',
        entityType: 'crm_quotes',
        entityId: id,
        entityCode: quote.quoteCode,
        entityLabel: quote.title,
        snapshotBefore: { status: quote.status },
        snapshotAfter: {
          status: decision.action === 'AUTO_APPROVE' ? 'APPROVED' : 'PENDING_APPROVAL',
          matchedPolicyCode: decision.matchedPolicyCode,
        },
        ipAddress,
      },
      trx,
    );
  });

  if (approvalRequestId) {
    await notifyApprovalRequestCreated(approvalRequestId).catch(() => undefined);
  }

  return {
    quote: await getQuoteDetail(auth, id),
    policyDecision: decision.action,
    matchedPolicyCode: decision.matchedPolicyCode,
  };
}

export async function changeQuoteStatus(
  id: number,
  input: QuoteStatusActionInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<QuoteDetailDto> {
  const db = getDb();
  const quote = await getQuoteDetail(auth, id);
  if (!canTransitionQuoteStatus(quote.status, input.status)) {
    throw new AppError('INVALID_TRANSITION', `Không thể chuyển trạng thái Báo giá từ ${quote.status} sang ${input.status}.`, 400);
  }

  await db
    .updateTable('crm_quotes')
    .set({
      status: input.status,
      sent_at: input.status === 'SENT' ? new Date() : undefined,
      accepted_at: input.status === 'ACCEPTED' ? new Date() : undefined,
      version: quote.version + 1,
      updated_by: auth.userId,
    })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: `CRM_QUOTE_${input.status}`,
    entityType: 'crm_quotes',
    entityId: String(id),
    oldValues: { status: quote.status },
    newValues: { status: input.status, note: input.note },
    ipAddress,
  });

  return getQuoteDetail(auth, id);
}

export async function reviseQuote(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<QuoteDetailDto> {
  const db = getDb();
  const source = await getQuoteDetail(auth, id);

  const newId = await db.transaction().execute(async (trx) => {
    const nextVersion = source.versionNo + 1;
    const nextCode = `${source.quoteGroupCode}-v${nextVersion}`;

    await trx
      .updateTable('crm_quotes')
      .set({ status: 'SUPERSEDED', updated_by: auth.userId })
      .where('id', '=', id)
      .execute();

    const res = await trx
      .insertInto('crm_quotes')
      .values({
        quote_code: nextCode,
        quote_group_code: source.quoteGroupCode,
        version_no: nextVersion,
        branch_id: source.branchId,
        department_id: null,
        customer_segment: source.customerSegment,
        account_id: source.accountId,
        contact_id: source.contactId,
        deal_id: source.dealId,
        owner_user_id: auth.userId,
        title: source.title,
        status: 'DRAFT',
        issue_date: new Date().toISOString().slice(0, 10),
        valid_until: source.validUntil,
        subtotal_amount: source.subtotalAmount,
        line_discount_total: source.lineDiscountTotal,
        extra_discount_percent: source.extraDiscountPercent,
        extra_discount_amount: source.extraDiscountAmount,
        effective_discount_percent: source.effectiveDiscountPercent,
        tax_amount: source.taxAmount,
        total_amount: source.totalAmount,
        total_cost_amount: source.totalCostAmount ?? 0,
        payment_terms: source.paymentTerms,
        delivery_terms: source.deliveryTerms,
        notes: source.notes,
        matched_policy_code: null,
        approval_request_id: null,
        approved_at: null,
        sent_at: null,
        accepted_at: null,
        rejection_reason: null,
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const revisedId = Number(res.insertId);
    for (const it of source.items) {
      await trx
        .insertInto('crm_quote_items')
        .values({
          quote_id: revisedId,
          product_id: it.productId,
          line_no: it.lineNo,
          item_name: it.itemName,
          category_name: it.categoryName,
          description: it.description,
          unit: it.unit,
          quantity: it.quantity,
          unit_price: it.unitPrice,
          cost_price_snapshot: it.costPriceSnapshot ?? 0,
          discount_percent: it.discountPercent,
          discount_amount: it.discountAmount,
          tax_rate: it.taxRate,
          tax_amount: it.taxAmount,
          line_total: it.lineTotal,
        })
        .execute();
    }

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_QUOTE_REVISED',
      entityType: 'crm_quotes',
      entityId: String(revisedId),
      newValues: { fromQuoteId: id, nextCode, nextVersion },
      ipAddress,
      trx,
    });

    return revisedId;
  });

  return getQuoteDetail(auth, newId);
}

export async function generateQuotePdf(
  auth: AuthContext,
  id: number,
  locale: 'vi' | 'en',
  ipAddress: string | null,
): Promise<Buffer> {
  const quote = await getQuoteDetail(auth, id);
  const isEn = locale === 'en';
  const amountWords = isEn
    ? amountToEnglishWords(Math.round(quote.totalAmount))
    : amountToVietnameseWords(Math.round(quote.totalAmount));

  const docDef = buildStructuredPdfDocument({
    title: isEn ? `QUOTATION — ${quote.quoteCode}` : `BÁO GIÁ DỊCH VỤ — ${quote.quoteCode}`,
    subtitle: `${quote.title} (${quote.customerSegment})`,
    metadata: [
      { label: isEn ? 'Customer' : 'Khách hàng', value: quote.accountName },
      { label: isEn ? 'Tax ID' : 'Mã số thuế', value: quote.accountTaxCode ?? '—' },
      { label: isEn ? 'Issue Date' : 'Ngày phát hành', value: quote.issueDate },
      { label: isEn ? 'Valid Until' : 'Hiệu lực đến', value: quote.validUntil },
      { label: isEn ? 'Prepared By' : 'Người lập', value: quote.ownerName ?? '—' },
      { label: isEn ? 'Status' : 'Trạng thái', value: quote.status },
    ],
    sections: [
      {
        title: isEn ? 'Quotation Line Items' : 'Bảng kê Chi tiết Hạng mục',
        labelHeader: isEn ? 'Item & Quantity' : 'Hạng mục & Số lượng',
        valueHeader: isEn ? 'Line Total' : 'Thành tiền',
        noteHeader: isEn ? 'Price / Disc / VAT' : 'Đơn giá / CK / VAT',
        rows: quote.items.map((it) => ({
          label: `${it.lineNo}. ${it.itemName} (${it.quantity} ${it.unit})`,
          value: formatVND(it.lineTotal),
          note: `${formatVND(it.unitPrice)} · CK ${it.discountPercent}% · VAT ${it.taxRate}%`,
        })),
        totalLabel: isEn ? 'Subtotal (Before Discount & VAT)' : 'Tạm tính (Trước CK & VAT)',
        totalValue: formatVND(quote.subtotalAmount),
      },
      {
        title: isEn ? 'Financial Summary' : 'Tổng hợp Giá trị Thanh toán',
        rows: [
          {
            label: isEn ? 'Total Discount' : 'Tổng chiết khấu',
            value: `-${formatVND(quote.lineDiscountTotal + quote.extraDiscountAmount)}`,
            note: `${quote.effectiveDiscountPercent}%`,
          },
          { label: 'VAT', value: formatVND(quote.taxAmount) },
          {
            label: isEn ? 'Grand Total' : 'TỔNG CỘNG THANH TOÁN',
            value: formatVND(quote.totalAmount),
            note: amountWords,
            isBold: true,
          },
        ],
      },
    ],
    footnote:
      quote.paymentTerms ??
      (isEn ? 'Thank you for your business.' : 'Trân trọng cảm ơn Quý khách hàng.'),
  });

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_QUOTE_PDF_EXPORTED',
    entityType: 'crm_quotes',
    entityId: String(id),
    newValues: { quoteCode: quote.quoteCode, locale },
    ipAddress,
  });

  return generatePdfBuffer(docDef);
}
