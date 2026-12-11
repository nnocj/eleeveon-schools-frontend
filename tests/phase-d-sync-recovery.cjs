const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const ts = require('typescript');
const root = path.resolve(__dirname,'..');
function load(rel,deps={},extra='') {
 const out=ts.transpileModule(fs.readFileSync(path.join(root,rel),'utf8')+'\n'+extra,{fileName:rel,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React},reportDiagnostics:true});
 assert.equal(out.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,rel);
 const m={exports:{}};new Function('module','exports','require',out.outputText)(m,m.exports,p=>p in deps?deps[p]:require(p));return m.exports;
}
const recovery=load('app/lib/sync/syncRecovery.ts');
const err=status=>Object.assign(new Error('HTTP '+status),{status});
let count=0;
async function test(name,fn){await fn();console.log('PASS',name);count++;}
const options=(extra={})=>({signal:new AbortController().signal,assertCurrent:()=>{},online:()=>true,pause:async()=>{},...extra});
(async()=>{
 await test('only read endpoints are eligible; push and device registration excluded',()=>{for(const p of ['/sync/pull','/sync/workspace-bootstrap','/sync/policy','/sync/platform-cache','/sync/status'])assert(recovery.canRetrySyncRead(p,'POST'));for(const p of ['/sync/push','/sync/devices/register','/auth/login','/sync/conflicts'])assert(!recovery.canRetrySyncRead(p,'POST'));assert(!recovery.canRetrySyncRead('/sync/pull','DELETE'));});
 await test('temporary gateway and network failures recover without a request deadline',async()=>{let n=0;const delays=[];const r=await recovery.retrySyncRead(async()=>{n++;if(n===1)throw err(503);if(n===2)throw Object.assign(Error('network'),{isNetworkError:true});return 'page';},options({pause:async ms=>delays.push(ms)}));assert.equal(r,'page');assert.deepEqual(delays,[2000,5000]);});
 await test('permission and validation failures are not retried',async()=>{for(const code of [400,401,403,404,409,422]){let n=0;await assert.rejects(recovery.retrySyncRead(async()=>{n++;throw err(code);},options()));assert.equal(n,1);}});
 await test('bounded retry budget; final error surfaced',async()=>{let n=0;await assert.rejects(recovery.retrySyncRead(async()=>{n++;throw err(502);},options()));assert.equal(n,3);});
 await test('offline transition stops retry without requesting another page',async()=>{let online=true,n=0;await assert.rejects(recovery.retrySyncRead(async()=>{n++;throw err(503);},options({online:()=>online,pause:async()=>{online=false;}})));assert.equal(n,1);});
 await test('session change stops retry',async()=>{let valid=true,n=0;await assert.rejects(recovery.retrySyncRead(async()=>{n++;throw err(503);},options({assertCurrent:()=>{if(!valid)throw Error('session changed');},pause:async()=>{valid=false;}})),/session changed/);assert.equal(n,1);});
 await test('abort cancels retry backoff promptly',async()=>{const c=new AbortController();let n=0;const p=recovery.retrySyncRead(async()=>{n++;throw err(503);},options({signal:c.signal,pause:undefined,delays:[5000]}));await new Promise(r=>setImmediate(r));c.abort();await assert.rejects(p,/cancelled/i);assert.equal(n,1);});
 let account='A',generation=1;const calls=[];global.window={};
 const session={getSessionGeneration:()=>generation,isSessionGenerationCurrent:g=>g===generation};
 const scheduler=load('app/lib/sync/syncScheduler.ts',{'./syncConfig':{getAccountId:()=>account},'../auth/sessionGeneration':session,'./runSync':{runSync:async o=>{calls.push(o);return o;}}});
 await test('local writes schedule push-capable unfiltered work',async()=>{scheduler.scheduleLocalWriteSync('students');await scheduler.flushScheduledSync();assert.equal(calls.at(-1).pullTableNames,undefined);});
 await test('merged filtered request cannot erase full sync intent',async()=>{scheduler.scheduleSync({trigger:'timer'});scheduler.scheduleSync({pullTableNames:['students']});await scheduler.flushScheduledSync();assert.equal(calls.at(-1).pullTableNames,undefined);});
 await test('filtered-only schedules retain exact table subset',async()=>{scheduler.scheduleSync({pullTableNames:['students']});scheduler.scheduleSync({pullTableNames:['classes']});await scheduler.flushScheduledSync();assert.deepEqual(calls.at(-1).pullTableNames,['students','classes']);});
 await test('queued schedule cannot run in a new login for same account or another account',async()=>{const n=calls.length;scheduler.scheduleSync();generation++;await scheduler.flushScheduledSync();scheduler.scheduleSync();account='B';await scheduler.flushScheduledSync();assert.equal(calls.length,n);});
 let row,updates=0,transactions=0;
 const table={get:async()=>row,update:async(id,patch)=>{row={...row,...patch};updates++;}};
 const db={students:table,transaction:async(mode,t,fn)=>{assert.equal(mode,'rw');assert.equal(t,table);transactions++;return fn();}};
 const push=load('app/lib/sync/pushSync.ts',{'../db':{db},'./syncRecovery':recovery,'../auth/sessionGeneration':session,'./syncConfig':{getAccountId:()=>account,SYNC_STATUS_VALUE:{PENDING:0,SYNCED:1,ERROR:2}},'./syncHttp':{},'./syncTables':{},'./syncUtils':{shouldPush:r=>r.synced!==1,markSyncError:(r,m)=>({...r,synced:2,syncError:m})},'./syncDevices':{},'./prepareSyncData':{},'../students/applyAdmissionSyncConfirmations':{},'./syncIntegrity':{}},'export { applyPushResult, markRecordError, matchesSentRevision };');
 const sent={tableName:'students',localId:'row',accountId:'A',deviceId:'dev',version:3,updatedAt:100,isDeleted:false,payload:{}};
 const initial={id:'row',accountId:'A',version:3,updatedAt:100,isDeleted:false,synced:0,name:'original'};
 const result={tableName:'students',localId:'row',ok:true,version:3,updatedAt:100,cloudId:'cloud-row'};
 const acc=()=>({pushed:0,conflicts:0,batches:0,errors:[]});
 await test('matching sent revision acknowledged atomically',async()=>{row={...initial};const a=acc();await push.applyPushResult(result,sent,'A','dev',a);assert.equal(row.synced,1);assert.equal(row.cloudId,'cloud-row');assert.equal(a.pushed,1);assert.equal(transactions,1);});
 await test('new edit and soft delete remain pending after old success or failure',async()=>{for(const patch of [{version:4,name:'new'},{version:4,isDeleted:true},{updatedAt:101}]){row={...initial,...patch};const before={...row};await push.applyPushResult(result,sent,'A','dev',acc());await push.applyPushResult({...result,ok:false,error:'old'},sent,'A','dev',acc());await push.markRecordError(sent,'old failure');assert.deepEqual(row,before);}});
 await test('different-account and already-synced rows untouched by stale acknowledgements',async()=>{for(const patch of [{accountId:'B'},{synced:1}]){row={...initial,...patch};const before={...row};await push.applyPushResult(result,sent,'A','dev',acc());await push.markRecordError(sent,'old failure');assert.deepEqual(row,before);}});
 console.log(`Phase D: ${count} isolated groups passed.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
