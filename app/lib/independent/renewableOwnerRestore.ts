import {decryptSchoolArchive,type EncryptedArchive} from './archive';
import {validateAccountBoundSnapshot} from './backupVerification';
import {assertDriveSnapshotIsolation} from './driveIsolation';
import {installManagedOwnerSnapshot} from './managedRecovery';
import {assertRenewableDatabaseTarget,openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
type Plan=ReturnType<typeof planRenewablePortal>;
export async function restoreRenewableOwnerBackup(raw:unknown,plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,verify:()=>Promise<void>,factory:IDBFactory=indexedDB){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Owner recovery authorization changed');};
 guard();assertRenewableDatabaseTarget(plan,selector,actualName);if(plan.membership.role!=='super_admin')throw Error('Owner recovery required');
 const r=raw as Record<string,unknown>;
 if(!r||r.accountId!==plan.membership.accountId||r.licenseId!==plan.licenseId||r.installationId!==plan.installationId||r.subscriptionId!==plan.subscriptionId||r.periodId!==plan.periodId||r.membershipId!==plan.membership.id||r.userId!==plan.userId)throw Error('Owner recovery response binding mismatch');
 if(r.state==='drive-disconnected'||r.state==='no-managed-backup'){if(r.encrypted!==null||r.secret!==null)throw Error('Unexpected Owner recovery payload');return {state:r.state} as const;}
 if(r.state!=='ready'||typeof r.encrypted!=='string'||r.encrypted.length>8*1024*1024||typeof r.secret!=='string'||!/^[a-f0-9]{64}$/.test(r.secret))throw Error('Invalid Owner recovery payload');
 const snapshot=await decryptSchoolArchive(JSON.parse(r.encrypted) as EncryptedArchive,r.secret);guard();
 const info=validateAccountBoundSnapshot(snapshot,plan.databaseName,plan.membership.accountId!);assertDriveSnapshotIsolation(snapshot,plan.membership.accountId!);
 if(!info.records||info.records>100000)throw Error('Empty or oversized Owner snapshot');
 // Existing feature-restricted data is preserved; this is a recovery-only
 // operation, not permission to use those features or mount the portal.
 await verify();guard();const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,factory);
 try{return await installManagedOwnerSnapshot(db,plan.membership.accountId!,snapshot,signal,guard,verify);}finally{db.close();}
}
