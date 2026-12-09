import { z } from 'zod';
import { getDb, type CrmActivityStatus, type CrmTicketSlaStatus, type CrmTicketStatus } from '@/config/database';
import { canTransitionTicketStatus, formatCrmCode } from '@/lib/portable/crm-calculator';
import { calculateSlaDeadlines, evaluateSlaStatus } from '@/lib/portable/sla-calculator';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { AuthContext } from '@/modules/auth/auth.service';
import { assertBranchAccess } from '@/modules/auth/branch-scope';
import {
  assertCrmRecordReadable,
  resolveCrmScope,
  resolveTargetCrmBranchId,
} from '@/modules/crm/crm-access';
import { CRM_MODULE_CODE } from '@/modules/crm/crm.constants';
import { nextDocumentSequence } from '@/modules/fiscal-years/document-sequences.service';
import { AppError } from '@/shared/api-response';

export const createActivitySchema = z.object({
  branchId: z.coerce.number().int().positive().optional().nullable(),
  activityType: z.enum(['CALL', 'EMAIL', 'MEETING', 'DEMO', 'TASK', 'NOTE']).default('NOTE'),
  subject: z.string().trim().min(2).max(220),
  description: z.string().trim().max(4000).optional().nullable(),
  status: z.enum(['PLANNED', 'COMPLETED', 'CANCELLED']).default('PLANNED'),
  dueAt: z.string().trim().optional().nullable(),
  durationMinutes: z.coerce.number().int().min(0).max(1440).optional().nullable(),
  callOutcome: z.enum(['CONNECTED', 'NO_ANSWER', 'BUSY', 'LEFT_VOICEMAIL', 'RESCHEDULED']).optional().nullable(),
  leadId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive().optional().nullable(),
  contactId: z.coerce.number().int().positive().optional().nullable(),
  dealId: z.coerce.number().int().positive().optional().nullable(),
  contractId: z.coerce.number().int().positive().optional().nullable(),
  assignedToUserId: z.coerce.number().int().positive().optional().nullable(),
});

export const createTicketSchema = z.object({
  branchId: z.coerce.number().int().positive().optional().nullable(),
  accountId: z.coerce.number().int().positive(),
  contactId: z.coerce.number().int().positive().optional().nullable(),
  contractId: z.coerce.number().int().positive().optional().nullable(),
  ownerUserId: z.coerce.number().int().positive().optional().nullable(),
  subject: z.string().trim().min(2).max(220),
  description: z.string().trim().max(4000).optional().nullable(),
  categoryCode: z.string().trim().min(1).max(50).default('SUPPORT'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
});

export const updateTicketStatusSchema = z.object({
  status: z.enum(['NEW', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED', 'CANCELLED']),
  ownerUserId: z.coerce.number().int().positive().optional().nullable(),
  csatScore: z.coerce.number().int().min(1).max(5).optional().nullable(),
  csatComment: z.string().trim().max(500).optional().nullable(),
});

export async function listActivities(
  auth: AuthContext,
  filter: { status?: string | null; accountId?: string | null; dealId?: string | null; branchId?: string | null },
) {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  let q = db
    .selectFrom('crm_activities as act')
    .leftJoin('crm_accounts as a', 'a.id', 'act.account_id')
    .leftJoin('crm_deals as d', 'd.id', 'act.deal_id')
    .leftJoin('users as u', 'u.id', 'act.assigned_to_user_id')
    .where('act.deleted_at', 'is', null);

  if (scope.branchIds !== null) q = q.where('act.branch_id', 'in', scope.branchIds);
  if (filter.branchId && Number(filter.branchId) > 0) {
    assertBranchAccess(auth, Number(filter.branchId));
    q = q.where('act.branch_id', '=', Number(filter.branchId));
  }
  if (scope.ownOnly) {
    q = q.where((eb) =>
      eb.or([eb('act.assigned_to_user_id', '=', scope.userId), eb('act.created_by', '=', scope.userId)]),
    );
  }
  if (filter.status && ['PLANNED', 'COMPLETED', 'CANCELLED'].includes(filter.status)) {
    q = q.where('act.status', '=', filter.status as CrmActivityStatus);
  }
  if (filter.accountId && Number(filter.accountId) > 0) {
    q = q.where('act.account_id', '=', Number(filter.accountId));
  }
  if (filter.dealId && Number(filter.dealId) > 0) {
    q = q.where('act.deal_id', '=', Number(filter.dealId));
  }

  const rows = await q
    .select([
      'act.id',
      'act.activity_type',
      'act.subject',
      'act.description',
      'act.status',
      'act.due_at',
      'act.completed_at',
      'act.duration_minutes',
      'act.call_outcome',
      'act.account_id',
      'a.name as account_name',
      'act.deal_id',
      'd.title as deal_title',
      'act.assigned_to_user_id',
      'u.full_name as assignee_name',
      'act.created_at',
    ])
    .orderBy('act.created_at', 'desc')
    .limit(100)
    .execute();

  return rows.map((r) => ({
    id: Number(r.id),
    activityType: r.activity_type,
    subject: r.subject,
    description: r.description ?? null,
    status: r.status,
    dueAt: r.due_at ? new Date(r.due_at).toISOString() : null,
    completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    durationMinutes: r.duration_minutes !== null ? Number(r.duration_minutes) : null,
    callOutcome: r.call_outcome ?? null,
    accountId: r.account_id ? Number(r.account_id) : null,
    accountName: r.account_name ?? null,
    dealId: r.deal_id ? Number(r.deal_id) : null,
    dealTitle: r.deal_title ?? null,
    assignedToUserId: Number(r.assigned_to_user_id),
    assigneeName: r.assignee_name ?? null,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function createActivity(
  input: z.infer<typeof createActivitySchema>,
  auth: AuthContext,
  ipAddress: string | null,
) {
  const db = getDb();
  const branchId = resolveTargetCrmBranchId(auth, input.branchId);
  if (input.accountId) {
    const acc = await db
      .selectFrom('crm_accounts')
      .select(['id', 'branch_id'])
      .where('id', '=', input.accountId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!acc) throw new AppError('NOT_FOUND', 'Không tìm thấy Khách hàng liên kết.', 404);
    assertBranchAccess(auth, Number(acc.branch_id));
  }
  if (input.dealId) {
    const deal = await db
      .selectFrom('crm_deals')
      .select(['id', 'branch_id'])
      .where('id', '=', input.dealId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!deal) throw new AppError('NOT_FOUND', 'Không tìm thấy Cơ hội liên kết.', 404);
    assertBranchAccess(auth, Number(deal.branch_id));
  }
  const dueDate = input.dueAt ? new Date(input.dueAt) : null;
  const validDue = dueDate && Number.isFinite(dueDate.getTime()) ? dueDate : null;

  const newId = await db.transaction().execute(async (trx) => {
    const res = await trx
      .insertInto('crm_activities')
      .values({
        branch_id: branchId,
        activity_type: input.activityType,
        subject: input.subject,
        description: input.description ?? null,
        status: input.status,
        due_at: validDue,
        completed_at: input.status === 'COMPLETED' ? new Date() : null,
        duration_minutes: input.durationMinutes ?? null,
        call_outcome: input.callOutcome ?? null,
        lead_id: input.leadId ?? null,
        account_id: input.accountId ?? null,
        contact_id: input.contactId ?? null,
        deal_id: input.dealId ?? null,
        contract_id: input.contractId ?? null,
        assigned_to_user_id: input.assignedToUserId ?? auth.userId,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    if (input.accountId) {
      await trx
        .updateTable('crm_accounts')
        .set({ last_activity_at: new Date(), updated_by: auth.userId })
        .where('id', '=', input.accountId)
        .execute();
    }
    if (input.dealId) {
      await trx
        .updateTable('crm_deals')
        .set({ last_activity_at: new Date(), updated_by: auth.userId })
        .where('id', '=', input.dealId)
        .execute();
    }
    if (input.leadId) {
      await trx
        .updateTable('crm_leads')
        .set({ last_contacted_at: new Date(), updated_by: auth.userId })
        .where('id', '=', input.leadId)
        .execute();
    }

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_ACTIVITY_CREATED',
      entityType: 'crm_activities',
      entityId: String(res.insertId),
      newValues: { activityType: input.activityType, subject: input.subject },
      ipAddress,
      trx,
    });

    return Number(res.insertId);
  });

  return { id: newId };
}

export async function completeActivity(
  id: number,
  auth: AuthContext,
  ipAddress: string | null,
): Promise<{ completed: true }> {
  const db = getDb();
  const scope = await resolveCrmScope(auth);
  const existing = await db
    .selectFrom('crm_activities')
    .select(['id', 'branch_id', 'assigned_to_user_id', 'created_by'])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) throw new AppError('NOT_FOUND', 'Không tìm thấy hoạt động.', 404);
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    assigned_to_user_id: Number(existing.assigned_to_user_id),
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  await db
    .updateTable('crm_activities')
    .set({ status: 'COMPLETED', completed_at: new Date(), updated_by: auth.userId })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_ACTIVITY_COMPLETED',
    entityType: 'crm_activities',
    entityId: String(id),
    ipAddress,
  });

  return { completed: true };
}

export async function listTickets(
  auth: AuthContext,
  filter: { segment?: string | null; status?: string | null; priority?: string | null; branchId?: string | null },
) {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  let q = db
    .selectFrom('crm_tickets as t')
    .innerJoin('crm_accounts as a', 'a.id', 't.account_id')
    .leftJoin('users as u', 'u.id', 't.owner_user_id')
    .where('t.deleted_at', 'is', null);

  if (scope.branchIds !== null) q = q.where('t.branch_id', 'in', scope.branchIds);
  if (filter.branchId && Number(filter.branchId) > 0) {
    assertBranchAccess(auth, Number(filter.branchId));
    q = q.where('t.branch_id', '=', Number(filter.branchId));
  }
  if (scope.ownOnly) {
    q = q.where((eb) =>
      eb.or([eb('t.owner_user_id', '=', scope.userId), eb('t.created_by', '=', scope.userId)]),
    );
  }
  if (filter.segment === 'B2B' || filter.segment === 'B2C') {
    q = q.where('t.customer_segment', '=', filter.segment);
  }
  if (filter.status) {
    q = q.where('t.status', '=', filter.status as CrmTicketStatus);
  }
  if (filter.priority && ['LOW', 'MEDIUM', 'HIGH', 'URGENT'].includes(filter.priority)) {
    q = q.where('t.priority', '=', filter.priority as 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT');
  }

  const rows = await q
    .select([
      't.id',
      't.ticket_code',
      't.customer_segment',
      't.account_id',
      'a.name as account_name',
      't.owner_user_id',
      'u.full_name as owner_name',
      't.subject',
      't.category_code',
      't.priority',
      't.status',
      't.resolution_due_at',
      't.resolved_at',
      't.sla_status',
      't.csat_score',
      't.created_at',
    ])
    .orderBy('t.created_at', 'desc')
    .limit(100)
    .execute();

  const now = new Date();
  return rows.map((r) => {
    const liveSla = evaluateSlaStatus({
      dueAt: r.resolution_due_at,
      completedAt: r.resolved_at,
      isPaused: r.status === 'WAITING_CUSTOMER',
      now,
    });
    return {
      id: Number(r.id),
      ticketCode: r.ticket_code,
      customerSegment: r.customer_segment,
      accountId: Number(r.account_id),
      accountName: r.account_name,
      ownerUserId: r.owner_user_id ? Number(r.owner_user_id) : null,
      ownerName: r.owner_name ?? null,
      subject: r.subject,
      categoryCode: r.category_code,
      priority: r.priority,
      status: r.status,
      resolutionDueAt: r.resolution_due_at ? new Date(r.resolution_due_at).toISOString() : null,
      slaStatus: liveSla.status === 'NONE' ? r.sla_status : liveSla.status,
      remainingMinutes: liveSla.remainingMinutes,
      csatScore: r.csat_score !== null ? Number(r.csat_score) : null,
      createdAt: new Date(r.created_at).toISOString(),
    };
  });
}

export async function createTicket(
  input: z.infer<typeof createTicketSchema>,
  auth: AuthContext,
  ipAddress: string | null,
) {
  const db = getDb();
  const branchId = resolveTargetCrmBranchId(auth, input.branchId);
  const acc = await db
    .selectFrom('crm_accounts')
    .select(['id', 'branch_id', 'customer_segment'])
    .where('id', '=', input.accountId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  if (!acc) throw new AppError('ACCOUNT_NOT_FOUND', 'Không tìm thấy Khách hàng.', 404);
  assertBranchAccess(auth, Number(acc.branch_id));

  const now = new Date();
  const deadlines = calculateSlaDeadlines(now, 4, 24, { priority: input.priority });
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;

  return db.transaction().execute(async (trx) => {
    const seq = await nextDocumentSequence(trx, { docType: 'CRM_TICKET', periodKey: ym });
    const ticketCode = formatCrmCode('CS', ym, seq);

    const res = await trx
      .insertInto('crm_tickets')
      .values({
        ticket_code: ticketCode,
        branch_id: branchId,
        customer_segment: acc.customer_segment,
        account_id: input.accountId,
        contact_id: input.contactId ?? null,
        contract_id: input.contractId ?? null,
        owner_user_id: input.ownerUserId ?? auth.userId,
        subject: input.subject,
        description: input.description ?? null,
        category_code: input.categoryCode,
        priority: input.priority,
        status: 'NEW',
        first_response_due_at: deadlines.responseDueAt,
        first_responded_at: null,
        resolution_due_at: deadlines.resolutionDueAt,
        resolved_at: null,
        sla_paused_at: null,
        sla_paused_minutes: 0,
        sla_status: 'ON_TRACK',
        csat_score: null,
        csat_comment: null,
        created_by: auth.userId,
        updated_by: auth.userId,
        deleted_at: null,
      })
      .executeTakeFirstOrThrow();

    await recordAuditLog({
      userId: auth.userId,
      moduleCode: CRM_MODULE_CODE,
      action: 'CRM_TICKET_CREATED',
      entityType: 'crm_tickets',
      entityId: String(res.insertId),
      newValues: { ticketCode, priority: input.priority, customerSegment: acc.customer_segment },
      ipAddress,
      trx,
    });

    return { id: Number(res.insertId), ticketCode };
  });
}

export async function updateTicketStatus(
  id: number,
  input: z.infer<typeof updateTicketStatusSchema>,
  auth: AuthContext,
  ipAddress: string | null,
) {
  const db = getDb();
  const scope = await resolveCrmScope(auth);

  const existing = await db
    .selectFrom('crm_tickets')
    .select([
      'id',
      'branch_id',
      'owner_user_id',
      'created_by',
      'status',
      'first_responded_at',
      'resolution_due_at',
      'resolved_at',
      'sla_paused_at',
      'sla_paused_minutes',
    ])
    .where('id', '=', id)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();

  if (!existing) throw new AppError('NOT_FOUND', 'Không tìm thấy Ticket CSKH.', 404);
  assertCrmRecordReadable(auth, scope, {
    branch_id: Number(existing.branch_id),
    owner_user_id: existing.owner_user_id ? Number(existing.owner_user_id) : null,
    created_by: existing.created_by ? Number(existing.created_by) : null,
  });

  if (existing.status !== input.status && !canTransitionTicketStatus(existing.status, input.status)) {
    throw new AppError('INVALID_TRANSITION', `Không thể chuyển Ticket từ ${existing.status} sang ${input.status}.`, 400);
  }

  const now = new Date();
  let nextResolutionDue = existing.resolution_due_at ? new Date(existing.resolution_due_at) : null;
  let nextPausedAt: Date | null = existing.sla_paused_at ? new Date(existing.sla_paused_at) : null;
  let nextPausedMinutes = Number(existing.sla_paused_minutes ?? 0);

  if (input.status === 'WAITING_CUSTOMER' && existing.status !== 'WAITING_CUSTOMER') {
    nextPausedAt = now;
  } else if (existing.status === 'WAITING_CUSTOMER' && input.status !== 'WAITING_CUSTOMER' && nextPausedAt) {
    const addedMin = Math.max(0, Math.round((now.getTime() - nextPausedAt.getTime()) / 60000));
    nextPausedMinutes += addedMin;
    if (nextResolutionDue) {
      nextResolutionDue = new Date(nextResolutionDue.getTime() + addedMin * 60000);
    }
    nextPausedAt = null;
  }

  const nextResolvedAt =
    input.status === 'RESOLVED' ? now : existing.resolved_at ? new Date(existing.resolved_at) : null;
  const evalRes = evaluateSlaStatus({
    dueAt: nextResolutionDue,
    completedAt: nextResolvedAt,
    isPaused: input.status === 'WAITING_CUSTOMER',
    now,
  });
  const nextSlaStatus: CrmTicketSlaStatus = evalRes.status === 'NONE' ? 'ON_TRACK' : evalRes.status;

  await db
    .updateTable('crm_tickets')
    .set({
      status: input.status,
      owner_user_id: input.ownerUserId !== undefined ? input.ownerUserId : undefined,
      first_responded_at: !existing.first_responded_at && input.status !== 'NEW' ? now : undefined,
      resolution_due_at: nextResolutionDue,
      resolved_at: nextResolvedAt,
      sla_paused_at: nextPausedAt,
      sla_paused_minutes: nextPausedMinutes,
      sla_status: nextSlaStatus,
      csat_score: input.csatScore !== undefined ? input.csatScore : undefined,
      csat_comment: input.csatComment !== undefined ? input.csatComment : undefined,
      updated_by: auth.userId,
    })
    .where('id', '=', id)
    .execute();

  await recordAuditLog({
    userId: auth.userId,
    moduleCode: CRM_MODULE_CODE,
    action: 'CRM_TICKET_STATUS_UPDATED',
    entityType: 'crm_tickets',
    entityId: String(id),
    oldValues: { status: existing.status },
    newValues: { status: input.status, slaStatus: nextSlaStatus, csatScore: input.csatScore },
    ipAddress,
  });

  return { id, status: input.status, slaStatus: nextSlaStatus };
}
