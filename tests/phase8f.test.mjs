import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {DEFAULT_PAGE_LAYOUT,validatePageLayout,pageDimensions,legacyPageLayout,columnsFit} from "../frontend/app/lib/documents/page-layout.ts";
import {validateRichDocument,richPlainText} from "../frontend/app/lib/documents/rich-document.ts";
import {emptyFields,fieldsFor,documentFields,highestRichVersion,prepareDocument,parseCommand} from "../frontend/app/lib/documents/document-model.ts";
import {buildDocumentDocx,openDocumentPrint} from "../frontend/app/lib/documents/documentExport.ts";
import {emptyQuestion,emptyQuestionSet,appendQuestion,questionReadiness} from "../frontend/app/lib/documents/question-set.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const block=(id,text)=>({id,type:"text",style:"paragraph",align:"left",runs:[{text,marks:[]}]});
const br=(id,kind,columns=1,start="continuous")=>({id,type:"layout_break",kind,columns,start});
const config=validatePageLayout({...DEFAULT_PAGE_LAYOUT,paperSize:"Letter",orientation:"landscape",left:20,right:22,top:19,bottom:17,columns:2,gapMm:9,header:"school_title",footerText:"School use only — ɛŋɔ",pageNumbers:"number_total"});
const rich=validateRichDocument({version:1,blocks:[block("a","First column — ɛŋɔ"),br("c","column"),block("b","Second column — français"),br("s","section",1,"next_page"),block("d","Next page, one column."),{id:"table",type:"table",header:true,rows:[["A","B"],["1","2"]]},br("p","page"),block("e","Final page.")]});
const source=(pageLayout=config,richContent=rich)=>({title:"Page layout sample",body:"",school:"Example School",branch:"Main Campus",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Lesson Note",pageLayout,richContent});
function unzip(buf){const b=new Uint8Array(buf),dv=new DataView(buf),out={};let i=0;while(dv.getUint32(i,true)===0x04034b50){const len=dv.getUint16(i+26,true),extra=dv.getUint16(i+28,true),size=dv.getUint32(i+18,true),offset=i+30+len+extra;const name=new TextDecoder().decode(b.slice(i+30,i+30+len));out[name]=new TextDecoder().decode(b.slice(offset,offset+size));i=offset+size;}return out;}
test("paper geometry validates sizes, margins, spacing and running furniture",()=>{
 assert.equal(read("frontend/app/lib/documents/page-layout.ts"),read("backend/src/sync/documents/page-layout.ts"));
 const d=pageDimensions(config);assert.equal(d.width,15840);assert.equal(d.height,12240);assert.equal(d.widthMm,279.4);assert.ok(d.columnMm>100);
 assert.equal(legacyPageLayout({paperSize:"Letter",template:"compact_print",pageNumbers:true}).left,15);
 assert.equal(columnsFit({...DEFAULT_PAGE_LAYOUT,paperSize:"A5"},3),false);
 for(const p of [{paperSize:"A3"},{orientation:"reverse"},{top:5},{left:"20"},{columns:4},{gapMm:16},{header:"javascript"},{footerText:"line\nbreak"},{footerText:"a".repeat(121)},{paperSize:"A5",columns:3},{header:"school",top:12},{pageNumbers:"number",bottom:12}])assert.throws(()=>validatePageLayout({...DEFAULT_PAGE_LAYOUT,...p}));
 assert.deepEqual(validatePageLayout(config),config);
});
test("layout breaks upgrade only participating rich documents and do not become text or questions",()=>{
 assert.equal(rich.version,5);
 assert.equal(validateRichDocument({version:4,blocks:[block("x","Old content")]}).version,4);
 assert.ok(!richPlainText(rich).includes("layout_break"));
 assert.throws(()=>validateRichDocument({version:5,blocks:[br("x","unknown")]}));
 assert.throws(()=>validateRichDocument({version:5,blocks:[br("x","section",4)]}));
 assert.match(questionReadiness({...emptyQuestion("q","theory"),prompt:validateRichDocument({version:5,blocks:[br("x","page")]})}),/Enter the question/);
});
test("document-level geometry survives canonicalization and older clients cannot remove it",()=>{
 const fields={...emptyFields("test"),title:"Test",pageLayout:config,richContent:rich};
 assert.deepEqual(fieldsFor("test",fields).pageLayout,config);
 assert.deepEqual(documentFields(fieldsFor("test",fields)).pageLayout,config);
 assert.equal(highestRichVersion({...emptyFields("test"),pageLayout:config}),5);
 const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"teacher",teacherId:"t"},group={classId:"c",subjectId:"ga",kind:"test"};
 const cmd=(f,old,v)=>parseCommand({id:old?.id??randomUUID(),mutationId:randomUUID(),expectedVersion:old?.version??0,group,operation:"save",fields:f,richFormatVersion:v});
 const saved=prepareDocument(scope,"staff",cmd(fields,undefined,5),undefined,1);
 assert.throws(()=>prepareDocument(scope,"staff",cmd({...fields,pageLayout:undefined,richContent:validateRichDocument({version:4,blocks:[block("x","old")]})},saved,4),saved,2),/Update the app/);
 assert.throws(()=>fieldsFor("test",{...fields,pageLayout:{...DEFAULT_PAGE_LAYOUT,paperSize:"A5"},richContent:validateRichDocument({version:5,blocks:[br("s","section",3)]})}),/section has columns too narrow/);
});
test("Word uses native page geometry, continuous and next-page sections, column and page breaks, and independent header/footer parts",()=>{
 const bytes=buildDocumentDocx(source()),files=unzip(bytes),xml=files["word/document.xml"];
 for(const fragment of ['w:pgSz w:w="15840" w:h="12240" w:orient="landscape"','w:cols w:num="2"','w:cols w:num="1"','w:type w:val="continuous"','w:type w:val="nextPage"','w:br w:type="column"','w:br w:type="page"','rIdHeader','rIdFooter'])assert.ok(xml.includes(fragment),fragment);
 assert.match(files["word/header1.xml"],/Example School · Main Campus · Page layout sample/);
 assert.match(files["word/footer1.xml"],/School use only — ɛŋɔ/);
 assert.match(files["word/footer1.xml"],/w:instr="PAGE"[\s\S]*w:instr="NUMPAGES"/);
 assert.match(files["word/_rels/document.xml.rels"],/Target="header1.xml"/);
 assert.match(files["[Content_Types].xml"],/word\/header1.xml/);
 assert.match(xml,new RegExp('w:tblW w:w="'+pageDimensions(config,1).contentWidth+'"'));
 assert.equal((xml.match(/<w:sectPr>/g)||[]).length,3);
 if(process.env.PHASE8F_DOCX)writeFileSync(process.env.PHASE8F_DOCX,Buffer.from(bytes));
});
test("Word tables follow current section column width; teacher copy header is confidential",()=>{
 const d=validateRichDocument({version:5,blocks:[{id:"t",type:"table",header:false,rows:[["A","B"]]}]});
 const files=unzip(buildDocumentDocx({...source(config,d),questionAudience:"key"}));
 assert.match(files["word/document.xml"],new RegExp('w:tblW w:w="'+pageDimensions(config,2).columnWidth+'"'));
 assert.match(files["word/header1.xml"],/CONFIDENTIAL · TEACHER COPY/);
 const legacy=unzip(buildDocumentDocx({...source(undefined,d),pageLayout:undefined}));
 assert.ok(!legacy["word/header1.xml"]);
 assert.match(legacy["word/document.xml"],/w:pgSz w:w="11906" w:h="16838"/);
});
test("preview produces safe print CSS, section containers and a native print action",()=>{
 const elements=[];
 class El{constructor(tag){this.tag=tag;this.style={};this.children=[];this.textContent="";elements.push(this);}appendChild(v){this.children.push(v);return v;}append(...v){this.children.push(...v);}}
 const doc={head:new El("head"),body:new El("body"),createElement:t=>new El(t),createTextNode:t=>({textContent:t}),querySelectorAll:()=>[]};
 doc.body.replaceChildren=(...args)=>doc.body.children=args;
 let printed=0;
 globalThis.window={open:()=>({document:doc,focus(){},print(){printed++;},close(){}})};
 try{
  openDocumentPrint(source({...config,footerText:'x";} body{display:none}'}),false);
  const style=elements.find(e=>e.tag==="style").textContent;
  assert.match(style,/@page\{size:279.4mm 215.9mm;margin:19mm 22mm 17mm 20mm/);
  assert.match(style,/@top-center/);assert.match(style,/counter\(pages\)/);assert.ok(!style.includes('x";} body{display:none}'));
  const flows=elements.filter(e=>e.className?.startsWith("document-flow"));
  assert.deepEqual(flows.map(e=>e.style.columnCount),["2","1","1"]);
  assert.equal(flows.filter(e=>e.className.includes("document-page-start")).length,2);
  assert.ok(elements.some(e=>e.className==="document-column-break"));
  elements.find(e=>e.textContent==="Print / Save as PDF").onclick();assert.equal(printed,1);
 }finally{delete globalThis.window;}
});
test("cumulative workspace and sync keep the explicit user layout",()=>{
 const ui=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx");
 assert.match(ui,/pageLayout:target.fields.pageLayout/);assert.match(ui,/<PageLayoutEditor/);
 assert.match(read("frontend/app/components/role-portals/documents/RichDocumentEditor.tsx"),/\+ Break/);
 assert.match(read("frontend/app/lib/documents/documentStore.ts"),/cmd.fields.pageLayout/);
});
