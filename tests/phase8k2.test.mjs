import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {examBrandingFromRows,examWatermark} from "../frontend/app/lib/documents/exam-branding.ts";
import {validatePageLayout,DEFAULT_PAGE_LAYOUT} from "../frontend/app/lib/documents/page-layout.ts";
import {validatePageLayout as backendPageLayout} from "../backend/src/sync/documents/page-layout.ts";
import {jpegDimensions} from "../frontend/app/lib/documents/rich-document.ts";
import {buildDocumentDocx,openDocumentPrint} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"branch_admin",teacherId:""};
const image=readFileSync(new URL("./fixtures/rich-diagram.jpeg",import.meta.url));
const logo={data:"data:image/jpeg;base64,"+image.toString("base64"),...jpegDimensions(image)};
const branding={primaryColor:"#9222B6",motto:"Arise",contact:"",logo};
const source={title:"Mock",body:"Ɛŋɔ é",school:"School",branch:"Branch",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Mock",examBranding:branding};
const raw=(s)=>new TextDecoder().decode(buildDocumentDocx(s));
test("branch watermark is scoped, custom first, logo fallback, explicit removal and off toggle",()=>{
 const prefs={...scope,id:"prefs",logoMediaId:"logo",reportCardWatermarkMediaId:"wm"};
 const result=examBrandingFromRows(scope,undefined,undefined,[prefs,{...prefs,id:"foreign",branchId:"other",updatedAt:10}]);
 assert.equal(result.watermarkOwners[0].mediaId,"wm");
 assert.equal(result.watermarkOwners[0].fieldKey,"reportCardWatermark");
 assert.deepEqual(examBrandingFromRows(scope,undefined,undefined,[{...prefs,reportCardWatermarkMediaId:null,reportCardWatermark:"https://example.test/old.jpg"}]).watermarkOwners,[]);
 assert.deepEqual(examWatermark(branding),logo);
 assert.deepEqual(examWatermark({...branding,watermark:{...logo,width:9999}}),logo);
 assert.equal(examWatermark(branding,false),undefined);
});
test("watermark configuration survives frontend and backend layout validation without changing old layouts",()=>{
 assert.deepEqual(validatePageLayout(DEFAULT_PAGE_LAYOUT),DEFAULT_PAGE_LAYOUT);
 for(const showWatermark of [true,false]){
  const page={...DEFAULT_PAGE_LAYOUT,showWatermark};
  assert.deepEqual(validatePageLayout(page),page);assert.deepEqual(backendPageLayout(page),page);
 }
 assert.throws(()=>validatePageLayout({...DEFAULT_PAGE_LAYOUT,showWatermark:"no"}),/watermark/);
});
test("Word embeds a faded logo behind document text, repeated by the page header, including legacy documents",()=>{
 const w=raw(source);
 for(const v of ['word/media/watermark.jpeg','word/_rels/header1.xml.rels','rIdWatermark','behindDoc="1"','alphaModFix amt="6500"','<w:headerReference w:type="default" r:id="rIdHeader"/>','Target="media/watermark.jpeg"'])assert.ok(w.includes(v),v);
 assert.ok(!raw({...source,pageLayout:{...DEFAULT_PAGE_LAYOUT,showWatermark:false}}).includes("rIdWatermark"));
 const bytes=buildDocumentDocx({...source,pageLayout:{...DEFAULT_PAGE_LAYOUT,orientation:"landscape",header:"school",columns:2}});
 const text=new TextDecoder().decode(bytes);assert.match(text,/School watermark/);assert.match(text,/School · Branch/);
 if(process.env.ELEEVEON_WATERMARK_DOCX)writeFileSync(process.env.ELEEVEON_WATERMARK_DOCX,Buffer.from(bytes));
});
test("BECE and WASSCE style uses branch watermark fallback, positioning, and the same existing settings",()=>{
 const s=read("frontend/app/branch-admin/modules/reports/student-report-templates/SchoolExaminationResultTemplate.tsx");
 assert.match(s,/branding\.reportCardWatermark \|\| branding\.logo/);
 assert.match(s,/showWatermark && settings\.showWatermark && watermark/);
 assert.match(s,/zIndex:0, opacity:\.065/);
 assert.match(s,/position:"relative", zIndex:1/);
 const exp=read("frontend/app/lib/documents/documentExport.ts");
 assert.match(exp,/img\.className="document-watermark"/);
 assert.match(exp,/@media print\{\.document-watermark\{position:fixed/);
});
test("all class and subject pickers share the exact score-entry card component and responsive sizing",()=>{
 const component=read("frontend/app/components/role-portals/assessments/WorkspacePickerCards.tsx");
 for(const f of ["branch-admin/modules/AssessmentEntries.tsx","teacher/modules/Assessmententry.tsx","components/role-portals/documents/DocumentsWorkspace.tsx","branch-admin/modules/finance/TermFeesRequirements.tsx"]){
  const s=read("frontend/app/"+f);assert.match(s,/<WorkspacePickerGrid/);assert.match(s,/<WorkspacePickerCard kind="class"|<WorkspacePickerCard key=.*kind="class"/);
 }
 for(const v of ["min-height:130px","border-radius:13px","padding:18px 16px","repeat(3,minmax(0,1fr))","max-width:759px","any-pointer:coarse","workspace-picker-card:focus-visible"])assert.ok(component.includes(v),v);
});
test("document authoring isolates the main shell and groups live controls in a persistent ribbon",()=>{
 const w=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 const r=read("frontend/app/components/role-portals/documents/AuthoringRibbon.tsx");
 assert.match(w,/shell\.dataset\.documentAuthoring="true"/);
 assert.match(w,/delete shell\.dataset\.documentAuthoring/);
 assert.match(w,/\.app-main > :not\(\.app-content\)/);
 assert.match(w,/<AuthoringRibbonProvider/);assert.equal((w.match(/type="submit" className="docs-primary"/g)||[]).length,1);
 assert.doesNotMatch(w,/className="docs-save-footer"/);
 assert.match(r,/createPortal/);assert.match(r,/hidden=\{context\.active!==tab\}/);assert.match(r,/if\(!context\)return/);
});
