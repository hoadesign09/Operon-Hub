import type { Transaction } from 'kysely';
import type { CrmQuoteStatus, DatabaseSchema } from '@/config/database';
import type { ApprovalCompletionPayload } from '@/modules/approvals/approval-hooks';
import { CRM_QUOTE_ENTITY_TYPE } from '@/modules/crm/crm.constants';

export async function handleCrmQuoteApprovalCompletion(
  trx: Transaction<DatabaseSchema>,
  payload: ApprovalCompletionPayload,
): Promise<void> {
  const quote = await trx
    .selectFrom('crm_quotes')
    .select(['id', 'quote_code', 'status', 'account_id', 'deal_id', 'branch_id'])
    .where('id', '=', payload.entityId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();

  if (!quote || quote.status !== 'PENDING_APPROVAL') {
    return;
  }

  let nextStatus: CrmQuoteStatus = 'CANCELLED';
  if (payload.nextStatus === 'APPROVED') {
    nextStatus = 'APPROVED';
  } else if (payload.nextStatus === 'REJECTED') {
    nextStatus = 'REJECTED';
  }

  await trx
    .updateTable('crm_quotes')
    .set({
      status: nextStatus,
      approved_at: nextStatus === 'APPROVED' ? new Date() : null,
      rejection_reason: nextStatus === 'REJECTED' ? payload.comment : null,
      updated_by: payload.actorUserId,
    })
    .where('id', '=', Number(quote.id))
    .execute();

  await trx
    .insertInto('crm_activities')
    .values({
      branch_id: Number(quote.branch_id),
      activity_type: 'SYSTEM_LOG',
      subject: `Báo giá ${quote.quote_code}: ${nextStatus}`,
      description: payload.comment ?? null,
      status: 'COMPLETED',
      due_at: null,
      completed_at: new Date(),
      duration_minutes: null,
      call_outcome: null,
      lead_id: null,
      account_id: Number(quote.account_id),
      contact_id: null,
      deal_id: quote.deal_id ? Number(quote.deal_id) : null,
      contract_id: null,
      assigned_to_user_id: payload.actorUserId,
      created_by: payload.actorUserId,
      updated_by: payload.actorUserId,
      deleted_at: null,
    })
    .execute();
}

export { CRM_QUOTE_ENTITY_TYPE };
