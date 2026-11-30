import type Dexie from 'dexie';
import { requireJournalOwner } from './journalAudit';

const STORE = 'independentAppliedJournals';
const MARKER = 'writer-transfer-suspension:v1';
const installed = new WeakSet<Dexie>();
const independent = (name: string) => name === 'EleeveonIndependentDB' || name.startsWith('EleeveonIndependentDB_');

/** Database-wide maintenance barrier for Dexie writes, including bulk writes.
 * The receipt store is included in every protected write transaction so the
 * durable marker and mutations are serialized by IndexedDB across tabs. */
export function installWriterWriteSuspension(db: Dexie): void {
  if (!independent(db.name) || installed.has(db)) return;
  db.use({ stack: 'dbcore', name: 'independent-writer-suspension', create(core) {
    if (!core.schema.tables.some(t => t.name === STORE)) return core;
    return {
      ...core,
      transaction(stores, mode, options) {
        return core.transaction(mode === 'readwrite' ? [...new Set([...stores, STORE])] : stores, mode, options);
      },
      table(name) {
        const table = core.table(name);
        return { ...table, async mutate(req) {
          // Marker management uses a native transaction, not this middleware.
          const marker = await core.table(STORE).get({trans: req.trans, key: MARKER});
          if (marker !== undefined) throw new Error('Independent database writes suspended for writer maintenance');
          return table.mutate(req);
        }};
      }
    };
  }});
  installed.add(db);
}

/** Explicit maintenance operation only; does not authorize writer transfer.
 * Native transaction is restricted to the local coordination marker. */
export async function setWriterWriteSuspension(db: Dexie, accountId: string, suspended: boolean): Promise<void> {
  if (!independent(db.name) || !installed.has(db) || !accountId) throw new Error('Protected Independent database required');
  await requireJournalOwner(accountId);
  await db.open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.backendDB().transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Suspension transaction aborted'));
    const read = store.get(MARKER);
    read.onsuccess = () => {
      if (read.result && read.result.ownerAccount !== accountId) { tx.abort(); return; }
      if (suspended) store.put({id: MARKER, ownerAccount: accountId, suspendedAt: new Date().toISOString()});
      else store.delete(MARKER);
    };
  });
}
