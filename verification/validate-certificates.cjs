const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{randomUUID}=require("node:crypto"),ts=require("typescript");
require("reflect-metadata");
for(const ext of [".ts",".tsx"])require.extensions[ext]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true,emitDecoratorMetadata:true,esModuleInterop:true}}).outputText,file);
const f=path.resolve(process.argv[2]||"latest/frontend"),b=path.resolve(process.argv[3]||"latest/backend");
const d=require(f+"/app/lib/certificates/certificate-design.ts"),bd=require(b+"/src/certificates/certificate-design.ts"),p=require(f+"/app/lib/certificates/certificate-presets.ts"),{parseTemplate}=require(f+"/app/components/templates/templateTransfer.ts");
const prismaPath=b+"/src/prisma/prisma.service.ts";require.cache[prismaPath]={id:prismaPath,filename:prismaPath,loaded:true,exports:{PrismaService:class PrismaService{}}};
const {CertificatesService,certificateScope}=require(b+"/src/certificates/certificates.service.ts");
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++},ok=(a)=>{assert(a);checks++},bad=fn=>{assert.throws(fn);checks++},reject=async fn=>{await assert.rejects(fn);checks++};
const logo="data:image/png;base64,"+fs.readFileSync(f+"/public/marketing/report-previews/sample-school-crest.png").toString("base64");
for(const name of p.certificatePresetNames){
 const preset=p.certificatePreset(name);eq(d.validateCertificateDesign(preset),bd.validateCertificateDesign(preset));
 const round=parseTemplate(JSON.stringify({version:1,design:preset}));eq(round.elements.length,preset.elements.length);ok(d.validateCertificateDesign(round));
}
eq(fs.readFileSync(f+"/app/lib/certificates/certificate-design.ts"),fs.readFileSync(b+"/src/certificates/certificate-design.ts"));
const preset=p.certificatePreset("Achievement");const design={...preset,elements:preset.elements.map(e=>e.field==="School logo"?{...e,image:logo}:e)};
ok(d.validateCertificateDesign(design));bad(()=>d.validateCertificateDesign({...design,background:"data:image/svg+xml;base64,PHN2Zz4="}));bad(()=>d.validateCertificateDesign({...design,background:"data:image/png;base64,QUJDREVGR0hJSktMTU5PUA=="}));
bad(()=>d.validateCertificateDesign({...preset,elements:preset.elements.filter(e=>e.field!=="Certificate QR")}));
bad(()=>d.validateCertificateDesign({...preset,elements:preset.elements.map(e=>e.field==="Certificate QR"?{...e,w:1}:e)}));
bad(()=>d.validateCertificateDesign({...preset,elements:preset.elements.map(e=>e.field==="Recipient name"?{...e,kind:"shape"}:e)}));
const scope={accountId:"account",schoolId:"school",branchId:"branch"};
const actor={id:"admin",accountId:"account",role:"branch_admin",memberships:[{id:"member",...scope,role:"branch_admin",active:true,status:"active"}]};
eq(certificateScope(actor,"school","branch"),scope);bad(()=>certificateScope(actor,"school","other"));bad(()=>certificateScope({...actor,memberships:[{...actor.memberships[0],role:"teacher"}]},"school","branch"));bad(()=>certificateScope({...actor,memberships:[{...actor.memberships[0],active:false}]},"school","branch"));
const data=[{tableName:"schools",localId:"school",payload:{id:"school",name:"Example School"}},{tableName:"branches",localId:"branch",payload:{id:"branch",schoolId:"school",name:"Main Campus"}},{tableName:"students",localId:"student1",payload:{id:"student1",...scope,fullName:"Ama Example",currentClassId:"class1",admissionNumber:"EDCS-011"}},{tableName:"classes",localId:"class1",payload:{...scope,id:"class1",name:"Basic 6"}},{tableName:"students",localId:"student2",payload:{...scope,branchId:"elsewhere",fullName:"Other School Person"}}];
const batches=[],certs=[],templates=[];
const subset=(r,w)=>Object.entries(w||{}).every(([k,v])=>typeof v==="object"&&v&&"in" in v?v.in.includes(r[k]):r[k]===v);
const db={
 syncRecord:{findFirst:async({where:w})=>data.find(r=>r.tableName===w.tableName&&w.accountId===scope.accountId&&w.OR.some(x=>x.localId===r.localId)),findMany:async({where:w})=>data.filter(r=>r.tableName===w.tableName&&w.accountId===scope.accountId&&(w.OR?w.OR.some(x=>x.localId?.in.includes(r.localId)):w.localId.in.includes(r.localId)))},
 schoolCertificateTemplate:{findMany:async({where})=>templates.filter(r=>subset(r,where)),findFirst:async({where})=>templates.find(r=>subset(r,where)),count:async({where})=>templates.filter(r=>subset(r,where)).length,create:async({data})=>{templates.push(data);return {id:data.id,name:data.name};},updateMany:async({where,data})=>{const row=templates.find(r=>subset(r,where));if(row)Object.assign(row,data);return {count:row?1:0}}},
 schoolCertificateBatch:{findUnique:async({where})=>batches.find(r=>subset(r,where.accountId_schoolId_branchId_requestId)),create:async({data})=>{const row={...data,id:randomUUID()};batches.push(row);return row;},findMany:async({where})=>batches.filter(r=>subset(r,where)).map(r=>({id:r.id,design:r.design}))},
 schoolCertificate:{createMany:async({data})=>{for(const x of data)certs.push({...x,id:randomUUID(),status:"active"});return {count:data.length};},findMany:async({where})=>certs.filter(r=>subset(r,where)).map(r=>({...r,batch:batches.find(b=>b.id===r.batchId)})),findUnique:async({where})=>{const r=certs.find(r=>subset(r,where));return r?{...r,batch:batches.find(b=>b.id===r.batchId)}:null;},updateMany:async({where,data})=>{const row=certs.find(r=>subset(r,where));if(row)Object.assign(row,data);return {count:row?1:0}}},$transaction:async fn=>fn(db)
};
(async()=>{
 const service=new CertificatesService(db),base={...scope,design,award:"Academic excellence",awardDate:"2026-12-26",recipients:[{type:"student",id:"student1"},{type:"guest",name:"Kofi Example"}],requestId:randomUUID(),showNamePublicly:false};
 const saved=await service.saveTemplate(actor,{...scope,design});ok(saved.id);eq((await service.template(actor,"school","branch",saved.id)).name,design.name);await reject(()=>service.template(actor,"school","elsewhere",saved.id));
 const issued=await service.issue(actor,base);eq(issued.records.length,2);eq(certs.length,2);ok(issued.records.every(r=>r.verificationUrl.includes("/certificate/verify/")&&!Object.hasOwn(r,"publicToken")));eq(new Set(certs.map(r=>r.publicToken)).size,2);
 const token=issued.records[0].verificationUrl.split("/").pop(),verified=await service.verify(token);eq(verified.recipientName,"A. E.");eq(verified.valid,true);ok(!("design" in verified)&&!("recipientId" in verified)&&!("accountId" in verified)&&!("admissionNumber" in verified));eq(verified.certificateNumber,issued.records[0].certificateNumber);eq((await service.verify("invalid")).status,"invalid");
 eq((await service.issue(actor,base)).records.map(r=>r.id),issued.records.map(r=>r.id));eq(certs.length,2);
 await reject(()=>service.issue(actor,{...base,award:"Changed"}));await reject(()=>service.issue(actor,{...base,requestId:randomUUID(),recipients:[{type:"student",id:"student2"}]}));await reject(()=>service.issue(actor,{...base,requestId:randomUUID(),recipients:[{type:"student",id:"student1"},{type:"student",id:"student1"}]}));await reject(()=>service.issue(actor,{...base,requestId:randomUUID(),awardDate:"2026-02-30"}));eq(certs.length,2);
 const printed=await service.print(actor,{...scope,ids:issued.records.map(r=>r.id)});eq(printed.records.length,2);eq(printed.designs[0].design,d.validateCertificateDesign(design));
 await service.revoke(actor,{...scope,id:issued.records[0].id,reason:"Correction"});eq(await service.verify(token),{valid:false,status:"revoked"});await reject(()=>service.print(actor,{...scope,ids:[issued.records[0].id]}));
 const full=await service.issue(actor,{...base,recipients:[{type:"guest",name:"Full Name"}],requestId:randomUUID(),showNamePublicly:true});eq((await service.verify(full.records[0].verificationUrl.split("/").pop())).recipientName,"Full Name");
 const React=require("react"),{renderToStaticMarkup}=require("react-dom/server"),{CertificatePreview,recordVisual}=require(f+"/app/components/templates/CertificateIssuance.tsx");
 const html=renderToStaticMarkup(React.createElement(CertificatePreview,{record:recordVisual(full.records[0],printed.designs[0].design)}));ok(html.includes("Full Name")&&html.includes("<svg")&&!html.includes("NOT ISSUED")&&html.includes("data:image/png"));
 const sample=renderToStaticMarkup(React.createElement(CertificatePreview,{sample:true,record:recordVisual(full.records[0],printed.designs[0].design)}));ok(sample.includes("NOT ISSUED"));
 const marketing=fs.readFileSync(f+"/app/components/marketing/PremiumSchoolsShowcase.tsx","utf8");ok(!/import[^;]*(?:CertificateIssuance|report-templates|identityCardTemplate)/i.test(marketing));ok(marketing.includes("protected-previews"));const assets=fs.readdirSync(f+"/public/marketing/protected-previews");eq(assets.length,120);ok(assets.every(n=>n.endsWith(".webp")&&fs.readFileSync(f+"/public/marketing/protected-previews/"+n).subarray(8,12).toString()==="WEBP"));
 console.log("Phase 5: "+checks+" assertions passed (designs, imports, tenant boundaries, issuance retries, QR registry, revocation, rendering and public assets).");
})().catch(e=>{console.error(e);process.exitCode=1});
