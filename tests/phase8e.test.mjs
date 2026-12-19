import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {RICH_FORMAT_VERSION,mathAt,mathText,mathPlainText,mathIsComplete,validateMath,wrapMath,replaceMathAt,resizeMathMatrix,validateRichDocument,richPlainText,MAX_MATH_DEPTH,MAX_MATH_NODES,MAX_DRAWING_OBJECTS,moveDrawingObjects} from "../frontend/app/lib/documents/rich-document.ts";
import {mathElement,createMathElement,mathOfficeXml} from "../frontend/app/lib/documents/math-render.ts";
import {EDUCATIONAL_PRESETS,createEducationalDrawing,parseChartData,parseCoordinateData,chartScale} from "../frontend/app/lib/documents/educational-diagrams.ts";
import {drawingSvgMarkup} from "../frontend/app/lib/documents/drawing-render.ts";
import {emptyFields,parseCommand,prepareDocument,highestRichVersion} from "../frontend/app/lib/documents/document-model.ts";
import {emptyQuestionSet,emptyQuestion,appendQuestion,questionReadiness} from "../frontend/app/lib/documents/question-set.ts";
import {buildDocumentDocx,escapeDocumentXml} from "../frontend/app/lib/documents/documentExport.ts";
const t=mathText,n=(kind,...children)=>({kind,children});
const formula=n("fraction",n("root",n("power",t("x"),t("2")),t("3")),n("scientific",t("4.5"),t("−2")));
const math=(formula,id="math")=>({id,type:"math",formula});
const rich=(formula)=>validateRichDocument({version:1,blocks:[math(formula)]});
test("v4 equations canonicalize identically on both sides; legacy rich text and drawing version remain readable",()=>{
 assert.equal(RICH_FORMAT_VERSION,5);
 const d=rich(formula);assert.equal(d.version,4);assert.deepEqual(d.blocks[0].formula,formula);
 assert.equal(richPlainText(d),"(root[3]((x)^(2)))/(4.5 × 10^(−2))");
 for(const version of [1,2,3])assert.equal(validateRichDocument({version,blocks:[{id:"x",type:"equation",mode:"fraction",expression:"",numerator:"1",denominator:"2"}]}).version,version);
 for(const file of ["rich-document.ts","document-model.ts","question-set.ts","lesson-plan.ts"])assert.equal(readFileSync(new URL("../frontend/app/lib/documents/"+file,import.meta.url),"utf8"),readFileSync(new URL("../backend/src/sync/documents/"+file,import.meta.url),"utf8"));
});
test("math rejects unexpected element types, invalid dimensions and arities, oversized text, nesting and node counts",()=>{
 for(const raw of [{kind:"html",value:"<script>"},n("fraction",t("x")),n("row",t("x")),{kind:"matrix",columns:3,children:[t("1"),t("2")]},{kind:"matrix",columns:6,children:Array.from({length:6},()=>t())},t("x".repeat(301)),n("power",t("x"),null)])assert.throws(()=>validateMath(raw));
 let deep=t("x");for(let i=0;i<MAX_MATH_DEPTH+1;i++)deep=n("brackets",deep);assert.throws(()=>validateMath(deep),/complex/);
 const big=n("row",...Array.from({length:10},()=>n("row",...Array.from({length:11},()=>t("1")))));assert.throws(()=>validateMath(big),/complex/);
});
test("structural wrapping, targeted edits, matrix resizing preserve unrelated parts and refuse to discard data",()=>{
 const f=wrapMath(t("x"),"fraction");assert.deepEqual(f.children,[t("x"),t("")]);
 const f1=replaceMathAt(f,[1],wrapMath(t("2"),"power"));assert.deepEqual(mathAt(f1,[1,0]),t("2"));assert.deepEqual(mathAt(f1,[0]),t("x"));
 const m=resizeMathMatrix(wrapMath(t("1"),"matrix"),3,3),m2=replaceMathAt(m,[8],t("9"));
 assert.equal(m2.children.length,9);assert.deepEqual(m2.children[0],t("1"));
 assert.throws(()=>resizeMathMatrix(m2,2,2),/Clear the cells/);
 assert.equal(resizeMathMatrix(replaceMathAt(m2,[8],t()),2,2).children.length,4);
 assert.throws(()=>replaceMathAt(f,[9],t("bad")),/selection/);
});
test("structured prompt readiness detects unfinished math and allows square roots and indefinite integrals",()=>{
 assert.equal(mathIsComplete(formula),true);
 assert.equal(mathIsComplete(n("fraction",t("x"),t())),false);
 assert.equal(mathIsComplete(n("root",t("2"),t())),true);
 assert.equal(mathIsComplete(n("integral",t("x dx"),t(),t())),true);
 assert.equal(mathIsComplete(n("integral",t("x dx"),t("0"),t())),false);
 const q=emptyQuestion("q","theory");
 assert.equal(questionReadiness({...q,prompt:rich(formula)}),null);
 assert.match(questionReadiness({...q,prompt:rich(n("fraction",t("x"),t()))}),/Complete every equation/);
});
test("v3 writers cannot strip v4 formulas from school records or nested questions",()=>{
 const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"teacher",teacherId:"t"},group={classId:"c",subjectId:"math",kind:"test"},fields={...emptyFields("test","term"),title:"Equation"};
 const cmd=(f,old,version)=>parseCommand({id:old?.id??randomUUID(),mutationId:randomUUID(),expectedVersion:old?.version??0,group,operation:"save",fields:f,richFormatVersion:version});
 const saved=prepareDocument(scope,"staff",cmd({...fields,richContent:rich(formula)},undefined,4),undefined,1);assert.equal(highestRichVersion(saved),4);
 assert.throws(()=>prepareDocument(scope,"staff",cmd(fields,saved,3),saved,2),/Update the app/);
 const q=appendQuestion(emptyQuestionSet("s"),"s",{...emptyQuestion("q","theory"),prompt:rich(formula)});
 const nested=prepareDocument(scope,"staff",cmd({...fields,questionSet:q},undefined,4),undefined,1);
 assert.throws(()=>prepareDocument(scope,"staff",cmd({...fields,questionSet:emptyQuestionSet("s")},nested,3),nested,2),/Update the app/);
 assert.doesNotThrow(()=>prepareDocument(scope,"staff",cmd({...fields,richContent:{version:3,blocks:[createEducationalDrawing("num","number_line")]}},undefined,3),undefined,1));
});
test("MathML uses native structure and text-only user data; Office Math escapes text",()=>{
 const tags=[];const fake={createElementNS(ns,tag){assert.equal(ns,"http://www.w3.org/1998/Math/MathML");tags.push(tag);return {children:[],setAttribute(){},appendChild(v){this.children.push(v);},textContent:""};}};
 const sample=n("row",formula,n("matrix",t("1"),t("2")),t("<script>&"));
 sample.children[1].columns=2;
 createMathElement(fake,sample);
 for(const tag of ["math","mfrac","mroot","msup","mtable","mtr","mtd"])assert.ok(tags.includes(tag),tag);
 assert.ok(!tags.includes("script"));
 const xml=mathOfficeXml(sample,escapeDocumentXml);
 for(const tag of ["<m:f>","<m:rad>","<m:sSup>","<m:m>","<m:d>","&lt;script&gt;&amp;"])assert.ok(xml.includes(tag),tag);
 assert.ok(!xml.includes("<script>"));assert.equal(mathElement(t("2")).tag,"math");
});
test("all educational presets produce valid editable drawings and retain data inside existing diagram budgets",()=>{
 for(const preset of EDUCATIONAL_PRESETS){
  const d=createEducationalDrawing(preset,preset,{points:parseCoordinateData("-5, 3\n5, -3\n0,0\n2,1"),chart:parseChartData("A,-2\nB, 7\nC, 0\nD, -5\nE, 3\nF, 1")});
  assert.equal(d.type,"drawing");assert.ok(d.objects.length<=MAX_DRAWING_OBJECTS);
  assert.equal(validateRichDocument({version:1,blocks:[d]}).version,3);
  const moved=moveDrawingObjects(d,[d.objects[0].id],1,1);assert.equal(moved.objects.length,d.objects.length);
  assert.match(drawingSvgMarkup(d),/<svg/);
 }
});
test("coordinate positions and bar heights match submitted numbers",()=>{
 const points=parseCoordinateData("-2, 1\n3,-1"),d=createEducationalDrawing("plane","coordinates",{points});
 const markers=d.objects.filter(o=>o.kind==="ellipse");assert.deepEqual(markers.map(o=>[o.x+o.width/2,o.y+o.height/2]),[[284,172],[574,288]]);
 const values=parseChartData("A,2\nB,4\nC,-2"),chart=createEducationalDrawing("bars","bar_chart",{chart:values});
 const bars=chart.objects.filter(o=>o.kind==="rect");
 assert.equal(bars.length,3);assert.ok(Math.abs(bars[1].height-bars[0].height*2)<=1);
 assert.equal(bars[2].y,bars[0].y+bars[0].height);assert.ok(Math.abs(bars[0].height-bars[2].height)<=1);
 const line=createEducationalDrawing("trend","line_chart",{chart:values});
 assert.equal(line.objects.filter(o=>o.kind==="ellipse").length,3);
});
test("chart data rejects nonfinite, out-of-range, oversized or missing values and scales all-zero/negative data",()=>{
 for(const v of ["A, NaN\nB, 1","A, Infinity\nB,2","A, 10001\nB,4","A,\nB,1","A,1","A,0.00001\nB,5",Array.from({length:7},(_,i)=>"Label"+i+",1").join("\n")])assert.throws(()=>parseChartData(v));
 for(const v of ["6,0","0,-4","a,b","1,","1,2,3","1,1\n2,2\n3,3\n4,0\n5,0"])assert.throws(()=>parseCoordinateData(v));
 for(const v of [[0,0],[-3,-5],[-5,4],[.001,.002],[10000,10000]]){const s=chartScale(v);assert.ok(s.max>s.min);assert.ok(s.min<=Math.min(...v,0)&&s.max>=Math.max(...v,0));assert.ok(s.ticks.length<=8);}
});
function unzip(buffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer),out={};let i=0;
 while(v.getUint32(i,true)===0x04034b50){const n=v.getUint16(i+26,true),extra=v.getUint16(i+28,true),len=v.getUint32(i+18,true),key=new TextDecoder().decode(b.slice(i+30,i+30+n)),start=i+30+n+extra;out[key]=b.slice(start,start+len);i=start+len;}
 return out;
}
test("Word exports native equation types, editable diagram groups and captions, not screenshots",()=>{
 const mat={kind:"matrix",columns:2,children:[t("1"),t("2"),t("3"),t("4")]};
 const blocks=[math(formula,"m1"),math(mat,"m2"),math(n("sum",n("power",t("i"),t("2")),t("i=1"),t("n")),"m3"),math(n("integral",t("x dx"),t("0"),t("1")),"m4"),math(n("subsup",t("H"),t("2"),t("+")),"m5"),createEducationalDrawing("coords","coordinates",{points:[{x:2,y:1}]}),createEducationalDrawing("chart","bar_chart",{chart:parseChartData("A,2\nB,4\nC,-2")})];
 const content=validateRichDocument({version:4,blocks});
 const docx=buildDocumentDocx({title:"Math and science examples",body:"",school:"Eleeveon Example School",branch:"Main",className:"Basic 8",subjectName:"Mathematics",period:"Term 1",documentType:"Lesson notes",richContent:content});
 const xml=new TextDecoder().decode(unzip(docx)["word/document.xml"]);
 for(const tag of ["<m:oMath>","<m:f>","<m:rad>","<m:sSup>","<m:sSubSup>","<m:m>","<m:nary>","<wpg:wgp>","Coordinate plane","Bar chart"])assert.ok(xml.includes(tag),tag);
 if(process.env.PHASE8E_DOCX)writeFileSync(process.env.PHASE8E_DOCX,Buffer.from(docx));
});
test("shared editor connects structured math and editable diagrams to regular block editing and print",()=>{
 const source=readFileSync(new URL("../frontend/app/components/role-portals/documents/RichDocumentEditor.tsx",import.meta.url),"utf8");
 for(const fragment of ["addBlock(newMath(newId()))","<MathEditor","<MathPreview","<EducationalDiagramPicker","addBlock(b)"])assert.ok(source.includes(fragment),fragment);
 const exp=readFileSync(new URL("../frontend/app/lib/documents/documentExport.ts",import.meta.url),"utf8");assert.match(exp,/createMathElement\(doc,block.formula\)/);
});
