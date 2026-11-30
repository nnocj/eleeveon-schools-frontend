export type StoredProposalReceipt = {id:string;accountId:string;digest:string;createdAt:string;batchId?:string};
export function proposalReceiptId(accountId:string,tag:string):string {
 if(!accountId||! /^[a-f0-9]{64}$/.test(tag)) throw Error('Invalid proposal receipt identity');
 return JSON.stringify([accountId,'staff-proposal',tag]);
}
export function verifyProposalReceipt(row:StoredProposalReceipt,accountId:string,tag:string,fingerprint:string,batchId?:string):void {
 if(row.id!==proposalReceiptId(accountId,tag)||row.accountId!==accountId||! /^[a-f0-9]{64}$/.test(fingerprint)||row.digest!==fingerprint) throw Error('Conflicting proposal fingerprint or scope');
 if(batchId!==undefined&&row.batchId!==batchId) throw Error('Proposal batch binding unavailable or conflicting; reconciliation required');
}
