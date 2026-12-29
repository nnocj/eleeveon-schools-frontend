const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),Module=require("node:module");
const root=process.argv[2]||path.resolve(__dirname,"../../profile-hub-backend-check");
const ts=require(root+"/node_modules/typescript"),bcrypt=require(root+"/node_modules/bcryptjs");
for(const ext of [".ts"])require.extensions[ext]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true}}).outputText,f);
const {assignBranchOnboardingAccess,parseBranchAccessRequest}=require(root+"/src/accounts/branch-onboarding-access.ts");
const actor={id:"o",accountId:"a",role:"super_admin"};
const owner={id:"o",accountId:"a",fullName:"Owner",email:"o@example.com",role:"super_admin",active:true,passwordHash:"owner-hash"};
const staff={id:"t",accountId:"a",fullName:"Teacher",email:"t@example.com",role:"teacher",active:true,passwordHash:"staff-hash"};
const other={id:"x",accountId:"b",email:"x@example.com",role:"teacher",active:true};
let users=[owner,staff,other],members=[{id:"M0",accountId:"a",userId:"o",role:"super_admin",schoolId:null,branchId:null,active:true,status:"active",isDefault:true}],records=[{accountId:"a",tableName:"schools",localId:"S",isDeleted:false,payload:{accountId:"a",active:true}},{accountId:"a",tableName:"branches",localId:"B",isDeleted:false,payload:{accountId:"a",schoolId:"S",active:true}},{accountId:"b",tableName:"branches",localId:"other",isDeleted:false,payload:{accountId:"b",schoolId:"S",active:true}}],events=[],seq=0;
const matches=(r,w)=>Object.entries(w).every(([key,v])=>key==="user"?matches(users.find(u=>u.id===r.userId)||{},v):v&&typeof v==="object"&&"in" in v?v.in.includes(r[key]):r[key]===v);
const select=(row,fields)=>row&&fields?Object.fromEntries(Object.keys(fields).filter(k=>fields[k]).map(k=>[k,row[k]])):row;
const prisma={
 appUser:{
  findFirst:async({where,select:fields})=>select(users.find(r=>matches(r,where)),fields),
  findUnique:async({where,select:fields})=>select(users.find(r=>matches(r,where)),fields),
  create:async({data,select:fields})=>{assert(!users.some(x=>x.email===data.email));const row={id:"user"+(++seq),...data};users.push(row);return select(row,fields);}
 },
 userMembership:{
  findFirst:async({where,select:fields})=>select(members.find(r=>matches(r,where)),fields),
  findMany:async({where,select:fields})=>members.filter(r=>matches(r,where)).map(r=>select(r,fields)),
  create:async({data})=>{assert(!members.some(r=>r.userId===data.userId&&r.scopeKey===data.scopeKey));const row={id:"mem"+(++seq),...data};members.push(row);return row;},
  update:async({where,data})=>{const row=members.find(r=>matches(r,where));Object.assign(row,data);return row;}
 },
 syncRecord:{findFirst:async({where})=>records.find(r=>matches(r,where))},
 $transaction:async callback=>{const u=structuredClone(users),m=structuredClone(members);try{return await callback(prisma);}catch(e){users=u;members=m;throw e;}}
};
const realtime={emitMembershipsChanged:e=>events.push(e)};
const grant=(body,id="B",a=actor)=>assignBranchOnboardingAccess(prisma,realtime,a,id,body);
const request={schoolId:"S",selfRoles:["branch_admin","accountant"],staff:[{kind:"existing",userId:"t",roles:["branch_admin"]},{kind:"new",fullName:"New Accounts Officer",email:"new@example.com",password:"A-secure-demo-password-7!",roles:["accountant","branch_admin"]}]};
(async()=>{
 assert.throws(()=>parseBranchAccessRequest({schoolId:"S",selfRoles:["owner"],staff:[]}));
 assert.throws(()=>parseBranchAccessRequest({schoolId:"S",selfRoles:[],staff:[{kind:"new",fullName:"Name",email:"a@a@a.com",password:"long-password-123",roles:["accountant"]}]}));
 const before=members.length;
 await assert.rejects(grant(request,"other"),/confirmed on the server/);
 await assert.rejects(grant(request,"missing"),/confirmed on the server/);
 await assert.rejects(grant(request,"B",{...actor,role:"branch_admin"}),/owner/);
 await assert.rejects(grant(request,"B",{...actor,id:"t"}),/owner/);
 await assert.rejects(grant({...request,schoolId:"wrong"}),/confirmed on the server/);
 assert.equal(members.length,before);
 const result=await grant(request);
 assert.equal(result.memberships.length,5);assert.equal(members.length,before+5);assert.equal(events.length,5);
 assert.equal(users.find(u=>u.id==="o").role,"super_admin");assert.equal(users.find(u=>u.id==="t").passwordHash,"staff-hash");assert.equal(users.find(u=>u.id==="t").role,"teacher");
 const newUser=users.find(u=>u.email==="new@example.com");assert(await bcrypt.compare(request.staff[1].password,newUser.passwordHash));assert.equal(newUser.role,"branch_admin");
 assert(!JSON.stringify(result).includes("password"));
 const replay=await grant(request);
 assert.equal(replay.memberships.length,5);assert.equal(members.length,before+5);assert.equal(events.length,5);assert.equal(users.filter(u=>u.email==="new@example.com").length,1);
 // Reuse and reactivate an exact legacy membership regardless of scope-key style.
 const legacy=members.find(m=>m.userId==="t"&&m.role==="branch_admin");legacy.scopeKey="branch_admin:branch:B";legacy.active=false;legacy.status="suspended";
 await grant({schoolId:"S",selfRoles:[],staff:[{kind:"existing",userId:"t",roles:["branch_admin"]}]});
 assert.equal(legacy.active,true);assert.equal(members.length,before+5);
 const numUsers=users.length,numMembers=members.length,priorEvents=events.length;
 await assert.rejects(grant({schoolId:"S",selfRoles:[],staff:[{kind:"new",fullName:"Rollback test",email:"rollback@example.com",password:"secure-example-password",roles:["accountant"]},{kind:"existing",userId:"x",roles:["branch_admin"]}]}),/your own school account/);
 assert.equal(users.length,numUsers);assert.equal(members.length,numMembers);assert.equal(events.length,priorEvents);
 await assert.rejects(grant({schoolId:"S",selfRoles:[],staff:[{kind:"new",fullName:"Duplicate",email:"t@example.com",password:"secure-example-password",roles:["accountant"]}]}),/Existing account user/);
 records[1].isDeleted=true;await assert.rejects(grant(request),/confirmed on the server/);
 console.log("PASS: owner self-access + multiple staff + both roles, transaction rollback, no credential overwrite, safe replay, legacy reactivation, strict roles/owner/account/branch/school, no access for deleted branch.");
})().catch(e=>{console.error(e);process.exitCode=1});
