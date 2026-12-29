const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=process.argv[2]||path.resolve(__dirname,"../../profile-hub-work");
const ts=require(root+"/node_modules/typescript");
function load(file,deps={}){const out=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const m={exports:{}};new Function("require","module","exports",out)(n=>{if(!Object.hasOwn(deps,n))throw Error("Unmocked "+n);return deps[n];},m,m.exports);return m.exports;}
const policyModule=load(root+"/app/lib/sync/syncPolicy.ts");
let pending=true,auto="false",online=true,mode="full",allowed=true,lock=true,independent=false,counts={policy:0,push:0,pull:0,cache:0,device:0,repair:0,bootstrap:0},phases=[];
const sync=load(root+"/app/lib/sync/runSync.ts",{
 "../auth/sessionGeneration":{getSessionGeneration:()=>1,isSessionGenerationCurrent:g=>g===1},
 "./pullSync":{pullSync:async()=>{counts.pull++;return {pulled:1,errors:[],cacheUpdated:0,completed:true};}},
 "../independent/runtimeMode":{isIndependentPwaRoute:()=>independent},
 "./pushSync":{hasPendingWrites:async()=>pending,pushSync:async()=>{counts.push++;pending=false;return {pushed:1,errors:[],conflicts:0};}},
 "./syncConfig":{getAccountId:()=>"account",assertAccountId:()=>{},getDeviceId:()=>"device",getStorageItem:()=>auto,isOnline:()=>online,setBootstrapCompleted:()=>counts.bootstrap++,setLastSyncError:()=>{},setLastSyncOkAt:()=>{}},
 "./syncStorage":{acquireSyncLock:()=>lock,refreshSyncLock:()=>true,releaseSyncLock:()=>{}},
 "./platformCache":{refreshPlatformCache:async()=>{counts.cache++;return {errors:[]};}},
 "./platformCachePolicy":{platformCacheTrigger:()=> "routine"},
 "./syncDevices":{registerSyncDevice:async()=>{counts.device++;}},
 "./syncPolicy":policyModule,
 "./resolveSyncPolicy":{resolveSyncPolicy:async()=>{counts.policy++;return {mode,allowPush:allowed,allowPull:true,allowDeviceRegistration:true,allowPlatformCache:true};}},
 "./syncRegistryAudit":{assertSyncRegistryMatchesDatabase:()=>{}},
 "./pendingRecordRepair":{repairPendingSyncRecords:async()=>{counts.repair++;return {errors:[]};}},
 "./syncSuccessTimestamps":{markSuccessfulSyncPhase:(_a,p)=>phases.push(p)}
});
const drain=async opts=>{const r=await sync.runSync(opts);await new Promise(resolve=>setImmediate(resolve));return r;};
const manual={trigger:"manual",pushOnly:true,priority:"interactive",includePlatformCache:false};
(async()=>{
 await drain({trigger:"local-write"});assert.equal(counts.policy,0);assert.equal(counts.push,0);
 const r=await drain(manual);assert.equal(r.pushed,1);assert.equal(auto,"false");assert.deepEqual(phases,["push"]);assert.equal(counts.pull+counts.cache+counts.device+counts.bootstrap,0);
 await drain(manual);assert.equal(counts.policy,1);assert.equal(counts.push,1);
 pending=true;allowed=false;mode="read_only";await drain(manual);assert.equal(counts.push,1);assert(pending);
 allowed=true;mode="hybrid";await drain(manual);assert.equal(counts.push,1);
 mode="offline";await drain(manual);assert.equal(counts.push,1);
 mode="full";online=false;assert.equal((await drain(manual)).ok,false);assert.equal(counts.push,1);
 online=true;lock=false;assert.equal((await drain(manual)).ok,false);assert.equal(counts.push,1);
 independent=true;await assert.rejects(()=>sync.runSync(manual),/Independent/);assert.equal(counts.push,1);
 assert.equal(counts.pull+counts.cache+counts.device+counts.bootstrap,0);
 console.log("PASS: explicit push with auto off, no pull/cache/device/bootstrap, no empty network work, read-only/hybrid/offline policy, offline connection/cross-tab lock/Independent protection.");
})().catch(e=>{console.error(e);process.exitCode=1});
