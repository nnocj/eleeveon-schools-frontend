import {writerCredential,writerGeneration} from './journalWriter';
import { apiClient } from '../api/apiClient';
import { SCHOOL_STORES } from './accountScopedSnapshot';
import { decodeIDB } from './restoreCodec';
import { encodeIDB } from './archive';
export type JournalChange={table:string;key:unknown;operation:'put'|'delete';value?:unknown;baseRevision?:string};
export type ProposalReceipt={tag:string;fingerprint:string};
export type JournalBatch={accountId:string;deviceId:string;batchId:string;createdAt:string;changes:JournalChange[];proposalReceipt?:ProposalReceipt};
const enc=new TextEncoder();
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const b64=(b:Uint8Array)=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function validate(batch:JournalBatch,accountId:string,version:number){
 if(version===1 && batch.proposalReceipt!==undefined)throw new Error("Unexpected legacy proposal receipt");
 if(version===2){const r=batch.proposalReceipt;if(!r||typeof r.tag!=="string"||typeof r.fingerprint!=="string"||! /^[a-f0-9]{64}$/.test(r.tag)||! /^[a-f0-9]{64}$/.test(r.fingerprint))throw new Error("Invalid distributed proposal receipt");}
 if(batch.accountId!==accountId||!batch.deviceId||!batch.batchId||!Array.isArray(batch.changes)||!batch.changes.length)throw new Error('Invalid journal account or batch');
 for(const c of batch.changes){if(!SCHOOL_STORES.has(c.table)||!['put','delete'].includes(c.operation)||c.key===undefined)throw new Error('Invalid journal change');if(c.baseRevision!==undefined && (typeof c.baseRevision!=='string'||! /^(missing|[a-f0-9]{64})$/.test(c.baseRevision)))throw new Error('Invalid base revision');if(c.operation==='put'&&(!c.value||typeof c.value!=='object'||(c.value as Record<string,unknown>).accountId!==accountId))throw new Error('Cross-account journal record');}
}
/** Caller supplies a dedicated sync key; never reuse a manual backup passphrase. */
export async function sealJournal(batch:JournalBatch,key:CryptoKey){
 const version=batch.proposalReceipt===undefined?1:2;validate(batch,batch.accountId,version);const iv=crypto.getRandomValues(new Uint8Array(12));
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('eleeveon-journal-v'+version+':'+batch.accountId)},key,enc.encode(JSON.stringify(await encodeIDB(batch))));
 const encrypted=JSON.stringify({format:'eleeveon-journal',version,iv:b64(iv),payload:b64(new Uint8Array(payload))});
 if(enc.encode(encrypted).length>1000000)throw new Error('Journal batch exceeds 1 MB; split before sealing');
 return {encrypted,digest:hex(await crypto.subtle.digest('SHA-256',enc.encode(encrypted)))};
}
export async function openJournal(encrypted:string,digest:string,accountId:string,key:CryptoKey):Promise<JournalBatch>{
 if(hex(await crypto.subtle.digest('SHA-256',enc.encode(encrypted)))!==digest)throw new Error('Journal digest mismatch');
 const e=JSON.parse(encrypted);if(e.format!=='eleeveon-journal'||![1,2].includes(e.version))throw new Error('Unsupported journal');
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv),additionalData:enc.encode('eleeveon-journal-v'+e.version+':'+accountId)},key,unb64(e.payload));
 const batch=await decodeIDB(JSON.parse(new TextDecoder().decode(plain))) as JournalBatch;validate(batch,accountId,e.version);return batch;
}
export const independentJournalProvider={
 put:(object:{encrypted:string;digest:string},accountId:string,proposalTag?:string)=>apiClient<{id:string}>('/drive-connection/journal',{method:'POST',body:{...object,writer:writerCredential(accountId),generation:writerGeneration(accountId),proposalTag}}),
 list:(page?:string)=>apiClient<{nextPageToken?:string;files:{id:string;name:string;appProperties:{journalDigest:string}}[]}>('/drive-connection/journal'+(page?'?page='+encodeURIComponent(page):'')),
 get:(id:string)=>apiClient<{encrypted:string;digest:string}>('/drive-connection/journal/'+encodeURIComponent(id))
};
