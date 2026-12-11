/** Explicit, active-Owner-only encrypted school-data export. No Drive upload,
 * license changes, ordinary portal permission, or post-expiry authorization. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {assertRenewableDatabaseTarget,openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import {captureAccountScopedSchoolBackup,SNAPSHOT_SCHOOL_STORES} from './accountScopedSnapshot';
import {encryptSchoolArchive,decryptSchoolArchive} from './archive';
import {validateAccountBoundSnapshot} from './backupVerification';
import {assertDriveSnapshotIsolation} from './driveIsolation';
import {validateSnapshotJournalBaseline} from './snapshotJournalBaseline';
type Plan=ReturnType<typeof planRenewablePortal>;
const MAX_BYTES=8*1024*1024;
export async function prepareRenewableOwnerExport(plan:Plan,selector:string|null,actualName:string,passphrase:string,signal:AbortSignal,current:()=>boolean,verify:()=>Promise<void>){
 let schemaChanged=false;
 const guard=()=>{signal.throwIfAborted();if(schemaChanged||!current()||Date.now()>=plan.expiresAt*1000)throw Error('Export authorization changed');};
 guard();assertRenewableDatabaseTarget(plan,selector,actualName);
 const account=plan.membership.accountId;if(plan.membership.role!=='super_admin'||!account)throw Error('Owner required');
 if(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256)throw Error('Backup passphrase must contain 12–256 characters');
 await verify();guard();
 const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);
 db.onversionchange=()=>{schemaChanged=true;db.close();};
 try{
  guard();const snapshot=await captureAccountScopedSchoolBackup(plan.databaseName,account,true);guard();
  const info=validateAccountBoundSnapshot(snapshot,plan.databaseName,account);assertDriveSnapshotIsolation(snapshot,account);
  if(!info.records||info.records>100000||!snapshot.journalBaseline||snapshot.tables.some(t=>!SNAPSHOT_SCHOOL_STORES.has(t.name)))throw Error('Export snapshot requires reconciliation');
  validateSnapshotJournalBaseline(snapshot.journalBaseline,account);
  const original=JSON.stringify(snapshot);if(new TextEncoder().encode(original).byteLength>MAX_BYTES)throw Error('Export exceeds pilot size limit');
  const encrypted=await encryptSchoolArchive(snapshot,passphrase);guard();
  const content=JSON.stringify(encrypted);if(new TextEncoder().encode(content).byteLength>MAX_BYTES)throw Error('Encrypted export exceeds pilot size limit');
  const recovered=await decryptSchoolArchive(encrypted,passphrase);guard();if(JSON.stringify(recovered)!==original)throw Error('Encrypted export verification failed');
  await verify();guard();
  return {content,filename:`eleeveon-school-${snapshot.createdAt.replace(/[:.]/g,'-')}-${crypto.randomUUID().slice(0,8)}.eleeveonbak`,records:info.records,tables:info.tables,bytes:new TextEncoder().encode(content).byteLength};
 }finally{db.close();}
}
