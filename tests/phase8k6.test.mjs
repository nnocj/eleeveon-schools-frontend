import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=path=>import(pathToFileURL(resolve(root,"app/lib/documents",path)).href);
const {editRichParagraph,automaticListStyle}=await load("rich-paragraph-edit.ts");
const {richRunText,richPlainText,validateRichDocument,MAX_RICH_BLOCKS}=await load("rich-document.ts");
const {buildDocumentDocx}=await load("documentExport.ts");
const {emptyQuestionSet,emptyQuestion,appendQuestion,questionSetPlainText}=await load("question-set.ts");
const paragraph=(id,text,style="paragraph",extra={})=>({type:"text",id,style,align:"left",runs:[{text,marks:[]}],...extra});
const document=(...blocks)=>validateRichDocument({version:5,blocks});
const edit=(doc,id,command,start,end=start,options={})=>editRichParagraph(doc,id,{start,end},command,()=>"new-"+doc.blocks.length,options);
const texts=doc=>doc.blocks.map(b=>b.type==="text"?richRunText(b.runs):b.type);
const block=(r,i=0)=>r.document.blocks[i];

test("splitting a paragraph preserves both formatted runs and paragraph formatting, without mutating the original",()=>{
 const d=document(paragraph("a","", "paragraph",{runs:[{text:"Ga ɛ",marks:["bold"],format:{size:14}},{text:" ɔ French",marks:["italic"],format:{font:"Noto Sans"}}],paragraph:{indent:18,line:1.5}}));
 const before=JSON.stringify(d),r=edit(d,"a","enter",5);
 assert.deepEqual(texts(r.document),["Ga ɛ ","ɔ French"]);
 assert.deepEqual(block(r).runs[0].marks,["bold"]);
 assert.equal(block(r,1).runs[0].format.font,"Noto Sans");
 assert.deepEqual(block(r,1).paragraph,{line:1.5,indent:18});
 assert.deepEqual(r.caret,{id:"new-1",start:0,end:0});
 assert.equal(JSON.stringify(d),before);
});
test("Enter replaces a selected text range while retaining the text on either side",()=>{
 const r=edit(document(paragraph("a","before REMOVE after")),"a","enter",7,13);
 assert.deepEqual(texts(r.document),["before "," after"]);
});
test("Enter after a heading starts normal writing",()=>{
 const r=edit(document(paragraph("a","Heading","heading1",{paragraph:{before:8}})),"a","enter",7);
 assert.equal(block(r,1).style,"paragraph");assert.equal(block(r,1).paragraph,undefined);
});
test("at the end of a paragraph typing marks and font carry into the new one",()=>{
 const r=edit(document(paragraph("a","ɛ")),"a","enter",1,1,{typing:{marks:["italic"],format:{size:13}}});
 assert.deepEqual(r.typing,{marks:["italic"],format:{size:13}});
});
test("soft line break preserves the paragraph and its list position",()=>{
 const d=document(paragraph("a","hello","numbered"),paragraph("b","next","numbered"));
 const r=edit(d,"a","soft-break",2);
 assert.deepEqual(texts(r.document),["he\nllo","next"]);assert.equal(r.document.blocks.length,2);
 assert.equal(richPlainText(r.document),"1. he\nllo\n2. next");assert.equal(r.caret.start,3);
});
test("unambiguous automatic list triggers and opt-out",()=>{
 for(const marker of ["-","*","•","1.","1)"]){
  const r=edit(document(paragraph("a",marker)),"a","space",marker.length);
  assert.equal(block(r).style,automaticListStyle(marker));assert.equal(richRunText(block(r).runs),"");
  assert.equal(r.caret.start,0);
 }
 for(const literal of ["2.","hello -","- ","1.2","-example"]){
  assert.equal(edit(document(paragraph("a",literal)),"a","space",literal.length),null);
 }
 assert.equal(edit(document(paragraph("a","-")),"a","space",1,1,{automaticLists:false}),null);
 assert.equal(edit(document(paragraph("a","-")),"a","space",0),null);
 assert.equal(edit(document(paragraph("a","-","heading1")),"a","space",1),null);
});
test("list continuation and empty-list exit produce one sequential list",()=>{
 let d=document(paragraph("a","item","numbered"));
 let r=edit(d,"a","enter",4);assert.equal(block(r,1).style,"numbered");
 r=edit(r.document,r.caret.id,"enter",0);assert.equal(block(r,1).style,"paragraph");
 assert.equal(r.document.blocks.length,2);assert.equal(richPlainText(r.document),"1. item\n");
});
test("list toggle, indentation caps, backspace and shift-tab leave content intact",()=>{
 let d=document(paragraph("a","item","paragraph",{paragraph:{line:2}}));
 let r=edit(d,"a","bullet",1);assert.equal(block(r).style,"bullet");
 r=edit(r.document,"a","list-indent",1);assert.equal(block(r).paragraph.indent,18);
 r=edit(r.document,"a","list-outdent",1);assert.equal(block(r).paragraph.indent,undefined);
 for(let n=0;n<8;n++)r=edit(r.document,"a","indent",1);
 assert.equal(block(r).paragraph.indent,144);assert.equal(edit(r.document,"a","list-indent",1),null);
 r=edit(r.document,"a","backspace",0);assert.equal(block(r).style,"paragraph");assert.equal(block(r).paragraph.indent,undefined);
 assert.equal(block(r).paragraph.line,2);assert.deepEqual(texts(r.document),["item"]);
 assert.equal(edit(r.document,"a","list-indent",1),null);
});
test("merge boundaries preserve adjacent runs, navigation crosses adjacent paragraphs without editing",()=>{
 const d=document(paragraph("a","ɛ", "paragraph",{runs:[{text:"ɛ",marks:["bold"]}]}),paragraph("b","ɔ","paragraph",{runs:[{text:"ɔ",marks:["italic"]}]}));
 const r=edit(d,"b","backspace",0);assert.deepEqual(texts(r.document),["ɛɔ"]);
 assert.deepEqual(block(r).runs.map(run=>run.marks),[["bold"],["italic"]]);assert.deepEqual(r.caret,{id:"a",start:1,end:1});
 assert.deepEqual(texts(edit(d,"a","delete",1).document),["ɛɔ"]);
 assert.equal(edit(d,"b","left",0).document,d);assert.equal(edit(d,"a","right",1).caret.id,"b");
 assert.equal(edit(d,"a","backspace",0),null);
});
test("non-text objects are neither merged nor traversed across",()=>{
 const d=document(paragraph("a","first"),{id:"table",type:"table",rows:[["data"]],header:false},paragraph("b","last"));
 assert.equal(edit(d,"a","delete",5),null);assert.equal(edit(d,"b","backspace",0),null);assert.equal(edit(d,"b","left",0),null);
});
test("safe limits and Unicode surrogate boundaries",()=>{
 const r=edit(document(paragraph("a","a😀ɛ")),"a","enter",2);
 assert.deepEqual(texts(r.document),["a","😀ɛ"]);
 const d=document(...Array.from({length:MAX_RICH_BLOCKS},(_,i)=>paragraph("p"+i,"x")));
 assert.throws(()=>edit(d,"p0","enter",1),/paragraph limit/);assert.equal(d.blocks.length,MAX_RICH_BLOCKS);
});
function zipEntries(buf){
 const bytes=new Uint8Array(buf),view=new DataView(buf),result={};let p=0;
 while(view.getUint32(p,true)===0x04034b50){
  const size=view.getUint32(p+18,true),nl=view.getUint16(p+26,true),extra=view.getUint16(p+28,true);
  const name=new TextDecoder().decode(bytes.slice(p+30,p+30+nl)),start=p+30+nl+extra;
  result[name]=new TextDecoder().decode(bytes.slice(start,start+size));p=start+size;
 }return result;
}
test("real Word export retains editable separate paragraphs, list numbering, indentation and soft breaks",()=>{
 const rich=document(paragraph("a","first\ncontinued","numbered",{paragraph:{indent:18}}),paragraph("b","second","numbered"),paragraph("c","ɛɔ é"),paragraph("d","bullet","bullet"));
 const parts=zipEntries(buildDocumentDocx({title:"List",body:"",school:"School",branch:"",className:"Basic 6",subjectName:"",period:"",documentType:"Lesson Note",richContent:rich}));
 const xml=parts["word/document.xml"],num=parts["word/numbering.xml"];
 assert.match(num,/w:numFmt w:val="decimal"/);assert.match(num,/w:numFmt w:val="bullet"/);
 assert.match(xml,/<w:numPr>/);assert.match(xml,/w:pos="720"/);assert.match(xml,/w:left="720" w:hanging="360"/);
 assert.match(xml,/first<\/w:t><w:br\/><w:t xml:space="preserve">continued/);
 assert.match(xml,/ɛɔ é/);
});
test("question export has separate question and list numbering without the private marking notes",()=>{
 const prompt=document(paragraph("a","First","numbered"),paragraph("b","Second","numbered"));
 const d=appendQuestion(emptyQuestionSet("s"),"s",{...emptyQuestion("q","short_answer"),prompt,answer:"PRIVATE-KEY"});
 const body=questionSetPlainText(d);
 assert.match(body,/Question 1[\s\S]*1\. First\n2\. Second/);assert.doesNotMatch(body,/PRIVATE-KEY/);
});
test("editor wiring includes native and WAK commands, history restoration, and list formatting in previews",()=>{
 const read=name=>readFileSync(resolve(root,"app/components/role-portals/documents",name),"utf8");
 const r=read("RichDocumentEditor.tsx"),w=read("WakDocumentEditor.tsx"),q=read("QuestionPromptPreview.tsx"),doc=readFileSync(resolve(root,"app/lib/documents/documentExport.ts"),"utf8");
 assert.match(r,/editRichParagraph\(documentRef.current/);assert.match(r,/focusSnapshot\(t,next.range,next.typing\)/);assert.match(r,/onBodyParagraphCommand=\{block.type==="text"\?paragraphCommand:undefined\}/);
 assert.match(w,/onBodyParagraphCommand\(command/);assert.match(w,/event\.inputType==="insertParagraph"/);assert.match(w,/event\.inputType==="insertLineBreak"/);assert.match(w,/runBodyParagraph\("enter"/);
 assert.match(q,/gridTemplateColumns/);assert.match(doc,/p.style.textIndent="-18pt"/);
});
