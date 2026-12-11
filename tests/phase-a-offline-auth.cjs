// Run: node tests/phase-a-offline-auth.cjs. Real RSA/WebCrypto, mocked browser/API.
const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path');
const ts=require('typescript'); const nc=require('node:crypto');
const root=path.resolve(__dirname,'..');
function load(rel,deps={}) {
  const result=ts.transpileModule(fs.readFileSync(path.join(root,rel),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
  assert.equal(result.diagnostics.length,0,rel);
  const m={exports:{}};
  new Function('module','exports','require',result.outputText)(m,m.exports,p=>{if(p in deps)return deps[p];return require(p)});
  return m.exports;
}
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
Object.defineProperty(globalThis,'localStorage',{value:store(),configurable:true});
Object.defineProperty(globalThis,'window',{value:{localStorage,sessionStorage:store()},configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
Object.defineProperty(globalThis,'crypto',{value:nc.webcrypto,configurable:true});
const session=load('app/lib/auth/sessionGeneration.ts');
const verifier=load('app/lib/auth/verifyOfflineGrant.ts');
const pair=nc.generateKeyPairSync('rsa',{modulusLength:2048});
const keys={test:pair.publicKey.export({format:'jwk'})};
const identity={id:'user-1',accountId:'account-1'};
let account=identity.accountId; let installation='browser-1'; let api;
const binding=()=>({userId:identity.id,accountId:identity.accountId,licenseId:'cloud:'+identity.accountId,installationId:installation+':'+session.getSessionGeneration()});
function signed(overrides={}){
 const now=Date.now();const payload={typ:'eleeveon.offline-grant.v1',grantId:nc.randomUUID(),...binding(),membershipId:'teacher-m',role:'teacher',schoolId:'school',branchId:'branch',teacherId:'teacher',edition:'cloud',permissionsRevision:'r1',issuedAt:new Date(now).toISOString(),expiresAt:new Date(now+86400000).toISOString(),...overrides};
 const body=Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT',kid:'test'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(payload)).toString('base64url');
 return body+'.'+nc.sign('RSA-SHA256',Buffer.from(body),pair.privateKey).toString('base64url');
}
const cloud=load('app/lib/auth/cloudOfflineSession.ts',{'../api/apiClient':{apiClient:(...a)=>api(...a)},'../independent/browserLicense':{browserInstallationId:()=>installation},'../sync/syncConfig':{getAccountId:()=>account},'./sessionGeneration':session,'./trustedOfflineGrantKeys':{trustedOfflineGrantKeys:async()=>keys},'./verifyOfflineGrant':verifier});
const bridge=load('app/lib/auth/independentMembershipBridge.ts');
let count=0;async function test(name,fn){await fn();count++;console.log('PASS',name)}
(async()=>{
 await test('valid Cloud teacher grant and correct scope',async()=>{const grant=await verifier.verifyOfflineGrant(signed(),binding(),keys);assert.equal(grant.teacherId,'teacher');assert.equal(grant.edition,'cloud')});
 await test('expired, missing, future and overlong Cloud leases rejected',async()=>{for(const override of [{expiresAt:undefined},{expiresAt:new Date(Date.now()-1000).toISOString()},{issuedAt:new Date(Date.now()+3600000).toISOString()},{expiresAt:new Date(Date.now()+31*86400000).toISOString()}])await assert.rejects(verifier.verifyOfflineGrant(signed(override),binding(),keys))});
 await test('tampered, wrong signing key, account, user, installation and license rejected',async()=>{const t=signed();const [h,p,s]=t.split('.');await assert.rejects(verifier.verifyOfflineGrant(h+'.'+Buffer.from(JSON.stringify({role:'owner'})).toString('base64url')+'.'+s,binding(),keys));await assert.rejects(verifier.verifyOfflineGrant(t,binding(),{}));for(const k of Object.keys(binding()))await assert.rejects(verifier.verifyOfflineGrant(t,{...binding(),[k]:'wrong'},keys))});
 await test('unsupported role, missing teacher and branch scope rejected',async()=>{for(const v of [{role:'developer'},{teacherId:null},{branchId:null}])await assert.rejects(verifier.verifyOfflineGrant(signed(v),binding(),keys))});
 await test('existing Independent Essentials owner and Multi-device teacher remain valid; Essentials teacher denied',async()=>{for(const [edition,role,teacherId] of [['independent_essentials','owner',null],['independent_multi_device','teacher','teacher']]){const g=await verifier.verifyOfflineGrant(signed({edition,role,teacherId,expiresAt:undefined}),binding(),keys);assert.equal(bridge.membershipFromVerifiedIndependentGrant(g,binding()).role,role==='owner'?'super_admin':role)}await assert.rejects(verifier.verifyOfflineGrant(signed({edition:'independent_essentials'}),binding(),keys));assert.throws(()=>bridge.membershipFromVerifiedIndependentGrant({edition:'cloud',...binding(),typ:'eleeveon.offline-grant.v1'},binding()))});
 await test('online enrollment persists all signed memberships and restores selected scopes without a network call',async()=>{api=async()=>({keyId:'test',grants:[signed(),signed({membershipId:'owner-m',role:'owner',schoolId:null,branchId:null,teacherId:null})]});await cloud.refreshCloudOfflineSession(identity);navigator.onLine=false;api=()=>{throw Error('offline must not use API')};const restored=await cloud.restoreCloudOfflineSession(identity);assert.deepEqual(restored.memberships.map(m=>m.role),['teacher','super_admin']);assert.equal(await cloud.restoreCloudOfflineSession({...identity,id:'other'}),null);installation='browser-2';assert.equal(await cloud.restoreCloudOfflineSession(identity),null);installation='browser-1';account='other';assert.equal(await cloud.restoreCloudOfflineSession(identity),null);account=identity.accountId;navigator.onLine=true});
 await test('duplicate or Independent tokens cannot be stored as Cloud authorization',async()=>{const t=signed();api=async()=>({keyId:'test',grants:[t,t]});await assert.rejects(cloud.refreshCloudOfflineSession(identity));api=async()=>({keyId:'test',grants:[signed({edition:'independent_multi_device'})]});await assert.rejects(cloud.refreshCloudOfflineSession(identity))});
 await test('confirmed server denial removes saved grants',async()=>{api=async()=>{throw Object.assign(Error('denied'),{status:403})};await assert.rejects(cloud.refreshCloudOfflineSession(identity));assert.equal(await cloud.restoreCloudOfflineSession(identity),null)});
 await test('late enrollment after logout cannot recreate grants',async()=>{let resolve,start;const started=new Promise(r=>start=r);const old=signed();api=()=>{start();return new Promise(r=>resolve=r)};const job=cloud.refreshCloudOfflineSession(identity);await started;session.markLogoutInProgress(true);session.incrementSessionGeneration();cloud.forgetCloudOfflineSession();resolve({keyId:'test',grants:[old]});await job;assert.equal(await cloud.restoreCloudOfflineSession(identity),null);session.beginAuthenticatedSession();assert.equal(await cloud.restoreCloudOfflineSession(identity),null)});
 await test('same-generation invalidation rejects pending stale enrollment',async()=>{let resolve,start;const started=new Promise(r=>start=r);const old=signed();api=()=>{start();return new Promise(r=>resolve=r)};const job=cloud.refreshCloudOfflineSession(identity);await started;cloud.forgetCloudOfflineSession();resolve({keyId:'test',grants:[old]});await job;assert.equal(await cloud.restoreCloudOfflineSession(identity),null)});
 await test('shared generation notices another tab even if sessionStorage is stale',async()=>{const old=session.getSessionGeneration();localStorage.setItem('eleeveon_session_generation',String(old+1));assert.equal(session.isSessionGenerationCurrent(old),false)});
 console.log(`Phase A frontend: ${count} groups passed (not a browser integration test).`);
})().catch(e=>{console.error(e);process.exitCode=1});
