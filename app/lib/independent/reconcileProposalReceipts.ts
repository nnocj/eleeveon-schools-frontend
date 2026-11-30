import type Dexie from 'dexie';
import { independentJournalProvider, openJournal } from './driveJournal';
import { requireJournalOwner } from './journalAudit';
import { proposalReceiptId, verifyProposalReceipt, type StoredProposalReceipt } from './proposalReceipt';

/** Repair only from authenticated v2 journals with an existing exact batch receipt.
 * Never infer a proposal identity from legacy record values. */
export async function reconcileProposalReceipts(db: Dexie, accountId: string, key: CryptoKey, signal?: AbortSignal): Promise<number> {
  if (!db.name.startsWith('EleeveonIndependentDB') || !accountId || !navigator.locks) throw Error('Independent Owner required');
  await requireJournalOwner(accountId);
  return navigator.locks.request('eleeveon-drive-outbox:' + accountId, async () => {
    const receipts = db.table<StoredProposalReceipt,string>('independentAppliedJournals');
    let page: string | undefined;
    const seen = new Set<string>();
    let repaired = 0;
    do {
      signal?.throwIfAborted();
      const result = await independentJournalProvider.list(page);
      for (const file of result.files) {
        signal?.throwIfAborted();
        const digest = file.appProperties?.journalDigest;
        if (!/^[a-f0-9]{64}$/.test(digest || '')) continue;
        const object = await independentJournalProvider.get(file.id);
        if (object.digest !== digest) throw Error('Journal metadata mismatch');
        const batch = await openJournal(object.encrypted, digest, accountId, key);
        if (!batch.proposalReceipt) continue;
        const {tag,fingerprint} = batch.proposalReceipt;
        const id = proposalReceiptId(accountId,tag);
        const batchId = JSON.stringify([accountId,batch.batchId]);
        await requireJournalOwner(accountId);
        signal?.throwIfAborted();
        repaired += await db.transaction('rw', receipts, async () => {
          const evidence = await receipts.get(batchId);
          if (!evidence) return 0;
          if (evidence.accountId !== accountId || evidence.digest !== digest) throw Error('Conflicting batch evidence');
          const prior = await receipts.get(id);
          if (prior) {
            verifyProposalReceipt(prior,accountId,tag,fingerprint);
            if (prior.batchId === batch.batchId) return 0;
            if (prior.batchId !== undefined) throw Error('Conflicting proposal batch binding');
            await receipts.put({...prior,batchId:batch.batchId});
          } else await receipts.add({id,accountId,digest:fingerprint,createdAt:batch.createdAt,batchId:batch.batchId});
          return 1;
        });
      }
      page = result.nextPageToken || undefined;
      if (page && seen.has(page)) throw Error('Repeated journal page token');
      if (page) seen.add(page);
    } while (page);
    return repaired;
  });
}
