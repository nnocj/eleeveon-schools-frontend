/** Online-only expired Owner recovery. Never installs license/session claims. */
import {openExistingExpiredOwnerDatabase} from './renewableDatabaseInitialization';
import {captureAccountScopedSchoolBackup,SNAPSHOT_SCHOOL_STORES} from './accountScopedSnapshot';
import {validateAccountBoundSnapshot} from './backupVerification';
import {assertDriveSnapshotIsolation} from './driveIsolation';
import {validateSnapshotJournalBaseline} from './snapshotJournalBaseline';
import {encryptSchoolArchive,decryptSchoolArchive} from './archive';
export type RecoveryAction='summary'|'export';
export type RecoveryRequest={accountId:string;licenseId:string;installationId:string;action:RecoveryAction};
export type RecoveryEvidence=RecoveryRequest&{kind:'expired_owner_recovery_v1';userId:string;subscriptionId:string;periodId:string;paidThrough:string;graceEndsAt:string;checkedAt:string;expiresAt:string;workspaceAuthorization:false;writeAuthorization:false};
const identity=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=128;
export function validateExpiredRecoveryEvidence(raw:unknown,request:RecoveryRequest,now=Date.now()):RecoveryEvidence{
 if(!raw||typeof raw!=='object')throw Error('Missing recovery evidence');const e=raw as RecoveryEvidence;
 if(e.kind!=='expired_owner_recovery_v1'||e.workspaceAuthorization!==false||e.writeAuthorization!==false||e.accountId!==request.accountId||e.licenseId!==request.licenseId||e.installationId!==request.installationId||e.action!==request.action||![e.accountId,e.userId,e.subscriptionId,e.periodId].every(identity)||!/^[A-Za-z0-9_-]{1,128}$/.test(e.licenseId)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(e.installationId))throw Error('Recovery identity mismatch');
 const [paid,grace,checked,expires]=[e.paidThrough,e.graceEndsAt,e.checkedAt,e.expiresAt].map(Date.parse);
 if(![paid,grace,checked,expires,now].every(Number.isFinite)||grace<paid||grace-paid>30*86400000||paid>checked||checked>now+30000||expires<=now||expires<=checked||expires-checked>120000||(request.action==='summary'&&expires>grace))throw Error('Recovery evidence expired or invalid');return e;
}
export async function runExpiredOwnerRecovery(request:RecoveryRequest,authorize:()=>Promise<unknown>,signal:AbortSignal,current:()=>boolean,passphrase?:string){
 const sessionGuard=()=>{signal.throwIfAborted();if(!current())throw Error('Recovery session changed');};
 sessionGuard();if(request.action==='export'&&(typeof passphrase!=='string'||passphrase.length<12||passphrase.length>256))throw Error('Backup passphrase must contain 12–256 characters');
 const before=validateExpiredRecoveryEvidence(await authorize(),request);sessionGuard();let changed=false;
 const guard=()=>{sessionGuard();if(changed||Date.now()>=Date.parse(before.expiresAt))throw Error('Recovery authorization changed');};
 const name=`EleeveonIndependentDB_${before.licenseId}_baseline_v1`;
 const db=await openExistingExpiredOwnerDatabase(before.licenseId,name,signal,guard);db.onversionchange=()=>{changed=true;db.close();};
 try{
  guard();const snapshot=await captureAccountScopedSchoolBackup(name,before.accountId,true);guard();
  const info=validateAccountBoundSnapshot(snapshot,name,before.accountId);assertDriveSnapshotIsolation(snapshot,before.accountId);
  if(!info.records||info.records>100000||!snapshot.journalBaseline||snapshot.tables.some(t=>!SNAPSHOT_SCHOOL_STORES.has(t.name)))throw Error('Recovery snapshot requires reconciliation');
  validateSnapshotJournalBaseline(snapshot.journalBaseline,before.accountId);
  const original=JSON.stringify(snapshot);if(new TextEncoder().encode(original).byteLength>8*1024*1024)throw Error('Recovery size limit');
  let file:null|{content:string;filename:string}=null;
  if(request.action==='export'){
   const encrypted=await encryptSchoolArchive(snapshot,passphrase!);guard();const content=JSON.stringify(encrypted);
   if(new TextEncoder().encode(content).byteLength>8*1024*1024)throw Error('Encrypted recovery size limit');
   if(JSON.stringify(await decryptSchoolArchive(encrypted,passphrase!))!==original)throw Error('Encrypted recovery verification failed');guard();
   file={content,filename:`eleeveon-school-recovery-${snapshot.createdAt.replace(/[:.]/g,'-')}-${crypto.randomUUID().slice(0,8)}.eleeveonbak`};
  }
  // No result is released on stale identity, renewed subscription, revoked
  // membership/device or an expired grace window. Do not persist this evidence.
  const after=validateExpiredRecoveryEvidence(await authorize(),request);guard();
  for(const key of ['userId','subscriptionId','periodId','paidThrough','graceEndsAt'] as const)if(after[key]!==before[key])throw Error('Recovery evidence changed');
  return {records:info.records,tables:info.tables,file,graceEndsAt:after.graceEndsAt};
 }finally{db.close();}
}
