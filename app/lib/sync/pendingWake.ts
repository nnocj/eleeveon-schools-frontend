import Dexie from "dexie";
import { db } from "../db/db";
import { PUSH_SYNC_TABLES } from "./syncTables";
import { hasPendingWrites } from "./pushSync";
import { isSyncRunning } from "./runSync";
import { readCachedSyncPolicy } from "./syncPolicyCache";

// A few editors commit directly through Dexie. Observe the local commit,
// not the network. An ordinary pull with synced rows cannot create a push loop.
export function watchPendingWrites(accountId: string, current: () => boolean, wake: () => void) {
  const prefix = "idb://" + db.name + "/";
  const allowed = new Set<string>(PUSH_SYNC_TABLES);
  const changed = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { void check(); }, 1800);
  };
  const check = async () => {
    if (stopped || !current()) return;
    if (isSyncRunning()) { schedule(); return; }
    const names = [...changed];
    changed.clear();
    if (readCachedSyncPolicy(accountId)?.allowPush === false) return;
    try {
      if (await hasPendingWrites(accountId, names) && !stopped && current()) wake();
    } catch (error) {
      if (!stopped && current()) console.warn("[sync] local pending check failed", error);
    }
  };
  function committed(parts: Record<string, unknown>) {
    if (stopped || !current()) return;
    for (const path of Object.keys(parts)) {
      if (!path.startsWith(prefix)) continue;
      const name = path.slice(prefix.length).split("/")[0];
      if (allowed.has(name)) changed.add(name);
    }
    if (changed.size) schedule();
  }
  Dexie.on("storagemutated", committed);
  // Recover a locally committed edit even after an interrupted browser close.
  for (const name of allowed) changed.add(name);
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    Dexie.on("storagemutated").unsubscribe(committed);
  };
}
