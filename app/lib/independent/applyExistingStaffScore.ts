import Dexie from 'dexie';
import {commitJournalChanges} from './atomicJournalQueue';
import {recordRevision} from './recordRevision';
import {resolveStaffScore,type ScoreTarget} from './resolveStaffScore';
import {validateStaffMutationPlan,type Context} from './staffMutationPlan';
/** Explicit integration boundary, not an authorization endpoint. Only a trusted Owner
 * workflow may supply freshly verified permissions and authoritative context rows. */
export async function applyExistingStaffScore(db:Dexie, deviceId:string,key:CryptoKey,tag:string,
 p:ScoreTarget & {id:string;kind:'score';baseRevision:string}, context:Context,
 subject:Record<string,unknown>, applicability:Record<string,unknown>, item:Record<string,unknown>):Promise<string>{
 if(!/^[a-f0-9]{64}$/.test(tag)||context.role!=='teacher'||!context.authorized)throw Error('Unverified proposal');
 const student=await db.table('students').get(p.studentId);
 if(!student||student.accountId!==context.accountId||student.schoolId!==context.schoolId||student.branchId!==context.branchId||student.currentClassId!==p.classId||student.isDeleted===true)throw Error('Student scope mismatch');
 const entries=await db.table('assessmentEntries').where('studentId').equals(p.studentId).toArray();
 const row=resolveStaffScore(p,context,subject,applicability,item,entries);
 if(!row||typeof row.id!=='string')throw Error('Only existing score updates supported');
 const revision=await recordRevision(row);
 validateStaffMutationPlan(p,{...context,currentRevision:revision,assessment:{id:p.assessmentId,subjectId:p.subjectId,maximum:item.maxScore as number,editable:true}});
 const fingerprint=await recordRevision({tag,p});
 const dependencies = [
  ['students',p.studentId,student],
  ['classSubjects',p.classSubjectId,subject],
  ['assessmentApplicabilities',applicability.id,applicability],
  ['assessmentStructureItems',p.assessmentId,item],
 ] as const;
 const snapshots = await Promise.all(dependencies.map(async ([table,id,value])=>{
  if(typeof id!=='string'||!id)throw Error('Missing authoritative dependency ID');
  return {table,id,revision:await recordRevision(value)};
 }));
 const guard = {tables:[...new Set([...snapshots.map(s=>s.table),'assessmentEntries'])],check:async()=>{
  for(const s of snapshots){
   const current=await db.table(s.table).get(s.id);
   if(await Dexie.waitFor(recordRevision(current))!==s.revision)throw Error('Assessment context changed; retry validation');
  }
  const currentEntries=await db.table('assessmentEntries').where('studentId').equals(p.studentId).toArray();
  const current=resolveStaffScore(p,context,subject,applicability,item,currentEntries);
  if(!current||current.id!==row.id||await Dexie.waitFor(recordRevision(current))!==revision)throw Error('Assessment entry changed; retry validation');
 }};
 return commitJournalChanges(db,context.accountId,deviceId,key,[{table:'assessmentEntries',key:row.id,operation:'put',baseRevision:revision,value:{...row,score:p.score,updatedAt:new Date().toISOString()}}],{tag,fingerprint,guard});
}
