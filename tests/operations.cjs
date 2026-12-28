const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const F=path.resolve(process.argv[2]||path.join(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-frontend')),B=path.resolve(process.argv[3]||path.join(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-backend'));
const ts=require(require.resolve('typescript',{paths:[F]}));
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const core=B+'/src/platform-operations/operations-core.ts';
assert.equal(fs.readFileSync(core,'utf8'),fs.readFileSync(F+'/app/lib/platform-operations/operationsCore.ts','utf8'));
const {metricActual,periodBounds,validateData,validDate}=require(core);
const oldLoad=Module._load;
Module._load=function(id,parent,isMain){if(parent?.filename.endsWith('platform-operations.controller.ts')){if(id==='../auth/jwt-auth.guard')return {JwtAuthGuard:class JwtAuthGuard{},AllowRestrictedPlatform:()=>()=>{}};if(id==='../prisma/prisma.service')return {PrismaService:class PrismaService{}};if(id==='@prisma/client')return {Prisma:{TransactionIsolationLevel:{Serializable:'Serializable'}}};}return oldLoad.apply(this,arguments)};
const {PlatformOperationsController}=require(B+'/src/platform-operations/platform-operations.controller.ts');
const now='2027-01-04T12:00:00Z',row=(id,kind,data,extra={})=>({id,kind,data,accountId:'platform',departmentId:'d',teamId:'t',assigneeId:'staff',schoolRecordId:null,ownerUserId:'staff',createdAt:now,updatedAt:now,version:1,isDeleted:false,...extra});
const goal=(metric,extra={})=>row('g','goal',{metric,start:'2027-01-01',end:'2027-01-31',metricKey:'Quality',...extra},{teamId:null,departmentId:null,assigneeId:null});
assert.deepEqual(periodBounds('week','2027-01-01'),{start:'2026-12-28',end:'2027-01-03'});
assert.deepEqual(periodBounds('month','2028-02-15'),{start:'2028-02-01',end:'2028-02-29'});
assert.deepEqual(periodBounds('quarter','2027-12-27'),{start:'2027-10-01',end:'2027-12-31'});
assert(!validDate('2027-02-29'));
const visits=[row('e1','encounter',{type:'physical visit',date:'2027-01-04'},{schoolRecordId:'s1'}),row('e2','encounter',{type:'physical visit',date:'2027-01-05'},{schoolRecordId:'s1'}),row('e3','encounter',{type:'telephone',date:'2027-01-06'},{schoolRecordId:'s2'}),row('e4','encounter',{type:'physical visit',date:'2027-01-06'},{schoolRecordId:'s2',isDeleted:true}),row('e5','encounter',{type:'physical visit',date:'2027-02-01'},{schoolRecordId:'s3'})];
assert.equal(metricActual(goal('visits'),visits).value,2);
assert.equal(metricActual(goal('schools contacted'),visits).value,2);
assert.equal(metricActual({...goal('visits'),teamId:'other'},visits).value,0);
assert.equal(metricActual(goal('visits',{start:'2027-01-04',end:'2027-01-10'}),visits).value,2);
const actuals=[row('a','actual',{metricKey:'Quality',date:'2027-01-04',value:1,denominator:2}),row('b','actual',{metricKey:'quality',date:'2027-01-04',value:9,denominator:10}),row('c','actual',{metricKey:'Quality',date:'2027-01-04',value:100})];
assert.equal(metricActual(goal('manual ratio'),actuals).value,1000/12);
assert.equal(metricActual(goal('manual ratio'),[]).value,null);
assert.throws(()=>validateData('actual',{metricKey:'Quality',date:'2027-01-04',value:5,denominator:2}),/denominator/);
assert.throws(()=>validateData('school',{name:'Test',status:'prospect',latitude:7}),/coordinates/);
assert.throws(()=>validateData('task',{title:'Test',status:'completed',priority:'normal',type:'follow-up'}),/completion date/);
assert.throws(()=>validateData('department',{name:'Test',secret:'bad'}),/Unexpected/);
process.env.ELEEVEON_PLATFORM_ACCOUNT_ID='platform';
let membership=true,scopeQuery,memberQuery,events=[],saved;
const dev={id:'dev',accountId:'platform',role:'developer'},staff={id:'staff',accountId:'platform',role:'platform_team'};
const db={
 userMembership:{findFirst:async q=>(memberQuery=q,membership?{id:'m'}:null)},
 platformOperationsRecord:{
  findMany:async q=>{if(q.select)return [{teamId:'t',departmentId:'d'}];scopeQuery=q;return []},
  findFirst:async q=>{if(q.where.AND)return saved||null;return null},
  create:async q=>(saved={...q.data,createdAt:new Date(now),updatedAt:new Date(now),version:1,isDeleted:false}),
  updateMany:async q=>(saved={...saved,...q.data,version:saved.version+1}, {count:1}),
  findUniqueOrThrow:async()=>saved
 },
 appUser:{findMany:async()=>[],findFirst:async()=>({id:'staff'})},
 platformOperationsAudit:{create:async q=>(events.push(q.data),q.data),findMany:async()=>events},
 appPayment:{aggregate:async q=>(assert.equal(q.where.currency,'GHS'),{_sum:{amount:12345},_count:1}),groupBy:async()=>[{_min:{paidAt:new Date(now)}}]},
 $transaction:async (fn,opt)=>(assert.equal(opt.isolationLevel,'Serializable'),fn(db))
};
(async()=>{
 const c=new PlatformOperationsController(db);
 await assert.rejects(()=>c.snapshot({user:{...staff,accountId:'school'}}),/authorized/);
 await assert.rejects(()=>c.snapshot({user:{...dev,activeRole:'branch_admin'}}),/authorized/);
 membership=false;await assert.rejects(()=>c.snapshot({user:dev}),/not active/);membership=true;
 await c.snapshot({user:staff});assert.equal(memberQuery.where.accountId,'platform');assert.equal(memberQuery.where.schoolId,null);assert.equal(scopeQuery.where.accountId,'platform');assert(scopeQuery.where.OR.some(x=>x.ownerUserId==='staff'&&x.teamId===null));assert(scopeQuery.where.OR.some(x=>x.teamId?.in?.includes('t')));assert.equal(scopeQuery.take,5001);
 await assert.rejects(()=>c.create({user:staff},{id:'d1',kind:'department',data:{name:'Marketing'}}),/cannot change this record type/);
 await assert.rejects(()=>c.create({user:staff},{id:'s1',kind:'school',teamId:'not-mine',data:{name:'School',status:'prospect'}}),/not a member/);
 const created=await c.create({user:dev},{id:'s1',kind:'school',data:{name:'School',status:'prospect'}});
 assert.equal(created.version,1);assert.equal(created.ownerUserId,'dev');assert.equal(events[0].action,'create');
 await assert.rejects(()=>c.update({user:dev},'s1',{version:2}),/changed/);
 const edited=await c.update({user:dev},'s1',{version:1,data:{name:'School',status:'interested'}});assert.equal(edited.version,2);assert.equal(events[1].action,'update');
 await c.update({user:dev},'s1',{version:2,archive:true});assert.equal(events[2].action,'archive');
 await assert.rejects(()=>c.billing({user:staff},'2027-01-01','2027-01-31'),/developer-only/);
 const bill=await c.billing({user:dev},'2027-01-01','2027-01-31');assert.equal(bill.revenueMinor,12345);assert.equal(bill.newPayingAccounts,1);
 console.log('PASS: period boundaries, scoped activity counts, unique school contacts, weighted ratios, validated fields, membership/account checks, team assignment, revision and audit actions, read-only billing scope.');
})().catch(e=>{console.error(e);process.exit(1)});
