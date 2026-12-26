const assert = require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const root=path.resolve(__dirname,"..");
function load(file, deps={}) {const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;const module={exports:{}};new Function("require","module","exports",code)(name=>{if(!(name in deps))throw Error("Unmocked dependency "+name);return deps[name];},module,module.exports);return module.exports;}
const narrow=load(root+"/backend/src/sync/progressive-workspace-scope.ts").narrowWorkspaceRecords;
const record=(tableName,id,payload={},isDeleted=false)=>({tableName,localId:id,payload:{id,...payload},isDeleted});
const sample=[
 record("classes","A"),record("classes","B"),record("classSubjects","AX",{classId:"A",subjectId:"X"}),record("classSubjects","AY",{classId:"A",subjectId:"Y"}),record("classSubjects","BX",{classId:"B",subjectId:"X"}),
 record("students","s1",{currentClassId:"A"}),record("students","s2",{currentClassId:"B"}),record("students","s3",{currentClassId:"A"},true),
 record("studentEnrollments","e1",{studentId:"s1",classId:"A"}),record("studentEnrollments","e2",{studentId:"s2",classId:"B"}),
 record("assessmentEntries","x1",{studentId:"s1",classId:"A",classSubjectId:"AX",subjectId:"X"}),record("assessmentEntries","y1",{studentId:"s1",classId:"A",classSubjectId:"AY",subjectId:"Y"}),record("assessmentEntries","x2",{studentId:"s2",classId:"B",classSubjectId:"BX",subjectId:"X"}),record("assessmentEntries","legacy",{studentId:"s1",classId:"A",subjectId:"X"}),
 record("studentFeeInvoices","i1",{studentId:"s1",classId:"A"}),record("studentFeeInvoices","i2",{studentId:"s2",classId:"B"}),record("studentFeeInvoiceItems","f1",{invoiceId:"i1"}),record("studentFeeInvoiceItems","f2",{invoiceId:"i2"}),
 record("mediaAssets","photo1",{ownerTable:"students",ownerId:"s1"}),record("mediaAssets","photo2",{ownerTable:"students",ownerId:"s2"}),record("gradeRules","g1")
];
let scoped=new Set(narrow(sample,"A","AX").map(r=>r.localId));
for(const v of ["A","AX","s1","s3","e1","x1","legacy","f1","photo1","g1"])assert(scoped.has(v),v);
for(const v of ["B","BX","AY","s2","y1","x2","f2","photo2"])assert(!scoped.has(v),v);
assert.equal(narrow(sample,"A","BX").length,0);
console.log("PASS: class/subject narrowing, legacy subject matching, deleted rows, invoice and media relationships.");

const local=new Map(), storage=new Map();
global.window={localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},dispatchEvent:()=>{}};
global.CustomEvent=class {constructor(type,options){this.type=type;this.detail=options?.detail;}};
Object.defineProperty(global,"navigator",{value:{onLine:true},configurable:true});
const m={id:"member",accountId:"account",role:"branch_admin",schoolId:"school",branchId:"branch"}, accountId="account";
let generation=1,records=Array.from({length:1200},(_,i)=>({tableName:"assessmentEntries",localId:"row-"+i,cloudId:"cloud-"+i,accountId,version:1,updatedAt:i+1,isDeleted:false,payload:{id:"row-"+i,classId:"A",score:i}}));
let revision="rev1",calls=[],payloads=[],failAt=0,stopAfter=Infinity,active=true;
const table={get:async id=>local.get(id),put:async r=>{local.set(r.id,r);if(local.size>=stopAfter)active=false;},where:field=>({equals:v=>({first:async()=>[...local.values()].find(r=>r[field]===v)})}),toArray:async()=>[...local.values()]};
const db={assessmentEntries:table,transaction:async (_mode,_tables,fn)=>fn()};
const deps={"../db":{db},"../media/profilePhotoSync":{isSeparateMediaRecord:()=>false,localPhotoFields:()=>({})},"../auth/sessionGeneration":{getSessionGeneration:()=>generation,isSessionGenerationCurrent:g=>generation===g},"./syncConfig":{assertAccountId:()=>accountId,getAccountId:()=>accountId,getDeviceId:()=>"dev",SYNC_STATUS_VALUE:{PENDING:0,SYNCED:1,ERROR:2,CONFLICT:3}},"./syncHttp":{syncHttp:async (_url,{body})=>{
 const {cursor,manifestOnly,recordIds,snapshotRevision,pageSize}=body;
 calls.push({cursor,manifestOnly,recordIds:recordIds?.length});
 const base={ok:true,progressive:true,accountId,membershipId:m.id,role:m.role,schoolId:m.schoolId,branchId:m.branchId,classId:body.classId||null,classSubjectId:body.classSubjectId||null,bootstrapSchemaVersion:3,includedTables:body.tableNames,totalRecords:records.length,bootstrapRevision:revision,truncated:false};
 if(manifestOnly){const [oldRev,o]=cursor?cursor.split(":"):[revision,"0"];if(oldRev!==revision)throw Error("WORKSPACE_SNAPSHOT_CHANGED");let offset=Number(o);const page=records.slice(offset,offset+pageSize),more=offset+page.length<records.length;return {...base,recordManifest:page.map(({payload,accountId,...meta})=>meta),pageOffset:offset,hasMore:more,nextCursor:more?revision+":"+(offset+page.length):null};}
 if(snapshotRevision!==revision)throw Error("WORKSPACE_SNAPSHOT_CHANGED");
 if(failAt&&payloads.length>=failAt)throw Error("Connection lost");
 payloads.push(...recordIds);return {...base,records:records.filter(r=>recordIds.includes(r.cloudId)),quarantinedCount:0};
}},"./syncTables":{LOCAL_FIRST_SYNC_TABLES:["assessmentEntries"],isSyncTable:n=>n==="assessmentEntries",isBackendCacheTable:()=>false},"./syncIntegrity":{validatePullRecord:r=>({ok:r.accountId===accountId}),integrityReason:()=>"",quarantineSyncRecord:async()=>{}},"./syncEvents":{publishSyncPullCompleted:()=>{}},"../theme/appearanceScope":{appearanceScopeForRole:()=>"branch"}};
const loadSync=()=>load(root+"/frontend/app/lib/sync/workspaceBootstrap.ts",deps),focus={classId:"A",classSubjectId:"AX"},tables=["assessmentEntries"];
(async()=>{
 let sync=loadSync(),state;
 stopAfter=300;
 await sync.prepareProgressiveScope(m,tables,focus,{isCurrent:()=>active,onProgress:p=>state=p});
 state=sync.readProgressiveProgress(m,tables,focus);assert.equal(state.done,300);assert.equal(local.size,300);assert.equal(state.cursor,"rev1:300");assert.equal(state.status,"paused");
 console.log("PASS: first two pages committed and persisted at 300 / 1200.");
 // Restart a fresh module instance. Old cursor must resume without retransferring.
 sync=loadSync();active=true;stopAfter=450;calls=[];payloads=[];
 await sync.prepareProgressiveScope(m,tables,focus,{isCurrent:()=>active,onProgress:p=>state=p});
 assert.equal(calls[0].cursor,"rev1:300");assert.equal(payloads.length,150);assert.equal(local.size,450);
 console.log("PASS: restart resumes at record 301, without sending old payloads.");
 // Server snapshot changes while incomplete: only changed payload and missing rows.
 revision="rev2";records[3]={...records[3],version:2,updatedAt:9999,payload:{...records[3].payload,score:99}};
 records.push({tableName:"assessmentEntries",localId:"new",cloudId:"new-cloud",accountId,version:1,updatedAt:20000,isDeleted:false,payload:{id:"new",classId:"A"}});
 const pending=local.get("row-4");local.set("row-4",{...pending,synced:0,score:999});
 sync=loadSync();active=true;stopAfter=Infinity;calls=[];payloads=[];
 await sync.prepareProgressiveScope(m,tables,focus,{isCurrent:()=>active,onProgress:p=>state=p});
 assert.equal(state.status,"complete");assert.equal(state.done,1201);assert.equal(local.size,1201);assert.equal(local.get("row-3").score,99);assert.equal(local.get("row-4").score,999);assert.equal(payloads.length,752);assert(!payloads.includes("cloud-4"));assert(payloads.includes("cloud-3"));
 calls=[];await sync.prepareProgressiveScope(m,tables,focus,{isCurrent:()=>true,onProgress:p=>state=p});assert.equal(calls.length,0);
 console.log("PASS: changed snapshot reconciles without re-downloading unchanged rows; local edits preserved; completed scope is quiet.");
 // New class scope does not inherit unrelated subject completeness.
 assert.notEqual(sync.readProgressiveProgress(m,tables,{classId:"B",classSubjectId:"BX"}).status,"complete");
 console.log("PASS: unrelated class scope remains incomplete.");
})().catch(e=>{console.error(e);process.exitCode=1});
