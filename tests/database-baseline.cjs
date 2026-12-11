const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const vm = require('node:vm');
function load(path, deps={}, globals={}) {
 const source=fs.readFileSync(path,'utf8');
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal(js.diagnostics.length,0);
 const exports={}; vm.runInNewContext(js.outputText,{exports,require:n=>{if(!(n in deps))throw Error(n);return deps[n]},...globals}); return exports;
}
const root='app/lib/';
const registry=load(root+'db/core/registry.ts');
function metadata(independent){const values=independent?{eleeveon_account_id:'test',eleeveon_local_workspace_account:'test'}:{};return load(root+'db/db-version.ts',{'../independent/staffRecoveryScope':{staffRecoveryEnabled:()=>false}}, {window:{location:{pathname:'/owner'}},localStorage:{getItem:k=>values[k]??null}});}
for(const independent of [false,true])test(`database scope ${independent?'Independent':'Cloud'}`,()=>{
 const meta=metadata(independent); assert.equal(meta.APP_DB_VERSION,independent?1:3); assert.equal(meta.APP_DB_NAME,independent?'EleeveonIndependentDB_account_test_baseline_v1':'EleeveonDB');
 const names=registry.registeredTablesForDatabase(independent).filter(n=>registry.tableKind(n)!=='backend_only');
 const db={name:meta.APP_DB_NAME,verno:meta.APP_DB_VERSION,tables:names.map(name=>({name}))};
 const audit=load(root+'sync/syncRegistryAudit.ts',{'../db/db':{db},'../db/db-version':meta,'../db/core/registry':registry});
 assert.equal(audit.auditSyncRegistryAgainstDatabase().ok,true);
 db.tables=db.tables.filter(t=>t.name!=='independentAppliedJournals');
 assert.equal(audit.auditSyncRegistryAgainstDatabase().ok,!independent);
 db.tables=db.tables.filter(t=>t.name!=='students'); assert.equal(audit.auditSyncRegistryAgainstDatabase().ok,false);
});
