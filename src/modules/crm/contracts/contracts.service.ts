import { sql } from 'kysely';
import { getDb, type CrmContractStatus, type CrmMilestoneStatus, type CrmSegment } from '@/config/database';
import {
  canTransitionContractStatus,
  formatCrmCode,
  sanitizeSpreadsheetCell,
} from '@/lib/portable/crm-calculator';
import { formatVND } from '@/lib/portable/currency-utils';
import { buildExcelBuffer } from '@/lib/portable/excel-exporter';
import { getCalendarYearBounds, parseOptionalYearParam } from '@/lib/portable/fiscal-year-utils';
import { rankAfter } from '@/lib/portable/fractional-rank';
import { buildPaginationMeta, parsePaginationParams, type PaginationMeta } from '@/lib/portable/pagination';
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
  resolveCrmScope,
  resolveTargetCrmBranchId,
} from '@/modules/crm/crm-access';
import {
  CRM_CONTRACT_ENTITY_TYPE,
  CRM_CONTRACT_WORKFLOW_STANDARD,
  CRM_MODULE_CODE,
} from '@/modules/crm/crm.constants';
import type {
  CollectMilestoneInput,
  ContractStatusInput,
  CreateContractInput,
} from '@/modules/crm/contracts/contracts.schema';
import { evaluateCrmApprovalPolicyFromDb } from '@/modules/crm/policies/approval-policies.service';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import { AppError } from '@/shared/api-response';

export interface ContractMilestoneDto {
  id: number;
  milestoneNo: number;
  title: string;
  dueDate: string;
  percentOfContract: number | null;
  expectedAmount: number;
  paidAmount: number;
  status: CrmMilestoneStatus;
  invoiceNumber: string | null;
  paymentReference: string | null;
  note: string | null;
}

export interface ContractDetailDto {
  id: number;
  contractCode: string;
  branchId: number;
  customerSegment: CrmSegment;
  accountId: number;
  accountName: string;
  dealId: number | null;
  quoteId: number | null;
  ownerUserId: number;
  ownerName: string | null;
  title: string;
  contractType: 'NEW' | 'RENEWAL' | 'ADDENDUM';
  status: CrmContractStatus;
  signedDate: string | null;
  startDate: string;
  endDate: string | null;
  autoRenew: boolean;
  renewalNoticeDays: number;
  contractValue: number;
  paidValue: number;
  remainingValue: number;
  matchedPolicyCode: string | null;
  approvalRequestId: number | null;
  linkedProjectId: number | null;
  termsSummary: string | null;
  version: number;
  milestones: ContractMilestoneDto[];
  createdAt: string;
}

function toDateStr(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === 'string') return d.slice(0, 10);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

export async function listContracts(
  auth: AuthContext,
  filter: {
    segment?: string | null;
    status?: string | null;
    branchId?: string | null;
    year?: string | null;
    search?: string | null;
    page?: string | null;
    limit?: string | null;
  },
): Promise<{ items: Omit<ContractDetailDto, 'milestones'>[]; meta: PaginationMeta }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const pagination = parsePaginationParams(
    { page: filter.page ?? undefined, limit: filter.limit ?? undefined },
    { maxLimit: 100, defaultLimit: 20 },
  );

  const year = parseOptionalYearParam(filter.year);
  const yearBounds = year ? getCalendarYearBounds(year) : null;

  let q = db
    .selectFrom('crm_contracts as c')
    .innerJoin('crm_accounts as a', 'a.id', 'c.account_id')
    .leftJoin('users as u', 'u.id', 'c.owner_user_id')
    .where('c.deleted_at', 'is', null);

  if (scope.branchIds !== null) q = q.where('c.branch_id', 'in', scope.branchIds);
  if (filter.branchId) {
    const bid = Number(filter.branchId);
    if (Number.isInteger(bid) && bid > 0) {
      assertBranchAccess(auth, bid);
      q = q.where('c.branch_id', '=', bid);
    }
  }
  if (scope.ownOnly) {
    q = q.where((eb) =>
      eb.or([eb('c.owner_user_id', '=', scope.userId), eb('c.created_by', '=', scope.userId)]),
    );
  } else if (scope.departmentIds !== null) {
    q = q.where((eb) =>
      eb.or([
        ...(scope.departmentIds!.length > 0 ? [eb('c.department_id', 'in', scope.departmentIds!)] : []),
        eb('c.owner_user_id', '=', scope.userId),
        eb('c.created_by', '=', scope.userId),
      ]),
    );
  }

  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    q = q.where('c.customer_segment', '=', filter.segment);
  }
  if (filter.status) {
    q = q.where('c.status', '=', filter.status as CrmContractStatus);
  }
  if (yearBounds) {
    // Overlap rule: contracts active during year Y or ACTIVE status remain visible
    q = q.where((eb) =>
      eb.or([
        eb('c.status', '=', 'ACTIVE'),
        eb.and([
          eb('c.start_date', '<=', yearBounds.endDate),
          eb.or([eb('c.end_date', 'is', null), eb('c.end_date', '>=', yearBounds.startDate)]),
        ]),
      ]),
    );
  }
  if (filter.search?.trim()) {
    const s = `%${filter.search.trim()}%`;
    q = q.where((eb) => eb.or([eb('c.contract_code', 'like', s), eb('c.title', 'like', s), eb('a.name', 'like', s)]));
  }

  const [countRow, rows] = await Promise.all([
    q.select(sql<number>`COUNT(*)`.as('total')).executeTakeFirst(),
    q
      .select([
        'c.id',
        'c.contract_code',
        'c.branch_id',
        'c.customer_segment',
        'c.account_id',
        'a.name as account_name',
        'c.deal_id',
        'c.quote_id',
        'c.owner_user_id',
        'u.full_name as owner_name',
        'c.title',
        'c.contract_type',
        'c.status',
        'c.signed_date',
        'c.start_date',
        'c.end_date',
        'c.auto_renew',
        'c.renewal_notice_days',
        'c.contract_value',
        'c.paid_value',
        'c.matched_policy_code',
        'c.approval_request_id',
        'c.linked_project_id',
        'c.terms_summary',
        'c.version',
        'c.created_at',
      ])
      .orderBy('c.created_at', 'desc')
      .limit(pagination.limit)
      .offset(pagination.offset)
      .execute(),
  ]);

  const items = rows.map((r) => {
    const val = Number(r.contract_value ?? 0);
    const paid = Number(r.paid_value ?? 0);
    return {
      id: Number(r.id),
      contractCode: r.contract_code,
      branchId: Number(r.branch_id),
      customerSegment: r.customer_segment,
      accountId: Number(r.account_id),
      accountName: r.account_name,
      dealId: r.deal_id ? Number(r.deal_id) : null,
      quoteId: r.quote_id ? Number(r.quote_id) : null,
      ownerUserId: Number(r.owner_user_id),
      ownerName: r.owner_name ?? null,
      title: r.title,
      contractType: r.contract_type,
      status: r.status,
      signedDate: toDateStr(r.signed_date),
      startDate: toDateStr(r.start_date) ?? '',
      endDate: toDateStr(r.end_date),
      autoRenew: Number(r.auto_renew) === 1,
      renewalNoticeDays: Number(r.renewal_notice_days ?? 30),
      contractValue: val,
      paidValue: paid,
      remainingValue: Math.max(0, Math.round((val - paid) * 100) / 100),
      matchedPolicyCode: r.matched_policy_code ?? null,
      approvalRequestId: r.approval_request_id ? Number(r.approval_request_id) : null,
      linkedProjectId: r.linked_project_id ? Number(r.linked_project_id) : null,
      termsSummary: r.terms_summary ?? null,
      version: Number(r.version ?? 1),
      createdAt: (r.created_at instanceof Date ? r.created_at : new Date(r.created_at)).toISOString(),
    };
  });

  return {
    items,
    meta: buildPaginationMeta(Number(countRow?.total ?? 0), pagination.page, pagination.limit),
  };
}

export async function getContractDetail(auth: AuthContext, id: number): Promise<ContractDetailDto> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const r = await db
    .selectFrom('crm_contracts as c')
    .innerJoin('crm_accounts as a', 'a.id', 'c.account_id')
    .leftJoin('users as u', 'u.id', 'c.owner_user_id')
    .select([
      'c.id',
      'c.contract_code',
      'c.branch_id',
      'c.department_id',
      'c.customer_segment',
      'c.account_id',
      'a.name as account_name',
      'c.deal_id',
      'c.quote_id',
      'c.owner_user_id',
      'u.full_name as owner_name',
      'c.title',
      'c.contract_type',
      'c.status',
      'c.signed_date',
      'c.start_date',
      'c.end_date',
      'c.auto_renew',
      'c.renewal_notice_days',
      'c.contract_value',
      'c.paid_value',
      'c.matched_policy_code',
      'c.approval_request_id',
      'c.linked_project_id',
      'c.terms_summary',
      'c.version',
      'c.created_by',
      'c.created_at',
    ])
    .where('c.id', '=', id)
    .where('c.deleted_at', 'is', null)
    .executeTakeFirst();

  if (!r) throw new AppError('NOT_FOUND', 'Không tìm thấy Hợp đồng kinh doanh.', 404);
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(r.branch_id),
    department_id: r.department_id ? Number(r.department_id) : null,
    owner_user_id: Number(r.owner_user_id),
    created_by: r.created_by ? Number(r.created_by) : null,
  });

  const ms = await db
    .selectFrom('crm_contract_milestones')
    .select([
      'id',
      'milestone_no',
      'title',
      'due_date',
      'percent_of_contract',
      'expected_amount',
      'paid_amount',
      'status',
      'invoice_number',
      'payment_reference',
      'note',
    ])
    .where('contract_id', '=', id)
    .where('deleted_at', 'is', null)
    .orderBy('milestone_no', 'asc')
    .execute();

  const val = Number(r.contract_value ?? 0);
  const paid = Number(r.paid_value ?? 0);

  return {
    id: Number(r.id),
    contractCode: r.contract_code,
    branchId: Number(r.branch_id),
    customerSegment: r.customer_segment,
    accountId: Number(r.account_id),
    accountName: r.account_name,
    dealId: r.deal_id ? Number(r.deal_id) : null,
    quoteId: r.quote_id ? Number(r.quote_id) : null,
    ownerUserId: Number(r.owner_user_id),
    ownerName: r.owner_name ?? null,
    title: r.title,
    contractType: r.contract_type,
    status: r.status,
    signedDate: toDateStr(r.signed_date),
    startDate: toDateStr(r.start_date) ?? '',
    endDate: toDateStr(r.end_date),
    autoRenew: Number(r.auto_renew) === 1,
    renewalNoticeDays: Number(r.renewal_notice_days ?? 30),
    contractValue: val,
    paidValue: paid,
    remainingValue: Math.max(0, Math.round((val - paid) * 100) / 100),
    matchedPolicyCode: r.matched_policy_code ?? null,
    approvalRequestId: r.approval_request_id ? Number(r.approval_request_id) : null,
    linkedProjectId: r.linked_project_id ? Number(r.linked_project_id) : null,
    termsSummary: r.terms_summary ?? null,
    version: Number(r.version ?? 1),
    createdAt: (r.created_at instanceof Date ? r.created_at : new Date(r.created_at)).toISOString(),
    milestones: ms.map((m) => ({
      id: Number(m.id),
      milestoneNo: Number(m.milestone_no),
      title: m.title,
      dueDate: toDateStr(m.due_date) ?? '',
      percentOfContract: m.percent_of_contract !== null ? Number(m.percent_of_contract) : null,
      expectedAmount: Number(m.expected_amount),
      paidAmount: Number(m.paid_amount),
      status: m.status,
      invoiceNumber: m.invoice_number ?? null,
      paymentReference: m.payment_reference ?? null,
      note: m.note ?? null,
    })),
  };
}

export async function createContract(
  input: CreateContractInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ContractDetailDto> {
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

  const periodKey = String(new Date().getFullYear());

  const newId = await db.transaction().execute(async (trx) => {
    const seq = await nextDocumentSequence(trx, { docType: 'CRM_CONTRACT', periodKey });
    const contractCode = formatCrmCode('HDKD', periodKey, seq);

    const res = await trx
      .insertInto('crm_contracts')
      .values({
        contract_code: contractCode,
        branch_id: branchId,
        department_id: acc.department_id ? Number(acc.department_id) : null,
        customer_segment: acc.customer_segment,
        account_id: input.accountId,
        contact_id: input.contactId ?? null,
        deal_id: input.dealId ?? null,
        quote_id: input.quoteId ?? null,
        parent_contract_id: input.parentContractId ?? null,
        owner_user_id: auth.userId,
        title: input.title,
        contract_type: input.contractType,
        status: 'DRAFT',
        signed_date: null,
        start_date: input.startDate,
        end_date: input.endDate || null,
        auto_renew: input.autoRenew ? 1 : 0,
        renewal_notice_days: input.renewalNoticeDays,
        contract_value: input.contractValue,
        paid_value: 0,
        matched_policy_code: null,
        approval_request_id: null,
        linked_project_id: null,
        terms_summary: input.termsSummary ?? null,
        termination_reason: null,
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const contractId = Number(res.insertId);
    const milestones = input.milestones ?? [];
    for (let i = 0; i < milestones.length; i++) {
      const m = milestones[i]!;
      await trx
        .insertInto('crm_contract_milestones')
        .values({
          contract_id: contractId,
          milestone_no: i + 1,
          title: m.title,
          due_date: m.dueDate,
          percent_of_contract: m.percentOfContract ?? null,
          expected_amount: m.expectedAmount,
          paid_amount: 0,
          status: 'PLANNED',
          invoice_number: null,
          invoiced_at: null,
          paid_at: null,
          payment_reference: null,
          confirmed_by_user_id: null,
          note: m.note ?? null,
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
        actionCode: 'CRM_CONTRACT_CREATED',
        entityType: 'crm_contracts',
        entityId: contractId,
        entityCode: contractCode,
        entityLabel: input.title,
        snapshotBefore: null,
        snapshotAfter: { contractCode, title: input.title, contractValue: input.contractValue, customerSegment: acc.customer_segment },
        ipAddress,
      },
      trx,
    );

    return contractId;
  });

  return getContractDetail(auth, newId);
}

export async function submitContract(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ contract: ContractDetailDto; policyDecision: string }> {
  ensureApprovalHooksRegistered();
  const db = getDb();
  const contract = await getContractDetail(auth, id);
  if (contract.status !== 'DRAFT') {
    throw new AppError('INVALID_STATE', 'Chỉ có thể gửi duyệt Hợp đồng ở trạng thái Nháp.', 400);
  }

  const decision = await evaluateCrmApprovalPolicyFromDb({
    policyType: 'CONTRACT_VALUE',
    customerSegment: contract.customerSegment,
    branchId: contract.branchId,
    totalAmount: contract.contractValue,
  });

  if (decision.action === 'BLOCK') {
    throw new AppError('POLICY_BLOCKED', `Hợp đồng bị chặn theo chính sách "${decision.matchedPolicyName}".`, 403);
  }

  let approvalRequestId: number | null = null;
  await db.transaction().execute(async (trx) => {
    if (decision.action === 'AUTO_APPROVE') {
      await trx
        .updateTable('crm_contracts')
        .set({ status: 'APPROVED', matched_policy_code: decision.matchedPolicyCode, version: contract.version + 1, updated_by: auth.userId })
        .where('id', '=', id)
        .execute();
    } else {
      const reqType = decision.workflowRequestType || CRM_CONTRACT_WORKFLOW_STANDARD;
      const appRes = await createApprovalRequest(
        {
          moduleCode: CRM_MODULE_CODE,
          requestType: reqType,
          entityType: CRM_CONTRACT_ENTITY_TYPE,
          entityId: id,
          branchId: contract.branchId,
          requesterId: auth.userId,
          title: `Duyệt Hợp đồng ${contract.contractCode} — ${contract.accountName}`,
          summary: `Phân khúc ${contract.customerSegment} · Giá trị ${formatVND(contract.contractValue)}`,
          evalContext: { amount: contract.contractValue },
        },
        trx,
      );
      approvalRequestId = appRes.approvalRequestId;
      await trx
        .updateTable('crm_contracts')
        .set({
          status: 'PENDING_APPROVAL',
          matched_policy_code: decision.matchedPolicyCode,
          approval_request_id: approvalRequestId,
          version: contract.version + 1,
          updated_by: auth.userId,
        })
        .where('id', '=', id)
        .execute();
    }
  });

  if (approvalRequestId) {
    await notifyApprovalRequestCreated(approvalRequestId).catch(() => undefined);
  }

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_CONTRACT_SUBMITTED',
    entityType: 'crm_contracts',
    entityId: String(id),
    newValues: { decision: decision.action, matchedPolicyCode: decision.matchedPolicyCode },
    ipAddress,
  });

  return { contract: await getContractDetail(auth, id), policyDecision: decision.action };
}

export async function changeContractStatus(
  id: number,
  input: ContractStatusInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ContractDetailDto> {
  const db = getDb();
  const contract = await getContractDetail(auth, id);
  if (!canTransitionContractStatus(contract.status, input.status)) {
    throw new AppError('INVALID_TRANSITION', `Không thể chuyển trạng thái Hợp đồng từ ${contract.status} sang ${input.status}.`, 400);
  }

  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('crm_contracts')
      .set({
        status: input.status,
        signed_date: input.status === 'ACTIVE' ? (input.signedDate || new Date().toISOString().slice(0, 10)) : undefined,
        termination_reason: input.status === 'TERMINATED' ? (input.reason ?? null) : undefined,
        version: contract.version + 1,
        updated_by: auth.userId,
      })
      .where('id', '=', id)
      .execute();

    if (input.status === 'ACTIVE') {
      await trx
        .updateTable('crm_accounts')
        .set({ status: 'ACTIVE', updated_by: auth.userId })
        .where('id', '=', contract.accountId)
        .execute();
    }

    await captureEntityVersion(
      {
        userId: auth.userId,
        moduleCode: CRM_MODULE_CODE,
        actionCode: `CRM_CONTRACT_${input.status}`,
        entityType: 'crm_contracts',
        entityId: id,
        entityCode: contract.contractCode,
        entityLabel: contract.title,
        snapshotBefore: { status: contract.status },
        snapshotAfter: { status: input.status },
        changeReason: input.reason ?? null,
        ipAddress,
      },
      trx,
    );
  });

  return getContractDetail(auth, id);
}

export async function recordMilestonePayment(
  contractId: number,
  milestoneId: number,
  input: CollectMilestoneInput,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<ContractDetailDto> {
  const db = getDb();
  await getContractDetail(auth, contractId);

  await db.transaction().execute(async (trx) => {
    const ms = await trx
      .selectFrom('crm_contract_milestones')
      .select(['id', 'expected_amount', 'paid_amount'])
      .where('id', '=', milestoneId)
      .where('contract_id', '=', contractId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();

    if (!ms) throw new AppError('NOT_FOUND', 'Không tìm thấy đợt thanh toán.', 404);

    const nextPaid = Math.round((Number(ms.paid_amount) + input.paidAmount) * 100) / 100;
    const expected = Number(ms.expected_amount);
    const nextStatus: CrmMilestoneStatus = nextPaid >= expected ? 'PAID' : 'PARTIALLY_PAID';

    await trx
      .updateTable('crm_contract_milestones')
      .set({
        paid_amount: nextPaid,
        status: nextStatus,
        invoice_number: input.invoiceNumber ?? undefined,
        payment_reference: input.paymentReference ?? undefined,
        paid_at: new Date(),
        confirmed_by_user_id: auth.userId,
        note: input.note ?? undefined,
        updated_by: auth.userId,
      })
      .where('id', '=', milestoneId)
      .execute();

    const sumRow = await trx
      .selectFrom('crm_contract_milestones')
      .select(sql<number>`COALESCE(SUM(paid_amount), 0)`.as('total_paid'))
      .where('contract_id', '=', contractId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();

    await trx
      .updateTable('crm_contracts')
      .set({ paid_value: Number(sumRow?.total_paid ?? 0), updated_by: auth.userId })
      .where('id', '=', contractId)
      .execute();

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_MILESTONE_COLLECTED',
      entityType: 'crm_contract_milestones',
      entityId: String(milestoneId),
      newValues: { contractId, paidAmount: input.paidAmount, nextPaid, paymentReference: input.paymentReference },
      ipAddress,
      trx,
    });
  });

  return getContractDetail(auth, contractId);
}

/** 1-Click khởi tạo Dự án Triển khai trong module Projects gắn với Hợp đồng CRM. */
export async function handoffContractToProject(
  contractId: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ projectId: number; projectCode: string }> {
  const db = getDb();
  const contract = await getContractDetail(auth, contractId);
  if (contract.linkedProjectId) {
    throw new AppError('PROJECT_ALREADY_LINKED', 'Hợp đồng này đã được khởi tạo Dự án triển khai trước đó.', 409);
  }

  const emp = await db
    .selectFrom('employees')
    .select(['id'])
    .where('user_id', '=', auth.userId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  const fallbackEmp =
    emp ??
    (await db
      .selectFrom('employees')
      .select(['id'])
      .where('deleted_at', 'is', null)
      .orderBy('id', 'asc')
      .executeTakeFirst());

  if (!fallbackEmp) {
    throw new AppError('EMPLOYEE_REQUIRED', 'Chưa có hồ sơ nhân sự để làm Quản lý Dự án.', 400);
  }

  const periodKey = String(new Date().getFullYear());
  return db.transaction().execute(async (trx) => {
    const seq = await nextDocumentSequence(trx, { docType: 'CRM_PRJ_HANDOFF', periodKey });
    const projectCode = `CRM-${periodKey}-${String(seq).padStart(3, '0')}`;

    const prjRes = await trx
      .insertInto('projects')
      .values({
        code: projectCode,
        name: `[Triển khai] ${contract.accountName} — ${contract.title}`.slice(0, 180),
        description: `Khởi tạo tự động từ Hợp đồng CRM ${contract.contractCode}.`,
        branch_id: contract.branchId,
        department_id: null,
        owner_employee_id: Number(fallbackEmp.id),
        manager_employee_id: Number(fallbackEmp.id),
        methodology: 'KANBAN',
        visibility: 'BRANCH',
        priority: 'HIGH',
        status: 'PLANNING',
        health_status: 'ON_TRACK',
        start_date: contract.startDate,
        target_end_date: contract.endDate,
        actual_end_date: null,
        baseline_start_date: contract.startDate,
        baseline_end_date: contract.endDate,
        planned_budget: contract.contractValue,
        actual_cost: 0,
        progress_percent: 0,
        task_seq_counter: 0,
        approval_request_id: null,
        crm_account_id: contract.accountId,
        crm_contract_id: contract.id,
        color_hex: '#2563EB',
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const projectId = Number(prjRes.insertId);
    await trx
      .insertInto('project_members')
      .values({
        project_id: projectId,
        employee_id: Number(fallbackEmp.id),
        project_role: 'PROJECT_MANAGER',
        allocation_percent: 100,
        hourly_cost_rate: 0,
        left_at: null,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .execute();

    await trx
      .updateTable('crm_contracts')
      .set({ linked_project_id: projectId, updated_by: auth.userId })
      .where('id', '=', contractId)
      .execute();

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_CONTRACT_PROJECT_CREATED',
      entityType: 'crm_contracts',
      entityId: String(contractId),
      newValues: { projectId, projectCode },
      ipAddress,
      trx,
    });

    return { projectId, projectCode };
  });
}

/** 1-Click tạo Cơ hội Gia hạn từ Hợp đồng sắp hết hạn. */
export async function createRenewalDealFromContract(
  contractId: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ dealId: number; dealCode: string }> {
  const db = getDb();
  const contract = await getContractDetail(auth, contractId);
  const periodKey = String(new Date().getFullYear());

  return db.transaction().execute(async (trx) => {
    const pipeline = await trx
      .selectFrom('crm_pipelines')
      .select(['id'])
      .where('customer_segment', '=', contract.customerSegment)
      .where('is_active', '=', 1)
      .where('deleted_at', 'is', null)
      .orderBy(sql`CASE WHEN code LIKE '%RENEWAL%' THEN 0 ELSE 1 END`, 'asc')
      .executeTakeFirst();

    if (!pipeline) throw new AppError('PIPELINE_NOT_FOUND', 'Chưa cấu hình Pipeline gia hạn.', 400);

    const stage = await trx
      .selectFrom('crm_pipeline_stages')
      .select(['id', 'win_probability'])
      .where('pipeline_id', '=', Number(pipeline.id))
      .where('stage_type', '=', 'OPEN')
      .where('deleted_at', 'is', null)
      .orderBy('sort_order', 'asc')
      .executeTakeFirst();
    if (!stage) throw new AppError('STAGE_NOT_FOUND', 'Chưa có giai đoạn mở đầu.', 400);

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
        branch_id: contract.branchId,
        department_id: null,
        customer_segment: contract.customerSegment,
        pipeline_id: Number(pipeline.id),
        stage_id: Number(stage.id),
        account_id: contract.accountId,
        primary_contact_id: null,
        owner_user_id: contract.ownerUserId,
        title: `[Gia hạn] ${contract.title}`,
        description: `Tạo từ Hợp đồng ${contract.contractCode}`,
        amount: contract.contractValue,
        currency: 'VND',
        win_probability: Number(stage.win_probability ?? 30),
        expected_close_date: contract.endDate,
        actual_close_date: null,
        status: 'OPEN',
        lost_reason_code: null,
        lost_note: null,
        competitor_name: null,
        source_code: 'RENEWAL',
        sort_rank: rankAfter(lastDeal?.sort_rank ?? null),
        last_activity_at: new Date(),
        linked_project_id: null,
        version: 1,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    const dealId = Number(res.insertId);
    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_CONTRACT_RENEWAL_DEAL_CREATED',
      entityType: 'crm_contracts',
      entityId: String(contractId),
      newValues: { dealId, dealCode },
      ipAddress,
      trx,
    });
    return { dealId, dealCode };
  });
}

export async function exportContractsToExcel(
  auth: AuthContext,
  filter: { segment?: string | null; status?: string | null; branchId?: string | null; year?: string | null },
  ipAddress: string | null,
): Promise<Buffer> {
  const result = await listContracts(auth, { ...filter, page: '1', limit: '100' });
  const rows = result.items.map((c) => ({
    contractCode: sanitizeSpreadsheetCell(c.contractCode),
    segment: c.customerSegment,
    title: sanitizeSpreadsheetCell(c.title),
    accountName: sanitizeSpreadsheetCell(c.accountName),
    status: c.status,
    startDate: c.startDate,
    endDate: c.endDate ?? '',
    contractValue: c.contractValue,
    paidValue: c.paidValue,
    remainingValue: c.remainingValue,
  }));

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_CONTRACTS_EXPORTED',
    entityType: 'crm_contracts',
    entityId: 'EXPORT',
    newValues: { filter, rowCount: rows.length },
    ipAddress,
  });

  return buildExcelBuffer(
    rows,
    [
      { header: 'Mã HĐ', key: 'contractCode', width: 16 },
      { header: 'Phân khúc', key: 'segment', width: 12 },
      { header: 'Tên Hợp đồng', key: 'title', width: 32 },
      { header: 'Khách hàng', key: 'accountName', width: 28 },
      { header: 'Trạng thái', key: 'status', width: 16 },
      { header: 'Ngày hiệu lực', key: 'startDate', width: 14 },
      { header: 'Ngày hết hạn', key: 'endDate', width: 14 },
      { header: 'Giá trị HĐ', key: 'contractValue', width: 18 },
      { header: 'Đã thu', key: 'paidValue', width: 18 },
      { header: 'Còn phải thu', key: 'remainingValue', width: 18 },
    ],
    { sheetName: 'CRM_Contracts' },
  );
}
