import type Dexie from 'dexie';
import { requireJournalOwner } from './journalAudit';
import { independentJournalProvider, openJournal } from './driveJournal';
import { ATOMIC_QUEUE_STORE } from './atomicJournalQueue';
import { pendingJournals } from './driveOutbox';
import { proposalReceiptId, verifyProposalReceipt, type StoredProposalReceipt } from './proposalReceipt';

/** Read-only receiving-device preflight. Does not acquire writer authority or prove snapshot completeness. */
export async function inspectReceivingWriter(db: Dexie, accountId: string, key: CryptoKey, signal?: AbortSignal) {
  if (!accountId || !/^EleeveonIndependentDB(?:_|$)/.test(db.name) || !navigator.locks || !navigator.onLine) throw new Error('Online Independent Owner required');
  await requireJournalOwner(accountId);
  return navigator.locks.request('eleeveon-authoritative-commit:'+accountId, {signal}, async () =>
    navigator.locks.request('eleeveon-drive-outbox:'+accountId, {signal}, async () => {
      if (await db.table(ATOMIC_QUEUE_STORE).count() || (await pendingJournals(accountId)).length) throw new Error('Receiving device has pending local journals');
      const receipts = db.table<StoredProposalReceipt,string>('independentAppliedJournals');
      const batches = new Map<string,string>();
      const pages = new Set<string>();
      let page: string | undefined;
      let missing = 0, inspected = 0;
      do {
        signal?.throwIfAborted();
        const result = await independentJournalProvider.list(page);
        for (const file of result.files) {
          signal?.throwIfAborted();
          if (++inspected > 1000) throw new Error('Receiving audit exceeds 1000 journals');
          const digest = file.appProperties?.journalDigest;
          if (!digest || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid journal metadata');
          const object = await independentJournalProvider.get(file.id);
          if (object.digest !== digest) throw new Error('Journal metadata mismatch');
          const batch = await openJournal(object.encrypted,digest,accountId,key);
          if (!/^[\w.:-]{1,160}$/.test(batch.batchId)) throw new Error('Invalid batch identity');
          const prior = batches.get(batch.batchId);
          if (prior && prior !== digest) throw new Error('Conflicting batch identity');
          if (prior) continue;
          batches.set(batch.batchId,digest);
          const receipt = await receipts.get(JSON.stringify([accountId,batch.batchId]));
          if (!receipt) { missing++; continue; }
          if (receipt.accountId !== accountId || receipt.digest !== digest) throw new Error('Conflicting local batch receipt');
          if (batch.proposalReceipt) {
            const {tag,fingerprint} = batch.proposalReceipt;
            const proposal = await receipts.get(proposalReceiptId(accountId,tag));
            if (!proposal) { missing++; continue; }
            verifyProposalReceipt(proposal,accountId,tag,fingerprint,batch.batchId);
          }
        }
        page = result.nextPageToken || undefined;
        if (page && pages.has(page)) throw new Error('Repeated journal page token');
        if (page) pages.add(page);
      } while (page);
      await requireJournalOwner(accountId);
      signal?.throwIfAborted();
      if (await db.table(ATOMIC_QUEUE_STORE).count() || (await pendingJournals(accountId)).length) throw new Error('Receiving device acquired pending journals');
      return { inspected, uniqueBatches: batches.size, missingReceipts: missing, allListedJournalsReceipted: missing === 0, transferAllowed: false as const };
    })
  );
}
