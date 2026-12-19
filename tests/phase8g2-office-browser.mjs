/** Optional real-browser model test (no framework build). Run with Node 24,
 * Playwright and Chromium available. Serves stripped local TS modules only. */
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes,createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import path from "node:path";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const dir=fileURLToPath(new URL("../frontend/app/lib/documents/",import.meta.url));
const fixtures=fileURLToPath(new URL("./fixtures/question-import/",import.meta.url));
const server=createServer((req,res)=>{
 try{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/"){res.writeHead(200,{"Content-Type":"text/html"});res.end("<!doctype html><title>Question import verification</title>");return;}
  if(url.pathname.startsWith("/modules/")){
   const file=url.pathname.slice(9);if(!/^[A-Za-z0-9_-]+(?:\.ts)?$/.test(file))throw Error("bad path");
   const source=readFileSync(path.join(dir,file.endsWith(".ts")?file:file+".ts"),"utf8");
   res.writeHead(200,{"Content-Type":"text/javascript"});res.end(stripTypeScriptTypes(source,{mode:"strip"}));return;
  }
  if(url.pathname.startsWith("/fixtures/")){
   const file=url.pathname.slice(10);if(!/^[\w.-]+$/.test(file))throw Error("bad path");
   res.writeHead(200,{"Content-Type":"application/octet-stream"});res.end(readFileSync(path.join(fixtures,file)));return;
  }
  res.writeHead(404);res.end();
 }catch(e){res.writeHead(500);res.end(String(e));}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:["--no-sandbox"]});
 const page=await browser.newPage();
 await page.goto("http://127.0.0.1:"+server.address().port);
 const result=await page.evaluate(async()=>{
  const api=await import("/modules/question-file-import.ts"),tables=await import("/modules/question-import-table.ts"),paste=await import("/modules/question-paste.ts");
  const load=async name=>{const raw=await (await fetch("/fixtures/"+name)).arrayBuffer();return api.readQuestionFile(new File([raw],name));};
  const doc=await load("questions.docx"),workbook=await load("questions.xlsx"),shared=await load("shared-strings.xlsx"),csv=await load("questions.csv"),text=await load("questions.txt");
  const docReview=paste.recognizeQuestionPaste(doc.text);
  const table=doc.tables[0],tableReview=tables.mapQuestionTable(table,tables.suggestQuestionColumns(table.rows[0].cells),1,1);
  const ws=workbook.tables[0],wsReview=tables.mapQuestionTable(ws,tables.suggestQuestionColumns(ws.rows[0].cells),1,ws.rows.length-1);
  const errors={};for(const name of ["forbidden-xml.docx","unsafe-path.docx"]){try{await load(name);}catch(e){errors[name]=e.message;}}
  return {doc,docReview,tableReview,workbook,wsReview,shared,csv,text,errors};
 });
 const q=result.docReview.sections.flatMap(s=>s.questions);assert.equal(q.length,2);assert.match(q[0].prompt,/Tɛiko — français/);assert.equal(q[0].marks,2);assert.equal(q[1].correctIndex,0);assert.ok(!result.doc.text.includes("DO_NOT_IMPORT_HIDDEN_WORD"));
 assert.equal(result.tableReview.sections[0].questions[0].answer,"PRIVATE_TABLE_MARKING");
 assert.equal(result.workbook.tables.length,2);assert.equal(result.workbook.tables[1].name,"Second sheet");assert.ok(!JSON.stringify(result.workbook).includes("DO_NOT_IMPORT_HIDDEN"));assert.ok(!JSON.stringify(result.workbook).includes("HIDDEN_COLUMN"));
 const w=result.wsReview.sections.flatMap(s=>s.questions);assert.equal(w[0].correctIndex,1);assert.equal(w[0].answer,"PRIVATE_KEY_EXPLANATION");assert.equal(w[1].marks,null);assert.ok(result.wsReview.unassigned.some(x=>x.reason.includes("Formula cell C3")));
 assert.deepEqual(result.shared.tables[0].rows[1],{line:4,cells:["Ɔyɛ","","True"]});assert.equal(result.csv.delimiter,";");assert.match(result.csv.tables[0].rows[1].cells[5],/Private\nmarking note/);assert.match(result.text.text,/Tɛiko — français/);
 assert.match(result.errors["forbidden-xml.docx"],/entity declarations/);assert.match(result.errors["unsafe-path.docx"],/Unsafe/);
 console.log("Browser verification passed: real DOCX and XLSX files, automatic Word lists, Word tables, visible-only spreadsheet extraction, shared strings, sparse cells, formulas held for review, Unicode TXT/CSV, and rejected unsafe archives.");
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
