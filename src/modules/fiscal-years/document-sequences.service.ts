import type { Transaction } from 'kysely';
import type { DatabaseSchema } from '@/config/database';

export interface NextDocumentSequenceInput {
  docType: string;
  scopeKey?: string;
  periodKey: string;
  /**
   * Optional minimum existing sequence discovered from legacy records
   * so first allocation after migration never collides with existing codes.
   */
  floorSeq?: number;
}

/**
 * Concurrency-safe monotonic document sequence allocator backed by `document_sequences`.
 * Must be called inside an active database transaction.
 */
export async function nextDocumentSequence(
  trx: Transaction<DatabaseSchema>,
  input: NextDocumentSequenceInput,
): Promise<number> {
  const docType = input.docType.trim().toUpperCase();
  const scopeKey = (input.scopeKey ?? 'GLOBAL').trim().toUpperCase() || 'GLOBAL';
  const periodKey = input.periodKey.trim();
  const floorSeq = Math.max(0, Math.floor(input.floorSeq ?? 0));

  const existing = await trx
    .selectFrom('document_sequences')
    .select(['id', 'last_seq'])
    .where('doc_type', '=', docType)
    .where('scope_key', '=', scopeKey)
    .where('period_key', '=', periodKey)
    .forUpdate()
    .executeTakeFirst();

  if (existing) {
    const nextSeq = Math.max(Number(existing.last_seq), floorSeq) + 1;
    await trx
      .updateTable('document_sequences')
      .set({ last_seq: nextSeq })
      .where('id', '=', Number(existing.id))
      .execute();
    return nextSeq;
  }

  const initialSeq = floorSeq + 1;
  await trx
    .insertInto('document_sequences')
    .values({
      doc_type: docType,
      scope_key: scopeKey,
      period_key: periodKey,
      last_seq: initialSeq,
    })
    .execute();

  return initialSeq;
}
