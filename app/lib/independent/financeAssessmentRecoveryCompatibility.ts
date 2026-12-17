import type { SchoolArchive } from './archive';
import { FINANCE_ASSESSMENT_TABLE_NAMES } from '../db/modules/finance-assessment.tables';
import { nativeLayout, rehearseAdditiveUpgrade, type NativeStore } from './financeAssessmentUpgradePreflight';
import { validateSnapshotJournalBaseline } from './snapshotJournalBaseline';
import { assertDriveSnapshotIsolation } from './driveIsolation';

const dedicated = new Set<string>(FINANCE_ASSESSMENT_TABLE_NAMES);
/** Existing backup and package paths must not silently omit dedicated records.
 * Never expands the journal or staff recovery allowlists. */
export function assertNoUnmappedFinanceAssessmentStores(names: Iterable<string>): void {
  const blocked = [...new Set(names)].filter(name => dedicated.has(name)).sort();
  if (blocked.length) throw new Error(`Finance/assessment data requires a compatible backup or migration path; operation blocked (${blocked.join(', ')}).`);
}

/** A managed Drive archive is a school-data projection, NOT a full native DB.
 * This verifies the exact released school-store projection and the committed
 * journal baseline. Archive bytes must have been decrypted and authenticated
 * by the caller. This never promotes an archive, registers v2 or permits restore. */
export function rehearseScopedFinanceAssessmentRecovery(args: {
  archive: SchoolArchive; accountId: string; databaseName: string;
  source: Readonly<Record<string,string>>; target: Readonly<Record<string,string>>;
  schoolStores: ReadonlySet<string>; liveVersion: number; liveStores: readonly NativeStore[];
}) {
  const { archive:a, accountId, databaseName, source, target, schoolStores } = args;
  if (!accountId || !databaseName.startsWith('EleeveonIndependentDB_') || a?.format !== 'eleeveon-independent-snapshot' || a.version !== 1 || a.database !== databaseName || a.accountId !== accountId || a.indexedDBVersion !== 10 || !Number.isFinite(Date.parse(a.createdAt)) || !Array.isArray(a.tables)) throw Error('Invalid Independent v1 scoped archive identity');
  if (a.tables.length > 1000) throw Error('Archive store limit exceeded');
  const plan = rehearseAdditiveUpgrade({source,target,sourceVersion:1,targetVersion:2,liveVersion:args.liveVersion,liveStores:args.liveStores});
  const additions = new Set(plan.addedStores);
  if (additions.size !== dedicated.size || [...dedicated].some(n=>!additions.has(n))) throw Error('Unexpected finance/assessment schema additions');
  if (a.tables.some(t=>!t || typeof t.name !== 'string' || !Array.isArray(t.rows))) throw Error('Malformed scoped archive');
  const expected = new Map(nativeLayout(source).filter(s=>schoolStores.has(s.name)).map(s=>[s.name,s]));
  if (!expected.size) throw Error('No released school-data stores');
  const seen = new Set<string>(); let records=0;
  for(const table of a.tables){
    const store=expected.get(table.name);
    if (!store || seen.has(table.name) || JSON.stringify(store.keyPath)!==JSON.stringify(table.keyPath) || store.autoIncrement!==table.autoIncrement) throw Error('Unexpected or duplicate scoped archive store: '+table.name);
    seen.add(table.name);
    const ids=new Set<string>();
    for(const row of table.rows){
      if (!row || typeof row !== 'object' || !('key' in row) || !('value' in row)) throw Error('Malformed archive row');
      if (store.keyPath==='id') {
        const value=row.value as Record<string,unknown> | null;
        if(typeof row.key!=='string'||!row.key||!value||value.id!==row.key||ids.has(row.key)) throw Error('Invalid or duplicate archive record identity: '+table.name);
        ids.add(row.key);
      }
      records++;
    }
  }
  if(seen.size!==expected.size) throw Error('Incomplete scoped school-data projection');
  if(!records) throw Error('No school records in archive');
  assertDriveSnapshotIsolation(a,accountId);
  // No timestamps imply a committed journal. Validate exact receipt evidence.
  const baseline=validateSnapshotJournalBaseline(a.journalBaseline,accountId);
  return {...plan,schoolStoreCount:seen.size,schoolRecordCount:records,committedJournalReceipts:baseline.receipts.length,
    excludedLocalStores:Object.keys(source).filter(n=>!expected.has(n)).sort(),
    archiveRewritten:false as const,requiresFreshBackup:true as const,requiresWriterQuiescence:true as const,requiresJournalReconciliation:true as const};
}
