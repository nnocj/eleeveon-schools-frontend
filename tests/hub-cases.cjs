const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),Module=require("node:module");
const F=path.resolve(process.argv[2]),B=path.resolve(process.argv[3]);
const ts=require(require.resolve("typescript",{paths:[F]}));
require.extensions[".ts"]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,file);
const oldLoad=Module._load,anyNull=Symbol("AnyNull");
Module._load=function(id,parent){if(parent?.filename.endsWith("platform-operations.controller.ts")){
 if(id==="../prisma/prisma.service")return {PrismaService:class{}};
 if(id==="@prisma/client")return {Prisma:{AnyNull:anyNull,TransactionIsolationLevel:{Serializable:"Serializable"}}};
}return oldLoad.apply(this,arguments)};
const {PlatformOperationsController}=require(B+"/src/platform-operations/platform-operations.controller.ts");
process.env.ELEEVEON_PLATFORM_ACCOUNT_ID="platform";
const now=new Date("2027-01-04T12:00:00Z"),row=(id,kind,data,extra={})=>({id,kind,data,accountId:"platform",ownerUserId:"dev",teamId:null,departmentId:null,assigneeId:null,schoolRecordId:null,isDeleted:false,createdAt:now,updatedAt:now,version:1,...extra});
const users=[["dev","developer"],["care","customer_service"],["care2","customer_service"],["field","marketing_staff"],["legacy","platform_team"]].map(([id,role])=>({id,role,accountId:"platform",active:true}));
const members=users.map(u=>({id:"m-"+u.id,accountId:u.accountId,userId:u.id,role:u.role,active:true,status:"active",schoolId:null,branchId:null,endedAt:null,suspendedAt:null,user:u,account:{status:"active"}}));
const rows=[row("dep","department",{name:"Support"}),row("team","team",{name:"Care",workspace:"customer"},{departmentId:"dep"}),row("team2","team",{name:"Care 2",workspace:"customer"},{departmentId:"dep"}),row("school","school",{name:"Example school",status:"customer",linkedAccountId:"customer-a",supportTeamId:"team"}),row("school2","school",{name:"Other school",status:"customer",linkedAccountId:"customer-b",supportTeamId:"team2"}),row("l1","member",{userId:"care"},{teamId:"team"}),row("l2","member",{userId:"care2"},{teamId:"team"})];
const conv=(id,accountId,metadata={origin:"eleeveon_center",e2ee:false})=>({id,accountId,subject:id,description:"Opening",status:"submitted",metadata,createdAt:now,updatedAt:now,attachments:[]});
const conversations=[conv("chat","customer-a",{origin:"eleeveon_center",e2ee:false,supportDeletedMessageIds:["gone"],supportChatPreferences:{care:{hiddenMessageIds:["hidden"]}}}),conv("foreign","customer-b"),conv("encrypted","customer-a",{origin:"eleeveon_center",e2ee:true}),conv("legacy-chat","customer-a",{}),conv("private-other","customer-a",{origin:"other",e2ee:false})];
const msg=(id,body,extra={})=>({id,feedbackId:"chat",authorType:"school",authorUserId:"client",body,createdAt:now,internal:false,attachments:[],...extra});
const messages=[msg("normal","School reply"),msg("gone","DELETED SECRET"),msg("hidden","HIDDEN SECRET"),msg("encrypted-message","ELEEVEON_E2EE_V1:CIPHERTEXT"),msg("internal","INTERNAL SECRET",{internal:true}),msg("foreign-msg","FOREIGN SECRET",{feedbackId:"foreign"})];
const audits=[],emits=[];
function match(v,c){
 if(c===anyNull)return v==null;
 if(c===null||typeof c!=="object")return v===c;
 if(c instanceof Date)return v instanceof Date&&v.getTime()===c.getTime();
 if("some" in c)return Array.isArray(v)&&v.some(x=>where(x,c.some));
 if("in" in c)return c.in.includes(v);if("notIn" in c)return !c.notIn.includes(v);
 if("gt" in c)return v>c.gt;if("lt" in c)return v<c.lt;
 if("path" in c)return match(c.path.reduce((a,k)=>a?.[k],v),c.equals);
 return where(v,c);
}
function where(r,w){if(!r)return false;return Object.entries(w||{}).every(([k,v])=>v===undefined|| (k==="AND"?v.every(x=>where(r,x)):k==="OR"?v.some(x=>where(r,x)):k==="NOT"?!where(r,v):match(r[k],v)));}
const clone=x=>structuredClone(x);
function crud(list){return {
 findFirst:async q=>clone(list.find(r=>where(r,q.where))||null),
 findUnique:async q=>clone(list.find(r=>where(r,q.where))||null),
 findUniqueOrThrow:async q=>clone(list.find(r=>where(r,q.where))),
 findMany:async q=>{let a=list.filter(r=>where(r,q.where));const order=Array.isArray(q.orderBy)?q.orderBy:q.orderBy?[q.orderBy]:[];a.sort((x,y)=>{for(const o of order){const [k,d]=Object.entries(o)[0];if(x[k]!==y[k]&&(x[k]<y[k]||x[k]>y[k]))return (x[k]<y[k]?-1:1)*(d==="asc"?1:-1);}return 0;});return clone(a.slice(0,q.take||a.length));},
 create:async q=>{const r={version:1,isDeleted:false,createdAt:now,updatedAt:now,...q.data};list.push(r);return clone(r);},
 update:async q=>{const r=list.find(r=>where(r,q.where));assert(r);for(const [k,v] of Object.entries(q.data))r[k]=v&&typeof v==="object"&&"increment" in v?r[k]+v.increment:v;return clone(r);},
 updateMany:async q=>{const r=list.find(r=>where(r,q.where));if(!r)return {count:0};for(const [k,v] of Object.entries(q.data))r[k]=v&&typeof v==="object"&&"increment" in v?r[k]+v.increment:v;return {count:1};}
};}
const db={userMembership:crud(members),appUser:crud(users.map(u=>({...u,memberships:members.filter(m=>m.userId===u.id).map(({user,...m})=>m)}))),platformOperationsRecord:crud(rows),platformFeedback:crud(conversations),platformFeedbackMessage:crud(messages),platformOperationsAudit:{create:async q=>audits.push(q.data)},$transaction:async (fn,o)=>{assert.equal(o.isolationLevel,"Serializable");return fn(db);}};
const downloads=[],uploads=[],removed=[];let afterUpload=null;
const validAttachment={name:"notice.pdf",mimeType:"application/pdf",sizeBytes:16,kind:"document",storageKey:"customer-a/chat/file.pdf"};
const storage={maxBytes:1024,
 store:async(accountId,feedbackId,file,encrypted)=>{assert.equal(accountId,"customer-a");assert.equal(feedbackId,"chat");assert.equal(encrypted,false);const item={...validAttachment,name:file.originalname,sizeBytes:file.buffer.length,storageKey:"customer-a/chat/upload-"+uploads.length+".pdf"};uploads.push(item);afterUpload?.();return item;},
 scopedDownloadUrl:async a=>{downloads.push(a);return "https://storage.example.test/private?token=short";},
 remove:async key=>{removed.push(key);}
};
db.$executeRaw=async(strings,userId,userId2,time,messageId,feedbackId)=>{
 assert.equal(userId,userId2);const f=conversations.find(r=>r.id===feedbackId);const prefs=f.metadata.supportChatPreferences||=( {} );const pref=prefs[userId]||=( {} );Object.assign(pref,{operationsReadAtMs:time,operationsReadId:messageId});return 1;
};
const ctl=new PlatformOperationsController(db,{emit:e=>emits.push(e)},storage);
const req=id=>({user:users.find(u=>u.id===id)});
const denied=fn=>assert.rejects(fn,/not available|not assigned|not active|assignment has changed|active customer service|not editable|Reassign|Unexpected record field|already has a case|another school|archive/i);
(async()=>{
 const candidates=await ctl.hubCandidates(req("dev"),"school");assert.deepEqual(candidates.items.map(r=>r.id),["chat"]);
 await denied(()=>ctl.hubCandidates(req("care"),"school"));await denied(()=>ctl.hubCandidates(req("field"),"school"));await denied(()=>ctl.hubCases(req("legacy")));
 const assign={schoolRecordId:"school",conversationId:"chat",assigneeId:"care",priority:"high",dueDate:"2027-01-06"};
 await denied(()=>ctl.assignHubCase(req("care"),assign));
 await denied(()=>ctl.assignHubCase(req("dev"),{...assign,conversationId:"foreign"}));
 await denied(()=>ctl.assignHubCase(req("dev"),{...assign,conversationId:"encrypted"}));
 await denied(()=>ctl.assignHubCase(req("dev"),{...assign,assigneeId:"field"}));
 const c=await ctl.assignHubCase(req("dev"),assign);assert.equal(c.data.dueDate,"2027-01-06");assert(!("hubConversationId" in c.data));assert.equal(audits.at(-1).action,"hub assigned");
 await denied(()=>ctl.assignHubCase(req("dev"),assign));
 assert.equal((await ctl.hubCases(req("care"))).items.length,1);assert.equal((await ctl.hubCases(req("care2"))).items.length,0);
 await denied(()=>ctl.hubMessages(req("care2"),c.id));await denied(()=>ctl.hubMessages(req("field"),c.id));
 const r=await ctl.hubMessages(req("care"),c.id);
 assert.equal(r.conversationId,undefined);assert.equal(r.opening.body,"Opening");assert(r.messages.some(m=>m.body==="School reply"));
 for(const secret of ["DELETED SECRET","HIDDEN SECRET","CIPHERTEXT","INTERNAL SECRET","FOREIGN SECRET"])assert(!JSON.stringify(r).includes(secret));
 // New Phase 16D file metadata has no storage path or signed URLs.
 conversations[0].attachments=[validAttachment,{...validAttachment,storageKey:"customer-b/foreign/file.pdf"},{...validAttachment,storageKey:"customer-a/chat/old.e2ee",encrypted:true}];
 messages.find(m=>m.id==="normal").attachments=[validAttachment,{...validAttachment,storageKey:"customer-a/chat/../secret.pdf"}];
 for(const id of ["gone","hidden","encrypted-message","internal","foreign-msg"])messages.find(m=>m.id===id).attachments=[validAttachment];
 const media=await ctl.hubMessages(req("care"),c.id);
 assert.equal(media.opening.attachments.length,1);assert.equal(media.messages.find(m=>m.id==="normal").attachments.length,1);
 assert(!JSON.stringify(media).includes("storageKey")&&!JSON.stringify(media).includes("customer-a/chat"));
 assert.equal((await ctl.hubDownload(req("care"),c.id,"opening","0")).expiresIn,60);
 assert.equal(downloads.length,1);
 for(const id of ["gone","hidden","encrypted-message","internal","foreign-msg"])await denied(()=>ctl.hubDownload(req("care"),c.id,id,"0"));
 await denied(()=>ctl.hubDownload(req("care"),c.id,"opening","1"));await denied(()=>ctl.hubDownload(req("care2"),c.id,"normal","0"));
 assert.equal(downloads.length,1);
 await ctl.hubMarkRead(req("care"),c.id,{throughId:"normal"});assert.equal(conversations[0].metadata.supportChatPreferences.care.operationsReadId,"normal");
 await ctl.hubMarkRead(req("care"),c.id,{throughId:"opening"});assert.equal(conversations[0].metadata.supportChatPreferences.care.operationsReadId,"normal");
 await denied(()=>ctl.hubMarkRead(req("care"),c.id,{throughId:"hidden"}));await denied(()=>ctl.hubMarkRead(req("care2"),c.id,{throughId:"normal"}));
 const upload={originalname:"notice.pdf",mimetype:"application/pdf",buffer:Buffer.from("sample PDF"),size:10};
 const fileInput={body:"",clientId:"a5b0907b-aaaa-4bbb-8888-030104050601"};
 await ctl.hubReply(req("care"),c.id,fileInput,upload);await ctl.hubReply(req("care"),c.id,fileInput,upload);
 assert.equal(uploads.length,1);assert.equal(messages.filter(m=>m.id===fileInput.clientId).length,1);
 assert.equal(messages.find(m=>m.id===fileInput.clientId).attachments[0].storageKey,uploads[0].storageKey);
 await assert.rejects(()=>ctl.hubReply(req("care"),c.id,fileInput,{...upload,buffer:Buffer.from("different PDF")}),/identifier already used/);
 const savedCase=rows.find(x=>x.id===c.id);
 afterUpload=()=>{savedCase.assigneeId="care2";};
 await denied(()=>ctl.hubReply(req("care"),c.id,{...fileInput,clientId:"a5b0907b-aaaa-4bbb-8888-030104050602"},upload));
 assert.equal(uploads.length,2);assert.deepEqual(removed,[uploads[1].storageKey]);savedCase.assigneeId="care";afterUpload=null;

 const input={body:"Reply from support",clientId:"c5b0907b-aaaa-4bbb-8888-030104050607"};
 await ctl.hubReply(req("care"),c.id,input);await ctl.hubReply(req("care"),c.id,input);
 assert.equal(messages.filter(m=>m.id===input.clientId).length,1);assert.equal(messages.at(-1).authorType,"platform");assert.equal(conversations[0].status,"acknowledged");
 assert.deepEqual(new Set(emits.map(e=>e.accountId)),new Set(["platform","customer-a"]));assert(emits.every(e=>!JSON.stringify(e).includes("Reply from support")));
 await denied(()=>ctl.hubReply(req("care2"),c.id,input));
 const row=rows.find(x=>x.id===c.id);
 await denied(()=>ctl.update(req("care"),c.id,{version:row.version,archive:true}));
 await denied(()=>ctl.update(req("dev"),c.id,{version:row.version,teamId:"team",assigneeId:"care2",schoolRecordId:"school",data:c.data}));
 await denied(()=>ctl.update(req("dev"),c.id,{version:row.version,teamId:"team",assigneeId:"care",schoolRecordId:"school",data:{...c.data,hubConversationId:"foreign"}}));
 const reassigned=await ctl.assignHubCase(req("dev"),{...assign,assigneeId:"care2",caseId:c.id,version:row.version});assert.equal(reassigned.assigneeId,"care2");assert.equal(audits.at(-1).action,"hub reassigned");
 await denied(()=>ctl.hubMessages(req("care"),c.id));assert.equal((await ctl.hubMessages(req("care2"),c.id)).case.assigneeId,"care2");
 rows.find(r=>r.id==="l2").isDeleted=true;await denied(()=>ctl.hubMessages(req("care2"),c.id));rows.find(r=>r.id==="l2").isDeleted=false;
 members.find(m=>m.userId==="care2").active=false;await denied(()=>ctl.hubMessages(req("care2"),c.id));members.find(m=>m.userId==="care2").active=true;
 rows.find(r=>r.id==="school").data.supportTeamId="team2";await denied(()=>ctl.hubMessages(req("care2"),c.id));rows.find(r=>r.id==="school").data.supportTeamId="team";
 rows.find(r=>r.id==="school").data.linkedAccountId="customer-b";await denied(()=>ctl.hubMessages(req("care2"),c.id));rows.find(r=>r.id==="school").data.linkedAccountId="customer-a";
 const edit=await ctl.update(req("care2"),c.id,{version:row.version,teamId:"team",assigneeId:"care2",schoolRecordId:"school",data:{...reassigned.data,status:"resolved",completedDate:"2027-01-06"}});assert.equal(edit.data.status,"resolved");assert.equal(row.data.hubConversationId,"chat");
 await assert.rejects(()=>ctl.hubReply(req("care2"),c.id,{...input,clientId:"c5b0907b-aaaa-4bbb-8888-030104050608"}),/Reopen/);
 const archived=await ctl.update(req("dev"),c.id,{version:row.version,archive:true});assert.equal(archived.isDeleted,true);await denied(()=>ctl.hubMessages(req("care2"),c.id));
 console.log("PASS: secured attachments, read cursor, idempotent file upload, revocation during upload and cleanup; Hub eligibility, cross-account and role denial, assigned staff only, message privacy, idempotent persisted replies, scoped invalidation, immutable links, reassignment, live membership/team/account revocation, resolution, archive and audit.");
})().catch(e=>{console.error(e);process.exitCode=1;});
