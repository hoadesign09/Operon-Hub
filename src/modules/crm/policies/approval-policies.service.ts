import { z } from 'zod';
import { getDb, type CrmPolicyAction, type CrmPolicyType, type CrmSegmentScope } from '@/config/database';
import {
  evaluateApprovalPolicy,
  type CrmApprovalDecision,
  type CrmApprovalEvaluationContext,
  type CrmApprovalPolicyRule,
} from '@/lib/portable/crm-calculator';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { CRM_MODULE_CODE } from '@/modules/crm/crm.constants';
import { AppError } from '@/shared/api-response';

export const upsertApprovalPolicySchema = z.object({
  code: z.string().trim().min(2).max(60).regex(/^[A-Z0-9_]+$/),
  name: z.string().trim().min(2).max(160),
  nameEn: z.string().trim().max(160).optional().nullable(),
  policyType: z.enum(['QUOTE_DISCOUNT', 'CONTRACT_VALUE']),
  customerSegment: z.enum(['ALL', 'B2B', 'B2C']).default('ALL'),
  branchId: z.coerce.number().int().positive().optional().nullable(),
  productCategory: z.string().trim().max(100).optional().nullable(),
  minDiscountPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  maxDiscountPercent: z.coerce.number().min(0).max(100).optional().nullable(),
  minTotalAmount: z.coerce.number().min(0).max(999_999_999_999).optional().nullable(),
  maxTotalAmount: z.coerce.number().min(0).max(999_999_999_999).optional().nullable(),
  approvalAction: z.enum(['AUTO_APPROVE', 'REQUIRE_APPROVAL', 'BLOCK']),
  workflowRequestType: z.string().trim().max(64).optional().nullable(),
  priorityOrder: z.coerce.number().int().min(1).max(9999).default(100),
  isActive: z.boolean().default(true),
  note: z.string().trim().max(500).optional().nullable(),
});

export const simulatePolicySchema = z.object({
  policyType: z.enum(['QUOTE_DISCOUNT', 'CONTRACT_VALUE']),
  customerSegment: z.enum(['B2B', 'B2C']),
  branchId: z.coerce.number().int().positive().optional().nullable(),
  productCategories: z.array(z.string().trim()).optional(),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  totalAmount: z.coerce.number().min(0).max(999_999_999_999),
});

export interface CrmApprovalPolicyDto {
  id: number;
  code: string;
  name: string;
  nameEn: string | null;
  policyType: CrmPolicyType;
  customerSegment: CrmSegmentScope;
  branchId: number | null;
  productCategory: string | null;
  minDiscountPercent: number | null;
  maxDiscountPercent: number | null;
  minTotalAmount: number | null;
  maxTotalAmount: number | null;
  approvalAction: CrmPolicyAction;
  workflowRequestType: string | null;
  priorityOrder: number;
  isActive: boolean;
  note: string | null;
}

export async function listApprovalPolicies(policyType?: string | null): Promise<CrmApprovalPolicyDto[]> {
  const db = getDb();
  let q = db
    .selectFrom('crm_approval_policies')
    .select([
      'id',
      'code',
      'name',
      'name_en',
      'policy_type',
      'customer_segment',
      'branch_id',
      'product_category',
      'min_discount_percent',
      'max_discount_percent',
      'min_total_amount',
      'max_total_amount',
      'approval_action',
      'workflow_request_type',
      'priority_order',
      'is_active',
      'note',
    ])
    .where('deleted_at', 'is', null);

  if (policyType === 'QUOTE_DISCOUNT' || policyType === 'CONTRACT_VALUE') {
    q = q.where('policy_type', '=', policyType);
  }

  const rows = await q.orderBy('priority_order', 'asc').orderBy('id', 'asc').execute();
  return rows.map((r) => ({
    id: Number(r.id),
    code: r.code,
    name: r.name,
    nameEn: r.name_en ?? null,
    policyType: r.policy_type,
    customerSegment: r.customer_segment,
    branchId: r.branch_id ? Number(r.branch_id) : null,
    productCategory: r.product_category ?? null,
    minDiscountPercent: r.min_discount_percent !== null ? Number(r.min_discount_percent) : null,
    maxDiscountPercent: r.max_discount_percent !== null ? Number(r.max_discount_percent) : null,
    minTotalAmount: r.min_total_amount !== null ? Number(r.min_total_amount) : null,
    maxTotalAmount: r.max_total_amount !== null ? Number(r.max_total_amount) : null,
    approvalAction: r.approval_action,
    workflowRequestType: r.workflow_request_type ?? null,
    priorityOrder: Number(r.priority_order),
    isActive: Number(r.is_active) === 1,
    note: r.note ?? null,
  }));
}

export async function evaluateCrmApprovalPolicyFromDb(
  context: CrmApprovalEvaluationContext,
): Promise<CrmApprovalDecision> {
  const policies = await listApprovalPolicies(context.policyType);
  const rules: CrmApprovalPolicyRule[] = policies.map((p) => ({
    code: p.code,
    name: p.name,
    policyType: p.policyType,
    customerSegment: p.customerSegment,
    branchId: p.branchId,
    productCategory: p.productCategory,
    minDiscountPercent: p.minDiscountPercent,
    maxDiscountPercent: p.maxDiscountPercent,
    minTotalAmount: p.minTotalAmount,
    maxTotalAmount: p.maxTotalAmount,
    approvalAction: p.approvalAction,
    workflowRequestType: p.workflowRequestType,
    priorityOrder: p.priorityOrder,
    isActive: p.isActive,
  }));
  return evaluateApprovalPolicy(context, rules);
}

export async function createApprovalPolicy(
  input: z.infer<typeof upsertApprovalPolicySchema>,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<CrmApprovalPolicyDto> {
  const db = getDb();
  const res = await db
    .insertInto('crm_approval_policies')
    .values({
      code: input.code,
      name: input.name,
      name_en: input.nameEn ?? null,
      policy_type: input.policyType,
      customer_segment: input.customerSegment,
      branch_id: input.branchId ?? null,
      product_category: input.productCategory ?? null,
      min_discount_percent: input.minDiscountPercent ?? null,
      max_discount_percent: input.maxDiscountPercent ?? null,
      min_total_amount: input.minTotalAmount ?? null,
      max_total_amount: input.maxTotalAmount ?? null,
      approval_action: input.approvalAction,
      workflow_request_type: input.workflowRequestType ?? null,
      priority_order: input.priorityOrder,
      is_active: input.isActive ? 1 : 0,
      note: input.note ?? null,
      created_by: auth.userId,
      updated_by: auth.userId,
      deleted_at: null,
    })
    .executeTakeFirstOrThrow();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_APPROVAL_POLICY_CREATED',
    entityType: 'crm_approval_policies',
    entityId: String(res.insertId),
    newValues: { code: input.code, policyType: input.policyType, action: input.approvalAction },
    ipAddress,
  });

  const all = await listApprovalPolicies(input.policyType);
  const found = all.find((p) => p.id === Number(res.insertId));
  if (!found) throw new AppError('NOT_FOUND', 'Không tìm thấy chính sách vừa tạo.', 404);
  return found;
}

export async function updateApprovalPolicy(
  id: number,
  input: Partial<z.infer<typeof upsertApprovalPolicySchema>>,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<CrmApprovalPolicyDto> {
  const db = getDb();
  const existing = await db
    .selectFrom('crm_approval_policies')
    .select(['id', 'code'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!existing) {
    throw new AppError('NOT_FOUND', 'Không tìm thấy chính sách phê duyệt.', 404);
  }

  await db
    .updateTable('crm_approval_policies')
    .set({
      name: input.name,
      name_en: input.nameEn !== undefined ? input.nameEn : undefined,
      customer_segment: input.customerSegment,
      branch_id: input.branchId !== undefined ? input.branchId : undefined,
      product_category: input.productCategory !== undefined ? input.productCategory : undefined,
      min_discount_percent: input.minDiscountPercent !== undefined ? input.minDiscountPercent : undefined,
      max_discount_percent: input.maxDiscountPercent !== undefined ? input.maxDiscountPercent : undefined,
      min_total_amount: input.minTotalAmount !== undefined ? input.minTotalAmount : undefined,
      max_total_amount: input.maxTotalAmount !== undefined ? input.maxTotalAmount : undefined,
      approval_action: input.approvalAction,
      workflow_request_type: input.workflowRequestType !== undefined ? input.workflowRequestType : undefined,
      priority_order: input.priorityOrder,
      is_active: input.isActive !== undefined ? (input.isActive ? 1 : 0) : undefined,
      note: input.note !== undefined ? input.note : undefined,
      updated_by: auth.userId,
    })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_APPROVAL_POLICY_UPDATED',
    entityType: 'crm_approval_policies',
    entityId: String(id),
    newValues: input as Record<string, unknown>,
    ipAddress,
  });

  const all = await listApprovalPolicies();
  const found = all.find((p) => p.id === id);
  if (!found) throw new AppError('NOT_FOUND', 'Không tìm thấy chính sách phê duyệt.', 404);
  return found;
}

export async function deleteApprovalPolicy(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<void> {
  const db = getDb();
  await db
    .updateTable('crm_approval_policies')
    .set({ deleted_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_APPROVAL_POLICY_DELETED',
    entityType: 'crm_approval_policies',
    entityId: String(id),
    ipAddress,
  });
}
