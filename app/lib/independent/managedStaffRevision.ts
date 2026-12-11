/** Pilot revision evidence is distinct from the redacted staff record. */
export type MutationRevision={table:string;id:string;revision:string};
export const staffProposalEnabled=(accountId:string)=>!!accountId&&process.env.NEXT_PUBLIC_ELEEVEON_STAFF_PROPOSAL_TEST_ACCOUNT===accountId&&process.env.NEXT_PUBLIC_ELEEVEON_STAFF_REFRESH_TEST_ACCOUNT===accountId&&process.env.NEXT_PUBLIC_ELEEVEON_STAFF_RECOVERY_TEST_ACCOUNT===accountId&&process.env.NEXT_PUBLIC_ELEEVEON_MANAGED_RECOVERY_TEST_ACCOUNT===accountId;
export function validateMutationRevisions(raw:unknown,role:string,tables:{name:string;rows:{key:string}[]}[],attendance=false):MutationRevision[]{
 const table=role==='teacher'?'assessmentEntries':role==='branch_admin'?'students':null;
 const names=table?[table,...(attendance&&role==='teacher'?['attendance']:[])]:[];
 const expected=new Set<string>();
 for(const name of names){const rows=tables.find(t=>t.name===name)?.rows;if(!rows)throw Error('Missing authoritative mutation revisions');for(const r of rows)expected.add(JSON.stringify([name,r.key]));}
 if(!table||!Array.isArray(raw)||raw.length!==expected.size||raw.length>100000)throw Error('Missing authoritative mutation revisions');
 return raw.map(r=>{if(!r||!names.includes(r.table)||typeof r.id!=='string'||!expected.delete(JSON.stringify([r.table,r.id]))||typeof r.revision!=='string'||!/^[a-f0-9]{64}$/.test(r.revision))throw Error('Invalid authoritative mutation revision');return {table:r.table,id:r.id,revision:r.revision};});
}
export function revisionForLocalRow(marker:any,accountId:string,scope:string,table:string,row:Record<string,unknown>,canonical:(v:unknown)=>string):string{
 if(!marker||marker.id!==JSON.stringify(['staff-refresh-baseline-v1',scope])||marker.accountId!==accountId||marker.scope!==scope||marker.kind!=='staff-refresh-baseline-v1'||typeof row.id!=='string'||row.accountId!==accountId)throw Error('Verified staff baseline required');
 const baseline=JSON.parse(marker.tables?.[table]??'null');
 if(!Array.isArray(baseline)||!baseline.includes(canonical(row)))throw Error('Local record differs from verified baseline; reconcile first');
 const found=(marker.mutationRevisions as MutationRevision[]|undefined)?.find(r=>r.table===table&&r.id===row.id);
 if(!found||!/^[a-f0-9]{64}$/.test(found.revision))throw Error('Authoritative revision missing; refresh workspace first');
 return found.revision;
}
