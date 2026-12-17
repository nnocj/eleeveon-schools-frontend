/** Published results are read-only projections of server-created snapshots, not live grade calculations. */
import type {ContextReport,ReportData} from './contextReportResults';
import {inScope,text,type RecordRow,type Row} from './contextScoreEntry';
import type {Scope} from '../sync/financeAssessmentOutbox';
export type PublishedContextReport=ContextReport & {historical:{issuedAt:number;className:string;periodName:string}};
const validContext=(r:Row,s:Scope)=>inScope(r,s)&&r.status==='published';
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function publishedReportChoices(records:RecordRow[],scope:Scope,data:ReportData,teacherId?:string){
 const ctxs=records.filter(r=>r.tableName==='assessmentContexts'&&validContext(r.row,scope)).map(r=>r.row);
 const taught=new Set(data.classTeachers.filter(r=>inScope(r,scope)&&!!teacherId&&r.teacherId===teacherId).map(r=>r.classId));
 return ctxs.flatMap(context=>[...new Set(records.filter(r=>r.tableName==='contextReportSnapshots'&&inScope(r.row,scope)&&r.row.contextId===context.id&&r.row.academicPeriodId===context.academicPeriodId).map(r=>text(r.row.classId)))].filter(id=>!!id&&(scope.role==='branch_admin'||scope.role==='teacher'&&taught.has(id))).map(classId=>({context,classId})));
}
export function readPublishedContextReport(records:RecordRow[],scope:Scope,data:ReportData,contextId:string,classId:string,teacherId?:string):PublishedContextReport {
 const choices=publishedReportChoices(records,scope,data,teacherId).filter(r=>r.context.id===contextId&&r.classId===classId);
 if(choices.length!==1)throw Error('Published assessment not available.');const context=choices[0].context;
 const snapshots=records.filter(r=>r.tableName==='contextReportSnapshots'&&inScope(r.row,scope)&&r.row.contextId===contextId&&r.row.classId===classId&&r.row.academicPeriodId===context.academicPeriodId).map(r=>r.row);
 type P={format:string;cohortSize:number;className:string;periodName:string;subjectLabels:ContextReport['subjectLabels'];rules:ContextReport['rules'];row:ContextReport['rows'][number]};
 const first=snapshots[0],p=first?.payload as P|undefined;
 if(!p||p.format!=='eleeveon-published-assessment-v1'||!Number.isSafeInteger(p.cohortSize)||p.cohortSize<1||snapshots.length!==p.cohortSize||!Number.isSafeInteger(first.issuedAt)||Number(first.issuedAt)<=0||!Array.isArray(p.subjectLabels)||!p.subjectLabels.length||!Array.isArray(p.rules))throw Error('Published cohort is incomplete or unavailable; refresh or contact Branch Admin.');
 const ids=new Set<string>();const rows=snapshots.map(s=>{const x=s.payload as P|undefined;const id=text(s.studentId);if(!x||x.format!==p.format||x.cohortSize!==p.cohortSize||s.configurationRevision!==context.revision||s.issuedAt!==first.issuedAt||!id||ids.has(id)||x.row?.studentId!==id||!Array.isArray(x.row.results)||!Array.isArray(x.row.aggregates)||x.className!==p.className||x.periodName!==p.periodName||!same(x.subjectLabels,p.subjectLabels)||!same(x.rules,p.rules))throw Error('Published records disagree; contact Branch Admin.');ids.add(id);return x.row;});
 return structuredClone({context,period:text(context.academicPeriodId),classId,subjectLabels:p.subjectLabels,rules:p.rules,rows,historical:{issuedAt:Number(first.issuedAt),className:p.className,periodName:p.periodName}});
}
