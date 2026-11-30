const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require('fake-indexeddb/auto');
const Dexie = require('dexie').default;
const account = 'test-owner';
let authorized = true;
const m = {exports:{}};
const source = fs.readFileSync(path.resolve(process.argv[2] || '.', 'app/lib/independent/writerWriteSuspension.ts'),'utf8');
new Function('module','exports','require',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,n=>{
 if(n==='./journalAudit') return {requireJournalOwner:async a=>{if(!authorized || a!==account) throw Error('Owner required');}};
 throw Error('Unexpected dependency '+n);
});
const {installWriterWriteSuspension:install,setWriterWriteSuspension:set}=m.exports;
const name='EleeveonIndependentDB_test_'+crypto.randomUUID();
const instances=[];
async function open(n=name, protectedDb=true){const db=new Dexie(n);instances.push(db);db.version(1).stores({students:'id',independentAppliedJournals:'id,accountId'});if(protectedDb)install(db);await db.open();return db;}
const rows=db=>db.table('students');
const blocked=/suspended/i;
async function main(){
 const a=await open(), b=await open();
 await rows(a).add({id:'before'});assert.equal(await rows(b).count(),1);console.log('PASS ordinary writes before suspension');
 await set(a,account,true);
 await assert.rejects(rows(a).put({id:'new'}),blocked);await assert.rejects(rows(b).delete('before'),blocked);assert.equal(await rows(b).count(),1);console.log('PASS cross-connection suspension');
 await assert.rejects(rows(b).bulkPut([{id:'x'},{id:'y'}]),blocked);await assert.rejects(rows(a).clear(),blocked);assert.equal(await rows(a).count(),1);console.log('PASS bulk and clear protection');
 await assert.rejects(a.transaction('rw',rows(a),async()=>{await rows(a).put({id:'tx'});}),blocked);assert.equal(await rows(a).get('tx'),undefined);console.log('PASS explicit transaction protection');
 a.close();const c=await open();await assert.rejects(rows(c).add({id:'reopen'}),blocked);console.log('PASS persistent suspension after reopen');
 authorized=false;await assert.rejects(set(c,account,false),/Owner required/);authorized=true;await assert.rejects(rows(c).put({id:'denied'}),blocked);console.log('PASS unauthorized resume rejected');
 const cloud=await open('Cloud_test_'+crypto.randomUUID());await rows(cloud).put({id:'cloud'});await assert.rejects(set(cloud,account,true),/Protected Independent/);console.log('PASS Cloud isolation');
 await set(c,account,false);await rows(b).put({id:'resumed'});assert.equal(await rows(c).count(),2);console.log('PASS authorized resume across connections');
 // Document the boundary: uninstrumented connections are not fenced.
 await set(c,account,true);const legacy=await open(name,false);await rows(legacy).put({id:'legacy'});assert(await rows(c).get('legacy'));console.log('KNOWN LIMITATION confirmed: uninstrumented connection bypasses suspension');
 console.log('8 suspension scenarios passed; 1 known bypass reproduced');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{const names=[...new Set(instances.map(d=>d.name))];instances.forEach(d=>d.close());for(const n of names)await Dexie.delete(n);});
