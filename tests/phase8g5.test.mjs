import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {scanPageRange,scanTextStatus,assemblePdfPageText,scanImageDimensions,makeOcrPage,pdfReviewFromPages,extractQuestionPdfPages,openQuestionScan,recognizeQuestionScans,MAX_SCAN_FILE_BYTES} from "../frontend/app/lib/documents/question-pdf-import.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const fixture=name=>readFileSync(new URL("./fixtures/pdf-import/"+name,import.meta.url));
const item=(str,x,y,width=10,extra={})=>({str,width,height:10,transform:[10,0,0,10,x,y],...extra});
const pg=(page,text,warnings=[])=>({page,text,warnings,method:"pdf"});
test("PDF selection is bounded by page count and action range",()=>{
 assert.deepEqual(scanPageRange(12,3,6,5),[3,4,5,6]);
 for(const args of [[81,1,1,20],[4,0,2,4],[4,3,2,4],[4,1,5,20],[9,1,6,5],[9,1.5,2,5]])assert.throws(()=>scanPageRange(...args));
});
test("PDF text stream retains Unicode, adjacent glyphs, spaces and line breaks",()=>{
 const result=assemblePdfPageText([item("1. Ɛ",10,100,20),item("yɛ",30,100,10),item("français",45,100,50,{hasEOL:true}),item("A. ɔ",10,85,30)],1);
 assert.equal(result.text,"1. Ɛyɛ français\nA. ɔ");
 assert.equal(result.page,1);
});
test("image-only, low-text, non-linear and unmapped PDF text are flagged",()=>{
 assert.equal(scanTextStatus(""),"empty");
 assert.equal(scanTextStatus("A. ɔ"),"limited");
 assert.equal(scanTextStatus("This is a question with enough extractable text."),"text");
 assert.match(assemblePdfPageText([],2).warnings.join(" "),/No extractable text/);
 assert.match(assemblePdfPageText([item("Ɛ",0,10)],1).warnings.join(" "),/Little extractable/);
 assert.match(assemblePdfPageText([item("x",0,10,10,{transform:[0,10,-10,0,10,20]})],1).warnings.join(" "),/Reading order/);
 assert.match(assemblePdfPageText([item("x\ufffd",0,10)],1).warnings.join(" "),/Unmapped/);
});
test("PDF fragments have strict geometry, count and text limits",()=>{
 assert.throws(()=>assemblePdfPageText([item("x",0,0,10,{transform:[0,0,NaN,0,0,0]})],1),/geometry/);
 assert.throws(()=>assemblePdfPageText(Array(20001).fill(item("a",0,0)),1),/fragments/);
 assert.throws(()=>assemblePdfPageText([item("x".repeat(40001),0,0)],1),/much text/);
});
test("actual PNG and JPEG headers are checked before image decode",()=>{
 for(const [name,kind] of [["scan.png","png"],["scan.jpg","jpeg"]]){
  const info=scanImageDimensions(fixture(name));assert.equal(info.kind,kind);assert.ok(info.width>100&&info.height>100);
 }
 const oversize=Buffer.from(fixture("scan.png"));oversize.writeUInt32BE(15000,16);
 assert.throws(()=>scanImageDimensions(oversize),/16 megapixels/);
 assert.throws(()=>scanImageDimensions(Buffer.from("not an image")),/valid JPEG or PNG/);
});
test("OCR confidence is informational with an explicit English-model limitation",()=>{
 const result=makeOcrPage(1,"Ɛyɛ\r\nfrançais",NaN);
 assert.equal(result.confidence,0);assert.equal(result.text,"Ɛyɛ\nfrançais");
 assert.match(result.warnings.join(" "),/English print model/);assert.match(result.warnings.join(" "),/Low recognition confidence/);
 assert.equal(makeOcrPage(1,"text",105).confidence,100);
});
test("PDF review requires verification and preserves explicit marks, answers, page order and missing-page warnings",()=>{
 const pages=[pg(2,"2. Write a sentence. (3 marks)"),pg(1,"1. Pick one. (2 marks)\nA. First\nB. Second\nAnswer: B"),pg(3,"",["No extractable text"])];
 assert.throws(()=>pdfReviewFromPages(pages,false),/Review/);
 const result=pdfReviewFromPages(pages,true),q=result.sections.flatMap(s=>s.questions);
 assert.equal(q.length,2);assert.equal(q[0].correctIndex,1);assert.equal(q[0].marks,2);assert.equal(q[1].marks,3);
 assert.match(result.unassigned.map(i=>i.reason).join("\n"),/Page 3 has no transcribed text/);
 assert.match(result.unassigned[0].reason,/Diagrams and layout/);
});
test("empty, duplicate and oversized page transcriptions cannot enter question review",()=>{
 assert.throws(()=>pdfReviewFromPages([pg(1,"")],true),/No transcribed/);
 assert.throws(()=>pdfReviewFromPages([pg(1,"one"),pg(1,"two")],true),/Select page/);
 assert.throws(()=>pdfReviewFromPages([pg(1,"x".repeat(64001))],true),/64,000/);
});
test("PDF extraction checks range, reports progress, and rejects oversized aggregate",async()=>{
 const src={kind:"pdf",pageCount:3,readText:async n=>pg(n,"Page "+n)};
 const progress=[];
 assert.deepEqual(await extractQuestionPdfPages(src,[1,3],undefined,(n,total)=>progress.push([n,total])),[pg(1,"Page 1"),pg(3,"Page 3")]);
 assert.deepEqual(progress,[[1,2],[2,2]]);
 await assert.rejects(extractQuestionPdfPages(src,[1,1]),/PDF pages/);
 await assert.rejects(extractQuestionPdfPages({...src,readText:async n=>pg(n,"x".repeat(40000))},[1,2]),/64,000/);
});
test("cancelled or invalid local operations fail before starting engines",async()=>{
 const ac=new AbortController();ac.abort();
 const src={kind:"pdf",pageCount:3,readText:async()=>{throw Error("Never called");}};
 await assert.rejects(extractQuestionPdfPages(src,[1],ac.signal),{name:"AbortError"});
 await assert.rejects(recognizeQuestionScans(src,[1],0,ac.signal),{name:"AbortError"});
 await assert.rejects(openQuestionScan({name:"bad.exe",size:1}),/Choose a PDF/);
 await assert.rejects(openQuestionScan({name:"bad.pdf",size:MAX_SCAN_FILE_BYTES+1}),/15 MB/);
 await assert.rejects(openQuestionScan({name:"bad.pdf",size:3,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}),/valid PDF/);
});
test("local assets, licenses and human review are connected to the existing importer",()=>{
 const engine=read("frontend/app/lib/documents/question-pdf-import.ts");
 const ui=read("frontend/app/components/role-portals/documents/QuestionPdfImportPanel.tsx");
 const parent=read("frontend/app/components/role-portals/documents/QuestionPastePanel.tsx");
 assert.match(engine,/window.location.origin/);assert.match(engine,/isEvalSupported:false/);assert.match(engine,/workerBlobURL:false/);
 assert.match(engine,/createWorker\("eng",1/);assert.doesNotMatch(engine,/https?:\/\//);
 assert.match(ui,/I compared the selected page text with the originals/);assert.match(ui,/pdfReviewFromPages\(pages,verified\)/);assert.match(ui,/onChanged\(\)/);
 assert.match(parent,/QuestionPdfImportPanel onChanged=\{sourceChanged\} onReview=\{acceptReview\}/);
 for(const file of ["pdf/pdf.min.mjs","pdf/pdf.worker.min.mjs","pdf/LICENSE","ocr/tesseract.esm.min.js","ocr/worker.min.js","ocr/tesseract-core-lstm.js","ocr/tesseract-core-lstm.wasm","ocr/eng.traineddata.gz"]) assert.ok(existsSync(new URL("../frontend/public/eleeveon-document-import/"+file,import.meta.url)),file);
});
