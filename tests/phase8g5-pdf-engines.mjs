/** Optional engine fixture verification, without a Next build or browser.
 * Requires installed pdfjs-dist, @napi-rs/canvas, tesseract.js. Uses the
 * exact vendored PDF bundle and local OCR language model. Node Tesseract
 * runs its own platform worker; browser worker verification is separate. */
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
import {assemblePdfPageText,pdfReviewFromPages,makeOcrPage} from "../frontend/app/lib/documents/question-pdf-import.ts";
const require=createRequire(import.meta.url),{DOMMatrix,ImageData,Path2D,createCanvas}=require("@napi-rs/canvas");
Object.assign(globalThis,{DOMMatrix,ImageData,Path2D});
const root=fileURLToPath(new URL("../frontend/public/eleeveon-document-import/",import.meta.url));
const fixtures=fileURLToPath(new URL("./fixtures/pdf-import/",import.meta.url));
const pdf=await import(pathToFileURL(path.join(root,"pdf/pdf.min.mjs")).href);
pdf.GlobalWorkerOptions.workerSrc=pathToFileURL(path.join(root,"pdf/pdf.worker.min.mjs")).href;
const open=name=>pdf.getDocument({data:new Uint8Array(readFileSync(path.join(fixtures,name))),standardFontDataUrl:path.join(root,"pdf/standard_fonts/"),cMapUrl:path.join(root,"pdf/cmaps/"),cMapPacked:true,wasmUrl:path.join(root,"pdf/wasm/"),useWorkerFetch:false,isEvalSupported:false,enableXfa:false,stopAtErrors:true});
let task=open("embedded-text.pdf"),doc=await task.promise;
const pages=[];
for(let n=1;n<=doc.numPages;n++){const p=await doc.getPage(n),content=await p.getTextContent();pages.push(assemblePdfPageText(content.items,n));p.cleanup();}
await task.destroy();
assert.match(pages[0].text,/Ɛ and ɔ — français/);assert.match(pages[0].text,/Which is a storage device\? \(2 marks\)/);
const review=pdfReviewFromPages(pages,true);assert.equal(review.sections.flatMap(s=>s.questions).length,3);assert.equal(review.sections[0].questions[0].correctIndex,1);
task=open("mixed-scan.pdf");doc=await task.promise;const scanned=await doc.getPage(2),scan=assemblePdfPageText((await scanned.getTextContent()).items,2);assert.equal(scan.text,"");assert.match(scan.warnings.join(" "),/No extractable text/);
const viewport=scanned.getViewport({scale:2.5}),raster=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
await scanned.render({canvas:raster,canvasContext:raster.getContext("2d"),viewport,annotationMode:0}).promise;
await task.destroy();
const tesseract=require("tesseract.js");
let worker;
try{
 worker=await tesseract.createWorker("eng",1,{langPath:path.join(root,"ocr"),gzip:true,cacheMethod:"none",logger:()=>{}});
 for(const image of [raster.toBuffer("image/png"),path.join(fixtures,"scan.png")]){
  const {data}=await worker.recognize(image);const result=makeOcrPage(1,data.text,data.confidence);
  console.log(result.text,"confidence",result.confidence);assert.match(result.text,/Which is a storage device\?/i);assert.match(result.text,/Flash drive/i);assert.ok(result.confidence>65);
 }
}finally{if(worker)await worker.terminate();}
for(const name of ["locked.pdf","broken.pdf"]){const t=open(name);try{await assert.rejects(t.promise);}finally{await t.destroy();}}
console.log("Local engine verification passed: embedded Unicode, answer parsing, scanned-page detection/rendering, real English OCR for scanned PDF/image, encrypted/corrupt rejection.");
