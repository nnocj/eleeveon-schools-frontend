const fs=require('fs'),ts=require('typescript'),assert=require('node:assert/strict'),vm=require('vm');
function load(file,stubs={}) {
 const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true,esModuleInterop:true}}).outputText;
 const exports={}; const req=(p)=>Object.hasOwn(stubs,p)?stubs[p]:require(p);
 vm.runInThisContext('(function(require,exports){'+source+'\n})',{filename:file})(req,exports);return exports;
}
const {AccountsService}=load('src/accounts/accounts.service.ts',{
 '../prisma/prisma.service':{},'../realtime/realtime-events.service':{},'../common/auth-user':{},
 '../common/scope':{assertSameAccountOrDeveloper:(a,id)=>assert.equal(a.accountId,id)},
 '../common/roles':{normalizeRole:r=>r,isDeveloper:r=>r==='developer',isRestrictedPlatformRole:()=>false},
 './dto/account-users.dto':{},'./branch-onboarding-access':{}
});
const jpeg='data:image/jpeg;base64,'+Buffer.from([255,216,1,2,255,217]).toString('base64');
(async()=>{
 for(const role of ['teacher','accountant','branch_admin','owner','developer','platform_team']){
  const row={id:'user-1',accountId:'account-1',role,active:true,fullName:'Demo User',profilePhoto:null};
  const updates=[];const prisma={appUser:{findUnique:async({where,select})=>{assert.equal(where.id,row.id);return Object.fromEntries(Object.keys(select).filter(k=>select[k]&&k in row).map(k=>[k,row[k]]));},update:async({where,data})=>{assert.equal(where.id,row.id);updates.push(data);for(const [k,v] of Object.entries(data))if(v!==undefined)row[k]=v;}},account:{findUnique:async()=>({id:'account-1'}),update:async()=>{throw Error('Unexpected account mutation');}},$transaction:async f=>f(prisma)};
  const svc=new AccountsService(prisma,{emitMembershipsChanged:()=>{},emitAccountDataChanged:()=>{}});
  for(const bad of ['https://example.com/photo.jpg','data:image/jpeg;base64,AAAA','data:image/jpeg;base64,'+Buffer.alloc(24577,255).toString('base64')])await assert.rejects(()=>svc.updateMyProfile({id:row.id,accountId:row.accountId,role},{profilePhoto:bad}));
  assert.equal(updates.length,0);
  const res=await svc.updateMyProfile({id:row.id,accountId:row.accountId,role},{profilePhoto:jpeg});
  assert.equal(res.user.profilePhoto,jpeg);assert.equal(updates.length,1);assert.equal(updates[0].profilePhoto,jpeg);assert.equal(updates[0].fullName,undefined);
 }
 console.log('PASS: all six roles save their own photo; bad data rejected; account and official staff records unchanged.');
})().catch(e=>{console.error(e);process.exitCode=1});
