import type Dexie from 'dexie';
import {commitJournalChanges} from './atomicJournalQueue';
import {validateStaffMutationPlan,type Context,type Proposal} from './staffMutationPlan';
import {recordRevision} from './recordRevision';
/** Integration boundary: caller must verify current Owner identity, revalidate staff membership
 * and permissions server-side, and resolve the authoritative target. Never use client claims. */
export async function applyStaffStudentName(database:Dexie,accountId:string,deviceId:string,key:CryptoKey,tag:string,p:Proposal,context:Context):Promise<string>{
 if(p.kind!=='student_name'||context.accountId!==accountId||!/^([a-f0-9]{64})$/.test(tag))throw Error('Unsupported proposal');
 const row=await database.table('students').get(p.studentId) as Record<string,unknown>|undefined;
 if(!row||row.id!==p.studentId||row.accountId!==accountId||row.branchId!==context.branchId||row.schoolId!==context.schoolId||row.currentClassId!==p.classId||row.isDeleted===true||typeof row.fullName!=='string')throw Error('Authoritative student scope or schema mismatch');
 const revision=await recordRevision(row);
 validateStaffMutationPlan(p,{...context,currentRevision:revision});
 const fingerprint=await recordRevision({tag,p});
 return commitJournalChanges(database,accountId,deviceId,key,[{table:'students',key:p.studentId,operation:'put',baseRevision:revision,value:{...row,fullName:p.fullName.trim()}}],{tag,fingerprint});
}
