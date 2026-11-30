import type Dexie from 'dexie';
import { SCHOOL_STORES } from './accountScopedSnapshot';
import type { JournalChange } from './driveJournal';

export type CaptureEvent = { accountId: string; changes: JournalChange[] };
type Tx = { on(event: 'complete' | 'abort', callback: () => void): void };
const active = new WeakSet<Dexie>();
function belongs(value: unknown, accountId: string): boolean {
  return !!value && typeof value === 'object' && (value as Record<string, unknown>).accountId === accountId;
}
/** Opt-in observer for Dexie writes. Does not persist or upload changes. */
export function observeSchoolMutations(database: Dexie, accountId: string,
  onCommit: (event: CaptureEvent) => void, onError: (error: unknown) => void): () => void {
  if (!accountId || active.has(database)) throw new Error('Missing account or observer already active');
  active.add(database);
  let stopped = false;
  const pending = new WeakMap<object, JournalChange[]>();
  const cleanup: (() => void)[] = [];
  function record(tx: Tx, change: JournalChange) {
    if (stopped) return;
    let changes = pending.get(tx);
    if (!changes) {
      changes = []; pending.set(tx, changes);
      tx.on('abort', () => { pending.delete(tx); });
      tx.on('complete', () => {
        const committed = pending.get(tx); pending.delete(tx);
        if (!stopped && committed?.length) {
          try { onCommit({ accountId, changes: committed }); } catch (error) { onError(error); }
        }
      });
    }
    changes.push(change);
  }
  try {
    for (const table of database.tables) {
      if (!SCHOOL_STORES.has(table.name)) continue;
      const creating = function(this: { onsuccess?: (key: unknown) => void }, key: unknown, value: unknown, tx: Tx) {
        if (!belongs(value, accountId)) return;
        const copy = structuredClone(value);
        this.onsuccess = (actualKey) => record(tx, { table: table.name, key: actualKey ?? key, operation: 'put', value: copy });
      };
      const updating = function(this: { onsuccess?: (value: unknown) => void }, mods: unknown, key: unknown, old: unknown, tx: Tx) {
        if (!belongs(old, accountId)) return;
        const next = structuredClone(old) as Record<string, unknown>;
        for (const [path, value] of Object.entries(mods as Record<string, unknown>)) {
          // Dexie supports dotted key paths; avoid guessing their semantics.
          if (path.includes('.') || path === '__proto__' || path === 'constructor' || path === 'prototype') {
            onError(new Error('Unsupported update path; mutation requires reconciliation')); return;
          }
          if (value === undefined) delete next[path]; else next[path] = structuredClone(value);
        }
        if (!belongs(next, accountId)) { onError(new Error('Account-changing update excluded')); return; }
        this.onsuccess = () => record(tx, { table: table.name, key, operation: 'put', value: next });
      };
      const deleting = function(this: { onsuccess?: () => void }, key: unknown, old: unknown, tx: Tx) {
        if (belongs(old, accountId)) this.onsuccess = () => record(tx, { table: table.name, key, operation: 'delete' });
      };
      table.hook('creating', creating); cleanup.push(() => table.hook('creating').unsubscribe(creating));
      table.hook('updating', updating); cleanup.push(() => table.hook('updating').unsubscribe(updating));
      table.hook('deleting', deleting); cleanup.push(() => table.hook('deleting').unsubscribe(deleting));
    }
  } catch (error) { stopped = true; cleanup.forEach(fn => fn()); active.delete(database); throw error; }
  return () => { if (stopped) return; stopped = true; cleanup.forEach(fn => fn()); active.delete(database); };
}
