const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const Module=require('node:module');
const root=path.resolve(process.env.FINANCE_ASSESSMENT_SOURCE_ROOT||'');
if(!process.env.FINANCE_ASSESSMENT_SOURCE_ROOT)throw Error('Set FINANCE_ASSESSMENT_SOURCE_ROOT to the frontend repository after applying the drop-in.');
const ts=require(require.resolve('typescript',{paths:[root,__dirname]}));
const lib=path.join(root,'app','lib');
// Test actual source with real domain store maps. Only the environment selector
// and existing hierarchy upgrade callback are stubbed; this is not IndexedDB.
const oldExt=require.extensions['.ts'];
const oldLoad=Module._load;
let independent=false;
const migration=()=>{};
require.extensions['.ts']=(mod,file)=>{
 const r=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true,fileName:file});
 const errors=r.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error);
 if(errors.length)throw Error(ts.flattenDiagnosticMessageText(errors[0].messageText,'\n'));
 mod._compile(r.outputText,file);
};
Module._load=function(id,parent,main){
 if(parent?.filename===path.join(lib,'db','schema','build-schema.ts')){
  if(id==='../db-version')return {IS_INDEPENDENT_DATABASE:independent};
  if(id==='../migrations/assessment-hierarchy')return {migrateAssessmentHierarchy:migration};
 }
 if(parent?.filename===path.join(lib,'db','db-migrations.ts')&&id==='./db-version')return {APP_DB_VERSION:independent?1:4};
 return oldLoad.call(this,id,parent,main);
};
const load=(file)=>require(path.join(lib,file));
const schemaFile=path.join(lib,'db/schema/build-schema.ts');
const schema=()=>{delete require.cache[schemaFile];return require(schemaFile);};
const {FINANCE_ASSESSMENT_STORES:stores,FINANCE_ASSESSMENT_TABLE_NAMES:names}=load('db/modules/finance-assessment.tables.ts');
const registry=load('db/core/registry.ts');
const {previewLegacyRequirements:preview,LEGACY_REQUIREMENT_MARKER:marker}=load('finance/legacyRequirementPreview.ts');
const sortedKeys=x=>Object.keys(x).sort();
const scope={accountId:'a',schoolId:'s',branchId:'b'};
const invoice={...scope,id:'i',studentId:'p',classId:'c',academicPeriodId:'t'};
const encode=(x)=>marker+JSON.stringify(x);
const state={sourceKey:'fee:1',unit:'books',required:true,received:3,events:[{quantity:2,at:'2026-11-01T10:00:00Z',note:'first'},{quantity:1,at:'2026-11-03T10:00:00Z'}]};
const item={...scope,id:'r',invoiceId:'i',name:'Exercise books',description:encode(state),quantity:6,amount:0,unitAmount:0};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))))).digest('hex');
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'released-schema-hashes.json'),'utf8'));
const capture=(s)=>{const versions=[];s.registerSchemas({version(version){return {stores(stores){const record={version,stores};versions.push(record);return {upgrade(cb){record.upgrade=cb}}}}}});return versions;};
test('released Cloud v1/v2/v3 and Independent v1 maps unchanged byte-for-byte in canonical representation',()=>{independent=false;const s=schema();for(const row of s.CLOUD_VERSIONED_SCHEMAS.filter(x=>x.version<=3))assert.equal(hash(row.stores),fixture['cloud'+row.version]);assert.equal(hash(s.INDEPENDENT_SCHEMA_STORES),fixture.independent1);});
test('Cloud v4 adds exactly the 17 candidate stores without removing or changing old stores',()=>{independent=false;const s=schema();assert.equal(s.latestSchemaVersion(),4);const latest=s.latestSchema();for(const [k,v] of Object.entries(s.SCHEMA_V3_STORES))assert.equal(latest[k],v);assert.deepEqual(sortedKeys(latest).filter(k=>!(k in s.SCHEMA_V3_STORES)),[...names].sort());assert.deepEqual(s.validateAllSchemas().filter(x=>!x.ok),[]);});
test('Cloud version registrations preserve hierarchy upgrade on v3 only',()=>{independent=false;const r=capture(schema());assert.deepEqual(r.map(x=>x.version),[1,2,3,4]);assert.equal(r[2].upgrade,migration);assert.ok(!r[3].upgrade);});
test('Independent v1 remains active; candidate v2 only adds the 17 stores and is never registered',()=>{independent=true;const s=schema();assert.equal(s.latestSchemaVersion(),1);assert.deepEqual(capture(s).map(x=>x.version),[1]);assert.equal(s.INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_VERSION,2);assert.deepEqual(sortedKeys(s.INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_STORES).filter(k=>!(k in s.INDEPENDENT_SCHEMA_STORES)),[...names].sort());for(const [k,v] of Object.entries(s.INDEPENDENT_SCHEMA_STORES))assert.equal(s.INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_STORES[k],v);});
test('all 17 staging stores registered for Cloud, excluded from Independent and blocked from push/pull/bootstrap',()=>{for(const n of names){assert.ok(registry.registeredTablesForDatabase(false).includes(n));assert.ok(!registry.registeredTablesForDatabase(true).includes(n));assert.equal(registry.tableKind(n),'local_only');assert.equal(registry.shouldPushTable(n),false);assert.equal(registry.shouldPullTable(n),false);assert.equal(registry.registrationFor(n).bootstrap,false);assert.equal(registry.shouldPreserveBeforeUpgrade(n),true);}assert.deepEqual(registry.validateTableRegistry(),[]);});
test('legacy preview retains receipts, source identity and quantities without mutating inputs',()=>{const before=JSON.stringify([invoice,item]);const result=preview(scope,[invoice],[item]);assert.equal(result.readyForReview,true);assert.equal(result.requirements[0].outstanding,3);assert.equal(result.requirements[0].legacyInvoiceItemId,'r');assert.deepEqual(result.requirements[0].receipts.map(x=>x.quantity),[2,1]);assert.equal(JSON.stringify([invoice,item]),before);});
test('monetary charges and deleted items are not converted',()=>{assert.equal(preview(scope,[invoice],[{...item,description:undefined,amount:50},{...item,isDeleted:true}]).candidateCount,0);assert.equal(preview(scope,[invoice],[{...item,amount:20}]).issues.length,1);});
test('other branch items are not exposed and other branch invoices do not authorize a receipt',()=>{assert.equal(preview(scope,[invoice],[{...item,branchId:'other'}]).candidateCount,0);const r=preview(scope,[{...invoice,branchId:'other'}],[item]);assert.equal(r.requirements.length,0);assert.equal(r.issues.length,1);});
test('inconsistent receipt count blocks automatic conversion',()=>{const r=preview(scope,[invoice],[{...item,description:encode({...state,received:4})}]);assert.equal(r.readyForReview,false);assert.match(r.issues[0].reason,/differs/);});
test('malformed and missing history is reported rather than invented',()=>{for(const d of [marker+'bad',encode({...state,events:[]}),encode({...state,events:[{quantity:3,at:'not-a-date'}]})])assert.equal(preview(scope,[invoice],[{...item,description:d}]).requirements.length,0);});
test('duplicate ids and missing academic scope require reconciliation',()=>{assert.equal(preview(scope,[invoice],[item,item]).requirements.length,0);assert.equal(preview(scope,[invoice,invoice],[item]).requirements.length,0);assert.equal(preview(scope,[{...invoice,classId:undefined}],[item]).requirements.length,0);});
test('empty account scope rejected',()=>assert.throws(()=>preview({...scope,accountId:''},[invoice],[item])));
test('actual released Independent layout can be rehearsed as strictly additive',()=>{independent=true;const s=schema();const {nativeLayout,rehearseAdditiveUpgrade}=load('independent/financeAssessmentUpgradePreflight.ts');const r=rehearseAdditiveUpgrade({source:s.INDEPENDENT_SCHEMA_STORES,target:s.INDEPENDENT_FINANCE_ASSESSMENT_CANDIDATE_STORES,sourceVersion:1,targetVersion:2,liveVersion:10,liveStores:nativeLayout(s.INDEPENDENT_SCHEMA_STORES)});assert.equal(r.retainedStores,Object.keys(s.INDEPENDENT_SCHEMA_STORES).length);assert.deepEqual(r.addedStores.sort(),[...names].sort());assert.equal(r.activationAllowed,false);});
