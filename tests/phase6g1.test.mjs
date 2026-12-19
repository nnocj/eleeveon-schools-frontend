import {registerHooks} from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAssessmentEntryCache,encodeEntryCatalogue,decodeEntryCatalogue} from '../frontend/app/lib/assessments/assessmentEntryCache.ts';
registerHooks({resolve(specifier,context,next){
 if(specifier.startsWith('.')&&context.parentURL&&!specifier.endsWith('.ts')){
  const target=new URL(specifier+'.ts',context.parentURL);
  if(existsSync(fileURLToPath(target)))return next(target.href,context);
 }
 return next(specifier,context);
}});
const {assessmentChoices,scoreRows,canEnter}=await import('./fixtures/report-baseline/assessments/contextScoreEntry.ts');
const scope={accountId:'account',schoolId:'school',branchId:'branch',membershipId:'member',role:'teacher',teacherId:'teacher',generation:123};
const subject={classId:'class',classSubjectId:'classmath',subjectId:'math',academicPeriodId:'period'};
const context={id:'mock',academicPeriodId:'period',name:'Mock 1',shortName:'Mock',status:'open',order:2,opensAt:100,active:true};
const assignment={id:'mock-math',...subject,contextId:'mock',assessmentStructureId:'exams',candidateMode:'all',active:true};
const row=(tableName,r)=>({tableName,row:{accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId,...r}});
const score=row('contextScores',{...subject,id:'score',contextId:'mock',contextSubjectId:assignment.id,studentId:'private-student',assessmentStructureItemId:'item',status:'scored',score:72,version:2});
const records=[row('assessmentContexts',context),row('assessmentContextSubjects',assignment),row('assessmentContextCandidates',{id:'candidate',studentId:'private-student',...subject,contextId:'mock'}),score,row('contextReportSnapshots',{id:'private-report',payload:{secret:'report'}}),row('aggregateRuleSets',{id:'rule'}),row('assessmentContexts',{...context,id:'other-school',schoolId:'other-school'})];
const response=(r=records)=>({...scope,records:r});
const fixture=()=>{let raw=null;const storage={read:()=>raw,write:v=>{raw=v},clear:()=>{raw=null}};let cache=createAssessmentEntryCache(storage,()=>1000);return {cache,storage,restart:()=>createAssessmentEntryCache(storage,()=>2000)};};
test('warm entry reads the actual authorized assessment and scores without waiting for another read',()=>{
 const {cache}=fixture();const snapshot=cache.commit(scope,cache.begin(scope),response());
 assert.equal(snapshot.complete,true);
 assert.equal(cache.peek(scope),snapshot);
 const choices=assessmentChoices(snapshot.records,scope,subject);
 assert.deepEqual(choices.map(c=>c.context.name),['Mock 1']);
 assert.equal(scoreRows(snapshot.records,scope,choices[0]).values().next().value.score,72);
 assert.ok(canEnter(choices[0],true,500));assert.ok(!canEnter(choices[0],false,500));
});
test('reopening in the same session shows real named cards from local catalogue, not fake scores',()=>{
 const {cache,restart,storage}=fixture();cache.commit(scope,cache.begin(scope),response());
 const restored=restart().peek(scope);
 assert.equal(restored.complete,false);
 assert.deepEqual(assessmentChoices(restored.records,scope,subject).map(c=>c.context.name),['Mock 1']);
 assert.ok(!storage.read().includes('private-student'));assert.ok(!storage.read().includes('private-report'));
 assert.deepEqual(restored.records.map(r=>r.tableName),['assessmentContexts','assessmentContextSubjects']);
});
test('catalogue never crosses accounts, schools, branches, members, roles, teachers or session generations',()=>{
 const {cache,restart}=fixture();cache.commit(scope,cache.begin(scope),response());
 for(const [key,v] of Object.entries({accountId:'b',schoolId:'b',branchId:'b',membershipId:'b',role:'branch_admin',teacherId:'b',generation:124})){
  assert.equal(cache.peek({...scope,[key]:v}),undefined);
  assert.equal(restart().peek({...scope,[key]:v}),undefined);
 }
 assert.equal(cache.commit(scope,cache.begin(scope),{...response(),membershipId:'wrong'}),undefined);
});
test('cached catalogue does not show a different class subject or academic period',()=>{
 const {cache}=fixture();cache.commit(scope,cache.begin(scope),response());
 const snapshot=cache.peek(scope);
 for (const diff of [{classId:'other'},{classSubjectId:'other'},{subjectId:'other'},{academicPeriodId:'other'}]) assert.deepEqual(assessmentChoices(snapshot.records,scope,{...subject,...diff}),[]);
});
test('older responses cannot restore an assessment after an acknowledged configuration change',()=>{
 const {cache}=fixture();cache.commit(scope,cache.begin(scope),response());
 const stale=cache.begin(scope);
 cache.applyWrite(scope,{tableName:'assessmentContexts',localId:'mock',payload:{status:'closed'}},response([row('assessmentContexts',{...context,status:'closed'})]));
 assert.equal(cache.peek(scope).complete,false);
 assert.equal(assessmentChoices(cache.peek(scope).records,scope,subject)[0].context.status,'closed');
 assert.equal(cache.commit(scope,stale,response()),undefined);
 cache.applyWrite(scope,{tableName:'assessmentContexts',localId:'mock',payload:{delete:true}},response([]));
 assert.deepEqual(assessmentChoices(cache.peek(scope).records,scope,subject),[]);
});
test('acknowledged score writes update memory but do not persist candidate or score data',()=>{
 const {cache,storage}=fixture();cache.commit(scope,cache.begin(scope),response());
 const old=storage.read(),stale=cache.begin(scope);
 cache.applyWrite(scope,{tableName:'contextScores',localId:'score',payload:{score:91}},response([{...score,row:{...score.row,score:91,version:3}}]));
 assert.equal(cache.peek(scope).complete,true);
 assert.equal(cache.peek(scope).records.find(r=>r.tableName==='contextScores').row.score,91);
 assert.equal(storage.read(),old);assert.equal(cache.commit(scope,stale,response()),undefined);
});
test('access denial or logout clears card and score caches, including in-flight reads',()=>{
 const {cache,restart}=fixture();cache.commit(scope,cache.begin(scope),response());const stale=cache.begin(scope);
 cache.clear(scope);assert.equal(cache.peek(scope),undefined);assert.equal(restart().peek(scope),undefined);assert.equal(cache.commit(scope,stale,response()),undefined);
});
test('invalid and cross-tenant stored metadata is filtered',()=>{
 assert.equal(decodeEntryCatalogue(scope,'not-json'),undefined);
 const raw=JSON.parse(encodeEntryCatalogue(scope,{records,complete:true,capturedAt:100}));
 raw.records.push(row('contextScores',{id:'x',studentId:'private-student'}));
 raw.records.push(row('assessmentContexts',{...context,id:'foreign',branchId:'foreign'}));
 raw.records.push(row('assessmentContexts',{...context,id:'unsafe',name:{nested:'private-student'}}));
 assert.deepEqual(decodeEntryCatalogue(scope,JSON.stringify(raw)).records.map(r=>r.row.id),['mock','mock-math']);
});
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('both existing score workspaces prewarm before subject selection and picker initializes from cache',()=>{
 for(const path of ['branch-admin/modules/AssessmentEntries.tsx','teacher/modules/Assessmententry.tsx']){
  const s=read('frontend/app/'+path);
  assert.match(s,/prefetchAssessmentEntry\(scope\)/);
  assert.ok(s.indexOf('const warm = ()')<s.indexOf('const useContextPicker'));
  assert.match(s,/!authenticated \|\| !accountId \|\| !schoolId \|\| !branchId/);
 }
 const picker=read('frontend/app/components/role-portals/assessments/ContextScoreEntry.tsx');
 assert.match(picker,/useState\(\(\)=>readCachedAssessmentEntry\(p.scope\)\)/);
 assert.match(picker,/initialCache\?\.records\?\?\[\]/);
 assert.match(picker,/!catalogReady&&!message/);
 assert.doesNotMatch(picker,/Loading assessments…/);
 assert.match(picker,/!ready\)return/);
 assert.match(picker,/ready&&!invalid&&canEnter\(choice,p.allowed,Date.now\(\)\)&&outboxReady/);
 assert.match(picker,/await outbox.flushOne/);
 assert.match(picker,/viewLocked.current=started\|\|Object.keys\(edits\).length/);
 const transport=read('frontend/app/lib/sync/financeAssessmentPreview.ts');
 assert.match(transport,/export const readFinanceAssessmentPreview=\(\)=>preview\(\)/);
 assert.match(transport,/syncHttp<FinanceAssessmentPreviewResponse>/);
 assert.match(transport,/entryRequests.get\(key\)/);
 assert.match(transport,/subscribeToSessionGeneration\(\(\)=>entryCache.clear\(\)\)/);
});
test('release manifest verifies every cumulative overlay file',()=>{
 const m=JSON.parse(read('manifest-phase8k3.json'));
 assert.equal(m.phase,'8K.3');
 for(const [folder,files] of [['frontend',m.files],['backend',m.backendFiles]])for(const f of files){
  assert.equal(createHash('sha256').update(f.binary?readFileSync(new URL('../'+folder+'/'+f.path,import.meta.url)):read(folder+'/'+f.path).replace(/\r\n?/g,'\n').replace(/^\uFEFF/,'')).digest('hex'),f.targetHash,f.path);
 }
});
