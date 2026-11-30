const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),path=require('node:path');
const root=path.resolve(process.argv[2]||'frontend');
function load(name){const m={exports:{}};new Function('exports','require',ts.transpileModule(fs.readFileSync(path.join(root,'app/lib/independent',name+'.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m.exports,n=>load(n.replace('./','')));return m.exports;}
const {inspectProposalReceipts}=load('auditProposalReceipts');
const a='account',tag='a'.repeat(64),fp='b'.repeat(64),batch={id:JSON.stringify([a,'batch']),accountId:a,digest:'c'.repeat(64)},receipt={id:JSON.stringify([a,'staff-proposal',tag]),accountId:a,digest:fp,batchId:'batch'};
assert.deepEqual(inspectProposalReceipts(a,[batch,receipt]),[]);
assert.equal(inspectProposalReceipts(a,[receipt]).length,1);
assert.equal(inspectProposalReceipts(a,[batch,{...receipt,batchId:undefined}]).length,1);
assert.equal(inspectProposalReceipts(a,[batch,{...receipt,accountId:'other'}]).length,1);
assert.equal(inspectProposalReceipts(a,[batch,receipt,{...receipt,id:JSON.stringify([a,'staff-proposal','d'.repeat(64)])}]).length,1);
console.log('5 historical receipt audit cases passed');
