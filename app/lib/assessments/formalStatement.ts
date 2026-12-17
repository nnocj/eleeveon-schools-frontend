/** School-issued examination presentation; independent of national exam names and grade scales. */
import type {BranchTablePrintOptions, BranchPrintColumn, BranchPrintRow} from '../../components/role-portals/shell/BranchTablePrint';
import type {ContextReport} from './contextReportResults';
import {inScope,text,type Row} from './contextScoreEntry';
import type {Scope} from '../sync/financeAssessmentOutbox';
export type FormalStatementSettings={showMarks:boolean;showInterpretation:boolean;showAggregates:boolean;showCountedSubjects:boolean;showLogo:boolean;showPhoto:boolean;showAdmissionNumber:boolean;showDateOfBirth:boolean};
export const defaultFormalStatementSettings:FormalStatementSettings={showMarks:false,showInterpretation:true,showAggregates:true,showCountedSubjects:true,showLogo:true,showPhoto:false,showAdmissionNumber:true,showDateOfBirth:false};
const numberLabel=(v:number|undefined)=>typeof v==='number'&&Number.isFinite(v)?String(Number(v.toFixed(4))):'Incomplete';
const resultLabel=(r:ContextReport['rows'][number]['results'][number]|undefined)=>!r||r.status==='not-applicable'?'Not applicable':r.status==='complete'?r.grade||'Not graded':r.status==='absent'?'Absent':r.status==='exempt'?'Exempt':'Incomplete';
export function buildFormalStatementOptions(args:{report:ContextReport;scope:Scope;studentId:string;students:Row[];schoolName:string;branchName:string;className:string;periodName:string;schoolLogo?:string;settings:FormalStatementSettings;publishedAt?:number}):BranchTablePrintOptions {
 const {report,scope,settings}=args;
 if(!inScope(report.context,scope)||!['open','closed','published'].includes(text(report.context.status)))throw Error('Assessment is not available.');
 const candidates=report.rows.filter(r=>r.studentId===args.studentId),people=args.students.filter(s=>s.id===args.studentId&&inScope(s,scope));
 if(candidates.length!==1||people.length!==1)throw Error('Candidate is not available.');
 const row=candidates[0],person=people[0];
 const columns:BranchPrintColumn[]=[{key:'subject',label:'Subject'},...(settings.showMarks?[{key:'marks',label:'Score (%)'}]:[]),{key:'grade',label:'Grade / status'},...(settings.showInterpretation?[{key:'interpretation',label:'Interpretation'}]:[])];
 const rows:BranchPrintRow[]=report.subjectLabels.map(s=>{const result=row.results.find(r=>r.subjectId===s.id);return {subject:s.name,grade:resultLabel(result),...(settings.showMarks?{marks:result?.status==='complete'?numberLabel(result.percentage):'—'}:{}),...(settings.showInterpretation?{interpretation:result?.status==='complete'?result.remark||'—':'—'}:{})};});
 const aggregates=settings.showAggregates?report.rules.map(r=>{const result=row.aggregates.find(a=>a.id===r.id);return {label:r.rule.name,value:numberLabel(result?.value),detail:settings.showCountedSubjects&&result?.value!==undefined?result.selectedSubjectIds.map(id=>report.subjectLabels.find(s=>s.id===id)?.name||id).join(', '):undefined};}):[];
 return {title:'Statement of Results',columns,rows,orientation:'portrait',presentation:'formal-school-statement',formalStatement:{schoolName:args.schoolName||'School',branchName:args.branchName,assessmentName:text(report.context.name),publishedAt:report.context.status==='published'?args.publishedAt:undefined,candidateName:row.name,className:args.className,periodName:args.periodName,admissionNumber:settings.showAdmissionNumber?row.admissionNumber:undefined,dateOfBirth:settings.showDateOfBirth?text(person.dateOfBirth):undefined,logo:settings.showLogo?args.schoolLogo:undefined,photo:settings.showPhoto?text(person.resolvedStudentPhotoUrl)||text(person.photo):undefined,aggregates}};
}
