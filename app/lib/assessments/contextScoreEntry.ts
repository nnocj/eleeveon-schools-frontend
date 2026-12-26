import type {Scope, ScoreCommand, Draft} from '../sync/financeAssessmentOutbox';
import {validateScoreCommand} from '../sync/financeAssessmentOutbox';
export type Row=Record<string,unknown>;
export type RecordRow={tableName:string;row:Row};
export type SubjectScope={classId:string;classSubjectId:string;subjectId:string;academicPeriodId:string};
export const text=(v:unknown)=>typeof v==='string'?v:'';
export const cellKey=(studentId:string,itemId:string)=>JSON.stringify([studentId,itemId]);
const live=(r:Row)=>r.active!==false&&r.isDeleted!==true;
export function inScope(r:Row,s:Scope){return live(r)&&r.accountId===s.accountId&&r.schoolId===s.schoolId&&r.branchId===s.branchId;}
const subjectFields=['classId','classSubjectId','subjectId','academicPeriodId'] as const;
export function assessmentChoices(records:RecordRow[],scope:Scope,subject:SubjectScope){
 if(!subjectFields.every(k=>!!subject[k]))return [];
 const get=(table:string)=>records.filter(r=>r.tableName===table&&inScope(r.row,scope)).map(r=>r.row);
 const contexts=get('assessmentContexts'), assignments=get('assessmentContextSubjects');
 return assignments.filter(a=>subjectFields.every(k=>a[k]===subject[k])&&text(a.id)&&text(a.contextId)&&text(a.assessmentStructureId)&&['all','selected'].includes(text(a.candidateMode))).flatMap(assignment=>{
  const matches=contexts.filter(c=>c.id===assignment.contextId&&c.academicPeriodId===subject.academicPeriodId&&text(c.name)&&['open','closed','published'].includes(text(c.status)));
  if(matches.length!==1||assignments.filter(a=>a.contextId===assignment.contextId&&a.classSubjectId===subject.classSubjectId&&a.academicPeriodId===subject.academicPeriodId).length!==1)return [];
  return [{context:matches[0],assignment}];
 }).sort((a,b)=>Number(a.context.order||0)-Number(b.context.order||0)||text(a.context.name).localeCompare(text(b.context.name))||text(a.context.id).localeCompare(text(b.context.id)));
}
export type Choice=ReturnType<typeof assessmentChoices>[number];
export function canEnter(choice:Choice,allowed:boolean,now:number){const c=choice.context;return allowed&&c.status==='open'&&(!('opensAt'in c)||typeof c.opensAt==='number'&&Number.isFinite(c.opensAt)&&now>=c.opensAt)&&(!('closesAt'in c)||typeof c.closesAt==='number'&&Number.isFinite(c.closesAt)&&now<c.closesAt);}
export function eligibleRoster<T extends {id:unknown}>(students:T[],records:RecordRow[],scope:Scope,choice:Choice){const a=choice.assignment;const selected=new Set(records.filter(r=>r.tableName==='assessmentContextCandidates'&&inScope(r.row,scope)&&r.row.contextId===a.contextId&&r.row.classId===a.classId&&r.row.academicPeriodId===a.academicPeriodId).map(r=>r.row.studentId));return students.filter(s=>inScope(s as unknown as Row,scope)&&(a.candidateMode==='all'||selected.has(s.id)));}
export function directItems<T extends {id:unknown}>(items:T[],scope:Scope,choice:Choice){return items.filter(i=>{const r=i as unknown as Row;return inScope(r,scope)&&r.assessmentStructureId===choice.assignment.assessmentStructureId&&r.entryMode==='direct'&&typeof r.maxScore==='number'&&Number.isFinite(r.maxScore)&&r.maxScore>0;}).sort((a,b)=>Number((a as unknown as Row).order||0)-Number((b as unknown as Row).order||0)||String(a.id).localeCompare(String(b.id)));}
export function scoreRows(records:RecordRow[],scope:Scope,choice:Choice){const a=choice.assignment;const rows=records.filter(r=>r.tableName==='contextScores'&&inScope(r.row,scope)&&r.row.contextSubjectId===a.id&&r.row.contextId===a.contextId&&subjectFields.every(k=>r.row[k]===a[k])).map(r=>r.row);const result=new Map<string,Row>();for(const r of rows){const key=cellKey(text(r.studentId),text(r.assessmentStructureItemId));if(result.has(key))throw Error('Duplicate score records require review.');result.set(key,r);}return result;}
export function draftRows(drafts:Draft[],choice:Choice){return new Map(drafts.filter(d=>d.command.payload.contextSubjectId===choice.assignment.id&&d.command.payload.contextId===choice.context.id&&subjectFields.every(k=>d.command.payload[k]===choice.assignment[k])).map(d=>[cellKey(d.command.payload.studentId,d.command.payload.assessmentStructureItemId),d]));}
export function displayValue(row:Row|undefined){return row?.status==='scored'&&typeof row.score==='number'?String(row.score):row?.status==='absent'?'Absent':row?.status==='exempt'?'Exempt':'';}
export function makeScoreCommand(choice:Choice,studentId:string,itemId:string,max:number,value:string,previous:Row|undefined,draft:Draft|undefined,newId:()=>string):ScoreCommand{
 const a=choice.assignment;const payload={contextId:text(a.contextId),contextSubjectId:text(a.id),classId:text(a.classId),classSubjectId:text(a.classSubjectId),subjectId:text(a.subjectId),academicPeriodId:text(a.academicPeriodId),studentId,assessmentStructureItemId:itemId};
 if(previous&&(previous.contextSubjectId!==a.id||previous.contextId!==a.contextId||previous.studentId!==studentId||previous.assessmentStructureItemId!==itemId||!subjectFields.every(k=>previous[k]===a[k])||typeof previous.version!=='number'||!Number.isSafeInteger(previous.version)||previous.version<1))throw Error('Score identity or version changed.');
 if(draft&&(draft.state!=='pending'||!Object.entries(payload).every(([k,v])=>draft.command.payload[k as keyof typeof payload]===v)||previous&&(previous.id!==draft.command.localId||previous.version!==draft.command.expectedVersion)||!previous&&draft.command.expectedVersion!==0))throw Error('Existing draft requires review.');
 const raw=value.trim();const status=raw===''?'pending':raw.toLowerCase()==='absent'?'absent':raw.toLowerCase()==='exempt'?'exempt':'scored';
 const score=status==='scored'?Number(raw):undefined;
 if(status==='scored'&&(!/^\d+(?:\.\d+)?$/.test(raw)||!Number.isFinite(score)||score!<0||!Number.isFinite(max)||score!>max))throw Error(`Enter a score from 0 to ${max}, Absent or Exempt.`);
 return validateScoreCommand({tableName:'contextScores',localId:draft?.command.localId??(previous?text(previous.id):newId()),expectedVersion:draft?.command.expectedVersion??(previous?Number(previous.version):0),payload:{...payload,status,...(score===undefined?{}:{score})}});
}

/** Calculate progress from the same scoped candidates, direct items and saved
 * score cells used by the named assessment entry screen. Zero is a score. */
export function scoreCompletion(entered:number,expected:number){
 return expected>0?entered>=expected?100:Math.min(99,Math.max(0,Math.round(100*entered/expected))):0;
}
export function savedContextProgress<T extends {id:unknown},I extends {id:unknown}>(students:T[],items:I[],records:RecordRow[],scope:Scope,choice:Choice){
 try{
  const roster=eligibleRoster(students,records,scope,choice),columns=directItems(items,scope,choice),scores=scoreRows(records,scope,choice);
  const expected=roster.length*columns.length;
  let entered=0;for(const s of roster)for(const i of columns){const r=scores.get(cellKey(String(s.id),String(i.id)));if(displayValue(r)!=="")entered++;}
  return {entered,expected,completion:scoreCompletion(entered,expected),studentCount:roster.length,itemCount:columns.length};
 }catch{return undefined;}
}
