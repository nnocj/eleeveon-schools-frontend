import { independentJournalProvider, openJournal } from './driveJournal';
import { restoreVerifiedIndependentIdentity } from '../auth/independentVerifiedIdentity';
import { revalidateIndependentIdentity } from '../auth/revalidateIndependentIdentity';

export async function requireJournalOwner(accountId:string) {
 const identity=await restoreVerifiedIndependentIdentity();
 if(!identity || identity.accountId!==accountId || identity.membership.role!=='super_admin') throw new Error('Online Owner authorization required');
 const result=await revalidateIndependentIdentity(identity);
 if(result==='offline')throw Error('Online verification temporarily unavailable');
 if(result!=='verified')throw Error('Online Owner authorization required');
}
/** Dedicated random 256-bit key. Never use a backup passphrase. */
export function generateJournalKey():string {
 return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function importJournalKey(secret:string):Promise<CryptoKey>{
 if(!/^[a-fA-F0-9]{64}$/.test(secret))throw new Error('Enter the 64-character synchronization key');
 const bytes=new Uint8Array(32);for(let i=0;i<32;i++)bytes[i]=parseInt(secret.slice(i*2,i*2+2),16);
 try{return await crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);}finally{bytes.fill(0);}
}
export type JournalAudit={unique:number;duplicates:number;changes:number;tables:Record<string,number>};
/** Read-only: never writes incoming school records or advances a sync checkpoint. */
export async function auditJournals(accountId:string,key:CryptoKey,signal:AbortSignal):Promise<JournalAudit>{
 await requireJournalOwner(accountId);
 const result:JournalAudit={unique:0,duplicates:0,changes:0,tables:Object.create(null)};
 const digests=new Set<string>(), batches=new Map<string,string>(), pages=new Set<string>();let page:string|undefined;
 do {
  signal.throwIfAborted();if(page){if(pages.has(page))throw new Error('Repeated Drive page token');pages.add(page);}
  const response=await independentJournalProvider.list(page);
  for(const file of response.files){
   signal.throwIfAborted();if(result.unique+result.duplicates>=1000)throw new Error('Audit limit reached (1000 objects)');
   const object=await independentJournalProvider.get(file.id);
   if(object.digest!==file.appProperties.journalDigest)throw new Error('Journal metadata mismatch');
   const batch=await openJournal(object.encrypted,object.digest,accountId,key);
   const previous=batches.get(batch.batchId);
   if(previous && previous!==object.digest)throw new Error('Conflicting journal batch identity');
   if(digests.has(object.digest)){result.duplicates++;continue;}
   digests.add(object.digest);batches.set(batch.batchId,object.digest);result.unique++;
   for(const change of batch.changes){result.changes++;result.tables[change.table]=(result.tables[change.table]||0)+1;}
  }
  page=response.nextPageToken;
 }while(page);
 return result;
}
