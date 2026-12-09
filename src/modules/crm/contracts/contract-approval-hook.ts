import type { Transaction } from 'kysely';
import type { CrmContractStatus, DatabaseSchema } from '@/config/database';
import type { ApprovalCompletionPayload } from '@/modules/approvals/approval-hooks';
import { CRM_CONTRACT_ENTITY_TYPE } from '@/modules/crm/crm.constants';

export async function handleCrmContractApprovalCompletion(
  trx: Transaction<DatabaseSchema>,
  payload: ApprovalCompletionPayload,
): Promise<void> {
  const contract = await trx
    .selectFrom('crm_contracts')
    .select(['id', 'contract_code', 'status', 'account_id', 'branch_id'])
    .where('id', '=', payload.entityId)
    .where('deleted_at', 'is', null)
    .forUpdate()
    .executeTakeFirst();

  if (!contract || contract.status !== 'PENDING_APPROVAL') {
    return;
  }

  let nextStatus: CrmContractStatus = 'CANCELLED';
  if (payload.nextStatus === 'APPROVED') {
    nextStatus = 'APPROVED';
  } else if (payload.nextStatus === 'REJECTED') {
    nextStatus = 'DRAFT';
  }

  await trx
    .updateTable('crm_contracts')
    .set({
      status: nextStatus,
      updated_by: payload.actorUserId,
    })
    .where('id', '=', Number(contract.id))
    .execute();

  await trx
    .insertInto('crm_activities')
    .values({
      branch_id: Number(contract.branch_id),
      activity_type: 'SYSTEM_LOG',
      subject: `Hợp đồng ${contract.contract_code}: ${nextStatus}`,
      description: payload.comment ?? null,
      status: 'COMPLETED',
      due_at: null,
      completed_at: new Date(),
      duration_minutes: null,
      call_outcome: null,
      lead_id: null,
      account_id: Number(contract.account_id),
      contact_id: null,
      deal_id: null,
      contract_id: Number(contract.id),
      assigned_to_user_id: payload.actorUserId,
      created_by: payload.actorUserId,
      updated_by: payload.actorUserId,
      deleted_at: null,
    })
    .execute();
}

export { CRM_CONTRACT_ENTITY_TYPE };
