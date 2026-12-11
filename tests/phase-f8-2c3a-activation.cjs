const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),crypto=require('node:crypto');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,file);
const {verifyOfflineLicense}=require('../app/lib/independent/offlineLicense.ts');
const {privateKey,publicKey}=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),now=1800000000;
const base={v:1,licenseId:'l',accountId:'a',installationId:'i',edition:'independent_multi_device',issuedAt:now,notBefore:now,expiresAt:now+604800,acquisition:'independent_subscription',subscriptionId:'s',periodId:'p',paidThrough:now+864000,entitledMajorVersion:1,versionPolicy:{minimumAppVersion:'1.0.0',maximumAppVersion:'1.9.9',validUntil:now+864000},limits:{schools:1,branches:2,users:20,students:300,teachers:15,devices:3}};
function envelope(c){const payload=JSON.stringify(c);return {alg:'ES256',kid:'test',payload,signature:crypto.sign('sha256',Buffer.from(payload),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')};}
function verify(c=base,extra={}){return verifyOfflineLicense({envelope:envelope(c),publicKeys:{test:publicKey.export({type:'spki',format:'pem'})},expectedAccountId:'a',expectedInstallationId:'i',expectedEdition:base.edition,appMajorVersion:1,appVersion:'1.2.0',nowSeconds:now,allowRenewableSubscription:true,...extra});}
const {verifyRenewableActivation:activate}=require('../app/lib/independent/renewableActivation.ts');
const params={publicKeys:{test:publicKey.export({type:'spki',format:'pem'})},accountId:'a',installationId:'i',licenseId:'l',subscriptionId:'s',edition:base.edition,appMajorVersion:1,appVersion:'1.2.0',nowSeconds:now};
const check=(c=base,extra={})=>activate({...params,envelope:envelope(c),...extra});
(async()=>{let n=0;async function test(name,fn){await fn();console.log('PASS',name);n++}
await test('valid signed activation verified against expected identity',async()=>{const r=await check();assert.equal(r.claims.licenseId,'l');assert.equal(r.state,'valid')});
await test('wrong account, license, subscription, edition or installation rejected',async()=>{for(const x of [{accountId:'x'},{licenseId:'x'},{subscriptionId:'x'},{edition:'independent_essentials'},{installationId:'x'}])await assert.rejects(check({...base,...x}))});
await test('expired or future-issued certificate rejected',async()=>{await assert.rejects(check(base,{nowSeconds:base.expiresAt}));await assert.rejects(check({...base,issuedAt:now+1,notBefore:now+1}))});
await test('permanent or tampered response rejected',async()=>{const {acquisition,subscriptionId,periodId,paidThrough,...p}=base;await assert.rejects(check({...p,expiresAt:null}));const e=envelope(base);e.payload=JSON.stringify({...base,licenseId:'other'});await assert.rejects(check(base,{envelope:e}),/signature invalid/)});
await test('missing expected identity or incompatible version rejected',async()=>{await assert.rejects(check(base,{licenseId:''}));await assert.rejects(check(base,{appMajorVersion:2,appVersion:'2.0.0'}))});
console.log(`${n} isolated groups passed.`)})().catch(e=>{console.error(e);process.exitCode=1});
