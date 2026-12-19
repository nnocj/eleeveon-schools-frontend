import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {RICH_FORMAT_VERSION,validateRichDocument,richFromPlain,richPlainText,richRunText,formatRichSelection,patchRichSelection,replaceRichRunText,findRichText,replaceRichMatches,compactRuns} from "../frontend/app/lib/documents/rich-document.ts";
import {emptyFields,parseCommand,prepareDocument,documentFields,usesRichV2} from "../frontend/app/lib/documents/document-model.ts";
import {emptyQuestionSet,emptyQuestion,appendQuestion} from "../frontend/app/lib/documents/question-set.ts";
import {buildDocumentDocx,openDocumentPrint,documentPlainText} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const styled={font:"Noto Sans",size:16.5,color:"#1638A0",highlight:"#FDE68A"};
const paragraph={before:6,after:12,line:1.5,indent:24,firstLine:12};
const block=(id,text,style="paragraph",format=styled)=>({id,type:"text",style,align:"center",runs:[{text,marks:["bold"],format}],paragraph});
const source=(d)=>({title:"Typography",body:"",richContent:d,school:"Example School",branch:"Main",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test Paper"});
const doc=()=>validateRichDocument({version:1,blocks:[block("a","Ɛŋɔ é"),block("b","First","numbered"),block("c","Second","numbered"),block("d","Bullet","bullet"),block("e","Restart","numbered")]});
const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"teacher",teacherId:"t"};
const group={classId:"c",subjectId:"ga",kind:"test"};
const field={...emptyFields("test","term"),title:"Typography"};
const command=(fields,prev,version=2)=>parseCommand({id:prev?.id??randomUUID(),mutationId:randomUUID(),expectedVersion:prev?.version??0,group,operation:"save",fields,...(version===null?{}:{richFormatVersion:version})});
test("v1 remains byte-equivalent, advanced typography upgrades to v2 and canonicalizes colors",()=>{
 const legacy=richFromPlain("Ɛŋɔ é\nFrench français");
 assert.deepEqual(validateRichDocument(legacy),legacy);
 assert.equal(RICH_FORMAT_VERSION,5);
 const d=doc();assert.equal(d.version,2);assert.deepEqual(d.blocks[0].runs[0].format,styled);assert.deepEqual(d.blocks[0].paragraph,paragraph);
 const c=validateRichDocument({version:1,blocks:[block("a","A","paragraph",{color:"#aabbcc",foo:"ignored"})]});
 assert.deepEqual(c.blocks[0].runs[0].format,{color:"#AABBCC"});
 assert.deepEqual(validateRichDocument(d),d);
 assert.equal(richPlainText(d),"Ɛŋɔ é\n1. First\n2. Second\n• Bullet\n1. Restart");
 assert.equal(read("frontend/app/lib/documents/rich-document.ts"),read("backend/src/sync/documents/rich-document.ts"));
});
test("untrusted fonts, colour values, line and size values are rejected on the canonical path",()=>{
 for(const format of [{font:'Arial; color:red'},{size:Infinity},{size:73},{size:8.1},{color:"url(https://example.com)"},{highlight:"#fff"},{highlight:"<img>"}]){
  assert.throws(()=>validateRichDocument({version:2,blocks:[block("a","bad","paragraph",format)]}));
 }
 for(const pf of [{line:3},{before:-1},{indent:145},{firstLine:72.5},{after:"10"}]){
  assert.throws(()=>validateRichDocument({version:2,blocks:[{...block("a","bad"),paragraph:pf}]}));
 }
});
test("run formatting across boundaries preserves existing marks and untouched typography",()=>{
 const runs=[{text:"ab",marks:["bold"],format:{font:"Arial",color:"#123456"}},{text:"cd",marks:["italic"],format:{size:12}}];
 const changed=patchRichSelection(runs,1,3,{highlight:"#FFFF00"});
 assert.deepEqual(changed,[
  {text:"a",marks:["bold"],format:{font:"Arial",color:"#123456"}},
  {text:"b",marks:["bold"],format:{font:"Arial",color:"#123456",highlight:"#FFFF00"}},
  {text:"c",marks:["italic"],format:{size:12,highlight:"#FFFF00"}},
  {text:"d",marks:["italic"],format:{size:12}}]);
 const marked=formatRichSelection(changed,1,3,"underline");
 assert.equal(marked[1].format.color,"#123456");assert.equal(marked[2].format.size,12);
 assert.deepEqual(patchRichSelection(changed,1,3,{highlight:undefined}),runs);
 const cleared=patchRichSelection(changed,1,3,null);
 assert.deepEqual(cleared[1],{text:"b",marks:["bold"]});assert.deepEqual(cleared[2],{text:"c",marks:["italic"]});
 assert.equal(compactRuns([{text:"x",marks:[],format:{size:12}},{text:"y",marks:[],format:{size:14}}]).length,2);
});
test("native and WAK text replacement preserves style and supports explicit typing overrides",()=>{
 const runs=[{text:"a",marks:["bold"],format:{font:"Arial"}},{text:"ɛ́ɔ",marks:["italic"],format:{font:"Noto Sans",size:16}}];
 const changed=replaceRichRunText(runs,"aŋɔ",undefined,{start:1,end:3});
 assert.deepEqual(changed,[runs[0],{text:"ŋɔ",marks:["italic"],format:{font:"Noto Sans",size:16}}]);
 const typed=replaceRichRunText(runs,"aɛ́ɔ!",["underline"],{start:4,end:4},{size:22,color:"#FF0000"});
 assert.deepEqual(typed.at(-1),{text:"!",marks:["underline"],format:{size:22,color:"#FF0000"}});
 const defaultFont=replaceRichRunText(runs,"aɛ́ɔ!",undefined,{start:4,end:4},{});
 assert.equal(defaultFont.at(-1).format,undefined);
});
test("literal find/replace crosses run boundaries, respects case, leaves non-text blocks and untouched runs",()=>{
 const d=validateRichDocument({version:2,blocks:[{id:"a",type:"text",style:"paragraph",align:"left",runs:[{text:"Ɛ.",marks:["bold"],format:{size:14}},{text:"ŋ ɛ.ŋ a+b",marks:["italic"],format:{color:"#123456"}}]},{id:"t",type:"table",header:false,rows:[["ɛ.ŋ"]]}]});
 assert.deepEqual(findRichText(d,"ɛ.ŋ"),[{id:"a",start:0,end:3},{id:"a",start:4,end:7}]);
 assert.equal(findRichText(d,"ɛ.ŋ",true).length,1);assert.equal(findRichText(d,"a+b").length,1);
 const changed=replaceRichMatches(d,findRichText(d,"ɛ.ŋ"),"ɔŋ");
 assert.equal(richRunText(changed.blocks[0].runs),"ɔŋ ɔŋ a+b");
 assert.deepEqual(changed.blocks[0].runs[0],{text:"ɔŋ",marks:["bold"],format:{size:14}});
 assert.deepEqual(changed.blocks[1],d.blocks[1]);
 assert.throws(()=>replaceRichMatches(d,[{id:"a",start:0,end:3},{id:"a",start:2,end:4}],"x"),/selection/);
 assert.throws(()=>replaceRichMatches(richFromPlain("x".repeat(32000)),findRichText(richFromPlain("x".repeat(32000)),"x"),"xx"),/long/);
});
test("v2 documents persist through school records; older writers cannot strip nested or top-level formatting",()=>{
 const d=doc(),c=command({...field,richContent:d});
 const saved=prepareDocument(scope,"staff",c,undefined,1);
 assert.equal(usesRichV2(saved),true);assert.deepEqual(saved.richContent,d);
 const edited=prepareDocument(scope,"staff",command({...documentFields(saved),title:"Edit"},saved),saved,2);
 assert.deepEqual(edited.richContent,d);
 assert.throws(()=>prepareDocument(scope,"staff",command({...field,richContent:richFromPlain("plain")},saved,null),saved,3),/Update the app/);
 const set=emptyQuestionSet("s");const q={...emptyQuestion("q","theory"),prompt:d};
 const qset=appendQuestion(set,"s",q);
 const nested=prepareDocument(scope,"staff",command({...field,questionSet:qset}),undefined,1);
 assert.equal(usesRichV2(nested),true);
 assert.throws(()=>prepareDocument(scope,"staff",command({...field,questionSet:appendQuestion(set,"s",emptyQuestion("q","theory"))},nested,null),nested,2),/Update the app/);
 const downgraded=prepareDocument(scope,"staff",command({...field,richContent:richFromPlain("intentionally reset")},saved),saved,3);
 assert.equal(downgraded.richContent.version,1);
});
function unzip(buffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer),out={};let i=0;
 while(v.getUint32(i,true)===0x04034b50){const n=v.getUint16(i+26,true),extra=v.getUint16(i+28,true),len=v.getUint32(i+18,true),key=new TextDecoder().decode(b.slice(i+30,i+30+n)),start=i+30+n+extra;out[key]=new TextDecoder().decode(b.slice(start,start+len));i=start+len;}
 return out;
}
test("Word exports native typography, paragraph spacing and independent editable list sequences",()=>{
 const d=doc(),buf=buildDocumentDocx(source(d)),files=unzip(buf),xml=files["word/document.xml"],numbering=files["word/numbering.xml"];
 for(const x of ['w:ascii="Noto Sans"','w:sz w:val="33"','w:color w:val="1638A0"','w:fill="FDE68A"','w:before="120"','w:after="240"','w:line="360"','w:left="480"','w:firstLine="240"','Ɛŋɔ é','w:numId w:val="1"','w:numId w:val="2"','w:numId w:val="3"'])assert.ok(xml.includes(x),x);
 assert.equal((xml.match(/w:numId w:val="1"/g)||[]).length,2);
 assert.equal((numbering.match(/<w:num w:numId/g)||[]).length,3);
 assert.match(numbering,/w:numFmt w:val="decimal"/);assert.match(numbering,/w:numFmt w:val="bullet"/);
 assert.match(files["[Content_Types].xml"],/word\/numbering.xml/);
 assert.match(files["word/_rels/document.xml.rels"],/Target="numbering.xml"/);
 assert.ok(documentPlainText(source(d)).includes("1. Restart"));
 if(process.env.PHASE8C_DOCX)writeFileSync(process.env.PHASE8C_DOCX,Buffer.from(buf));
});
test("print rendering applies the validated style values using DOM properties, not injected HTML",()=>{
 const elements=[];
 class El{constructor(tag){this.tag=tag;this.style={};this.children=[];this.textContent="";elements.push(this);}appendChild(v){this.children.push(v);return v;}append(...v){this.children.push(...v);}}
 const doc={head:new El("head"),body:new El("body"),createElement:t=>new El(t),createTextNode:t=>({textContent:t}),querySelectorAll:()=>[]};
 doc.body.replaceChildren=(...args)=>doc.body.children=args;
 const win={document:doc,focus(){},print(){},close(){}};
 globalThis.window={open:()=>win};
 try{
  openDocumentPrint(source(docContent()),false);
  const text=elements.find(e=>e.tag==="span"&&e.textContent==="Ɛŋɔ é"),p=elements.find(e=>e.className==="rich-print-text");
  assert.equal(text.style.fontSize,"16.5pt");assert.equal(text.style.color,"#1638A0");assert.equal(text.style.backgroundColor,"#FDE68A");
  assert.equal(p.style.marginTop,"6pt");assert.equal(p.style.marginBottom,"12pt");assert.equal(p.style.lineHeight,"1.5");assert.equal(p.style.marginLeft,"24pt");assert.equal(p.style.textIndent,"12pt");
 }finally{delete globalThis.window;}
 function docContent(){return validateRichDocument({version:2,blocks:[block("x","Ɛŋɔ é")]});}
});
test("shared editor has working formatting controls and WAK selection/shortcut bindings",()=>{
 const ui=read("frontend/app/components/role-portals/documents/RichDocumentEditor.tsx"),wak=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
 for(const v of ["Font family","Font size","Text colour","Highlight colour","Line spacing","Before (pt)","After (pt)","Left indent (pt)","First line (pt)","Find next","Replace all","patchRichSelection","replaceRichMatches","bodySelect={pick}","onBodyFormat={format}"])assert.ok(ui.includes(v),v);
 assert.match(wak,/onBodyFormat\(mark,\{start,end\}\)/);
 assert.match(wak,/focusEdit\("body",\{value:body,selection:\{start,end\}\}\)/);
 assert.match(read("frontend/app/lib/documents/documentStore.ts"),/richFormatVersion:RICH_FORMAT_VERSION/);
});
