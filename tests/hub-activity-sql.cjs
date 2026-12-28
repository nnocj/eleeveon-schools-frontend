/* Execute the exact parameterized PostgreSQL query against an isolated PGlite fixture.
 * Usage: node hub-activity-sql.cjs <backend> <generated-prisma-client> <pglite-package>
 */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),Module=require("node:module");
const B=path.resolve(process.argv[2]),P=path.resolve(process.argv[3]),L=path.resolve(process.argv[4]);
const ts=require(require.resolve("typescript",{paths:[B]})),{Prisma}=require(P),{PGlite}=require(L);
require.extensions[".ts"]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,f);
const old=Module._load;Module._load=function(id,parent){if(id==="@prisma/client"&&parent?.filename.endsWith("hub-activity.ts"))return {Prisma};return old.apply(this,arguments);};
const {hubActivityQuery}=require(B+"/src/platform-operations/hub-activity.ts");
(async()=>{
 const db=new PGlite();await db.exec(`
 CREATE TABLE "PlatformOperationsRecord" (id text PRIMARY KEY,"accountId" text NOT NULL,kind text NOT NULL,"schoolRecordId" text,"teamId" text,"assigneeId" text,data jsonb NOT NULL,version integer NOT NULL DEFAULT 1,"isDeleted" boolean NOT NULL DEFAULT false);
 CREATE TABLE "PlatformFeedback" (id text PRIMARY KEY,"accountId" text NOT NULL,description text NOT NULL,status text NOT NULL,metadata jsonb,"createdAt" timestamp(3) NOT NULL,"updatedAt" timestamp(3) NOT NULL);
 CREATE TABLE "PlatformFeedbackMessage" (id text PRIMARY KEY,"feedbackId" text NOT NULL,"authorType" text NOT NULL,body text NOT NULL,internal boolean NOT NULL,"createdAt" timestamp(3) NOT NULL);
 `);
 const op=async(id,kind,data,school=null,team=null,assignee=null,account="platform")=>db.query('INSERT INTO "PlatformOperationsRecord" (id,"accountId",kind,data,"schoolRecordId","teamId","assigneeId") VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7)',[id,account,kind,JSON.stringify(data),school,team,assignee]);
 const opened="2027-01-04T12:00:00.000Z",later="2027-01-04T12:01:00.000Z";
 const conversation=async(id,account,metadata,description="Question")=>db.query('INSERT INTO "PlatformFeedback" VALUES ($1,$2,$3,\'submitted\',$4::jsonb,$5::timestamp,$5::timestamp)',[id,account,description,JSON.stringify(metadata),opened]);
 const message=async(id,feedback,body,author="school",internal=false,time=later)=>db.query('INSERT INTO "PlatformFeedbackMessage" VALUES ($1,$2,$3,$4,$5,$6::timestamp)',[id,feedback,author,body,internal,time]);
 await op("t1","team",{workspace:"customer"});await op("t2","team",{workspace:"customer"});await op("tm","team",{workspace:"outreach"});
 await op("s1","school",{linkedAccountId:"school-a",supportTeamId:"t1"});await op("s2","school",{linkedAccountId:"school-b",supportTeamId:"t2"});
 const meta={origin:"eleeveon_center",e2ee:false,supportDeletedMessageIds:["deleted"],supportChatPreferences:{care:{hiddenMessageIds:["hidden"]}}};
 await conversation("chat","school-a",meta);await conversation("other","school-b",{origin:"eleeveon_center",e2ee:false});await conversation("enc","school-a",{origin:"eleeveon_center",e2ee:true});await conversation("legacy","school-a",{origin:"other",e2ee:false});
 await op("case","support",{hubConversationId:"chat"},"s1","t1","care");
 await op("bad-account","support",{hubConversationId:"other"},"s1","t1","care");
 await op("other-case","support",{hubConversationId:"other"},"s2","t2","care2");
 await op("encrypted","support",{hubConversationId:"enc"},"s1","t1","care");
 await op("legacy","support",{hubConversationId:"legacy"},"s1","t1","care");
 for(const [id,body,author,internal] of [["a","first","school",false],["b","second","school",false],["hidden","hidden","school",false],["deleted","deleted","school",false],["ep","ELEEVEON_E2EE_V1:abc","school",false],["internal","internal","school",true],["staff","support reply","platform",false]])await message(id,"chat",body,author,internal);
 const read=async(userId="care",teamIds=["t1"],role="customer_service")=>{const q=hubActivityQuery({accountId:"platform",userId,teamIds,role});return (await db.query(q.text,q.values)).rows;};
 let r=await read();assert.equal(r.length,1);assert.equal(r[0].id,"case");assert.equal(r[0].unreadCount,3);assert.deepEqual(Object.keys(r[0]).sort(),["id","revision","unreadCount","version"].sort());const rev=r[0].revision;
 assert.equal((await read("care2",["t1"])).length,0);assert.equal((await read("care",[])).length,0);
 assert.equal((await read("dev",[],"developer")).length,2);
 // Mark exactly through message a at the same millisecond as b. b remains unread.
 meta.supportChatPreferences.care.operationsReadAtMs=Date.parse(later);meta.supportChatPreferences.care.operationsReadId="a";
 await db.query('UPDATE "PlatformFeedback" SET metadata=$1::jsonb WHERE id=\'chat\'',[JSON.stringify(meta)]);
 r=await read();assert.equal(r[0].unreadCount,1);assert.equal(r[0].revision,rev);
 meta.supportDeletedMessageIds.push("b");await db.query('UPDATE "PlatformFeedback" SET metadata=$1::jsonb WHERE id=\'chat\'',[JSON.stringify(meta)]);
 r=await read();assert.equal(r[0].unreadCount,0);assert.notEqual(r[0].revision,rev);
 await db.exec('UPDATE "PlatformOperationsRecord" SET "assigneeId"=\'care2\',version=2 WHERE id=\'case\'');
 assert.equal((await read()).length,0);assert.equal((await read("care2",["t1"])).length,1);
 await db.exec('UPDATE "PlatformOperationsRecord" SET data=\'{"linkedAccountId":"school-a","supportTeamId":"t2"}\'::jsonb WHERE id=\'s1\'');
 assert.deepEqual((await read("care2",["t1","t2"])).map(r=>r.id),["other-case"]);
 assert.equal((await read("dev",[],"developer")).length,2); // developer can repair team assignments.
 await db.close();console.log("PASS: actual PostgreSQL-compatible activity query, strict account/team/assignee links, hidden/deleted/encrypted/internal exclusions, read tie-break, revisions, reassignment and developer scope.");
})().catch(e=>{console.error(e);process.exitCode=1;});
