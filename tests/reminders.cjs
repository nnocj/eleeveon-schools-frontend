const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const F=path.resolve(process.argv[2]),B=path.resolve(process.argv[3]);
const ts=require(require.resolve('typescript',{paths:[F]}));
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
const {buildReminders,reminderOwnership,reminderLabel}=require(F+'/app/lib/platform-operations/operationsReminders.ts');
const {validateData,metricActual}=require(B+'/src/platform-operations/operations-core.ts');
const now='2026-12-28',scope={accountId:'platform',userId:'me',role:'developer',teamIds:['t'],departmentIds:[]};
const row=(id,kind,data,extra={})=>({id,kind,data,version:1,isDeleted:false,ownerUserId:'me',assigneeId:'me',teamId:'t',schoolRecordId:null,departmentId:null,createdAt:now,updatedAt:now,...extra});
const records=[
 row('e','encounter',{date:'2026-12-01',followUp:'2026-12-27'}),
 row('done','encounter',{date:'2026-12-01',followUp:'2026-12-27',followUpStatus:'completed',followUpCompletedDate:now}),
 row('cancel','encounter',{followUp:'2026-12-27',followUpStatus:'cancelled'}),
 row('historic','encounter',{date:'2026-12-01'}),
 row('due','task',{status:'open',dueDate:now,priority:'normal'}),
 row('urgent','task',{status:'waiting',dueDate:now,priority:'urgent'}),
 row('soon','support',{status:'escalated',dueDate:'2027-01-04'}),
 row('later','onboarding',{status:'in progress',dueDate:'2027-01-05'}),
 row('training','training',{status:'open',date:'2026-12-29'}),
 row('resolved','support',{status:'resolved',dueDate:now}),
 row('archive','task',{status:'open',dueDate:now},{isDeleted:true}),
 row('invalid','task',{status:'open',dueDate:'2026-02-29'}),
 row('technical','technical',{status:'open',dueDate:now},{assigneeId:'other'}),
 row('unassigned','task',{status:'open',dueDate:now},{assigneeId:null,ownerUserId:'other'}),
 row('campaign','campaign',{status:'open',end:now}),
];
const all=buildReminders(records,scope,now);
assert.equal(all.length,8);assert.equal(all[0].record.id,'e');assert.equal(all[0].bucket,'overdue');assert.equal(reminderLabel(all[0]),'1 day overdue');
assert.equal(all[1].record.id,'urgent');assert.equal(all.find(r=>r.record.id==='soon').bucket,'upcoming');assert.equal(all.find(r=>r.record.id==='later').bucket,'later');
assert.equal(all.filter(x=>reminderOwnership(x.record,scope,'mine')).length,6);
assert.equal(all.filter(x=>reminderOwnership(x.record,scope,'unassigned')).length,1);
assert(!buildReminders(records,{...scope,role:'marketing_staff'},now).some(x=>['support','technical','onboarding','training'].includes(x.record.kind)));
assert(!buildReminders(records,{...scope,role:'customer_service'},now).some(x=>['encounter','technical'].includes(x.record.kind)));
assert.equal(buildReminders(records,scope,'2026-12-29').find(x=>x.record.id==='due').bucket,'overdue');
const encounter={title:'Visit',type:'physical visit',date:'2026-12-26',followUp:now};
assert.deepEqual(validateData('encounter',encounter),encounter);
assert.throws(()=>validateData('encounter',{...encounter,followUpStatus:'completed'}),/completion date/);
assert.throws(()=>validateData('encounter',{...encounter,followUpCompletedDate:now}),/completed follow-up/);
assert.throws(()=>validateData('encounter',{...encounter,followUp:null,followUpStatus:'pending'}),/follow-up date/);
assert.equal(validateData('encounter',{...encounter,followUpStatus:'completed',followUpCompletedDate:now}).followUpCompletedDate,now);
const task={title:'Call',type:'follow-up',status:'completed',priority:'normal',dueDate:now,completedDate:now};
assert.equal(validateData('task',task).completedDate,now);
const goal=row('g','goal',{metric:'follow-ups completed',start:'2026-12-01',end:'2026-12-31'});
goal.assigneeId=null;goal.teamId=null;
assert.equal(metricActual(goal,[row('t','task',task),records[1]]).value,1);
console.log('Reminder classification, dates, assignment, role visibility, transition validation and existing KPI semantics passed.');
