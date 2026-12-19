/** Real headless browser verification; no Next application build or network.
 * Node 24 + Playwright + Chromium. Serve only local source modules and assets. */
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes,createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const dir=fileURLToPath(new URL("../frontend/app/lib/documents/",import.meta.url));
const pub=fileURLToPath(new URL("../frontend/public/",import.meta.url));
const fixtures=fileURLToPath(new URL("./fixtures/pdf-import/",import.meta.url));
const mime={".mjs":"text/javascript",".js":"text/javascript",".wasm":"application/wasm",".png":"image/png",".jpg":"image/jpeg",".pdf":"application/pdf"};
const requests=[];
const server=createServer((req,res)=>{
 try{
  const url=new URL(req.url,"http://localhost");requests.push(url.pathname);
  if(url.pathname==="/"){res.writeHead(200,{"Content-Type":"text/html"});res.end("<!doctype html><title>Question PDF import verification</title>");return;}
  if(url.pathname.startsWith("/modules/")){
   const file=url.pathname.slice(9);if(!/^[A-Za-z0-9_-]+(?:\.ts)?$/.test(file))throw Error("bad path");
   const source=readFileSync(path.join(dir,file.endsWith(".ts")?file:file+".ts"),"utf8");
   res.writeHead(200,{"Content-Type":"text/javascript"});res.end(stripTypeScriptTypes(source,{mode:"strip"}));return;
  }
  let file;
  if(/^\/fixtures\/[\w.-]+$/.test(url.pathname))file=path.join(fixtures,url.pathname.slice(10));
  else if(/^\/eleeveon-document-import\/[A-Za-z0-9_./-]+$/.test(url.pathname)&&!url.pathname.includes(".."))file=path.join(pub,url.pathname.slice(1));
  if(file){res.writeHead(200,{"Content-Type":mime[path.extname(file)]??"application/octet-stream"});res.end(readFileSync(file));return;}
  res.writeHead(404);res.end();
 }catch(e){res.writeHead(500);res.end(String(e));}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
const origin="http://127.0.0.1:"+server.address().port;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox"]});
 const context=await browser.newContext();const external=[];
 await context.route("**/*",route=>{const url=route.request().url();if(!url.startsWith(origin+"/")&&!url.startsWith("blob:")&&!url.startsWith("data:")){external.push(url);return route.abort();}return route.continue();});
 const page=await context.newPage();
 page.on("console",msg=>{if(msg.type()==="error")console.error("Browser console:",msg.text());});
 page.on("pageerror",error=>console.error("Browser page error:",error.message));
 await page.goto(origin);
 const result=await page.evaluate(async()=>{
  const api=await import("/modules/question-pdf-import.ts");
  const open=async name=>{const data=await (await fetch("/fixtures/"+name)).arrayBuffer();return api.openQuestionScan(new File([data],name));};
  const embedded=await open("embedded-text.pdf");
  const text=await api.extractQuestionPdfPages(embedded,[1,2]);const review=api.pdfReviewFromPages(text,true);
  const preview=await api.scanPreviewBlob(embedded,1,90);await embedded.close();
  const mixed=await open("mixed-scan.pdf");const mixedText=await api.extractQuestionPdfPages(mixed,[1,2]);
  const ocr=await api.recognizeQuestionScans(mixed,[2],0);await mixed.close();
  const scan=await open("scan.png");const imagePreview=await api.scanPreviewBlob(scan,1,0);const imageOcr=await api.recognizeQuestionScans(scan,[1],0);await scan.close();
  const jpg=await open("scan.jpg");const jpgPreview=await api.scanPreviewBlob(jpg,1,90);await jpg.close();
  const failures={};for(const name of ["locked.pdf","broken.pdf"])try{const s=await open(name);await s.close();}catch(e){failures[name]=e.message;}
  return {text,review,previewSize:preview.size,mixedText,ocr,imageOcr,imagePreviewSize:imagePreview.size,jpgPreviewSize:jpgPreview.size,failures};
 });
 console.log(JSON.stringify({pages:result.text.map(p=>p.text),mixed:result.mixedText.map(p=>p.text),ocr:result.ocr,image:result.imageOcr,failures:result.failures},null,2));
 assert.match(result.text[0].text,/Ɛ and ɔ — français/);assert.match(result.text[0].text,/Which is a storage device\? \(2 marks\)/);
 assert.equal(result.review.sections.flatMap(s=>s.questions).length,3);assert.equal(result.review.sections[0].questions[0].correctIndex,1);
 assert.equal(result.mixedText[1].text,"");assert.match(result.mixedText[1].warnings.join(" "),/No extractable text/);
 for(const ocr of [result.ocr,result.imageOcr]){assert.match(ocr[0].text,/Which is a storage device\?/i);assert.match(ocr[0].text,/Flash drive/i);assert.ok(ocr[0].confidence>65);}
 assert.ok(result.previewSize>1000&&result.imagePreviewSize>1000&&result.jpgPreviewSize>1000);assert.match(result.failures["locked.pdf"],/password/i);assert.ok(result.failures["broken.pdf"]);
 assert.deepEqual(external,[]);
 assert.ok(requests.some(x=>x.endsWith("pdf.worker.min.mjs")));assert.ok(requests.some(x=>x.endsWith("tesseract-core-lstm.wasm")));assert.ok(requests.some(x=>x.endsWith("eng.traineddata.gz")));
 console.log("Real-browser verification passed: embedded Unicode text, mixed scan detection, rendered pages, local PDF/image OCR, locked or corrupt PDF rejection and no external requests.");
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
