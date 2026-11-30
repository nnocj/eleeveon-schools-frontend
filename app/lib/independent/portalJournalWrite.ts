import Dexie from 'dexie';
import {db} from '../db/db';
import {restoreVerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {SCHOOL_STORES} from './accountScopedSnapshot';
import {loadOfflineOwnerJournalKey} from './journalKeyVault';
import {commitJournalChanges} from './atomicJournalQueue';
import {recordRevision} from './recordRevision';
export const portalJournalFlag=(accountId:string)=>'eleeveon-experimental-portal-journal:'+accountId;
/** Explicit opt-in only. Returns false for legacy paths. Never falls back after an atomic failure. */
export async function journalPortalWrite(table:string,accountId:string,id:string,previous:unknown,next:Record<string,unknown>):Promise<boolean>{
 if(!db.name.startsWith('EleeveonIndependentDB')||!SCHOOL_STORES.has(table))return false;
 const selected=localStorage.getItem('eleeveon_account_id');
 if(!selected||!localStorage.getItem(portalJournalFlag(selected)))return false;
 if(selected!==accountId)throw new Error('Selected account mismatch');
 if(Dexie.currentTransaction)throw new Error('This nested portal mutation is not yet journal-enabled');
 const identity=await restoreVerifiedIndependentIdentity();
 if(!identity||identity.accountId!==accountId||identity.grant.role!=='owner'||next.accountId!==accountId||next.id!==id)throw new Error('Experimental journal requires verified Owner and matching record');
 const key=await loadOfflineOwnerJournalKey(accountId);
 if(!key)throw new Error('Synchronization key missing; record not changed');
 await commitJournalChanges(db,accountId,identity.grant.installationId,key,[{table,key:id,operation:'put',value:next,baseRevision:await recordRevision(previous)}]);
 return true;
}
