import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {parseDelimited,detectDelimiter,tableWidth,mapQuestionTable,suggestQuestionColumns,QUESTION_IMPORT_TEMPLATE,MAX_IMPORT_ROWS} from "../frontend/app/lib/documents/question-import-table.ts";
import {readQuestionFile,withQuestionDelimiter} from "../frontend/app/lib/documents/question-file-import.ts";
import {openOfficeArchive} from "../frontend/app/lib/documents/question-office-zip.ts";
import {recognizeQuestionPaste,appendReviewedPaste,pasteRowIssue} from "../frontend/app/lib/documents/question-paste.ts";
import {emptyQuestionSet} from "../frontend/app/lib/documents/question-set.ts";
import {documentPlainText,buildDocumentDocx} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const fixture=name=>readFileSync(new URL("./fixtures/question-import/"+name,import.meta.url));
const load=name=>{const data=fixture(name);return readQuestionFile(new File([data],name));};
const table=(text,d=",")=>({id:"t",name:"Table",rows:parseDelimited(text,d),warnings:[]});
const questions=r=>r.sections.flatMap(s=>s.questions);
const map=(t,fields=suggestQuestionColumns(t.rows[0].cells),start=1,end=t.rows.length-1)=>mapQuestionTable(t,fields,start,end);
// Browser DOMParser is intentionally not a server dependency. The test
// supplies a narrow DOM-compatible adapter backed by Python's standard
// XML parser. Real archive decompression, relationships and extraction
// logic run unchanged. Optional browser script tests native DOMParser.
class TestElement{
 constructor(raw,parent=null){this.localName=raw.tag;this.parentElement=parent;this.attributes=raw.attrs.map(([localName,value])=>({localName,value}));this.textContent=raw.text;this.children=raw.children.map(c=>new TestElement(c,this));}
 getElementsByTagNameNS(ns,name){return this.children.flatMap(c=>[...(c.localName===name?[c]:[]),...c.getElementsByTagNameNS(ns,name)]);}
}
globalThis.DOMParser=class{
 parseFromString(s){
  const script="import sys,json,xml.etree.ElementTree as E\nlocal=lambda s:s.rsplit('}',1)[-1]\ndef node(e):\n return {'tag':local(e.tag),'attrs':[[local(k),v] for k,v in e.attrib.items()],'text':''.join(e.itertext()),'children':[node(c) for c in e]}\nprint(json.dumps(node(E.fromstring(sys.stdin.read())),ensure_ascii=False))";
  const out=spawnSync("python3",["-c",script],{input:s,encoding:"utf8",maxBuffer:32*1024*1024});
  if(out.status!==0||out.error)return {documentElement:new TestElement({tag:"parsererror",attrs:[],text:"",children:[]}),getElementsByTagName:()=>[{}]};
  return {documentElement:new TestElement(JSON.parse(out.stdout)),getElementsByTagName:()=>[]};
 }
};
test("CSV quoted fields, embedded delimiters, newlines, escaped quotes and physical rows",()=>{
 const r=parseDelimited('Question;Answer\r\n"Ɛ; ɔ";"Line 1\r\nLine ""2"""\r\nLast;Yes\r\n',";");
 assert.deepEqual(r,[{line:1,cells:["Question","Answer"]},{line:2,cells:["Ɛ; ɔ",'Line 1\nLine "2"']},{line:4,cells:["Last","Yes"]}]);
 assert.equal(detectDelimiter("Question;Marks\nTest;2"),";");
 assert.equal(detectDelimiter("Question\tMarks\nTest\t2"),"\t");
 assert.throws(()=>parseDelimited('Q,A\n"unclosed',","),/Unclosed/);
 assert.throws(()=>parseDelimited('Q,A\n"closed"x,yes',","),/Unexpected/);
});
test("CSV limits reject too many rows, columns or source characters rather than truncate",()=>{
 assert.throws(()=>parseDelimited("x\n".repeat(MAX_IMPORT_ROWS+1),","),/500/);
 assert.throws(()=>parseDelimited(Array(49).fill("a").join(","),","),/48/);
 assert.throws(()=>parseDelimited("a".repeat(200001),","),/200,000/);
});
test("CSV template maps standard headers, Unicode, marks, types, sections, private answers and topic",()=>{
 const r=map(table(QUESTION_IMPORT_TEMPLATE));const q=questions(r);
 assert.equal(q.length,2);assert.equal(q[0].correctIndex,1);assert.equal(q[0].marks,2);assert.equal(q[0].type,"multiple_choice");assert.equal(q[1].type,"short_answer");assert.equal(q[1].topic,"Computing");assert.equal(q[1].answer,"Accept any appropriate use.");assert.equal(r.sections[1].title,"Section B");
 assert.equal(tableWidth(table(QUESTION_IMPORT_TEMPLATE)),13);
});
test("header alias suggestions are unambiguous and explicit mapping permits custom order and range",()=>{
 assert.deepEqual(suggestQuestionColumns(["Question","Question","Correct answer","Answer notes"]),{correct:2,answer:3});
 const t=table("M,K,STEM,Choices 3,Choices 1,Private\n1,C,Nii Tɛiko,Twi,Ga,PRIVATE\n2,A,Another,No,Yes,Note");
 const r=map(t,{marks:0,correct:1,prompt:2,optionC:3,optionA:4,answer:5},1,1),q=questions(r)[0];
 assert.deepEqual(q.options,["Ga","Twi"]);assert.deepEqual(q.sourceLabels,["A","C"]);assert.equal(q.correctIndex,1);assert.equal(q.answer,"PRIVATE");assert.equal(q.prompt,"Nii Tɛiko");assert.equal(q.line,2);
 assert.throws(()=>map(t,{prompt:2,answer:2}),/only one field/);assert.throws(()=>map(t,{marks:0}),/Map a column/);
 assert.throws(()=>map(t,{prompt:2},-1,1),/range/);assert.throws(()=>map(t,{prompt:99}),/Invalid column/);
});
test("mapped answer notes never set guessed correct choices, ambiguous keys remain private",()=>{
 const r=map(table("Question,Marks,Type,Option A,Option B,Correct answer,Answer notes\nPick,2,MCQ,B,Red,B,PRIVATE\nNext,1,MCQ,2+2,3,2-2,SECRET\nThird,1,MCQ,Blue,Red,,A"));
 const q=questions(r);
 assert.deepEqual(q.map(v=>v.correctIndex),[null,null,null]);
 assert.match(q[0].answer,/PRIVATE\nOriginal correct answer: B/);assert.match(q[1].answer,/2-2/);assert.equal(q[2].answer,"A");
});
test("explicit true/false mapping respects swapped source choice labels",()=>{
 const r=map(table("Question,Type,Marks,Option A,Option B,Correct answer\nA fact,True/False,1,False,True,A"));
 assert.equal(questions(r)[0].correctIndex,1);assert.equal(questions(r)[0].type,"true_false");
});
test("unknown types, invalid marks, blank prompts, unused values and conflicting instructions remain reviewable",()=>{
 const t=table("Question,Type,Marks,Section,Section instructions,Option A,Answer,Ignore\nFirst,Unusual,bad,A,First,Yes,No,Unmapped\nSecond,Theory,3,A,Conflict,Red,SECRET,Other\n,Theory,2,B,,Blue,PRIVATE,Empty prompt");
 const r=map(t),q=questions(r);
 assert.equal(q[0].marks,null);assert.ok(q[0].warnings.some(x=>x.includes("Unknown")));assert.equal(q[1].type,"theory");assert.equal(q[1].answer,"SECRET");assert.equal(r.sections[0].instructions,"First");
 assert.ok(r.unassigned.some(x=>x.reason.includes("Conflicting")));assert.ok(r.unassigned.some(x=>x.reason.includes("no mapped question")));assert.ok(r.unassigned.some(x=>x.reason.includes("Unmapped")));assert.ok(r.unassigned.some(x=>x.reason.includes("choice cells")));
});
test("100-question and 12-section bounds are enforced for selected rows",()=>{
 const t=table("Question,Marks\n"+Array.from({length:101},(_,i)=>"Question "+i+",1").join("\n"));
 assert.throws(()=>map(t),/100/);assert.equal(questions(map(t,undefined,1,100)).length,100);
 const s=table("Question,Marks,Section\n"+Array.from({length:13},(_,i)=>"Question "+i+",1,Section "+i).join("\n"));
 assert.throws(()=>map(s),/12/);
});
test("mapped selected rows insert atomically, retain topic, and hide marking notes from student text and Word",()=>{
 const r=map(table("Question,Marks,Type,Option A,Option B,Correct answer,Answer notes,Topic\nChoose,2,MCQ,Ga,Twi,B,PRIVATE_KEY,Languages\nInvalid,,Theory,,,PRIVATE,SECRET,Computing")),q=questions(r),set=emptyQuestionSet("s");
 let seq=0;const id=()=>String(++seq);
 assert.throws(()=>appendReviewedPaste(set,r.sections,new Set(q.map(v=>v.id)),"current_section","s",id),/marks/);
 const result=appendReviewedPaste(set,r.sections,new Set([q[0].id]),"current_section","s",id).set;
 assert.equal(result.sections[0].questions[0].topic,"Languages");assert.equal(set.sections[0].questions.length,0);
 const source={title:"Test",body:"",questionSet:result,school:"School",branch:"Branch",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test"};
 assert.ok(!documentPlainText({...source,questionAudience:"student"}).includes("PRIVATE_KEY"));assert.match(documentPlainText({...source,questionAudience:"key"}),/PRIVATE_KEY/);
 assert.ok(!new TextDecoder().decode(new Uint8Array(buildDocumentDocx({...source,questionAudience:"student"}))).includes("PRIVATE_KEY"));
 assert.ok(pasteRowIssue(q[1]));
});
test("real Office ZIP archive decompresses and rejects invalid sizes, path traversal and checksum mismatch",async()=>{
 const doc=fixture("questions.docx"),buf=doc.buffer.slice(doc.byteOffset,doc.byteOffset+doc.byteLength);
 const zip=openOfficeArchive(buf);assert.ok(zip.has("word/document.xml"));assert.match(await zip.text("word/document.xml"),/Tɛiko/);
 assert.throws(()=>openOfficeArchive(new ArrayBuffer(12)),/valid Office/);
 await assert.rejects(load("unsafe-path.docx"),/Unsafe Office/);
 const broken=buf.slice(0),u=new Uint8Array(broken),d=new DataView(broken);
 let end=u.length-22;while(d.getUint32(end,true)!==0x06054b50)end--;
 let pos=d.getUint32(end+16,true);
 while(pos<end){const nl=d.getUint16(pos+28,true),name=new TextDecoder().decode(u.slice(pos+46,pos+46+nl));if(name==="word/document.xml"){const local=d.getUint32(pos+42,true);d.setUint32(pos+16,123,true);d.setUint32(local+14,123,true);break;}pos+=46+nl+d.getUint16(pos+30,true)+d.getUint16(pos+32,true);}
 await assert.rejects(openOfficeArchive(broken).read("word/document.xml"),/checksum/);
});
test("real DOCX automatic list numbering, table mapping, Unicode, and direct hidden runs",async()=>{
 const doc=await load("questions.docx");assert.equal(doc.kind,"word");assert.equal(doc.tables.length,1);assert.ok(!doc.text.includes("DO_NOT_IMPORT_HIDDEN_WORD"));
 const r=recognizeQuestionPaste(doc.text),q=questions(r);assert.equal(q.length,2);assert.match(q[0].prompt,/Tɛiko — français/);assert.equal(q[0].marks,2);assert.equal(q[1].correctIndex,0);
 const tableReview=map(doc.tables[0]);assert.equal(questions(tableReview)[0].answer,"PRIVATE_TABLE_MARKING");assert.equal(questions(tableReview)[0].topic,"Language");
 const row=questions(tableReview)[0];assert.ok(row.promptRich.blocks[0].runs[0].marks.includes("bold"));
 let seq=0;const set=emptyQuestionSet("s"),makeId=()=>"r"+(++seq),selected=new Set([row.id]);
 const kept=appendReviewedPaste(set,tableReview.sections,selected,"current_section","s",makeId).set.sections[0].questions[0];
 assert.ok(kept.prompt.blocks[0].runs[0].marks.includes("bold"));
 row.prompt="Edited prompt";const edited=appendReviewedPaste(set,tableReview.sections,selected,"current_section","s",makeId).set.sections[0].questions[0];
 assert.deepEqual(edited.prompt.blocks[0].runs[0].marks,[]);
 await assert.rejects(load("forbidden-xml.docx"),/entity declarations/);
});
test("real XLSX multiple sheets, hidden data omitted, formulas quarantined, sparse option positions preserved",async()=>{
 const workbook=await load("questions.xlsx");assert.equal(workbook.tables.length,2);assert.equal(workbook.tables[1].name,"Second sheet");assert.ok(!JSON.stringify(workbook).includes("DO_NOT_IMPORT_HIDDEN"));assert.ok(!JSON.stringify(workbook).includes("HIDDEN_COLUMN"));
 const review=map(workbook.tables[0]),q=questions(review);assert.equal(q[0].correctIndex,1);assert.equal(q[0].answer,"PRIVATE_KEY_EXPLANATION");assert.equal(q[1].marks,null);assert.ok(review.unassigned.some(x=>x.reason.includes("Formula cell C3")));
 assert.equal(questions(map(workbook.tables[1]))[0].answer,"4");
});
test("shared strings, rich text runs, sparse cells, boolean scalar and actual source row index",async()=>{
 const src=await load("shared-strings.xlsx");assert.deepEqual(src.tables[0].rows[1],{line:4,cells:["Ɔyɛ","","True"]});assert.ok(!JSON.stringify(src).includes("PHONETIC_IGNORE"));
});
test("real CSV and UTF-16 BOM TXT import locally with no loss of languages; file rejection and delimiter correction",async()=>{
 const csv=await load("questions.csv"),txt=await load("questions.txt");assert.equal(csv.delimiter,";");assert.match(csv.tables[0].rows[1].cells[5],/Private\nmarking note/);assert.match(txt.text,/Tɛiko — français/);
 assert.equal(withQuestionDelimiter(csv,";").tables[0].rows.length,2);
 await assert.rejects(readQuestionFile(new File(["x"],"legacy.xls")),/Choose a DOCX/);
 await assert.rejects(readQuestionFile(new File([new Uint8Array([0xff,0x81])],"bad.txt")),/Unicode/);
 await assert.rejects(readQuestionFile(new File([new Uint8Array(5*1024*1024+1)],"large.docx")),/5 MB/);
});
test("import uses shared explicit review gate and keeps original source available",()=>{
 const file=read("frontend/app/components/role-portals/documents/QuestionFileImportPanel.tsx"),panel=read("frontend/app/components/role-portals/documents/QuestionPastePanel.tsx"),lib=read("frontend/app/lib/documents/question-file-import.ts");
 assert.match(file,/mapQuestionTable\(table,mapping,from,to\)/);assert.match(file,/onReview\(\{\.\.\.result,unassigned:/);assert.match(file,/type="file"/);assert.match(panel,/QuestionFileImportPanel onChanged=\{sourceChanged\} onReview=\{acceptReview\}/);assert.match(panel,/!dirty&&ack&&chosen.length>0/);
 assert.doesNotMatch(file+lib,/fetch\(|indexedDB|localStorage/);assert.match(file,/generation.current===token/);
});
