/** Account-wide Owner creation choices from the exact verified local database.
 * Selection is not authorization to write: server rechecks all dependencies. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {openRenewableRecoveryDatabase} from './renewableDatabaseInitialization';
import type {DirectOwnerCreation} from './renewablePublication';
type Plan=ReturnType<typeof planRenewablePortal>;type Row=Record<string,unknown>;
type ScoreChoice={kind:'score';id:string;label:string;max:number;target:Extract<DirectOwnerCreation,{table:'assessmentEntries'}>['target']};
type AttendanceChoice={kind:'attendance';id:string;label:string;start:string;end:string;target:Omit<Extract<DirectOwnerCreation,{table:'attendance'}>['target'],'date'>};
export type OwnerChoice=ScoreChoice|AttendanceChoice;
export const creationStores=['students','classes','subjects','classSubjects','assessmentApplicabilities','assessmentStructureItems','studentEnrollments','academicPeriods','assessmentEntries','attendance'] as const;
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=160;
const live=(r:Row)=>r.isDeleted!==true&&r.active!==false&&!['inactive','deleted','archived','suspended','revoked'].includes(String(r.status??'').toLowerCase());
const text=(v:unknown)=>typeof v==='string'&&v?v.slice(0,160):'Unnamed';
const owner=(p:Plan)=>p.membership.role==='super_admin'&&p.membership.schoolId===null&&p.membership.branchId===null&&!!p.membership.accountId;
export function projectOwnerCreationChoices(plan:Plan,tables:Record<string,Row[]>,studentId?:string):{students:{id:string;label:string}[];choices:OwnerChoice[]}{
 if(!owner(plan))throw Error('Account-wide Owner required');const account=plan.membership.accountId;
 for(const name of creationStores){if(!Array.isArray(tables[name])||tables[name].length>10000)throw Error('Missing or oversized creation store');const seen=new Set<string>();for(const r of tables[name]){if(!r||r.accountId!==account||!id(r.id)||seen.has(r.id))throw Error('Creation record scope mismatch');seen.add(r.id);}}
 const students=tables.students.filter(r=>live(r)&&id(r.schoolId)&&id(r.branchId)&&id(r.currentClassId)).map(r=>({id:r.id as string,label:[text(r.fullName),text(r.admissionNumber)].join(' · ')}));
 if(!studentId)return {students,choices:[]};const student=tables.students.find(r=>r.id===studentId);if(!student||!students.some(s=>s.id===studentId))throw Error('Student no longer eligible');
 const scope=(r:Row)=>live(r)&&r.schoolId===student.schoolId&&r.branchId===student.branchId;
 const exact=(name:string,predicate:(r:Row)=>boolean)=>{const found=tables[name].filter(r=>scope(r)&&predicate(r));return found.length===1?found[0]:null;};
 const choices:OwnerChoice[]=[];const classId=student.currentClassId as string,cls=exact('classes',r=>r.id===classId);if(!cls)return {students,choices};
 for(const enrollment of tables.studentEnrollments.filter(r=>scope(r)&&r.status==='active'&&r.studentId===studentId&&r.classId===classId&&id(r.academicPeriodId)&&id(r.academicStructureId))){
  const academicPeriodId=enrollment.academicPeriodId as string,academicStructureId=enrollment.academicStructureId as string;
  if(!exact('studentEnrollments',r=>r.studentId===studentId&&r.classId===classId&&r.academicPeriodId===academicPeriodId&&r.academicStructureId===academicStructureId&&r.status==='active'))continue;
  const period=exact('academicPeriods',r=>r.id===academicPeriodId&&r.academicStructureId===academicStructureId);if(!period)continue;
  const prefix=[text(cls.name),text(period.name)].join(' · ');
  if(plan.features.attendance&&typeof period.startDate==='string'&&typeof period.endDate==='string'&&/^\d{4}-\d{2}-\d{2}/.test(period.startDate)&&/^\d{4}-\d{2}-\d{2}/.test(period.endDate))choices.push({kind:'attendance',id:JSON.stringify(['attendance',enrollment.id]),label:prefix+' · Manual attendance',start:period.startDate.slice(0,10),end:period.endDate.slice(0,10),target:{studentId,classId,academicPeriodId,academicStructureId}});
  for(const subject of tables.classSubjects.filter(r=>scope(r)&&r.classId===classId&&r.academicPeriodId===academicPeriodId&&r.academicStructureId===academicStructureId&&r.locked!==true&&id(r.subjectId))){
   const app=exact('assessmentApplicabilities',r=>r.classSubjectId===subject.id);if(!app||app.locked===true||!id(app.assessmentStructureId))continue;
   const subjectId=subject.subjectId as string,subjectName=exact('subjects',r=>r.id===subjectId);if(!subjectName)continue;
   for(const item of tables.assessmentStructureItems.filter(r=>scope(r)&&r.assessmentStructureId===app.assessmentStructureId&&r.entryMode==='direct'&&typeof r.maxScore==='number'&&Number.isFinite(r.maxScore)&&r.maxScore>0)){
    if(tables.assessmentEntries.some(r=>r.studentId===studentId&&r.subjectId===subjectId&&r.academicPeriodId===academicPeriodId&&r.assessmentStructureItemId===item.id))continue;
    choices.push({kind:'score',id:JSON.stringify(['score',enrollment.id,subject.id,item.id]),label:prefix+' · '+text(subjectName.name)+' · '+text(item.name),max:item.maxScore as number,target:{studentId,classId,academicPeriodId,subjectId,classSubjectId:subject.id as string,assessmentId:item.id as string}});if(choices.length>2000)throw Error('Too many creation choices');
   }
  }
 }
 if(new Set(choices.map(c=>c.id)).size!==choices.length)throw Error('Duplicate creation choices');return {students,choices};
}
export function ownerCreationCommand(choice:OwnerChoice,value:string,date:string,key:string):DirectOwnerCreation{
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(key))throw Error('Invalid creation identity');
 if(choice.kind==='score'){const score=Number(value);if(!value.trim()||!Number.isFinite(score)||score<0||score>choice.max)throw Error('Score outside assessment limits');return {table:'assessmentEntries',key,baseRevision:'missing',value:score,target:choice.target};}
 if(!['present','absent','late'].includes(value)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<choice.start||date>choice.end)throw Error('Attendance outside selected period');return {table:'attendance',key,baseRevision:'missing',value:value as 'present'|'absent'|'late',target:{...choice.target,date}};
}
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Creation context unavailable'));});
export async function readOwnerCreationChoices(plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,verify:()=>Promise<void>,studentId?:string){
 const guard=()=>{signal.throwIfAborted();if(!current()||!owner(plan)||Date.now()>=plan.expiresAt*1000)throw Error('Owner creation authorization changed');};guard();await verify();guard();const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,indexedDB,true);
 try{const tx=db.transaction([...creationStores],'readonly'),done=new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Creation read aborted'));tx.onerror=()=>reject(tx.error??Error('Creation read failed'));});void done.catch(()=>{});const abort=()=>{try{tx.abort();}catch{}};signal.addEventListener('abort',abort,{once:true});try{const pairs=await Promise.all(creationStores.map(async n=>[n,await req(tx.objectStore(n).getAll(undefined,10001))] as const));await done;guard();const result=projectOwnerCreationChoices(plan,Object.fromEntries(pairs),studentId);await verify();guard();return result;}finally{signal.removeEventListener('abort',abort);}}
 finally{db.close();}
}
