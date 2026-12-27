const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const F=process.argv[2]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-frontend');
const B=process.argv[3]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-backend');
const ts=require(require.resolve('typescript',{paths:[F,__dirname]}));
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const req=(x)=>require(require.resolve(x,{paths:[F,B,__dirname]}));
const core=require(F+'/app/lib/finance/financeAuditCore.ts'),back=require(B+'/src/finance/finance-audit-core.ts');
const scope={accountId:'account',schoolId:'school',branchId:'branch'};
const invoice={...scope,id:'invoice',studentId:'student',classId:'class',academicStructureId:'year',academicPeriodId:'term',invoiceNumber:'INV-1',status:'issued',currencyCode:'GHS',subtotal:100,total:100,amountPaid:0,balance:100,version:1,updatedAt:10,synced:'synced'};
const receipt={...scope,id:'receipt',invoiceId:'invoice',studentId:'student',currencyCode:'GHS',amount:40,status:'paid',method:'cash',date:'2026-12-27',receiptNumber:'R1',referenceNumber:'ref'};
const clean={studentFeeInvoices:[{...invoice,status:'part_paid',amountPaid:40,balance:60}],studentFeeInvoiceItems:[{id:'item',invoiceId:'invoice',amount:100}],studentFeePayments:[receipt],incomes:[{id:'inc',amount:20,currencyCode:'USD',date:'2026-12-27',paymentMethod:'bank'}],expenses:[{id:'exp',amount:10,currencyCode:'GHS',date:'2026-12-27',paymentMethod:'cash'}]};
const report=core.financeReconciliation(clean);
assert.deepEqual(report,back.financeReconciliation(clean));assert.equal(report.issueCount,0);
assert.deepEqual(report.totals,[{currency:'GHS',billed:100,recordedPaid:40,receipts:40,outstanding:60,income:0,expense:10},{currency:'USD',billed:0,recordedPaid:0,receipts:0,outstanding:0,income:20,expense:0}]);
const broken=structuredClone(clean);
broken.studentFeeInvoices[0].balance=77;
broken.studentFeeInvoices[0].amountPaid=60;
broken.studentFeePayments.push({...receipt,id:'other',studentId:'stranger',currencyCode:'USD'});
broken.studentFeePayments.push({...receipt,id:'orphan',invoiceId:'absent',receiptNumber:'R2'});
broken.expenses.push({id:'bad',amount:-5,currencyCode:'GHS'});
const found=core.financeReconciliation(broken);for(const code of ['balance_mismatch','receipt_mismatch','duplicate_reference','unmatched_payment','student_mismatch','currency_mismatch','invalid_amount'])assert(found.issues.some(i=>i.code===code),code);
assert(core.safeFinanceCsv([['=HYPERLINK("malicious")','a,b','a"b']]).startsWith('"\'=HYPERLINK('));
assert.equal(core.financeReconciliation({...clean,studentFeePayments:[{...receipt,isDeleted:true}]}).totals[0].receipts,0);
console.log('Reconciliation: balanced ledgers, historical/receipt discrepancy, orphan/duplicate references, student/currency mismatch, invalid amounts, deleted records, currency separation and CSV escaping passed.');
// Mock only database / auth dependencies; the real finance code executes.
const original=Module._load;
let dexie,db,scopeLock=true,published=[];
Module._load=function(id,parent,isMain){
 if(parent?.filename.endsWith('finance-audit-write.ts')&&id==='@prisma/client')return {Prisma:{TransactionIsolationLevel:{Serializable:'Serializable'}}};
 if(parent?.filename.endsWith('finance-audit.controller.ts')){
   if(id==='@prisma/client')return {Prisma:{}};
   if(id==='../auth/jwt-auth.guard')return {JwtAuthGuard:class JwtAuthGuard{}};
   if(id==='../prisma/prisma.service')return {PrismaService:class PrismaService{}};
 }
 if(parent?.filename.endsWith('/syncUtils.ts')){
  if(id==='../db/db')return {db};
  if(id==='../auth/activeMembership')return {getStoredActiveMembership:()=>({...scope,id:'membership',userId:'actor'})};
  if(id==='../independent/portalJournalWrite')return {portalJournalFlag:()=>'',journalPortalWrite:async()=>false};
  if(id==='./syncConfig')return {getAccountId:()=>scope.accountId,getDeviceId:()=>'device',createFallbackUuid:()=>require('node:crypto').randomUUID(),normalizeSyncStatus:v=>v,SYNC_STATUS_VALUE:{PENDING:'pending',SYNCED:'synced',ERROR:'error',CONFLICT:'conflict'}};
  if(id==='./syncTables')return {isSyncTable:()=>true};
  if(id==='./syncScheduler')return {scheduleLocalWriteSync:()=>{}};
  if(id==='./syncEvents')return {publishLocalWrite:e=>published.push(e)};
  if(id==='./syncMutationPolicy')return {assertLocalMutationAllowed:async()=>{}};
  if(id==='./localAccountGuard')return {captureLocalAccountScope:()=>({accountId:scope.accountId}),assertLocalAccountScope:()=>{if(!scopeLock)throw Error('Scope changed');},localAccountScopeCurrent:()=>scopeLock,assertLocalRecordAccount:()=>{},assertImmutableLocalIdentity:()=>{},belongsToLocalAccount:r=>r?.accountId===scope.accountId};
 }
 return original.apply(this,arguments);
};
const audit=require(B+'/src/finance/finance-audit-write.ts');
const actor={id:'actor',accountId:'account',email:'audit@example.test',role:'branch_admin'};
let records=[],events=[],failAudit=false;
const fits=(r,w)=>Object.entries(w).every(([k,v])=>r[k]===v);
const prisma={$transaction:async fn=>{let next=structuredClone(records),logs=structuredClone(events);
 const tx={syncRecord:{findMany:async({where,take})=>next.filter(r=>fits(r,where)).slice(0,take),create:async({data})=>{let r={...data,id:'cloud-'+(next.length+1)};next.push(r);return r;},update:async({where,data})=>{let i=next.findIndex(r=>r.id===where.id);return next[i]={...next[i],...data};}},auditLog:{create:async({data})=>{if(failAudit)throw Error('audit unavailable');logs.push(data);},findFirst:async()=>null}};
 const result=await fn(tx);records=next;events=logs;return result;
}};
const input={...scope,tableName:'studentFeeInvoices',localId:'invoice',version:1,updatedAt:10,isDeleted:false,deviceId:'device',payload:{...invoice,financeBaseVersion:0,payerPhone:'private',note:'private note'}};
(async()=>{
 const made=await audit.persistFinancePush(prisma,actor,input);assert.equal(made.record.version,1);assert.equal(events.length,1);assert.equal(events[0].action,'create');assert.equal(events[0].actorUserId,'actor');assert(!('payerPhone'in events[0].after));assert(!('note'in events[0].after));assert(!('financeBaseVersion'in made.record.payload));assert(Number(made.record.updatedAt)>10);
 const replay=await audit.persistFinancePush(prisma,actor,{...input,deviceId:'device-two'});assert(replay.replayed);assert.equal(records.length,1);assert.equal(events.length,1);
 const updated=await audit.persistFinancePush(prisma,actor,{...input,cloudId:made.record.id,version:3,updatedAt:11,payload:{...input.payload,amountPaid:40,balance:60,financeBaseVersion:1}});assert.equal(updated.record.version,3);assert.equal(events[1].before.amountPaid,0);assert.equal(events[1].after.amountPaid,40);
 const conflict=await audit.persistFinancePush(prisma,actor,{...input,cloudId:made.record.id,version:4,updatedAt:9999999999999,payload:{...input.payload,amountPaid:90,balance:10,financeBaseVersion:1}});assert(conflict.conflicted);assert.equal(records[0].version,3);assert.equal(events.at(-1).action,'conflict');
 await assert.rejects(audit.persistFinancePush(prisma,actor,{...input,localId:'other',cloudId:made.record.id,payload:{...input.payload,id:'other'}}),/identity/);
 await assert.rejects(audit.persistFinancePush(prisma,actor,{...input,cloudId:made.record.id,payload:{...input.payload,branchId:'elsewhere'}}),/branch/);
 failAudit=true;await assert.rejects(audit.persistFinancePush(prisma,actor,{...input,version:4,payload:{...input.payload,financeBaseVersion:3,amountPaid:55}}),/audit unavailable/);assert.equal(records[0].version,3);failAudit=false;
 const deleted=await audit.persistFinancePush(prisma,actor,{...input,version:4,isDeleted:true,payload:{...input.payload,financeBaseVersion:3,auditReason:'Duplicate invoice'}});assert(deleted.record.isDeleted);assert.equal(events.at(-1).action,'delete');assert.equal(events.at(-1).after.auditReason,'Duplicate invoice');
 console.log('Server writes: audit and row commit together, replay idempotency, version/base conflicts, cross-branch and cloud identity rejection, deletion reason and restricted snapshots passed (transaction fixture).');
 const {FinanceAuditController}=require(B+'/src/finance/finance-audit.controller.ts');
 let member={...scope,id:'membership'},readWhere;
 const controller=new FinanceAuditController({userMembership:{findFirst:async({where})=>{assert.equal(where.userId,actor.id);assert.deepEqual(where.role.in,['branch_admin','accountant']);return member;}},auditLog:{findMany:async({where,take})=>{readWhere=where;assert.equal(take,51);return [];}},syncRecord:{findMany:async({where,take})=>{assert.equal(where.accountId,scope.accountId);assert.equal(take,12001);assert.deepEqual(where.AND,[{payload:{path:['schoolId'],equals:'school'}},{payload:{path:['branchId'],equals:'branch'}}]);return [];}}});
 await controller.events({user:actor},'membership','2026-12-27','2026-12-27');assert.equal(readWhere.branchId,'branch');assert.equal(readWhere.moduleKey,audit.FINANCE_AUDIT_MODULE);
 assert.equal((await controller.reconcile({user:actor},'membership')).report.issueCount,0);
 member=null;await assert.rejects(controller.events({user:actor},'wrong'),/restricted/);
 console.log('Read endpoints: verified membership, branch-scoped history and reconciliation, bounded pagination and unauthorized rejection passed.');
 // Run real Dexie transactions against a fake IndexedDB implementation.
 const fake=req('fake-indexeddb');const Dexie=req('dexie').default;
 if(typeof global.CustomEvent==='undefined')global.CustomEvent=class CustomEvent{constructor(type,opts){this.type=type;this.detail=opts?.detail;}};
 db=new Dexie('Phase15FinanceTest',{indexedDB:fake.indexedDB,IDBKeyRange:fake.IDBKeyRange});
 db.version(1).stores({studentFeeInvoices:'id,accountId',studentFeePayments:'id,accountId,invoiceId'});
 await db.open();await db.studentFeeInvoices.add(invoice);
 const utils=require(F+'/app/lib/sync/syncUtils.ts');
 assert(await utils.recordFeePaymentAtomic(scope,invoice,receipt,0,100));
 let inv=await db.studentFeeInvoices.get('invoice');assert.equal(inv.balance,60);assert.equal(inv.amountPaid,40);assert.equal(inv.financeBaseVersion,1);
 assert.equal((await db.studentFeePayments.get('receipt')).financeBaseVersion,0);
 await assert.rejects(utils.recordFeePaymentAtomic(scope,inv,{...receipt,id:'duplicate'},40,100),/already has this reference/);
 await assert.rejects(utils.recordFeePaymentAtomic(scope,invoice,{...receipt,id:'stale',referenceNumber:'other'},0,100),/Invoice changed/);
 // Force a receipt primary-key collision. Neither the invoice nor new receipt is committed.
 await assert.rejects(utils.recordFeePaymentAtomic(scope,inv,{...receipt,referenceNumber:'not-duplicate'},40,100));
 assert.equal((await db.studentFeeInvoices.get('invoice')).balance,60);
 assert(await utils.deleteFeePaymentAtomic(scope,'receipt','Correction'));
 assert.equal((await db.studentFeeInvoices.get('invoice')).balance,100);const removed=await db.studentFeePayments.get('receipt');assert(removed.isDeleted);assert.equal(removed.auditReason,'Correction');assert.equal(removed.financeBaseVersion,0);
 assert.equal(published.length,2);
 await db.delete();console.log('Real Dexie transaction fixture: atomic receipt/invoice creation and deletion, stale-form rejection, duplicate-reference rejection, rollback on duplicate ID, pending base revision and correction reason passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
