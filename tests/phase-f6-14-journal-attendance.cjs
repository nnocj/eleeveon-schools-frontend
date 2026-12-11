const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),crypto=require('node:crypto');const root=path.resolve(__dirname,'..');
function load(rel,deps={}){const out=ts.transpileModule(fs.readFileSync(path.join(root,rel),'utf8'),{fileName:rel,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX},reportDiagnostics:true});assert.equal(out.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const m={exports:{}};new Function('module','exports','require',out.outputText)(m,m.exports,p=>p in deps?deps[p]:require(p));return m.exports;}
const id='12345678-1234-4234-8234-123456789abc',keys=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),now=Math.floor(Date.now()/1000),key='eleeveon_independent_browser_licenses_v2',legacy='eleeveon_independent_browser_license_v1';
process.env.NEXT_PUBLIC_ELEEVEON_CERT_KID='test';process.env.NEXT_PUBLIC_ELEEVEON_CERT_PUBLIC_KEY_PEM=keys.publicKey.export({format:'pem',type:'spki'});
let storage=new Map(),generation=1,response;global.window={location:{search:''}};global.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
const base={v:1,licenseId:'trial-id',accountId:'a',installationId:id,edition:'independent_multi_device',issuedAt:now-1,notBefore:now-1,entitledMajorVersion:1,limits:{schools:1,branches:2,users:10,students:150,teachers:5,devices:2}};
function record(claims){const payload=JSON.stringify(claims);return {installationId:id,accountId:claims.accountId,envelope:{alg:'ES256',kid:'test',payload,signature:crypto.sign('sha256',Buffer.from(payload),{key:keys.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')}};}
const trial=record({...base,acquisition:'independent_trial',expiresAt:now+3600}),paid=record({...base,expiresAt:null}),other=record({...base,licenseId:'other',accountId:'b',expiresAt:null});
const lib=load('app/lib/independent/browserLicense.ts',{'../auth/sessionGeneration':{getSessionGeneration:()=>generation,isSessionGenerationCurrent:g=>g===generation},'../platformApi':{apiRequest:async()=>response},'./offlineLicense':load('app/lib/independent/offlineLicense.ts')});
function setup(useLegacy=false){storage=new Map([['eleeveon_independent_installation_id_v1',id],[key,JSON.stringify(useLegacy?[other]:[trial,other])],['school-records','unchanged']]);if(useLegacy)storage.set(legacy,JSON.stringify(trial));response={kind:'independent',accountId:'a',envelope:paid.envelope};generation=1;}
let n=0;async function test(name,fn){await fn();n++;console.log('PASS',name);}
const offline=load('app/lib/independent/offlineLicense.ts');
const featurePolicy={v:1,flags:{reports:true,attendance:false,communications:false},validUntil:null};
const certificate=(p=featurePolicy,overrides={})=>record({...base,expiresAt:null,featurePolicy:p,...overrides});
const check=(r,at=now)=>offline.verifyOfflineLicense({envelope:r.envelope,publicKeys:{test:keys.publicKey.export({format:'pem',type:'spki'})},expectedAccountId:'a',expectedInstallationId:id,expectedEdition:base.edition,appMajorVersion:1,appVersion:'1.0.0',nowSeconds:at});
let route=true,policy=null,cached=null,reads=0,tx=false,waits=0,selected=null;
const browser={...lib,listVerifiedBrowserLicenses:async a=>{reads++;return lib.listVerifiedBrowserLicenses(a);},selectedLicenseId:()=>selected};
const dexie={get currentTransaction(){return tx?{}:null},waitFor:async p=>{waits++;return p}};
const gate=load('app/lib/sync/syncMutationPolicy.ts',{'dexie':{default:dexie},'../independent/browserLicense':browser,'../independent/offlineLicense':offline,'../independent/runtimeMode':{IS_INDEPENDENT_RUNTIME:false,isIndependentPwaRoute:()=>route},'../subscription/entitlementCache':{readEntitlementCache:()=>cached},'./syncPolicyCache':{readCachedSyncPolicy:()=>policy}});
function install(records=[certificate()]){setup();storage.set(key,JSON.stringify(records));route=true;policy=null;cached=null;reads=0;tx=false;waits=0;selected=null;}
const allow=(table,account='a')=>Promise.resolve().then(()=>gate.assertLocalMutationAllowed(account,table));

let account='a',session=1,onWrite=()=>{},onClaim=()=>{},tables=new Map();
const scopeGuard={captureLocalAccountScope:()=>({accountId:account,generation:session}),assertLocalAccountScope:s=>{if(s.accountId!==account||s.generation!==session)throw Error('scope changed');}};
const stores=new Map();
function store(name){if(!stores.has(name))stores.set(name,{
 schema:{primKey:{keyPath:'id'}},get:async id=>structuredClone(tables.get(name)?.get(id)),
 where:field=>({equals:value=>({toArray:async()=>structuredClone([...tables.get(name).values()].filter(r=>r[field]===value))})}),
 put:async r=>{tables.get(name).set(r.id,structuredClone(r));onWrite(name);},
 add:async r=>{assert(!tables.get(name).has(r.id));tables.get(name).set(r.id,structuredClone(r));onWrite(name);},
 update:async(id,p)=>{tables.get(name).set(id,{...tables.get(name).get(id),...p});onWrite(name);},
 delete:async id=>{tables.get(name).delete(id);onWrite(name);}
});return stores.get(name);}
const names=['teacherAttendance','attendance','messages','reportCards','reportCardItems','students','independentAppliedJournals','independentJournalQueue'];
const db={name:'EleeveonIndependentDB_test',table:store,teacherAttendance:store('teacherAttendance'),transaction:async(_m,_t,fn)=>{const previous=structuredClone(tables);tx=true;try{return await fn()}catch(e){tables=previous;throw e}finally{tx=false}}};
const rows=name=>tables.get(name);
const reset=(records=[certificate()])=>{install(records);tables=new Map(names.map(n=>[n,new Map()]));account='a';session=1;onWrite=()=>{};onClaim=()=>{};};
const permission=(flags)=>certificate({...featurePolicy,flags:{...featurePolicy.flags,...flags}});
let seq=0;
const teacher=load('app/lib/attendance/teacher.ts',{'../db/db':{db},'../sync/syncMutationPolicy':gate,'../sync/localAccountGuard':scopeGuard,'./exports':{attendanceTimeKey:()=> '08:00',minutesSinceMidnight:()=>480,newAttendanceSyncRecord:c=>({id:'new-'+(++seq),accountId:c.accountId,isDeleted:false}),touchAttendanceSyncRecord:()=>({version:2})}});
const archive=load('app/lib/independent/archive.ts');
const revision=load('app/lib/independent/recordRevision.ts',{'./archive':archive}).recordRevision;
const queue=load('app/lib/independent/atomicJournalQueue.ts',{'dexie':{default:dexie},'../sync/syncMutationPolicy':gate,'../sync/localAccountGuard':scopeGuard,'./journalWriter':{claimJournalWriter:async()=>onClaim(),writerGeneration:()=>1},'./proposalReceipt':{proposalReceiptId:()=> 'proposal',verifyProposalReceipt:()=>{}},'./recordRevision':{recordRevision:revision},'./accountScopedSnapshot':{SCHOOL_STORES:new Set(names)},'./driveJournal':{sealJournal:async()=>({encrypted:'sealed',digest:'digest'})}});
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async(_n,f)=>f()}}});global.indexedDB={cmp:(a,b)=>a===b?0:a>b?1:-1};
const c={accountId:'a',schoolId:'s',branchId:'b',deviceId:'d'},i={teacherId:'t',date:'2026-12-10'};
const entry=(id,extra={})=>({id,accountId:'a',schoolId:'s',branchId:'b',teacherId:'t',date:i.date,clockIn:'07:00',isDeleted:false,...extra});
const put=async(table,value,prior)=>({table,key:value.id,operation:'put',value,baseRevision:await revision(prior)});
const commit=(changes)=>queue.commitJournalChanges(db,'a','d',{},changes);
const emptyJournal=()=>{assert.equal(rows('independentAppliedJournals').size,0);assert.equal(rows('independentJournalQueue').size,0);};
(async()=>{
await test('teacher clock in and out denied by real signed attendance policy',async()=>{reset();rows('teacherAttendance').set('t',entry('t'));await assert.rejects(teacher.clockTeacherIn(c,i),/does not authorize attendance/);await assert.rejects(teacher.clockTeacherOut(c,i),/does not authorize attendance/);assert.equal(rows('teacherAttendance').size,1);assert.equal(rows('teacherAttendance').get('t').clockOut,undefined);});
await test('permitted teacher clock in creates correct branch record, ignores other account and branch',async()=>{reset([permission({attendance:true})]);rows('teacherAttendance').set('other',entry('other',{accountId:'b'}));rows('teacherAttendance').set('branch',entry('branch',{branchId:'else'}));const r=await teacher.clockTeacherIn(c,i);assert.equal(r.action,'clock_in');assert.equal(r.record.accountId,'a');assert.equal(rows('teacherAttendance').size,3);await teacher.clockTeacherOut(c,i);assert.equal(rows('teacherAttendance').get(r.record.id).clockOut,'08:00');assert.equal(rows('teacherAttendance').get('other').clockOut,undefined);assert.equal(rows('teacherAttendance').get('branch').clockOut,undefined);});
await test('teacher read-only and wrong-account context rejected',async()=>{reset([permission({attendance:true})]);policy={allowLocalMutations:false};await assert.rejects(teacher.clockTeacherIn(c,i),/read-only/);await assert.rejects(teacher.clockTeacherOut({...c,accountId:'b'},i),/account mismatch/);assert.equal(rows('teacherAttendance').size,0);});
await test('teacher transaction rolls back if session changes during write',async()=>{reset([permission({attendance:true})]);onWrite=()=>session++;await assert.rejects(teacher.clockTeacherIn(c,i),/scope changed/);assert.equal(rows('teacherAttendance').size,0);});
await test('legacy certificates retain teacher access and Cloud has no feature verification',async()=>{reset([paid]);await teacher.clockTeacherIn(c,i);reset();route=false;policy={mode:'full',allowLocalMutations:true};await teacher.clockTeacherIn(c,i);assert.equal(reads,0);});
await test('atomic journal rejects restricted mapped write even on connected-looking route',async()=>{reset();route=false;policy={mode:'full',allowLocalMutations:true};await assert.rejects(commit([await put('messages',{id:'m',accountId:'a',body:'new'})]),/does not authorize communications/);assert.equal(rows('messages').size,0);emptyJournal();});
await test('mixed journal denial rolls back earlier permitted record and receipts',async()=>{reset();await assert.rejects(commit([await put('reportCards',{id:'r',accountId:'a'}),await put('messages',{id:'m',accountId:'a'})]),/does not authorize communications/);assert.equal(rows('reportCards').size,0);assert.equal(rows('messages').size,0);emptyJournal();});
await test('permitted multi-table same-feature batch verifies once and commits receipt and queue',async()=>{reset();const batch=await commit([await put('reportCards',{id:'r',accountId:'a'}),await put('reportCardItems',{id:'i',accountId:'a'})]);assert.equal(reads,1);assert(rows('independentJournalQueue').has(batch));assert.equal(rows('independentAppliedJournals').size,1);assert.equal(rows('reportCards').size,1);assert.equal(rows('reportCardItems').size,1);});
await test('legitimate soft deletion is allowed under denied feature, but altered tombstone is rejected',async()=>{reset();const old={id:'m',accountId:'a',body:'original',active:true,isDeleted:false,version:1};rows('messages').set('m',old);await assert.rejects(commit([await put('messages',{...old,isDeleted:true,body:'changed'},old)]),/does not authorize communications/);assert.deepEqual(rows('messages').get('m'),old);emptyJournal();await commit([await put('messages',{...old,isDeleted:true,active:false,version:2,updatedAt:1},old)]);assert.equal(rows('messages').get('m').isDeleted,true);});
await test('new tombstone and restore cannot bypass feature restriction',async()=>{reset();await assert.rejects(commit([await put('messages',{id:'new',accountId:'a',isDeleted:true})]),/does not authorize communications/);const old={id:'m',accountId:'a',isDeleted:true};rows('messages').set('m',old);await assert.rejects(commit([await put('messages',{...old,isDeleted:false},old)]),/does not authorize communications/);emptyJournal();});
await test('mapped hard deletion respects read-only policy and existing revision checks',async()=>{reset();const old={id:'m',accountId:'a'};rows('messages').set('m',old);const change={table:'messages',key:'m',operation:'delete',baseRevision:await revision(old)};policy={allowLocalMutations:false};await assert.rejects(commit([change]),/read-only/);policy=null;await commit([change]);assert.equal(rows('messages').size,0);});
await test('journal account switch during lease or commit rolls back',async()=>{reset();onClaim=()=>session++;const change=await put('reportCards',{id:'r',accountId:'a'});await assert.rejects(commit([change]),/scope changed/);emptyJournal();reset();onWrite=n=>{if(n==='independentJournalQueue')session++;};await assert.rejects(commit([change]),/scope changed/);assert.equal(rows('reportCards').size,0);emptyJournal();});
await test('unmapped student journal retains previous workflow',async()=>{reset();account='other';await commit([await put('students',{id:'s',accountId:'a'})]);assert.equal(rows('students').size,1);assert.equal(reads,0);});
console.log(`Phase F6.14 frontend: ${n} isolated groups passed.`);
})().catch(e=>{console.error(e);process.exitCode=1});
