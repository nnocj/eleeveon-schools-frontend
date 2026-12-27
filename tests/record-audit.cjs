const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const F=process.argv[2]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-frontend'),B=process.argv[3]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-backend');
const ts=require(require.resolve("typescript",{paths:[F]}));
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const {peopleAuditData,appendPeopleAudit,STUDENT_AUDIT_MODULE,TEACHER_AUDIT_MODULE}=require(B+"/src/audit/record-audit-write.ts");
const {financeAuditData}=require(B+"/src/finance/finance-audit-write.ts");
const Module=require("node:module"),original=Module._load;
Module._load=function(id,parent,isMain){
 if(parent?.filename.endsWith("finance-audit.controller.ts")){
  if(id==="../auth/jwt-auth.guard")return {JwtAuthGuard:class JwtAuthGuard{}};
  if(id==="../prisma/prisma.service")return {PrismaService:class PrismaService{}};
 }
 return original.apply(this,arguments);
};
const {FinanceAuditController}=require(B+"/src/finance/finance-audit.controller.ts");
const {auditEventTimes,devicePendingEvent}=require(F+"/app/lib/audit/recordAudit.ts");
const scope={accountId:"account",schoolId:"school",branchId:"branch"}, actor={id:"admin",accountId:scope.accountId,email:"admin@example.test",role:"branch_admin"};
const stamp=Date.parse("2026-12-27T12:00:00Z"),server="2026-12-27T13:00:00.000Z";
const row=(table,payload={},version=1,isDeleted=false)=>({id:"cloud",localId:"local",accountId:scope.accountId,tableName:table,deviceId:"device",updatedAt:BigInt(stamp),version,isDeleted,payload:{...scope,...payload}});
const input={updatedAt:stamp,deviceId:"device",auditClient:{userId:"admin",membershipId:"member",action:"create"}};
(async()=>{
 const before=row("students",{fullName:"Ama Example",admissionNumber:"EDCS-001",dateOfBirth:"2010-01-01",parentPhone:"secret",photo:"secret",address:"secret"});
 const created=peopleAuditData(actor,undefined,before,input);
 assert.equal(created.moduleKey,STUDENT_AUDIT_MODULE);assert.equal(created.action,"create");assert.equal(created.actorUserId,"admin");assert.equal(created.metadata.clientUpdatedAt,stamp);
 assert.equal(created.metadata.reportedSameUser,true);assert(!("dateOfBirth" in created.after));assert(!("parentPhone" in created.after));assert(!("photo" in created.after));assert(!("address" in created.after));
 const after=row("students",{...before.payload,fullName:"Ama Sample"},2);
 const updated=peopleAuditData(actor,before,after,{...input,auditClient:{userId:"different",action:"update"}});assert.equal(updated.action,"update");assert.equal(updated.before.fullName,"Ama Example");assert.equal(updated.after.fullName,"Ama Sample");assert.equal(updated.metadata.reportedSameUser,false);
 const deleted={...after,isDeleted:true,version:3};assert.equal(peopleAuditData(actor,after,deleted,input).action,"delete");
 assert.equal(peopleAuditData(actor,deleted,{...after,version:4},input).action,"restore");
 assert.equal(peopleAuditData(actor,after,after,input),null);
 assert.equal(peopleAuditData(actor,undefined,row("studentEnrollments",{studentId:"student",classId:"class"}),input).moduleKey,STUDENT_AUDIT_MODULE);
 const t=row("teachers",{fullName:"Kofi Example",salary:4000,phone:"private",signature:"private"});
 const tEvent=peopleAuditData(actor,undefined,t,input);assert.equal(tEvent.moduleKey,TEACHER_AUDIT_MODULE);assert(!("salary"in tEvent.after));assert(!("phone"in tEvent.after));assert(!("signature"in tEvent.after));
 assert.equal(peopleAuditData(actor,undefined,row("classTeachers",{teacherId:"teacher",classId:"class"}),input).moduleKey,TEACHER_AUDIT_MODULE);
 const subject=row("classSubjects",{teacherId:"one",classId:"class",subjectId:"math"});const reassigned=row("classSubjects",{...subject.payload,teacherId:"two"},2);
 assert.equal(peopleAuditData(actor,subject,reassigned,input).after.teacherId,"two");
 assert.equal(peopleAuditData(actor,subject,{...subject,version:2,payload:{...subject.payload,name:"new"}},input),null);
 assert.equal(peopleAuditData(actor,undefined,row("classSubjects",{classId:"class"}),input),null);
 assert.equal(peopleAuditData(actor,before,row("students",{...after.payload,branchId:"elsewhere"},2),input).before,undefined);
 let logs=[];await appendPeopleAudit({auditLog:{create:async({data})=>logs.push(data)}},actor,before,after,input);assert.equal(logs.length,1);
 await assert.rejects(appendPeopleAudit({auditLog:{create:async()=>{throw Error("audit failure");}}},actor,before,after,input),/audit failure/);
 const finance=financeAuditData(actor,"expenses","expense",undefined,{...scope,updatedAt:stamp},"server-api","server",undefined,1);assert.equal(finance.metadata.clientUpdatedAt,null);
 assert.equal(auditEventTimes({...finance,createdAt:server}).deviceTime,null);
 assert.deepEqual(auditEventTimes({...created,createdAt:server}),{deviceTime:new Date(stamp).toISOString(),serverTime:server,outcome:"Accepted",clockAhead:false});
 assert.equal(auditEventTimes({...created,createdAt:server,action:"conflict"}).outcome,"Rejected");
 assert.equal(auditEventTimes({...created,createdAt:server,metadata:{source:"sync",clientUpdatedAt:Date.parse(server)+1}}).clockAhead,true);
 for(const synced of [0,"pending",2,"failed",3,"conflict"]){const pending=devicePendingEvent("students",{...scope,id:"local",synced,version:1,updatedAt:stamp,fullName:"Ama Example",parentPhone:"private",auditClient:{version:1,updatedAt:stamp,userId:"admin",action:"create"}});assert(pending);assert.equal(auditEventTimes(pending).outcome,"Not confirmed");assert.equal(pending.metadata.reportedLocalUserId,"admin");assert(!("parentPhone"in pending.after));}
 assert.equal(devicePendingEvent("students",{...scope,id:"synced",synced:1}),null);
 assert.equal(devicePendingEvent("students",{...scope,id:"local",synced:0,version:2,updatedAt:stamp,auditClient:{version:1,updatedAt:stamp,userId:"stale"}}).metadata.reportedLocalUserId,undefined);
 let role="branch_admin",where;
 const c=new FinanceAuditController({userMembership:{findFirst:async({where:w})=>w.userId===actor.id&&w.role.in.includes(role)?{...scope,id:"membership"}:null},auditLog:{findMany:async({where:w})=>{where=w;return [];}}});
 await c.events({user:actor},"membership",undefined,undefined,"students",undefined,undefined,undefined,"students");assert.equal(where.moduleKey,STUDENT_AUDIT_MODULE);assert.equal(where.branchId,scope.branchId);
 await c.events({user:actor},"membership",undefined,undefined,"teachers",undefined,undefined,undefined,"teachers");assert.equal(where.moduleKey,TEACHER_AUDIT_MODULE);
 await assert.rejects(c.events({user:actor},"membership",undefined,undefined,"teachers",undefined,undefined,undefined,"students"),/Unknown audit record type/);
 role="accountant";await assert.rejects(c.events({user:actor},"membership",undefined,undefined,undefined,undefined,undefined,undefined,"students"),/restricted/);await assert.rejects(c.events({user:actor},"membership",undefined,undefined,undefined,undefined,undefined,undefined,"teachers"),/restricted/);
 await c.events({user:actor},"membership");assert.equal(where.moduleKey,"school_finance_audit_v1");
 role="teacher";await assert.rejects(c.events({user:actor},"membership"),/restricted/);
 console.log("Passed student/teacher creation, update, deletion, restoration, replay, enrolment, teacher assignments, private-field exclusion, separate timestamps, numeric pending statuses, stale local attribution, branch isolation, accountant/teacher denial and finance compatibility.");
})().catch(e=>{console.error(e);process.exitCode=1;});
