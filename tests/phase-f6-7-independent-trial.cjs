const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript'),nc=require('node:crypto');const root=path.resolve(__dirname,'..');
function load(rel){const out=ts.transpileModule(fs.readFileSync(path.join(root,rel),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});assert.equal(out.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error).length,0);const m={exports:{}};new Function('module','exports','require',out.outputText)(m,m.exports,require);return m.exports;}
const {verifyOfflineLicense}=load('app/lib/independent/offlineLicense.ts'),{verifyOfflineGrant}=load('app/lib/auth/verifyOfflineGrant.ts');
const ec=nc.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),rsa=nc.generateKeyPairSync('rsa',{modulusLength:2048}),now=Math.floor(Date.now()/1000);
const claims={v:1,licenseId:'l',accountId:'a',installationId:'i',edition:'independent_multi_device',issuedAt:now-1,notBefore:now-1,expiresAt:now+3600,acquisition:'flex_conditional',agreementId:'g',entitledMajorVersion:1,limits:{schools:1,branches:2,users:10,students:150,teachers:5,devices:2}};
const cert=(c,at=now)=>{const payload=JSON.stringify(c);return verifyOfflineLicense({envelope:{alg:'ES256',kid:'ec',payload,signature:nc.sign('sha256',Buffer.from(payload),{key:ec.privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')},publicKeys:{ec:ec.publicKey.export({format:'pem',type:'spki'})},expectedAccountId:'a',expectedInstallationId:'i',expectedEdition:claims.edition,appMajorVersion:1,nowSeconds:at});};
const g={typ:'eleeveon.offline-grant.v1',grantId:'g',accountId:'a',userId:'u',membershipId:'m',role:'owner',schoolId:null,branchId:null,teacherId:null,licenseId:'l',edition:claims.edition,installationId:'i',permissionsRevision:'v',issuedAt:new Date(now*1000-1000).toISOString(),expiresAt:new Date(now*1000+3600000).toISOString()};
const grant=(p)=>{const b=Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT',kid:'rsa'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(p)).toString('base64url');return verifyOfflineGrant(b+'.'+nc.sign('RSA-SHA256',Buffer.from(b),rsa.privateKey).toString('base64url'),{accountId:'a',userId:'u',licenseId:'l',installationId:'i'},{rsa:rsa.publicKey.export({format:'jwk'})});};
let n=0;async function test(name,fn){await fn();n++;console.log('PASS',name);}

const {agreementId,...base}=claims; const trial={...base,acquisition:'independent_trial'};
(async()=>{
await test('real trial certificate validates with finite signed allowance',async()=>{const c=await cert(trial);assert.equal(c.acquisition,'independent_trial');assert.equal(c.limits.students,150);});
await test('trial cannot be permanent, overlong, expired or confused with Flex',async()=>{for(const c of [{...trial,expiresAt:null},{...trial,expiresAt:now+8*86400},{...trial,expiresAt:now},{...trial,agreementId:'g'},{...trial,acquisition:'unknown'}])await assert.rejects(cert(c));});
await test('trial certificate remains account, installation and version bound',async()=>{for(const c of [{...trial,accountId:'other'},{...trial,installationId:'other'},{...trial,entitledMajorVersion:0}])await assert.rejects(cert(c));});
await test('previous permanent and Flex certificates remain valid',async()=>{const {acquisition,...legacy}=base;assert.equal((await cert({...legacy,expiresAt:null})).expiresAt,null);assert.equal((await cert(claims)).acquisition,'flex_conditional');});
console.log(`Phase F6.7 frontend: ${n} isolated groups passed.`);
})().catch(e=>{console.error(e);process.exitCode=1});
