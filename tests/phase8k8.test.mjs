import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const lib=path=>import(pathToFileURL(resolve(root,"app/lib/documents",path)).href);
const {paragraphFlow,flowPoint,flowLocalRange,flowTextDiff,replaceFlowText,selectedFlowEntries,markFlowRange,typographyFlowRange,mapFlowParagraphs,commandFlow}=await lib("rich-paragraph-flow.ts");
const {validateRichDocument,richRunText,MAX_RICH_BLOCKS}=await lib("rich-document.ts");
const {composeWakText,deleteWakGrapheme}=await lib("wak1.ts");
const {buildDocumentDocx}=await lib("documentExport.ts");
const p=(id,text,style="paragraph",marks=[],extra={})=>({type:"text",id,style,align:"left",runs:[{text,marks}],...extra});
const table={id:"table-1",type:"table",header:false,rows:[["unchanged"]]};
const doc=(...blocks)=>validateRichDocument({version:1,blocks});
const texts=d=>d.blocks.filter(b=>b.type==="text").map(b=>richRunText(b.runs));
const range=(start,end=start)=>({start,end});
let count=0;
const id=()=>"created-"+ ++count;
test("contiguous text is one UTF-16 flow; tables are hard boundaries",()=>{
 const d=doc(p("a","abc"),p("b",""),p("c","ɔ̃́\nfin"),table,p("d","later"));
 const f=paragraphFlow(d,"b");assert.equal(f.id,"a");assert.equal(f.text,"abc\n\nɔ̃́\nfin");assert.equal(f.lastIndex,2);
 assert.equal(flowPoint(f,3).entry.block.id,"a");assert.equal(flowPoint(f,4).entry.block.id,"b");assert.equal(flowPoint(f,5).entry.block.id,"c");
 assert.deepEqual(flowLocalRange(f,"c",range(1,3)),range(6,8));assert.equal(paragraphFlow(d,"table-1"),undefined);assert.equal(paragraphFlow(d,"d").text,"later");
});
test("multiline paste creates editable paragraphs, keeps heading and run formatting",()=>{
 const d=doc(p("a","Title","heading1",["bold"]),p("b","Tail","paragraph",["italic"]));
 const f=paragraphFlow(d,"a"),r=replaceFlowText(d,f,range(3), "ɛ\r\nɔ\nŋ",id);
 assert.deepEqual(texts(r.document),["Titɛ","ɔ","ŋle","Tail"]);assert.equal(r.document.blocks[1].style,"paragraph");assert.equal(r.document.blocks[2].style,"paragraph");
 assert.deepEqual(r.document.blocks[2].runs[0].marks,["bold"]);assert.equal(r.caret.start,1);assert.deepEqual(texts(d),["Title","Tail"]);
});
test("selection across paragraphs cuts without altering non-text objects",()=>{
 const d=doc(p("a","first","paragraph",["bold"]),p("b","middle"),p("c","last","paragraph",["italic"]),table,p("d","elsewhere"));
 const f=paragraphFlow(d,"a"),r=replaceFlowText(d,f,range(2,15),"",id);
 assert.deepEqual(texts(r.document),["fist","elsewhere"]);
 assert.deepEqual(r.document.blocks[0].runs.map(x=>x.marks),[["bold"],["italic"]]);assert.deepEqual(r.document.blocks[1],table);assert.equal(r.caret.start,2);
});
test("paste across a selection retains outside paragraph identities and styles",()=>{
 const d=doc(p("a","alpha","heading1"),p("b","omega","bullet",["italic"],{paragraph:{indent:18}}));
 const r=replaceFlowText(d,paragraphFlow(d,"a"),range(2,8),"one\ntwo",id);
 assert.deepEqual(texts(r.document),["alone","twoega"]);assert.equal(r.document.blocks[1].id,"b");assert.equal(r.document.blocks[1].style,"bullet");assert.equal(r.document.blocks[1].paragraph.indent,18);
});
test("soft break stays within its paragraph and merges selected text correctly",()=>{
 const d=doc(p("a","abc"),p("b","def"));const r=commandFlow(d,paragraphFlow(d,"a"),range(2,5),"soft-break",id,{});
 assert.deepEqual(texts(r.document),["ab\nef"]);assert.equal(r.caret.start,3);
});
test("enter and boundary deletion split and merge with intact formatting",()=>{
 const d=doc(p("a","abc"),p("b","def","paragraph",["italic"]));let r=commandFlow(d,paragraphFlow(d,"a"),range(4),"backspace",id,{});
 assert.deepEqual(texts(r.document),["abcdef"]);assert.equal(r.caret.start,3);assert.deepEqual(r.document.blocks[0].runs[1].marks,["italic"]);
 r=commandFlow(r.document,paragraphFlow(r.document,"a"),range(3),"enter",id,{});assert.deepEqual(texts(r.document),["abc","def"]);
});
test("cross-paragraph mixed bold selection toggles uniformly, leaves untouched runs",()=>{
 const d=doc(p("a","abc","paragraph",["bold"]),p("b","def"));
 let r=markFlowRange(d,paragraphFlow(d,"a"),range(1,6),"bold");
 assert.deepEqual(r.blocks[0].runs,[{text:"abc",marks:["bold"]}]);
 assert.deepEqual(r.blocks[1].runs,[{text:"de",marks:["bold"]},{text:"f",marks:[]}]);
 r=markFlowRange(r,paragraphFlow(r,"a"),range(1,6),"bold");assert.deepEqual(r.blocks[0].runs,[{text:"a",marks:["bold"]},{text:"bc",marks:[]}]);assert.deepEqual(r.blocks[1].runs,[{text:"def",marks:[]}]);
});
test("multi-paragraph font, colour, paragraph spacing and alignment",()=>{
 const d=doc(p("a","abc"),p("b","def"),p("c","ghi"));
 let r=typographyFlowRange(d,paragraphFlow(d,"a"),range(2,6),{font:"Arial",size:16,color:"#123456"});
 assert.equal(r.blocks[0].runs[1].format.size,16);assert.equal(r.blocks[1].runs[0].format.color,"#123456");assert.equal(r.blocks[2].runs[0].format,undefined);
 r=mapFlowParagraphs(r,paragraphFlow(r,"a"),range(0,8),b=>({...b,align:"center",paragraph:{line:1.5}}));assert.deepEqual(r.blocks.map(b=>b.align),["center","center","left"]);
 assert.deepEqual(selectedFlowEntries(paragraphFlow(r,"a"),range(0,4)).map(e=>e.block.id),["a"]);
});
test("multi-paragraph list toggle and indentation retain all text",()=>{
 const d=doc(p("a","abc","bullet"),p("b","def"),table);
 let r=commandFlow(d,paragraphFlow(d,"a"),range(0,7),"bullet",id,{}).document;
 assert.deepEqual(r.blocks.slice(0,2).map(b=>b.style),["bullet","bullet"]);
 r=commandFlow(r,paragraphFlow(r,"a"),range(0,7),"list-indent",id,{}).document;
 assert.deepEqual(r.blocks.slice(0,2).map(b=>b.paragraph.indent),[18,18]);
 r=commandFlow(r,paragraphFlow(r,"a"),range(0,7),"bullet",id,{}).document;
 assert.deepEqual(r.blocks.slice(0,2).map(b=>b.style),["paragraph","paragraph"]);assert.deepEqual(texts(r),["abc","def"]);
});
test("exact replacement and repeated letter backward/forward deletion",()=>{
 assert.deepEqual(flowTextDiff("aa\naa","aa\nɛa",range(3,4)),{range:range(3,4),text:"ɛ"});
 assert.deepEqual(flowTextDiff("aaa","aa",range(1),range(1)),{range:range(1,2),text:""});
 assert.deepEqual(flowTextDiff("aaa","aa",range(1),range(0)),{range:range(0,1),text:""});
 assert.deepEqual(flowTextDiff("a😀b","a😁b",range(4)),{range:range(1,3),text:"😁"});
});
test("WAK combinations, Unicode and grapheme deletion work across paragraph flow",()=>{
 const word=composeWakText(["acute"],"ɔ̃"),d=doc(p("a","one"),p("b","two"));
 const f=paragraphFlow(d,"a"),r=replaceFlowText(d,f,range(4),word,id);assert.equal(texts(r.document)[1],word+"two");
 const newFlow=paragraphFlow(r.document,"a"),cursor=4+word.length,next=deleteWakGrapheme(newFlow.text,range(cursor),"backward");
 const diff=flowTextDiff(newFlow.text,next.value,range(cursor),next.selection);const erased=replaceFlowText(r.document,newFlow,diff.range,diff.text,id);
 assert.deepEqual(texts(erased.document),["one","two"]);
});
test("structural limits reject a large multiline paste atomically",()=>{
 const d=doc(p("a","before"));
 assert.throws(()=>replaceFlowText(d,paragraphFlow(d,"a"),range(0),"x\n".repeat(MAX_RICH_BLOCKS),id));
 assert.deepEqual(texts(d),["before"]);
});
test("document state and previous selection remain reusable for undo and redo",()=>{
 const d=doc(p("a","line one"),p("b","line two"));const f=paragraphFlow(d,"a"),r=replaceFlowText(d,f,range(5,12),"new\ntext",id);
 assert.equal(paragraphFlow(d,"a").text,"line one\nline two");assert.equal(paragraphFlow(r.document,"a").text,"line new\ntexte two");
 assert.equal(flowPoint(f,12).entry.block.id,"b");
});
test("catalogue uses shared actions, default responsive views and themed record surfaces",()=>{
 const s=readFileSync(resolve(root,"app/components/role-portals/documents/DocumentsWorkspace.tsx"),"utf8");
 assert.match(s,/useRegisterBranchWorkspaceToolbar\("documentsWorkspace"/);assert.doesNotMatch(s,/className="docs-new"/);assert.doesNotMatch(s,/>Filter<\/button>/);
 assert.match(s,/viewOverride\?\?\(compact\?"cards":"table"\)/);assert.match(s,/view==="table"\?"Card View":"Table View"/);
 assert.match(s,/docs-record-table/);assert.match(s,/docs-record-grid\{grid-template-columns:minmax\(0,1fr\)!important/);assert.match(s,/var\(--card-bg,var\(--surface/);
 assert.match(s,/modal==="record"\?visible.find/);assert.match(s,/setModal\("drafts"\)/);assert.match(s,/toggleHandover\(\)/);
});
test("continuous editing integrates renderer, selection, history, native clipboard and WAK",()=>{
 const r=readFileSync(resolve(root,"app/components/role-portals/documents/RichDocumentEditor.tsx"),"utf8"),w=readFileSync(resolve(root,"app/components/role-portals/documents/WakDocumentEditor.tsx"),"utf8"),dom=readFileSync(resolve(root,"app/lib/documents/rich-inline-dom.ts"),"utf8");
 assert.match(r,/richParagraphs=\{flow\?\.entries.map/);assert.match(r,/markFlowRange\(documentRef.current/);assert.match(r,/next.flow&&pageMode&&!standardInput/);
 assert.match(w,/paintInlineParagraphs\(inlineRef.current,richParagraphs\)/);assert.match(w,/onCopy=/);assert.match(w,/onPaste=/);assert.match(w,/onBodyChange\(next.value,current.selection,next.selection\)===false/);
 assert.match(dom,/separator.hidden=true/);assert.match(dom,/separator.contentEditable="false"/);assert.match(dom,/return pointAt\(el,offset\)/);
});
test("Word download preserves actual paragraphs, marks and WAK characters after continuous paste",()=>{
 const d=doc(p("a","","numbered")),r=replaceFlowText(d,paragraphFlow(d,"a"),range(0),"ɛ̃́ Ghana\nɔ̀ Ga",id);
 const f=paragraphFlow(r.document,"a"),v=markFlowRange(r.document,f,range(0,f.text.length),"bold");
 const bytes=buildDocumentDocx({title:"Test",body:"",school:"School",branch:"Campus",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test Paper",richContent:v});
 const xml=new TextDecoder().decode(bytes);
 assert.match(xml,/ɛ̃́ Ghana/);assert.match(xml,/ɔ̀ Ga/);assert.match(xml,/w:numPr/);assert.match(xml,/w:b\//);
});
