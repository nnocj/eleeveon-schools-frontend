import {proposalReceiptId,verifyProposalReceipt,type StoredProposalReceipt} from './proposalReceipt';
export type DriveCheckpoint = {v:1;fileId:string;proposal:{tag:string;fingerprint:string}|null};
export type JournalReceipt = StoredProposalReceipt & {driveCheckpoint?:DriveCheckpoint};
const digestPattern=/^[a-f0-9]{64}$/;
export const validJournalFileId=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,200}$/.test(id);
export const validBatchId=(id:unknown):id is string=>typeof id==='string'&&/^[\w.:-]{1,160}$/.test(id);
/** Checkpoints only derive from verified, transactionally committed batch receipts.
 * Missing proposal evidence or a recorded replay failure requires full replay verification. */
export function buildDriveCheckpointIndex(accountId:string,rows:JournalReceipt[]){
 const byId=new Map(rows.map(r=>[r.id,r]));
 const result=new Map<string,{batchId:string;digest:string}>();
 for(const row of rows){
  if(row.accountId!==accountId||!row.driveCheckpoint)continue;
  let parts:unknown;try{parts=JSON.parse(row.id);}catch{continue;}
  if(!Array.isArray(parts)||parts.length!==2||parts[0]!==accountId||!validBatchId(parts[1])||!digestPattern.test(row.digest))continue;
  const c=row.driveCheckpoint;
  if(c.v!==1||!validJournalFileId(c.fileId)||c.proposal===undefined)continue;
  if(byId.has(JSON.stringify([accountId,'sync-failure','incoming',row.digest])))continue;
  if(c.proposal!==null){
   if(typeof c.proposal!=='object'||typeof c.proposal.tag!=='string'||typeof c.proposal.fingerprint!=='string'||!digestPattern.test(c.proposal.tag)||!digestPattern.test(c.proposal.fingerprint))continue;
   const evidence=byId.get(proposalReceiptId(accountId,c.proposal.tag));
   if(!evidence)continue; // legacy duplicate replay can repair a missing proposal receipt
   verifyProposalReceipt(evidence,accountId,c.proposal.tag,c.proposal.fingerprint,parts[1]);
  }
  const existing=result.get(c.fileId);
  if(existing&&(existing.digest!==row.digest||existing.batchId!==parts[1]))throw Error('Conflicting local Drive checkpoint');
  result.set(c.fileId,{batchId:parts[1],digest:row.digest});
 }
 return result;
}
