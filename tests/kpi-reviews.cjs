const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const F=path.resolve(process.argv[2]),B=path.resolve(process.argv[3]);
const ts=require(require.resolve('typescript',{paths:[F]}));
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const {checkReviewGoal,makeReview,reviewOutcome}=require(B+'/src/platform-operations/kpi-review.ts');
assert.equal(reviewOutcome(0,0,'higher'),'met');assert.equal(reviewOutcome(5,3,'lower'),'met');assert.equal(reviewOutcome(5,6,'lower'),'not met');assert.equal(reviewOutcome(5,null,'higher'),'unmeasured');
const oldLoad=Module._load;
Module._load=function(id,parent,isMain){if(parent?.filename.endsWith('platform-operations.controller.ts')){if(id==='../auth/jwt-auth.guard')return {JwtAuthGuard:class JwtAuthGuard{},AllowRestrictedPlatform:()=>()=>{}};if(id==='../prisma/prisma.service')return {PrismaService:class PrismaService{}};if(id==='@prisma/client')return {Prisma:{TransactionIsolationLevel:{Serializable:'Serializable'}}};}return oldLoad.apply(this,arguments)};
const {PlatformOperationsController}=require(B+'/src/platform-operations/platform-operations.controller.ts');
process.env.ELEEVEON_PLATFORM_ACCOUNT_ID='platform';
const day='2025-01-03',stamp=new Date(day+'T12:00:00Z');
const row=(id,kind,data,extra={})=>({id,kind,data,accountId:'platform',departmentId:'d',teamId:'t',assigneeId:null,schoolRecordId:null,ownerUserId:'dev',createdAt:stamp,updatedAt:stamp,version:1,isDeleted:false,...extra});
const goal=row('g','goal',{title:'School visits',metric:'visits',period:'month',start:'2025-01-01',end:'2025-01-31',target:2,direction:'higher'});
const goal2=row('financial','goal',{title:'Paid subscriptions',metric:'subscription revenue GHS',period:'month',start:'2025-01-01',end:'2025-01-31',target:100,direction:'higher'},{teamId:null,departmentId:null});
const goal3=row('ratio','goal',{title:'Quality',metric:'manual ratio',metricKey:'Quality',period:'month',start:'2025-01-01',end:'2025-01-31',target:80,direction:'higher'});
const makeVisit=(id,extra={})=>row(id,'encounter',{type:'physical visit',date:day},extra);
let rows=[goal,goal2,goal3,row('d','department',{name:'Outreach'},{departmentId:null,teamId:null}),row('t','team',{name:'Marketing',workspace:'outreach'},{teamId:null}),makeVisit('v1'),makeVisit('v2',{accountId:'other'}),makeVisit('v3',{teamId:'other'}),makeVisit('v4',{isDeleted:true})];
const audit=[],memberships=['dev','manager','staff','customer'];
const testWhere=(r,w)=>{
 if(!w)return true;
 if(w.AND&&!w.AND.every(x=>testWhere(r,x)))return false;
 if(w.OR&&!w.OR.some(x=>testWhere(r,x)))return false;
 if(w.NOT&&testWhere(r,w.NOT))return false;
 return Object.entries(w).filter(([k])=>!['AND','OR','NOT'].includes(k)).every(([k,v])=>{
  const a=r[k];if(v instanceof Date)return a instanceof Date&&a.getTime()===v.getTime();if(v==null||typeof v!=='object'||v instanceof Date)return a===v;
  if(k==='data'){const x=a?.[v.path[0]];return v.equals!==undefined?x===v.equals:v.string_contains!==undefined?typeof x==='string'&&x.includes(v.string_contains):true;}
  return (!('in' in v)||v.in.includes(a))&&(!('not' in v)||a!==v.not)&&(!('notIn' in v)||!v.notIn.includes(a))&&(!('lt' in v)||a<v.lt);
 });
};
const sort=(a,b,order)=>{for(const rule of Array.isArray(order)?order:order?[order]:[]){for(const [k,v] of Object.entries(rule)){if(a[k]<b[k])return v==='desc'?1:-1;if(a[k]>b[k])return v==='desc'?-1:1;}}return 0;};
const query=q=>rows.filter(r=>testWhere(r,q.where)).sort((a,b)=>sort(a,b,q.orderBy)).slice(0,q.take||Infinity);
let active=true;
const db={
 userMembership:{findFirst:async q=>active&&memberships.includes(q.where.userId)?{id:'membership'}:null},
 platformOperationsRecord:{
  findMany:async q=>{if(q.where.kind==='member')return [{teamId:'t',departmentId:'d'}];return query(q);},
  findFirst:async q=>query(q)[0]||null,
  create:async q=>{if(rows.some(r=>r.id===q.data.id))throw Object.assign(Error('duplicate'),{code:'P2002'});const saved={...q.data,createdAt:q.data.createdAt||new Date(),updatedAt:new Date(),isDeleted:false,schoolRecordId:null,version:q.data.version||1};rows.push(saved);return saved;}
 },
 appUser:{findMany:async q=>[{id:'dev',fullName:'Reviewer',role:'developer',email:'',active:true},{id:'staff',fullName:'Staff',role:'marketing_staff',email:'',active:true}]},
 platformOperationsAudit:{create:async q=>{audit.push(q.data);return q.data;}},
 appPayment:{aggregate:async q=>{assert.equal(q.where.status,'paid');assert.equal(q.where.currency,'GHS');assert.equal(q.where.accountId.not,'platform');return {_sum:{amount:12500},_count:2};},groupBy:async()=>[{_min:{paidAt:stamp}}]},
 $transaction:async(fn,opt)=>{assert.equal(opt.isolationLevel,'Serializable');return fn(db);}
};
const req=(id,role,accountId='platform')=>({user:{id,role,accountId}});
const developer=req('dev','developer'),manager=req('manager','marketing_manager'),staff=req('staff','marketing_staff');
const body=(id,extra={})=>({goalId:id,goalVersion:1,previousReviewId:null,notes:'',...extra});
(async()=>{
 const c=new PlatformOperationsController(db);
 assert.throws(()=>checkReviewGoal(goal,'2025-01-31'),/ended/);
 assert.throws(()=>checkReviewGoal({...goal,data:{...goal.data,target:-1}},'2025-02-01'),/invalid/);
 await assert.rejects(c.confirmReview(manager,body('g')),/developer/);
 await assert.rejects(c.confirmReview(req('dev','developer','other'),body('g')),/authorized/);
 await assert.rejects(c.confirmReview(developer,body('g',{actual:99})),/Invalid review/);
 await assert.rejects(c.confirmReview(developer,body('g',{goalVersion:2})),/changed/);
 const first=await c.confirmReview(developer,body('g'));assert.equal(first.actual,1);assert.equal(first.outcome,'not met');assert.equal(first.revision,1);assert.equal(first.teamName,'Marketing');assert.equal(first.reviewerName,'Reviewer');
 assert.equal(audit.at(-1).action,'review');
 await assert.rejects(c.confirmReview(developer,body('g')),/history changed/);
 await assert.rejects(c.confirmReview(developer,body('g',{previousReviewId:first.id})),/Describe the correction/);
 rows.push(makeVisit('v5'));const second=await c.confirmReview(developer,body('g',{previousReviewId:first.id,notes:'Late visit recorded'}));assert.equal(second.actual,2);assert.equal(second.outcome,'met');assert.equal(second.revision,2);assert.equal(second.previousReviewId,first.id);
 const history=await c.reviews(developer,'g');assert.deepEqual(history.items.map(r=>r.actual),[2,1]);
 const financial=await c.confirmReview(developer,body('financial'));assert.equal(financial.actual,125);assert.equal(financial.count,2);
 const ratio=await c.confirmReview(developer,body('ratio'));assert.equal(ratio.actual,null);assert.equal(ratio.outcome,'unmeasured');
 assert.equal((await c.reviews(manager)).items.length,3);assert(!(await c.reviews(staff)).items.some(r=>r.goalId==='financial'));
 assert.equal((await c.reviews(req('customer','customer_service'))).items.length,0);
 const snap=await c.snapshot(developer);assert(!snap.records.some(r=>r.kind==='kpi_review'));
 await assert.rejects(c.update(developer,first.id,{version:1,archive:true}),/not editable/);
 await assert.rejects(c.create(developer,{kind:'kpi_review',id:'new',data:{}}),/Unknown record type/);
 assert.equal((await c.reviews(developer,undefined,'month','SCHOOL VISITS')).items.length,2);
 await assert.rejects(c.reviews(developer,undefined,undefined,undefined,'bad'),/Invalid review page/);
 for(let i=0;i<60;i++)rows.push(row('extra'+String(i).padStart(2,'0'),'kpi_review',{...first,goalId:'g'},{createdAt:new Date('2024-01-01'),teamId:'t'}));
 const page1=await c.reviews(developer,'g'),page2=await c.reviews(developer,'g',undefined,undefined,page1.next);assert.equal(page1.items.length,50);assert.equal(page2.items.length,12);assert.equal(new Set([...page1.items,...page2.items].map(r=>r.id)).size,62);
 active=false;await assert.rejects(c.reviews(staff),/not active/);
 console.log('PASS: server-calculated immutable review, correction chain, target direction, unavailable ratios, read-only billing, role/account scope, generic API denial, pagination, audit.');
})().catch(e=>{console.error(e);process.exitCode=1;});
