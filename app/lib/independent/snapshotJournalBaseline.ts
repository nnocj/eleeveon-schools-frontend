import type {SchoolArchive} from './archive';
import {buildDriveCheckpointIndex,validBatchId,validJournalFileId,type JournalReceipt} from './journalCheckpoint';
import {verifyProposalReceipt} from './proposalReceipt';
export const BASELINE_RECEIPTS='independentAppliedJournals';
export const BASELINE_QUEUE='independentJournalQueue';
export const recoveryMarkerId=(accountId:string)=>JSON.stringify([accountId,'managed-recovery-pending',1]);
export type SnapshotJournalBaseline={version:1;accountId:string;receipts:JournalReceipt[]};
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
/** No timestamps or filenames imply that a batch was applied. Only exact committed receipts qualify. */
export function validateSnapshotJournalBaseline(value:unknown,accountId:string):SnapshotJournalBaseline{
 const b=value as SnapshotJournalBaseline;
 if(!b||b.version!==1||b.accountId!==accountId||!Array.isArray(b.receipts)||b.receipts.length>30000)throw Error('Invalid backup journal baseline');
 const rows=new Map<string,JournalReceipt>();const proposals:JournalReceipt[]=[];
 for(const r of b.receipts){
  if(!r||r.accountId!==accountId||typeof r.id!=='string'||!hash(r.digest)||typeof r.createdAt!=='string'||!Number.isFinite(Date.parse(r.createdAt))||rows.has(r.id))throw Error('Invalid or duplicate backup journal receipt');
  let id:unknown;try{id=JSON.parse(r.id);}catch{throw Error('Invalid backup journal receipt identity');}
  if(!Array.isArray(id)||id[0]!==accountId||JSON.stringify(id)!==r.id)throw Error('Invalid backup journal receipt scope');
  if(id.length===2&&validBatchId(id[1])){
   if(r.batchId!==undefined)throw Error('Unexpected batch receipt binding');
   if(r.driveCheckpoint!==undefined){const c=r.driveCheckpoint;if(!c||c.v!==1||!validJournalFileId(c.fileId)||!(c.proposal===null||(c.proposal&&hash(c.proposal.tag)&&hash(c.proposal.fingerprint))))throw Error('Invalid backup Drive checkpoint');}
  }else if(id.length===3&&id[1]==='staff-proposal'&&hash(id[2])&&validBatchId(r.batchId)&&r.driveCheckpoint===undefined){verifyProposalReceipt(r,accountId,id[2],r.digest,r.batchId);proposals.push(r);}
  else throw Error('Unresolved journal failure or recovery marker; reconcile before managed backup');
  rows.set(r.id,r);
 }
 for(const r of proposals)if(!rows.has(JSON.stringify([accountId,r.batchId])))throw Error('Missing committed proposal batch');
 const index=buildDriveCheckpointIndex(accountId,b.receipts);
 for(const r of b.receipts)if(r.driveCheckpoint&&!index.has(r.driveCheckpoint.fileId))throw Error('Incomplete backup checkpoint evidence');
 return {version:1,accountId,receipts:b.receipts.map(r=>({id:r.id,accountId:r.accountId,digest:r.digest,createdAt:r.createdAt,...(r.batchId!==undefined?{batchId:r.batchId}:{}),...(r.driveCheckpoint?{driveCheckpoint:r.driveCheckpoint}:{})}))};
}
/** Uses the same transaction snapshot as the school data, never a later receipt query. */
export function captureSnapshotJournalBaseline(source:SchoolArchive,accountId:string):SnapshotJournalBaseline|undefined{
 const receipts=source.tables.find(t=>t.name===BASELINE_RECEIPTS),queue=source.tables.find(t=>t.name===BASELINE_QUEUE);
 if(!receipts&&!queue)return undefined;
 if(!receipts||!queue||queue.rows.length)throw Error('Reconcile pending journal uploads before managed backup');
 if(receipts.keyPath!=='id'||receipts.rows.some(r=>!r.value||typeof r.value!=='object'||(r.value as JournalReceipt).id!==r.key))throw Error('Invalid snapshot receipt store');
 return validateSnapshotJournalBaseline({version:1,accountId,receipts:receipts.rows.map(r=>r.value)},accountId);
}
