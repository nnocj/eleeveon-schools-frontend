import type {VerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import type Dexie from 'dexie';
import {isEmptyRecoveryTarget,recoverManagedWorkspace} from './managedRecovery';
import {recoverStaffWorkspace} from './staffWorkspaceRecovery';
import {finishManagedJournalRecovery} from './managedJournalCatchup';
import {BASELINE_RECEIPTS,recoveryMarkerId} from './snapshotJournalBaseline';
export type PortalRecoveryState='ready'|'waiting-online'|'drive-disconnected'|'no-managed-backup';
/** Runs before editable portal mounts. Never opens a partially recovered Owner
 * workspace while its transactional journal-catch-up marker is present. */
export async function runPortalRecoveryCycle(db:Dexie,accountId:string,staff:VerifiedIndependentIdentity|undefined,signal:AbortSignal,onCoverage?:(notice:string)=>void,forceRefresh=false):Promise<PortalRecoveryState>{
 signal.throwIfAborted();const database=db.backendDB();
 if(!navigator.onLine){
  if(await isEmptyRecoveryTarget(database))return 'waiting-online';
  signal.throwIfAborted();
  if(!staff&&db.tables.some(t=>t.name===BASELINE_RECEIPTS)&&await db.table(BASELINE_RECEIPTS).get(recoveryMarkerId(accountId)))return 'waiting-online';
  signal.throwIfAborted();
 }
 const result=staff?await recoverStaffWorkspace(database,staff,signal,forceRefresh):await recoverManagedWorkspace(database,accountId,signal);
 signal.throwIfAborted();
 if(result.state==='existing'||result.state==='restored'){
  if(result.legacyCoverage||result.missingMedia)onCoverage?.([result.legacyCoverage?'This older backup does not contain advanced timetable or identity-card design records.':'',result.missingMedia?`${result.missingMedia} media assets have no local file in the backup.`:''].filter(Boolean).join(' '));
  if(!staff)await finishManagedJournalRecovery(db,accountId,signal);
  signal.throwIfAborted();return 'ready';
 }
 return result.state;
}
