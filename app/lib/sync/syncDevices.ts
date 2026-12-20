/** Device registration is metadata, not an authorization grant. The server
 * still authorizes every operation and touches the device during push/pull. */
import { db } from '../db/db';
import { assertAccountId, getAccountId, getDeviceId, SYNC_ENDPOINTS } from './syncConfig';
import { syncHttp } from './syncHttp';
import { getSessionGeneration, isSessionGenerationCurrent } from '../auth/sessionGeneration';
// Push/pull update last-seen metadata. Register again only on a new
// session/device, after a failure, or on an explicit metadata change.
let completed: { key: string; at: number; record: Awaited<ReturnType<typeof upsertLocalSyncDevice>> } | undefined;
let inFlight: { key: string; promise: ReturnType<typeof upsertLocalSyncDevice> } | undefined;
export async function upsertLocalSyncDevice(patch?: Record<string, any>) {
  const accountId = assertAccountId();
  const deviceId = getDeviceId();
  const id = `${accountId}:${deviceId}`;
  const now = new Date().toISOString();
  const record = {
    id, accountId, deviceId,
    deviceName: typeof navigator !== 'undefined' ? navigator.userAgent?.slice(0,120) : undefined,
    platform: typeof navigator !== 'undefined' ? navigator.platform : 'web',
    lastSeenAt: now, active: true, updatedAt: now, createdAt: now,
    ...(patch || {}),
  };
  const table = (db as any).syncDevices;
  if (table) {
    const existing = await table.get(id).catch(() => null);
    await table.put({...existing,...record,createdAt:existing?.createdAt || record.createdAt});
  }
  return record;
}
export async function registerSyncDevice(options?: { silent?: boolean; patch?: Record<string, any>; force?: boolean }) {
  const accountId = assertAccountId(), deviceId = getDeviceId(), generation = getSessionGeneration();
  const key = JSON.stringify([generation,accountId,deviceId]);
  const current = () => getAccountId() === accountId && getDeviceId() === deviceId && isSessionGenerationCurrent(generation);
  const routine = !options?.force && !options?.patch;
  if (routine && completed?.key === key) return completed.record;
  if (routine && inFlight?.key === key) return inFlight.promise;
  const promise = (async () => {
    const local = await upsertLocalSyncDevice(options?.patch);
    if (!current()) throw new Error('Session changed before device registration.');
    try {
      const result = await syncHttp<{ok?:boolean}>(SYNC_ENDPOINTS.DEVICE_REGISTER,{method:'POST',body:local});
      if (!current()) throw new Error('Session changed during device registration.');
      if (result?.ok === false) throw new Error('Device registration was rejected.');
      completed = {key,at:Date.now(),record:local};
    } catch (error: any) {
      const message = error?.message || String(error);
      if (!options?.silent && !/404|not found|Cannot POST|Cannot GET/i.test(message)) throw error;
    }
    return local;
  })();
  if (routine) inFlight = {key,promise};
  try { return await promise; }
  finally { if (inFlight?.promise === promise) inFlight = undefined; }
}
