const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
require('fake-indexeddb/auto');
const Dexie = require('dexie').default;
const root = path.resolve(process.argv[2] || '.', 'app/lib/independent');
const account = 'stage1a-test-account';
const objects = new Map();
const locks = new Map();
Object.defineProperty(globalThis, 'navigator', {configurable:true,value:{locks:{request(name, fn){const p=(locks.get(name)||Promise.resolve()).catch(()=>{}).then(fn);locks.set(name,p);return p;}}}});
let generation=1;
const cache = new Map();
const stubs = {'../auth/sessionGeneration':{getSessionGeneration:()=>0,isSessionGenerationCurrent:g=>g===0},'../sync/syncMutationPolicy':{featureForLocalWrite:()=>null,assertLocalMutationAllowed:()=>{throw Error('Unexpected feature check for student row')}}, '../sync/localAccountGuard':{captureLocalAccountScope:()=>{throw Error('Unexpected mapped scope for student row')},assertLocalAccountScope:()=>{}}, '../api/apiClient':{apiClient:async()=>{throw Error('Network forbidden in tests');}}, './journalAudit':{requireJournalOwner:async a=>assert.equal(a,account)}, './driveOutbox':{pendingJournals:async()=>[]}, './journalWriter':{claimJournalWriter:async()=>{},writerGeneration:()=>generation,writerCredential:()=>{throw Error('Writer network forbidden');}}, './mediaIntegrity':{}, './databaseSnapshot':{}, './driveIsolation':{}};
function load(name){
 if(cache.has(name))return cache.get(name).exports;
 const m={exports:{}};cache.set(name,m);
 const source=fs.readFileSync(path.join(root,name+'.ts'),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 new Function('module','exports','require',code)(m,m.exports,n=>{
 if(n in stubs)return stubs[n];
 if(n.startsWith('./'))return load(n.slice(2));
 if(n==='dexie')return require('dexie');
 throw Error('Unexpected dependency: '+n);
 });return m.exports;
}
const codec=load('driveJournal');
codec.independentJournalProvider.get=async id=>{assert(objects.has(id));return objects.get(id);};
const {commitJournalChanges:commit}=load('atomicJournalQueue');
const {applyIncomingJournal:apply}=load('applyIncomingJournal');
const {proposalReceiptId}=load('proposalReceipt');
const {recordRevision}=load('recordRevision');
const dbs=[];
async function database(){const db=new Dexie('EleeveonIndependentDB_stage1a_'+crypto.randomUUID());dbs.push(db);db.version(1).stores({students:'id,accountId',independentAppliedJournals:'id,accountId',independentJournalQueue:'id,accountId,createdAt'});await db.open();return db;}
const proposal={tag:'a'.repeat(64),fingerprint:'b'.repeat(64)};
const pid=proposalReceiptId(account,proposal.tag);
const row=(id,name='Test')=>({id,accountId:account,name});
const put=(id,name)=>({table:'students',key:id,operation:'put',value:row(id,name),baseRevision:'missing'});
const receipts=db=>db.table('independentAppliedJournals');
const queue=db=>db.table('independentJournalQueue');
const students=db=>db.table('students');
async function main(){
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const write=(db,changes,p=proposal)=>commit(db,account,'test-device',key,changes,p);
 const a=await database(); const batch=await write(a,[put('s1')]);
 const entry=await queue(a).get(batch);assert(entry);assert.equal((await receipts(a).get(pid)).batchId,batch);assert.equal((await receipts(a).get(JSON.stringify([account,batch]))).digest,entry.digest);assert.deepEqual(await students(a).get('s1'),row('s1'));console.log('PASS atomic record, queue and receipts');
 objects.set('first',entry);const b=await database();const receive=(db,id='first')=>apply(db,account,key,id,objects.get(id).digest);
 assert.equal((await receive(b)).status,'applied');assert.equal((await receipts(b).get(pid)).batchId,batch);assert.equal((await receive(b)).status,'duplicate');assert.equal(await students(b).count(),1);console.log('PASS incoming receipt and duplicate replay');
 await receipts(b).delete(pid);await students(b).put(row('s1','Later edit'));assert.equal((await receive(b)).status,'duplicate');assert.equal((await students(b).get('s1')).name,'Later edit');assert.equal((await receipts(b).get(pid)).batchId,batch);console.log('PASS missing receipt repair without mutation replay');
 const c=await database();await students(c).put(row('existing'));await assert.rejects(write(c,[put('new'),put('existing')]),/revision conflict/i);assert.equal(await students(c).get('new'),undefined);assert.equal(await receipts(c).count(),0);assert.equal(await queue(c).count(),0);console.log('PASS local transaction rollback');
 const d=await database();const results=await Promise.allSettled([write(d,[put('one')]),write(d,[put('two')])]);assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(await students(d).count(),1);assert.equal(await queue(d).count(),1);console.log('PASS concurrent local proposal protection');
 const e=await database();await students(e).put({...row('s1'),accountId:'other'});await assert.rejects(receive(e),/cross-account/i);assert.equal((await students(e).get('s1')).accountId,'other');assert.equal(await receipts(e).get(pid),undefined);console.log('PASS incoming account isolation');
 const f=await database();await write(f,[put('pending')],{tag:'c'.repeat(64),fingerprint:'d'.repeat(64)});await assert.rejects(receive(f),/pending local/i);assert.equal(await queue(f).count(),1);assert.equal(await students(f).get('s1'),undefined);console.log('PASS pending journal preservation');
 const g=await database();const other=await write(g,[put('different')]);objects.set('other',await queue(g).get(other));await assert.rejects(receive(b,'other'),/another batch|conflict/i);assert.equal(await students(b).get('different'),undefined);console.log('PASS competing receipt rejection');
 const h=await database();await students(h).put(row('existing'));const sealed=await codec.sealJournal({accountId:account,deviceId:'test',batchId:'rollback-batch',createdAt:new Date().toISOString(),changes:[put('new'),put('existing')],proposalReceipt:proposal},key);objects.set('rollback',sealed);await assert.rejects(receive(h,'rollback'),/revision conflict/i);assert.equal(await students(h).get('new'),undefined);assert.equal(await receipts(h).get(pid),undefined);assert.equal(await receipts(h).get(JSON.stringify([account,'rollback-batch'])),undefined);console.log('PASS incoming transaction rollback');
 const j=await database(); const guard={tables:[],check:async()=>{generation++;}}; await assert.rejects(write(j,[put('fenced')],{...proposal,guard}),/generation changed/i); assert.equal(await students(j).count(),0); assert.equal(await receipts(j).count(),0); assert.equal(await queue(j).count(),0); console.log('PASS generation change rolls back transaction');
 console.log('10 receipt transaction scenarios passed (real Dexie, simulated IndexedDB, mocked network/auth/locks)');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{for(const db of dbs){try{db.close();await db.delete();}catch(e){console.error('Test database cleanup failed',e);process.exitCode=1;}}});
