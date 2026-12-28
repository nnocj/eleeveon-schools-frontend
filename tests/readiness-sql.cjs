/* Run the exact migration and catalog checks against an isolated PostgreSQL-compatible database.
 * Usage: node readiness-sql.cjs <backend> <pglite-package>
 */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),Module=require("node:module");
const B=path.resolve(process.argv[2]),L=path.resolve(process.argv[3]),{PGlite}=require(L),ts=require(require.resolve("typescript",{paths:[B]}));
require.extensions[".ts"]=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:true}}).outputText,f);
const {readinessCatalog,readinessChecks,capacityCheck}=require(B+"/src/platform-operations/platform-readiness.ts");
const oldLoad=Module._load;
Module._load=function(id,parent,isMain){if(parent?.filename.endsWith("platform-operations.controller.ts")){if(id==="../auth/jwt-auth.guard")return {JwtAuthGuard:class JwtAuthGuard{},AllowRestrictedPlatform:()=>()=>{}};if(id==="../prisma/prisma.service")return {PrismaService:class PrismaService{}};if(id==="@prisma/client")return {Prisma:{TransactionIsolationLevel:{Serializable:"Serializable"}}};}return oldLoad.apply(this,arguments)};
const {PlatformOperationsController}=require(B+"/src/platform-operations/platform-operations.controller.ts");
(async()=>{
 const db=new PGlite(),migration=fs.readFileSync(B+"/prisma/phase16-platform-operations.sql","utf8");
 const prisma={$queryRaw:async(strings,...values)=>(await db.query(strings.reduce((s,x,i)=>s+x+(i<values.length?"$"+(i+1):""),""),values)).rows};
 let c=readinessChecks(await readinessCatalog(prisma));assert.equal(c.length,2);assert(c.every(r=>r.status==="blocked"));
 await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE backend_test;");
 // Unrelated school data is deliberately present; migration must not modify it.
 await db.exec("CREATE TABLE unrelated_school (id text PRIMARY KEY); INSERT INTO unrelated_school VALUES ('existing');");
 await db.exec(migration);
 c=readinessChecks(await readinessCatalog(prisma));assert.equal(c.length,8);assert(c.every(r=>r.status==="ready"),JSON.stringify(c));
 await db.exec(`INSERT INTO "PlatformOperationsRecord" (id,"accountId",kind,"ownerUserId",data,"updatedAt") VALUES ('record','platform','goal','owner','{}',now());
 INSERT INTO "PlatformOperationsAudit" (id,"accountId","recordId",kind,"actorUserId",action,version) VALUES ('a','platform','record','goal','owner','create',1);`);
 await db.exec(migration);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM "PlatformOperationsRecord"')).rows[0].n,1);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM "PlatformOperationsAudit"')).rows[0].n,1);
 assert.equal((await db.query('SELECT id FROM unrelated_school')).rows[0].id,'existing');
 await db.exec('GRANT SELECT ON "PlatformOperationsRecord" TO anon;');
 c=readinessChecks(await readinessCatalog(prisma));assert.equal(c.find(r=>r.key==="PlatformOperationsRecord:security").status,"blocked");
 await db.exec('REVOKE SELECT ON "PlatformOperationsRecord" FROM anon; GRANT SELECT (id) ON "PlatformOperationsRecord" TO authenticated;');
 c=readinessChecks(await readinessCatalog(prisma));assert.equal(c.find(r=>r.key==="PlatformOperationsRecord:security").status,"blocked");
 await db.exec('REVOKE SELECT (id) ON "PlatformOperationsRecord" FROM authenticated; ALTER TABLE "PlatformOperationsAudit" DISABLE ROW LEVEL SECURITY;');
 c=readinessChecks(await readinessCatalog(prisma));assert.equal(c.find(r=>r.key==="PlatformOperationsAudit:security").status,"blocked");
 await db.exec(migration);
 await db.exec('DROP INDEX "PlatformOperationsRecord_review_page_idx";');
 c=readinessChecks(await readinessCatalog(prisma));assert.match(c.find(r=>r.key==="PlatformOperationsRecord:index").detail,/review_page_idx/);
 await db.exec(migration);
 await db.exec('SET ROLE backend_test;');
 c=readinessChecks(await readinessCatalog(prisma));assert(c.filter(r=>r.key.endsWith(":backend")).every(r=>r.status==="blocked"));
 await db.exec('RESET ROLE;');
 // Exercise the exclusive developer API over the same catalog.
 process.env.ELEEVEON_PLATFORM_ACCOUNT_ID="platform";
 let catalogCalls=0;
 const mock={...prisma,$queryRaw:async(...args)=>{catalogCalls++;return prisma.$queryRaw(...args);},userMembership:{findFirst:async()=>({id:"member"})},platformOperationsRecord:{findMany:async()=>[],groupBy:async()=>[{kind:"goal",isDeleted:false,_count:{_all:4000}},{kind:"kpi_review",isDeleted:false,_count:{_all:3}},{kind:"task",isDeleted:true,_count:{_all:6}}]},platformOperationsAudit:{count:async()=>10}};
 const controller=new PlatformOperationsController(mock);
 const req=(role,accountId="platform")=>({user:{role,accountId,id:"user"}});
 await assert.rejects(controller.readiness(req("developer","other")),/authorized/);
 await assert.rejects(controller.readiness(req("platform_team")),/developer-only/);
 assert.equal(catalogCalls,0);
 const result=await controller.readiness(req("developer"));assert(result.ready);assert.equal(result.capacity.active,4000);assert.equal(result.capacity.reviews,3);assert.equal(result.capacity.archived,6);assert.equal(result.checks.at(-1).status,"warning");
 assert.equal(capacityCheck({...result.capacity,active:5001}).status,"blocked");
 await db.close();
 console.log("PASS: exact migration on empty DB, reapply retains data, catalog checks missing tables/indexes/grants/RLS/backend role, developer-only readiness + capacity.");
})().catch(e=>{console.error(e);process.exitCode=1;});
