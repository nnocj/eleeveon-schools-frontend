const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const frontend=process.argv[2]||path.resolve(process.env.USERPROFILE||process.env.HOME,"github/eleeveon-schools-frontend");
const backend=process.argv[3]||path.resolve(process.env.USERPROFILE||process.env.HOME,"github/eleeveon-schools-backend");
const ts=require(require.resolve("typescript",{paths:[frontend,__dirname]}));
require.extensions[".ts"]=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
const front=frontend+"/app/lib/documents",back=backend+"/src/sync/documents";
const d=require(front+"/exam-publication-design.ts"),p=require(front+"/exam-publication-presets.ts"),m=require(back+"/document-model.ts"),l=require(back+"/page-layout.ts"),fl=require(front+"/page-layout.ts"),bd=require(back+"/exam-publication-design.ts");
for(const k of d.EXAM_PRESETS){const def=p.examPreset(k);assert.deepEqual(d.validateExamDesign(def),bd.validateExamDesign(def));}
let bad=p.examPreset("bece"),table=bad.elements.find(e=>e.kind==="table");
assert.throws(()=>d.validateExamDesign({...bad,elements:bad.elements.map(e=>e===table?{...e,cells:[["A","B"],["C"]]}:e)}));
assert.throws(()=>d.validateExamDesign({...bad,background:"https://example.com/logo.png"}));
let pub={...d.DEFAULT_EXAM_PUBLICATION,format:"bece_compact",design:p.examPreset("bece_compact")};
const footer={...d.DEFAULT_EXAM_PUBLICATION,format:"school_footer",design:p.examPreset("school_footer")};
const layout={...l.DEFAULT_PAGE_LAYOUT,bottom:24,publication:pub,footerPublication:footer,pageNumbers:"number_total",numbering:{style:"roman_lower",start:3,align:"center",hideFirst:true}};
assert.deepEqual(fl.validatePageLayout(layout),l.validatePageLayout(layout));
assert.equal(l.pageNumberText(layout,0,5),"");assert.equal(l.pageNumberText(layout,1,5),"Page iv of v");
assert.throws(()=>l.validatePageLayout({...layout,bottom:10}));
assert.throws(()=>l.validatePageLayout({...layout,numbering:{...layout.numbering,start:0}}));
for(const kind of ["test","lesson_note","question_bank"]){
 const fields={...m.emptyFields(kind),title:"Sample",body:"Original body",pageLayout:layout};
 const safe=m.fieldsFor(kind,fields);assert.equal(safe.body,"Original body");
 assert.deepEqual(m.documentFields(safe).pageLayout,l.validatePageLayout(layout));
 const removed=m.fieldsFor(kind,{...fields,pageLayout:{...layout,publication:d.DEFAULT_EXAM_PUBLICATION}});
 assert.equal(removed.body,"Original body");assert.equal(removed.pageLayout.publication.format,"original");
}
console.log(d.EXAM_PRESETS.length+" frontend/backend preset round trips, validation, page numbering, document types, removal preserves body.");
const certRoot=frontend+"/app/branch-admin/modules/certificates",engine=path.resolve(certRoot,"../reports/engine/report-engine.ts");
// Use the real published-assessment reader/aggregate calculator. Stub only the CA report engine to isolate the read-only adapter.
require.cache[engine]={id:engine,filename:engine,loaded:true,exports:{
 getClassSubjectsForReport:()=>[{subjectId:"math"}],
 buildClassReports:(_,f)=>f.classId==="c1"?[
 {studentId:"a",subjectResults:[{subjectId:"math",assessmentOutcomeStatus:"complete",percentage:85}],total:85,average:85,overallGPA:4,overallPosition:1},
 {studentId:"b",subjectResults:[{subjectId:"math",assessmentOutcomeStatus:"incomplete",percentage:90}],total:90,average:90,overallGPA:4,overallPosition:2}
 ]:[]}};
const {certificateBasisResults,matchesCertificateBasis,emptyBasis,certificateContextOptions}=require(certRoot+"/certificateAssessmentBasis.ts");
const scope={accountId:"acc",schoolId:"school",branchId:"branch",role:"branch_admin",membershipId:"m"};
const dataset={academicPeriods:[{id:"term",academicStructureId:"year"}],subjects:[{id:"math",name:"Mathematics"}],assessmentStructures:[],assessmentStructureItems:[],gradeRules:[],students:[],studentEnrollments:[],classes:[],classSubjects:[],classTeachers:[]};
let basis={...emptyBasis,assessment:"continuous",period:"term",metric:"average"};
let result=certificateBasisResults(dataset,scope,[],["c1"],basis);
assert.deepEqual([...result.values],[["a",85]]);assert.equal(result.population,2);
assert.equal(certificateBasisResults(dataset,scope,[],["c1"],{...basis,metric:"position"}).values.size,0);
assert.equal(certificateBasisResults(dataset,scope,[],["c1"],{...basis,metric:"gpa"}).values.get("a"),4);
assert(matchesCertificateBasis(basis,85));assert(!matchesCertificateBasis(basis,undefined));assert(matchesCertificateBasis({...basis,comparison:"between",minimum:"80",maximum:"85"},85));
const common={accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId};
const context={...common,id:"mock",name:"Mock",status:"published",academicPeriodId:"term",revision:1};
const labels=[{id:"math",name:"Mathematics"},{id:"eng",name:"English"}],rules=[{id:"aggregate-1",rule:{name:"BECE aggregate",direction:"lowest"}}];
const students=[["a",85,90,7],["b",80,85,6],["c",75,80,10]];
const records=[{tableName:"assessmentContexts",row:context},...students.map(([id,math,eng,agg])=>({tableName:"contextReportSnapshots",row:{...common,contextId:"mock",classId:"c1",academicPeriodId:"term",studentId:id,configurationRevision:1,issuedAt:123,payload:{format:"eleeveon-published-assessment-v1",cohortSize:students.length,className:"Basic 7",periodName:"Term 1",subjectLabels:labels,rules,row:{studentId:id,results:[{subjectId:"math",status:"complete",percentage:math},{subjectId:"eng",status:"complete",percentage:eng}],aggregates:[{id:"aggregate-1",status:"complete",value:agg}]}}}}))];
basis={...basis,assessment:"mock",metric:"total"};
assert.deepEqual([...certificateBasisResults(dataset,scope,records,["c1"],basis).values],[["a",175],["b",165],["c",155]]);
assert.equal(certificateBasisResults(dataset,scope,records,["c1"],{...basis,metric:"aggregateRank:aggregate-1"}).values.get("b"),1);
assert.equal(certificateBasisResults(dataset,scope,records,["c1"],{...basis,metric:"subject:math"}).values.get("c"),75);
assert(certificateBasisResults(dataset,scope,records.slice(0,-1),["c1"],basis).warning);
assert(!certificateBasisResults(dataset,{...scope,branchId:"other"},records,["c1"],basis).values.size);
assert(certificateContextOptions(records,scope,dataset,["c1"]).some(x=>x.id==="mock"));
console.log("Certificate adapter: complete CA results (fixture), real published-context reader, totals, subject, aggregate ranking, incomplete cohort, tenant isolation, filter boundaries.");

const fc=require(frontend+"/app/lib/certificates/certificate-design.ts"),bc=require(backend+"/src/certificates/certificate-design.ts");
const preset=require(frontend+"/app/lib/certificates/certificate-presets.ts").certificatePreset("Achievement");
const qr=preset.elements.find(e=>e.field==="Certificate QR");
qr.qrBackgroundColor="#e6f1db";qr.qrForegroundColor="#173727";
assert.deepEqual(fc.validateCertificateDesign(preset),bc.validateCertificateDesign(preset));
assert.equal(fc.validateCertificateDesign(preset).elements.find(e=>e.field==="Certificate QR").qrBackgroundColor,"#E6F1DB");
assert.throws(()=>fc.validateCertificateDesign({...preset,elements:preset.elements.map(e=>e===qr?{...e,qrBackgroundColor:"#111111",qrForegroundColor:"#222222"}:e)}));
const cover={...layout,numbering:{style:"decimal",start:1,align:"center",hideFirst:false,excludeCover:true}};
assert.deepEqual(fl.validatePageLayout(cover),l.validatePageLayout(cover));
assert.equal(l.pageNumberText(cover,0,4,true),"");
assert.equal(l.pageNumberText(cover,1,4,true),"Page 1 of 3");
assert.equal(l.pageNumberText(cover,0,4,false),"Page 1 of 4");
const merged=p.examPreset("bece"),markTable=merged.elements.find(e=>e.kind==="table");
markTable.rowWeights=markTable.cells.map((_,i)=>i===0?2:1);
markTable.merges=[{row:0,column:0,rows:1,columns:2}];
assert.deepEqual(d.validateExamDesign(merged),bd.validateExamDesign(merged));
markTable.merges.push({row:0,column:1,rows:2,columns:1});
assert.throws(()=>d.validateExamDesign(merged));assert.throws(()=>bd.validateExamDesign(merged));
console.log("Certificate QR colours and contrast, cover counting, table row heights and non-overlapping cells passed.");
