import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const fixtureDir=new URL('./fixtures/report-baseline/',import.meta.url);
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith('.')&&context.parentURL&&!specifier.endsWith('.ts')){
  const target=new URL(specifier+'.ts',context.parentURL);
  if(existsSync(fileURLToPath(target)))return next(target.href,context);
  const file=specifier.split('/').at(-1)+'.ts';
  for(const folder of ['assessments','sync','backend']){
   const fixture=new URL(folder+'/'+file,fixtureDir);
   if(existsSync(fileURLToPath(fixture)))return next(fixture.href,context);
  }
 }
 return next(specifier,context);
}});
const {preparePreviewWrite,planAssessmentDeletion}=await import('../backend/src/sync/finance-assessment-preview.ts');
const {freezeEditedAssessment,freezeAssessmentAtOpening,preserveOpeningFreeze,preparePublication,assertFrozenClosure}=await import('../backend/src/sync/finance-assessment-publication.ts');
const {lifecycleCommand,createSubjectCommand}=await import('../frontend/app/lib/assessments/contextConfiguration.ts');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const scope={accountId:id(1),schoolId:id(2),branchId:id(3)};
const admin={...scope,id:id(4),userId:id(5),role:'branch_admin',active:true,status:'active'};
const row=r=>({...scope,active:true,isDeleted:false,version:1,...r});
const base=row({id:id(6),academicPeriodId:id(7),name:'Mock',order:0,revision:2,status:'open'});
const classA=row({id:id(8),name:'Basic 7'}),classB=row({id:id(9),name:'Basic 8'});
const subject=row({id:id(10),name:'Mathematics'}),structure=row({id:id(11),name:'Exam',academicStructureId:id(12)});
const period=row({id:id(7),name:'Term',academicStructureId:id(12)});
const csA=row({id:id(13),classId:classA.id,subjectId:subject.id,academicStructureId:id(12),academicPeriodId:period.id,teacherId:id(30)});
const csB=row({...csA,id:id(14),classId:classB.id,teacherId:id(31)});
const assignment=row({id:id(15),contextId:base.id,academicPeriodId:period.id,classId:classA.id,classSubjectId:csA.id,subjectId:subject.id,assessmentStructureId:structure.id,candidateMode:'all'});
const studentA=row({id:id(16),fullName:'Example A'}),studentB=row({id:id(17),fullName:'Example B'});
const enrollmentA=row({id:id(18),academicPeriodId:period.id,classId:classA.id,studentId:studentA.id,status:'active'});
const enrollmentB=row({id:id(19),academicPeriodId:period.id,classId:classB.id,studentId:studentB.id,status:'active'});
const item=row({id:id(20),assessmentStructureId:structure.id,name:'Paper',entryMode:'direct',itemType:'scored_item',weight:100,maxScore:100,order:1,reportVisibility:'show',parentItemId:null});
const score=row({id:id(21),contextId:base.id,academicPeriodId:period.id,contextSubjectId:assignment.id,classId:classA.id,classSubjectId:csA.id,subjectId:subject.id,studentId:studentA.id,assessmentStructureItemId:item.id,status:'scored',score:52});
const data={assessmentContexts:[base],assessmentContextSubjects:[assignment],academicPeriods:[period],classes:[classA,classB],subjects:[subject],classSubjects:[csA,csB],assessmentStructures:[structure],assessmentStructureItems:[item],students:[studentA,studentB],studentEnrollments:[enrollmentA,enrollmentB],gradeRules:[],contextScores:[],contextReportSnapshots:[]};
const now=123;
const write=(cmd,previous,source=data,m=admin)=>preparePreviewWrite(m,m.userId,source,cmd,previous?{row:previous,version:previous.version}:undefined,now);
const draft={...base,status:'draft'};
const catalog={periods:[period],classes:[classA,classB],subjects:[subject],classSubjects:[csA,csB],structures:[structure],gradings:[],students:[studentA,studentB],enrollments:[enrollmentA,enrollmentB]};
const subjectDraft={classSubjectId:csB.id,assessmentStructureId:structure.id,gradingStructureId:'',candidateMode:'all'};
test('close needs no student, candidate, academic-period or completeness data; version and scope still apply',()=>{
 const cmd=lifecycleCommand(base,'closed',[],[]);
 const result=write(cmd,base,{assessmentContexts:[base]});
 assert.equal(result.status,'closed');assert.equal(result.revision,2);
 assert.doesNotThrow(()=>assertFrozenClosure(admin,{},result));
 assert.throws(()=>write({...cmd,expectedVersion:50},base),/Version conflict/);
 assert.throws(()=>write(cmd,base,data,{...admin,role:'teacher',teacherId:id(30)}),/Branch Admin/);
});
test('open -> editable draft -> open and closed -> reopen are explicit lifecycle transitions',()=>{
 const paused=write(lifecycleCommand(base,'draft',[],[]),base);
 assert.equal(paused.status,'draft');
 const closed={...base,status:'closed'};
 assert.equal(write(lifecycleCommand(closed,'open',[],[]),closed).status,'open');
 assert.throws(()=>lifecycleCommand({...base,status:'published'},'draft',[],[]));
 assert.throws(()=>write(lifecycleCommand(base,'draft',[],[]),base,{...data,contextReportSnapshots:[row({contextId:base.id})]}),/Published/);
});
test('unscored subject can move to another class; adding another class retains original assignment',()=>{
 const source={...data,assessmentContexts:[draft]};
 const move=createSubjectCommand(assignment.id,draft,subjectDraft,catalog,assignment);
 const moved=write(move,assignment,source);
 assert.equal(moved.classId,classB.id);assert.equal(moved.classSubjectId,csB.id);assert.equal(moved.id,assignment.id);
 const add=createSubjectCommand(id(22),draft,subjectDraft,catalog);
 assert.equal(write(add,undefined,source).classId,classB.id);
 assert.throws(()=>write(move,assignment,{...source,contextScores:[score]}),/saved scores/);
 const del={tableName:'assessmentContextSubjects',localId:assignment.id,expectedVersion:1,payload:{delete:true}};
 assert.throws(()=>planAssessmentDeletion(admin,admin.userId,{...source,contextScores:[score]},del,{row:assignment,version:1},now),/saved scores/);
});
test('reopening after adding a class preserves the scored subject and rejects rule changes',()=>{
 const frozen=freezeAssessmentAtOpening(admin,data,base,now);
 const prev={...draft,frozenAssessment:frozen};
 const add=write(createSubjectCommand(id(22),draft,subjectDraft,catalog),undefined,{...data,assessmentContexts:[draft]});
 const next={...base,revision:3};
 const source={...data,assessmentContexts:[prev],assessmentContextSubjects:[assignment,add],contextScores:[score]};
 const amended=freezeEditedAssessment(admin,source,next,prev,now+1);
 assert.equal(amended.records.filter(r=>r.tableName==='assessmentContextSubjects').length,2);
 assert.equal(amended.data.students.length,2);
 assert.equal(source.contextScores[0].score,52);
 assert.throws(()=>freezeEditedAssessment(admin,{...source,assessmentStructureItems:[{...item,maxScore:50}]},next,prev,now+1),/rules|range/);
 assert.throws(()=>freezeEditedAssessment(admin,{...source,assessmentContextSubjects:[add]},next,prev,now+1),/saved scores/);
});
test('publication still rejects incomplete scores and missing identities after successful closure',()=>{
 const f=freezeAssessmentAtOpening(admin,data,base,now);
 const prev={...base,status:'closed',frozenAssessment:f};
 const command=lifecycleCommand(prev,'published',[],[]);
 assert.throws(()=>preparePublication(admin,data,command,{row:prev,version:1},now+1,()=>id(40)),/before publishing/);
 const missing={...data,students:[studentB]};
 const missingFreeze=freezeAssessmentAtOpening(admin,missing,base,now);
 const closed=preserveOpeningFreeze({...base,status:'closed'},{...base,frozenAssessment:missingFreeze});
 assert.equal(closed.status,'closed');
 assert.throws(()=>preparePublication(admin,missing,command,{row:closed,version:1},now+1,()=>id(40)),/Missing candidate identity/);
});
test('modal close is independent of pending work and setup actions are visible',()=>{
 const ui=readFileSync(new URL('../frontend/app/branch-admin/modules/assessments/AssessmentContexts.tsx',import.meta.url),'utf8');
 assert.match(ui,/const close=\(\)=>\{setModal\(null\);\}/);
 assert.doesNotMatch(ui,/onClick=\{close\} disabled=\{busy\}/);
 assert.match(ui,/Edit assessment setup/);assert.match(ui,/Add class \/ subject/);assert.match(ui,/Reopen score entry/);
 assert.doesNotMatch(ui,/A save is still waiting for a connection/);
 const service=readFileSync(new URL('../backend/src/sync/sync.service.ts',import.meta.url),'utf8');
 assert.doesNotMatch(service,/assertFrozenClosure\(/);
});
const {hasClassNoticeItems,replaceSelectedNoticeOverrides,STUDENT_NOTICE_MARKER}=await import('../frontend/app/lib/finance/noticeRecipientPlanning.ts');
test('a student-only notice is saved without creating a class-wide notice or fees',()=>{
 const selected=[studentA.id],eligible=[studentA.id,studentB.id];
 const items=replaceSelectedNoticeOverrides([],selected,eligible,s=>({name:STUDENT_NOTICE_MARKER+s,kind:'notice_meta',amount:0,description:JSON.stringify({fees:[{name:'Tuition',amount:100}],requirements:[]})}));
 assert.equal(items.length,1);assert.equal(hasClassNoticeItems(items),false);
 assert.equal(items.some(i=>i.name===STUDENT_NOTICE_MARKER+studentB.id),false);
 assert.equal(hasClassNoticeItems([...items,{kind:'fee',name:'Tuition',amount:200}]),true);
 const finance=readFileSync(new URL('../frontend/app/branch-admin/modules/finance/TermFeesRequirements.tsx',import.meta.url),'utf8');
 assert.match(finance,/stored\?\.items \|\| \[\]/);
 assert.match(finance,/await createLocal\("feeStructures", \{\.\.\.scope, classId, academicStructureId:structureId,academicPeriodId:periodId,items:updatedItems\}/);
 assert.match(finance,/hasStudentNotice\(classNotices.get\(cid\),student.id\)/);
 assert.doesNotMatch(finance,/Save the class notice first/);
});
test('shared report selector reads authenticated catalogue first and no longer waits for network loading',()=>{
 const ui=readFileSync(new URL('../frontend/app/components/role-portals/assessments/ContextReportWorkspace.tsx',import.meta.url),'utf8');
 assert.match(ui,/readCachedAssessmentEntry\(catalogueScope\)/);
 assert.match(ui,/cachedChoices/);
 assert.match(ui,/prefetchAssessmentEntry\(selected\)/);
 assert.doesNotMatch(ui,/Loading assessments/);
 assert.match(ui,/enabled && active && \(!snapshot/);
});
