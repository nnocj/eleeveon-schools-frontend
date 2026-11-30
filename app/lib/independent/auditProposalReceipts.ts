import type Dexie from 'dexie';
import { proposalReceiptId, verifyProposalReceipt, type StoredProposalReceipt } from './proposalReceipt';

export type ReceiptIssue = { id: string; reason: string };
const digest = /^[a-f0-9]{64}$/;
export function inspectProposalReceipts(accountId: string, rows: StoredProposalReceipt[]): ReceiptIssue[] {
  const byId = new Map(rows.map(row => [row.id, row]));
  const batches = new Map<string, string>();
  const issues: ReceiptIssue[] = [];
  for (const row of rows) {
    let parts: unknown;
    try { parts = JSON.parse(row.id); } catch { continue; }
    if (!Array.isArray(parts) || parts[1] !== 'staff-proposal') continue;
    try {
      if (parts.length !== 3 || parts[0] !== accountId || typeof parts[2] !== 'string') throw Error('Invalid receipt scope');
      verifyProposalReceipt(row, accountId, parts[2], row.digest);
      if (!row.batchId || !/^[\w.:-]{1,160}$/.test(row.batchId)) throw Error('Missing or invalid historical batch binding');
      const batch = byId.get(JSON.stringify([accountId, row.batchId]));
      if (!batch || batch.accountId !== accountId || !digest.test(batch.digest)) throw Error('Historical batch evidence missing');
      const prior = batches.get(row.batchId);
      if (prior && prior !== row.id) throw Error('Multiple proposal receipts claim one batch');
      batches.set(row.batchId, proposalReceiptId(accountId, parts[2]));
    } catch (error) { issues.push({id: row.id, reason: error instanceof Error ? error.message : 'Invalid receipt'}); }
  }
  return issues;
}

/** Read-only audit: local evidence is not proof of publication or remote application. */
export async function auditProposalReceipts(db: Dexie, accountId: string): Promise<ReceiptIssue[]> {
  if (!db.name.startsWith('EleeveonIndependentDB') || !accountId) throw Error('Independent account required');
  const rows = await db.table<StoredProposalReceipt, string>('independentAppliedJournals').where('accountId').equals(accountId).toArray();
  return inspectProposalReceipts(accountId, rows);
}
