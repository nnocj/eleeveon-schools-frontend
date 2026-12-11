const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const root=path.resolve(__dirname,'..');
function load(rel){const o=ts.transpileModule(fs.readFileSync(path.join(root,rel),'utf8'),{fileName:rel,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});assert.equal(o.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const m={exports:{}};new Function('module','exports','require',o.outputText)(m,m.exports,require);return m.exports;}
const {refreshFlexActivation}=load('app/lib/commercial/flexActivation.ts');
const original={accountId:'a',agreementId:'g',licenseId:null,conditionalLicenseId:'l',lastPaidPaymentId:'p'};let n=0;
async function test(name,fn){await fn();n++;console.log('PASS',name);}
(async()=>{
await test('renewal verifies the existing receipt exactly once',async()=>{let calls=0;const fresh={...original,conditionalAccessUntil:'new'};assert.equal(await refreshFlexActivation(original,async id=>{calls++;assert.equal(id,'p');return fresh;},()=>{}),fresh);assert.equal(calls,1);});
await test('permanent license and currently ineligible agreements do not verify a receipt automatically',async()=>{for(const a of [{...original,licenseId:'l'},{...original,conditionalLicenseId:null}])assert.equal(await refreshFlexActivation(a,async()=>{throw Error('Unexpected payment request');},()=>{}),a);});
await test('missing receipt and different account, agreement or license are rejected',async()=>{await assert.rejects(refreshFlexActivation({...original,lastPaidPaymentId:null},async()=>{throw Error('Unexpected request');},()=>{}),/No verified receipt/);for(const change of [{accountId:'b'},{agreementId:'other'},{conditionalLicenseId:'other'},{licenseId:'other'}])await assert.rejects(refreshFlexActivation(original,async()=>({...original,...change}),()=>{}),/changed/);});
await test('session changes while awaiting receipt prevent renewal',async()=>{let current=true;await assert.rejects(refreshFlexActivation(original,async()=>{current=false;return original;},()=>{if(!current)throw Error('Session changed');}),/Session changed/);});
await test('same-license full settlement or loss of eligibility is returned without inventing authorization',async()=>{for(const a of [{...original,licenseId:'l',conditionalLicenseId:null},{...original,conditionalLicenseId:null}])assert.equal(await refreshFlexActivation(original,async()=>a,()=>{}),a);});
console.log(`Phase F6.20 frontend: ${n} isolated groups passed.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
