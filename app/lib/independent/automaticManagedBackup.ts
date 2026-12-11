import {apiClient} from '../api/apiClient';
import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {managedRecoveryEnabled,verifyManagedBackupOwner,managedRecoveryKey} from './managedRecovery';
import {captureAccountScopedSchoolBackup} from './accountScopedSnapshot';
import {pendingJournals} from './driveOutbox';
import {writerCredential} from './journalWriter';
import {readWriterRecoveryStatus} from './writerRecoveryEvidence';
import {downloadDriveBackup,uploadCapturedDriveBackup,type DriveBackup,type TransferOptions} from './googleDriveBackup';
import {decryptSchoolArchive,type EncryptedArchive} from './archive';
import {validateAccountBoundSnapshot} from './backupVerification';
import {assertDriveSnapshotIsolation} from './driveIsolation';
import {backupContentDigest,backupDecision,readAutoBackupPreference,saveAutoBackupPreference,autoBackupStorageKey,readPendingAutomaticBackup,savePendingAutomaticBackup,type PendingAutomaticBackup} from './automaticBackupState';
export type AutoBackupResult={state:'disabled'|'unchanged'|'verified';verifiedAt?:string;records?:number};
/** Read-only inspection of school data; no journal application, claims, or local record mutation. */
export async function runAutomaticManagedBackup(databaseName:string,accountId:string,installationId:string,options:TransferOptions&{signal:AbortSignal}):Promise<AutoBackupResult>{
 if(!managedRecoveryEnabled(accountId)||!databaseName.startsWith('EleeveonIndependentDB')||databaseName.includes('_staff_recovery_v1_')||!installationId||!navigator.locks)throw Error('Automatic backup requires a supported Independent Owner workspace and Web Locks');
 const generation=getSessionGeneration(),storageKey=autoBackupStorageKey(accountId,databaseName,installationId),pendingKey=storageKey+':pending';
 const guard=()=>{options.signal.throwIfAborted();if(!isSessionGenerationCurrent(generation)||!readAutoBackupPreference(localStorage,storageKey).enabled)throw Error('Automatic backup consent or session changed');};
 // Use the same commit/outbox order as writer transfer and recovery evidence.
 // Ordinary direct writes do not all participate; the existing maintenance restriction remains.
 return navigator.locks.request('eleeveon-managed-backup:'+accountId,{signal:options.signal},()=>
 navigator.locks.request('eleeveon-authoritative-commit:'+accountId,{signal:options.signal},()=>
 navigator.locks.request('eleeveon-drive-outbox:'+accountId,{signal:options.signal},async():Promise<AutoBackupResult>=>{
  const preference=readAutoBackupPreference(localStorage,storageKey);if(!preference.enabled)return {state:'disabled'};
  guard();await verifyManagedBackupOwner(accountId,options.signal,generation);guard();
  const identity=await restoreVerifiedIndependentIdentity();guard();
  if(!identity||identity.accountId!==accountId||identity.grant.role!=='owner'||identity.grant.installationId!==installationId)throw Error('Verified Owner installation required');
  const writer=writerCredential(accountId),state=await readWriterRecoveryStatus(accountId,options.signal);guard();
  if(!state.registered||!state.credentialMatches||state.generation===null||state.pendingReservations!==0)throw Error('Register the authoritative writer and reconcile pending reservations first');
  if((await pendingJournals(accountId)).length)throw Error('Reconcile pending legacy journals first');
  const writerGeneration=state.generation;
  const latest=await apiClient<{accountId:string;connected:boolean;file:DriveBackup|null}>('/drive-connection/managed-recovery/latest',{signal:options.signal});guard();
  if(latest.accountId!==accountId||!latest.connected)throw Error('Connect the school Google Drive first');
  const previousId=latest.file?.id??null;
  const beforePublish=async()=>{guard();await verifyManagedBackupOwner(accountId,options.signal,generation);guard();if((await pendingJournals(accountId)).length)throw Error('Legacy journals appeared; candidate not published');};
  const finish=(digest:string,id:string,records:number):AutoBackupResult=>{
   guard();const verifiedAt=new Date().toISOString();
   // Commit the verified checkpoint before removing the recovery intent. If clearing fails, replay is idempotent.
   saveAutoBackupPreference(localStorage,storageKey,{...readAutoBackupPreference(localStorage,storageKey),checkpoint:{digest,fileId:id,verifiedAt}});
   localStorage.removeItem(pendingKey);
   return {state:'verified',verifiedAt,records};
  };
  const interrupted=readPendingAutomaticBackup(localStorage,pendingKey);
  if(interrupted){
   if(interrupted.generation!==writerGeneration||preference.checkpoint&&preference.checkpoint.fileId!==interrupted.previousId&&preference.checkpoint.fileId!==interrupted.candidate?.id)throw Error('Interrupted backup writer or checkpoint changed; review backup history');
   const candidate=interrupted.candidate;
   if(previousId!==interrupted.previousId&&previousId!==candidate?.id)throw Error('Latest managed backup changed; interrupted backup paused');
   if(candidate){
    // The local marker contains only identities and hashes, not school records or encryption secrets.
    // Re-download and authenticate the exact encrypted candidate before requesting durable server reconciliation.
    const passphrase=await managedRecoveryKey(accountId,false,options.signal);guard();
    const encrypted=await downloadDriveBackup(candidate.id,options);guard();
    const bytes=new TextEncoder().encode(encrypted),sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(bytes.byteLength!==candidate.bytes||sha256!==candidate.sha256)throw Error('Interrupted backup byte verification failed');
    const snapshot=await decryptSchoolArchive(JSON.parse(encrypted) as EncryptedArchive,passphrase);guard();
    const verified=validateAccountBoundSnapshot(snapshot,databaseName,accountId);assertDriveSnapshotIsolation(snapshot,accountId);
    if(await backupContentDigest(snapshot)!==interrupted.digest)throw Error('Interrupted backup content verification failed');
    await beforePublish();
    const published=await apiClient<{id:string;name:string}>('/drive-connection/transfers/recover-automatic',{method:'POST',body:{attemptId:interrupted.attemptId,writer,generation:writerGeneration,previousId:interrupted.previousId,fileId:candidate.id,sha256:candidate.sha256,bytes:candidate.bytes},signal:options.signal});guard();
    if(published.id!==candidate.id)throw Error('Recovered backup identity mismatch');
    return finish(interrupted.digest,candidate.id,verified.records);
   }
   // No verified candidate was recorded. Restart from a fresh snapshot, not unverified bytes.
   const abandoned=await apiClient<{abandoned:boolean}>('/drive-connection/transfers/abandon-automatic',{method:'POST',body:{attemptId:interrupted.attemptId,writer,generation:writerGeneration},signal:options.signal});guard();
   if(!abandoned.abandoned)throw Error('Interrupted backup could not be abandoned');
   localStorage.removeItem(pendingKey);
  }
  const snapshot=await captureAccountScopedSchoolBackup(databaseName,accountId,true);guard();
  if((await pendingJournals(accountId)).length)throw Error('Legacy journals appeared during capture');
  const digest=await backupContentDigest(snapshot);guard();
  if(backupDecision(preference.checkpoint,digest,previousId)==='unchanged')return {state:'unchanged',verifiedAt:preference.checkpoint?.verifiedAt};
  const passphrase=await managedRecoveryKey(accountId,true,options.signal);guard();
  // Persist intent before the first network request. Even a lost start response can be reconciled by attempt ID.
  let pending:PendingAutomaticBackup={attemptId:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),digest,previousId,generation:writerGeneration};
  const persist=(next:PendingAutomaticBackup)=>{guard();savePendingAutomaticBackup(localStorage,pendingKey,next);pending=next;};
  persist(pending);
  const result=await uploadCapturedDriveBackup(snapshot,{...options,databaseName,accountId,passphrase,managed:true,automatic:{writer,generation:writerGeneration,previousId,attemptId:pending.attemptId},onTransferStarted:id=>persist({...pending,transferId:id}),beforePublish:async candidate=>{await beforePublish();if(!pending.transferId)throw Error('Missing durable automatic transfer identity');persist({...pending,candidate});}});
  guard();return finish(digest,result.id,result.records);
 })));
}
