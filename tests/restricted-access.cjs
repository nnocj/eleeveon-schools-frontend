const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),Module=require("node:module");
const F=path.resolve(process.argv[2]||path.join(process.env.USERPROFILE||process.env.HOME,"github/eleeveon-schools-frontend")),B=path.resolve(process.argv[3]||path.join(process.env.USERPROFILE||process.env.HOME,"github/eleeveon-schools-backend"));
const ts=require(require.resolve("typescript",{paths:[F]}));
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const oldLoad=Module._load;
Module._load=function(id,parent,isMain){if(parent?.filename.endsWith("platform-operations.controller.ts")){if(id==="../prisma/prisma.service")return {PrismaService:class PrismaService{}};if(id==="@prisma/client")return {Prisma:{TransactionIsolationLevel:{Serializable:"Serializable"}}};}return oldLoad.apply(this,arguments)};
const {JwtAuthGuard,AllowRestrictedPlatform}=require(B+"/src/auth/jwt-auth.guard.ts");
const {PlatformOperationsController}=require(B+"/src/platform-operations/platform-operations.controller.ts");
const {LEGACY_APP_ROLES,DEVELOPER_ROLES,dedicatedPlatformIdentityValid}=require(B+"/src/common/roles.ts");
const {getPortalPathByRole}=require(F+"/app/lib/auth/roleRedirect.ts");
const {roleCanReadKind,roleCanWriteKind,roleCanMetric}=require(B+"/src/platform-operations/operations-core.ts");
const bcrypt=require(require.resolve("bcryptjs",{paths:[B]}));
const now=new Date("2027-01-04T12:00:00Z");
const row=(id,kind,data,extra={})=>({id,kind,data,accountId:"platform",departmentId:null,teamId:null,assigneeId:null,schoolRecordId:null,ownerUserId:"dev",createdAt:now,updatedAt:now,version:1,isDeleted:false,...extra});
let rows=[
 row("d1","department",{name:"Marketing"}),row("d2","department",{name:"Support"}),
 row("t1","team",{name:"Accra",workspace:"outreach"},{departmentId:"d1"}),row("t2","team",{name:"Tema",workspace:"outreach"},{departmentId:"d1"}),row("t3","team",{name:"Service",workspace:"customer"},{departmentId:"d2"}),
 row("l1","member",{userId:"manager",responsibility:"manager"},{teamId:"t1",departmentId:"d1",assigneeId:"manager"}),
 row("l2","member",{userId:"field",responsibility:"member"},{teamId:"t1",departmentId:"d1",assigneeId:"field"}),
 row("l3","member",{userId:"care",responsibility:"member"},{teamId:"t3",departmentId:"d2",assigneeId:"care"}),
 row("s1","school",{name:"Example School",status:"customer",supportTeamId:"t3",linkedAccountId:"private-id",notes:"Private negotiation"},{teamId:"t1",departmentId:"d1",assigneeId:"field",ownerUserId:"field"}),
 row("s2","school",{name:"Other school",status:"prospect"},{teamId:"t2",departmentId:"d1"}),
 row("v1","encounter",{title:"Visit",type:"physical visit",date:"2027-01-04"},{teamId:"t1",departmentId:"d1",schoolRecordId:"s1",assigneeId:"field",ownerUserId:"field"}),
 row("p1","proposal",{title:"Private pricing",status:"sent",date:"2027-01-04",amount:999},{teamId:"t1",departmentId:"d1",schoolRecordId:"s1"}),
 row("case1","support",{title:"Onboarding question",status:"open",priority:"normal",date:"2027-01-04"},{teamId:"t3",departmentId:"d2",schoolRecordId:"s1",assigneeId:"care"}),
 row("g1","goal",{title:"Team visits",metric:"visits",period:"month",start:"2027-01-01",end:"2027-01-31",target:10,direction:"higher"},{teamId:"t1",departmentId:"d1"}),
 row("g2","goal",{title:"Org billing",metric:"subscription revenue GHS",period:"month",start:"2027-01-01",end:"2027-01-31",target:100,direction:"higher"}),
 row("g3","goal",{title:"Another personal goal",metric:"visits",period:"month",start:"2027-01-01",end:"2027-01-31",target:10,direction:"higher"},{teamId:"t1",departmentId:"d1",assigneeId:"manager"}),
 row("foreign","school",{name:"Foreign",status:"prospect"},{accountId:"other",teamId:"t1"})
];
let users=[["dev","developer"],["manager","marketing_manager"],["field","marketing_staff"],["care","customer_service"],["other","platform_team"]].map(([id,role])=>({id,role,accountId:"platform",email:id+"@example.test",fullName:id,active:true,passwordHash:"private"}));
let memberships=users.map(u=>({id:"m-"+u.id,userId:u.id,accountId:u.accountId,role:u.role,active:true,status:"active",schoolId:null,branchId:null,endedAt:null,suspendedAt:null,isDefault:true}));
let audits=[],revoked=0,serial=0;
const account={id:"platform",status:"active"};
function condition(v,c){if(c===null||typeof c!=="object"||c instanceof Date)return v===c;if("in" in c)return c.in.includes(v);if("notIn" in c)return !c.notIn.includes(v);if("not" in c)return !condition(v,c.not);if("path" in c)return c.path.reduce((o,k)=>o?.[k],v)===c.equals;if("some" in c)return v.some(x=>matches(x,c.some));return matches(v,c)}
function matches(v,w){if(!w)return true;return Object.entries(w).every(([k,c])=>c===undefined||k==="AND"?c===undefined||c.every(x=>matches(v,x)):k==="OR"?c.some(x=>matches(v,x)):k==="NOT"?!matches(v,c):condition(v?.[k],c));}
function sel(v,q){if(!v)return null;if(!q.select)return {...v};return Object.fromEntries(Object.entries(q.select).filter(([k,x])=>x===true).map(([k])=>[k,v[k]]));}
function setFields(r,data){for(const [k,v] of Object.entries(data)){r[k]=v&&typeof v==="object"&&"increment" in v?r[k]+v.increment:v;}return r;}
const proxyUsers=()=>users.map(u=>({...u,memberships:memberships.filter(m=>m.userId===u.id)}));
const db={
 userMembership:{findFirst:async q=>sel(memberships.map(m=>({...m,user:users.find(u=>u.id===m.userId),account})).find(m=>matches(m,q.where)),q),create:async q=>(memberships.push({...q.data,id:"m-"+q.data.userId,schoolId:null,branchId:null,endedAt:null,suspendedAt:null}),q.data),updateMany:async q=>({count:memberships.filter(m=>matches(m,q.where)).map(m=>setFields(m,q.data)).length})},
 platformOperationsRecord:{
 findMany:async q=>rows.filter(r=>matches(r,q.where)).map(r=>sel(r,q)),findFirst:async q=>sel(rows.find(r=>matches(r,q.where)),q),findUniqueOrThrow:async q=>rows.find(r=>matches(r,q.where)),
 create:async q=>{const item=row(q.data.id,q.data.kind,q.data.data,q.data);rows.push(item);return item;},
 updateMany:async q=>({count:rows.filter(r=>matches(r,q.where)).map(r=>setFields(r,q.data)).length})
 },
 appUser:{findMany:async q=>proxyUsers().filter(u=>matches(u,q.where)).map(u=>sel(u,q)),findFirst:async q=>sel(proxyUsers().find(u=>matches(u,q.where)),q),findUnique:async q=>sel(proxyUsers().find(u=>matches(u,q.where)),q),create:async q=>{const u={...q.data,id:"new-"+(++serial)};users.push(u);return sel(u,q);},update:async q=>sel(setFields(users.find(u=>matches(u,q.where)),q.data),q),updateMany:async q=>({count:users.filter(u=>matches(u,q.where)).map(u=>setFields(u,q.data)).length})},
 account:{findFirst:async q=>q.where.id==="private-id"?{id:"private-id"}:null},
 platformOperationsAudit:{create:async q=>{audits.push(q.data);return q.data;},findMany:async q=>audits.filter(r=>matches(r,q.where))},
 userSession:{updateMany:async()=>({count:++revoked})},$transaction:async(fn,opt)=>{assert.equal(opt.isolationLevel,"Serializable");return fn(db);}
};
const request=id=>({user:{id,accountId:"platform",role:users.find(u=>u.id===id).role,activeMembershipId:"m-"+id}});
const requestFor=id=>request(id);
(async()=>{
 process.env.ELEEVEON_PLATFORM_ACCOUNT_ID="platform";
 const c=new PlatformOperationsController(db),manager=request("manager"),field=request("field"),care=request("care"),dev=request("dev");
 for(const role of ["marketing_manager","marketing_staff","customer_service"]){assert(!LEGACY_APP_ROLES.includes(role));assert(!DEVELOPER_ROLES.includes(role));}
 assert.equal(getPortalPathByRole("marketing_manager"),"/marketing");assert.equal(getPortalPathByRole("marketing_staff"),"/marketing");assert.equal(getPortalPathByRole("customer_service"),"/customer-service");
 assert(dedicatedPlatformIdentityValid("platform","marketing_manager",[{role:"marketing_manager",accountId:"platform"}],"platform"));
 assert(!dedicatedPlatformIdentityValid("platform","marketing_manager",[{role:"developer",accountId:"platform"}],"platform"));
 assert(!dedicatedPlatformIdentityValid("other","customer_service",[{role:"customer_service",accountId:"other"}],"platform"));
 assert(!dedicatedPlatformIdentityValid("platform","developer",[{role:"developer",accountId:"platform"},{role:"marketing_manager",accountId:"platform"}],"platform"));
 assert(dedicatedPlatformIdentityValid("school","teacher",[{role:"teacher",accountId:"school",schoolId:"school"}],"platform"));
 const guard=new JwtAuthGuard(),legacyContext={getHandler:()=>()=>{},getClass:()=>class Legacy{}},opsContext={getHandler:()=>PlatformOperationsController.prototype.snapshot,getClass:()=>PlatformOperationsController};
 assert.throws(()=>guard.handleRequest(null,manager.user,null,legacyContext),/assigned operations/);
 assert.throws(()=>guard.handleRequest(null,{...dev.user,memberships:[{role:"customer_service"}]},null,legacyContext),/assigned operations/);
 assert.equal(guard.handleRequest(null,manager.user,null,opsContext),manager.user);
 assert.equal(guard.handleRequest(null,dev.user,null,legacyContext),dev.user);
 const managerSnap=await c.snapshot(manager);assert(managerSnap.records.some(x=>x.id==="g3"));assert(!managerSnap.records.some(x=>["s2","case1","g2","foreign"].includes(x.id)));
 const fieldSnap=await c.snapshot(field);assert(!fieldSnap.records.some(x=>x.id==="g3"));assert(!JSON.stringify(fieldSnap).includes("private-id"));
 const careSnap=await c.snapshot(care);assert(careSnap.records.some(x=>x.id==="case1"));const school=careSnap.records.find(x=>x.id==="s1");assert(school);assert.equal(school.teamId,"t3");assert(!school.data.notes);assert(!careSnap.records.some(x=>["p1","v1","s2","g1"].includes(x.id)));
 await assert.rejects(()=>c.snapshot({user:{...manager.user,activeRole:"developer"}}),/dedicated role/);
 await assert.rejects(()=>c.snapshot({user:{...care.user,accountId:"other"}}),/authorized/);
 await assert.rejects(()=>c.staffAccess(manager),/Developer access/);
 await assert.rejects(()=>c.billing(manager,"2027-01-01","2027-01-31"),/developer-only/);
 await assert.rejects(()=>c.create(care,{id:"school2",kind:"school",teamId:"t3",data:{name:"School",status:"prospect"}}),/cannot change/);
 await assert.rejects(()=>c.create(field,{id:"s3",kind:"school",teamId:"t2",data:{name:"School",status:"prospect"}}),/not a member/);
 await assert.rejects(()=>c.create(care,{id:"proposal2",kind:"proposal",teamId:"t3",schoolRecordId:"s1",data:{title:"Proposal",date:"2027-01-04",status:"draft"}}),/cannot change/);
 const support=await c.create(care,{id:"case2",kind:"support",teamId:"t3",schoolRecordId:"s1",data:{title:"Training",date:"2027-01-04",status:"open",priority:"normal"}});assert.equal(support.schoolRecordId,"s1");
 const newGoal={id:"newgoal",kind:"goal",teamId:"t1",data:{title:"Weekly visits",metric:"visits",period:"week",start:"2027-01-04",end:"2027-01-10",target:4,direction:"higher"}};
 await assert.rejects(()=>c.create(field,newGoal),/cannot change/);
 assert.equal((await c.create(manager,newGoal)).teamId,"t1");
 await assert.rejects(()=>c.create(manager,{...newGoal,id:"unscoped",teamId:""}),/assigned teams/);
 await assert.rejects(()=>c.create(manager,{...newGoal,id:"billinggoal",data:{...newGoal.data,metric:"subscription revenue GHS"}}),/outside/);
 const edit=await c.update(field,"s1",{version:1,data:{name:"Example School",status:"customer",notes:"Updated contact"}});assert(!edit.data.linkedAccountId&&!edit.data.supportTeamId);assert.equal(rows.find(r=>r.id==="s1").data.supportTeamId,"t3");
 // Create real hashed credential and scoped membership using account-management endpoint.
 const password="StrongPassword-2027";
 await assert.rejects(()=>c.createStaff(dev,{role:"customer_service",teamId:"t1",fullName:"Test User",email:"new@example.test",password}),/matching work area/);
 const created=await c.createStaff(dev,{role:"customer_service",teamId:"t3",fullName:"Test User",email:"new@example.test",password});assert(!created.passwordHash);assert(await bcrypt.compare(password,users.find(u=>u.id===created.id).passwordHash));assert(memberships.some(m=>m.userId===created.id&&m.role==="customer_service"));
 const newReq=requestFor(created.id);assert((await c.snapshot(newReq)).scope.teamIds.includes("t3"));
 await c.updateStaff(dev,created.id,{active:false});assert(revoked>0);await assert.rejects(()=>c.snapshot(newReq),/not active/);
 await c.updateStaff(dev,created.id,{active:true});assert((await c.snapshot(newReq)).scope.teamIds.includes("t3"));
 await c.changePassword(newReq,{currentPassword:password,newPassword:"BetterPassword-2027"});assert(await bcrypt.compare("BetterPassword-2027",users.find(u=>u.id===created.id).passwordHash));
 assert(audits.some(x=>x.action==="portal account created"));assert(audits.some(x=>x.action==="portal password changed"));
 // Team removal is reflected in scoped queries even with a valid current sign-in.
 rows.find(x=>x.id==="l2").isDeleted=true;
 const after=await c.snapshot(field);assert.equal(after.records.length,0);
 console.log("PASS: dedicated role routing, opt-in JWT guard, cross-account and team isolation, school handoff, scoped goal creation, redaction, team removal, password hashing and revocation, audit.");
})().catch(e=>{console.error(e);process.exit(1)});
