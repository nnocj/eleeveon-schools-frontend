"use client";
import React,{useEffect,useRef,useState} from "react";
import {PDF_SCAN_ACCEPT,MAX_PDF_TEXT_RANGE,MAX_PDF_OCR_RANGE,openQuestionScan,scanPageRange,scanTextStatus,extractQuestionPdfPages,recognizeQuestionScans,scanPreviewBlob,pdfReviewFromPages,type QuestionScanSource,type SourcePageText,type ScanRotation} from "../../../lib/documents/question-pdf-import";
import {MAX_PASTE_CHARACTERS,type PasteResult} from "../../../lib/documents/question-paste";
type Props={onChanged:()=>void;onReview:(result:PasteResult)=>void};
const errorText=(e:unknown)=>e instanceof Error?e.message:"Could not read this source.";
const release=(s:QuestionScanSource|null)=>{if(s)void s.close().catch(()=>{});};
export default function QuestionPdfImportPanel({onChanged,onReview}:Props){
 const [source,setSource]=useState<QuestionScanSource|null>(null),[first,setFirst]=useState("1"),[last,setLast]=useState("1"),[rotation,setRotation]=useState<ScanRotation>(0);
 const [pages,setPages]=useState<SourcePageText[]>([]),[verified,setVerified]=useState(false),[previewPage,setPreviewPage]=useState(1),[preview,setPreview]=useState<{url:string;page:number;rotation:ScanRotation}|null>(null);
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(""),[error,setError]=useState("");
 const alive=useRef(true),generation=useRef(0),sourceRef=useRef<QuestionScanSource|null>(null),controller=useRef<AbortController|null>(null);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;generation.current++;controller.current?.abort();release(sourceRef.current);sourceRef.current=null;};},[]);
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
 function current(token:number){return alive.current&&generation.current===token;}
 function start(message:string){
  controller.current?.abort();const next=new AbortController(),token=++generation.current;controller.current=next;
  setBusy(true);setProgress(message);setError("");return {token,signal:next.signal};
 }
 function finish(token:number){if(current(token)){controller.current=null;setBusy(false);setProgress("");}}
 function cancel(){generation.current++;controller.current?.abort();controller.current=null;setBusy(false);setProgress("");setError("Operation cancelled. Previous transcribed text is unchanged.");}
 function invalidate(){setVerified(false);onChanged();}
 async function choose(file:File){
  if(pages.length&&!window.confirm("Replace the current PDF/scan source and its unapplied transcription?"))return;
  const {token,signal}=start("Opening local file…");
  invalidate();release(sourceRef.current);sourceRef.current=null;setSource(null);setPreview(null);setPages([]);setFirst("1");setLast("1");setPreviewPage(1);setRotation(0);
  try{
   const next=await openQuestionScan(file,signal);
   if(!current(token)){release(next);return;}
   sourceRef.current=next;setSource(next);setLast(String(Math.min(next.pageCount,MAX_PDF_TEXT_RANGE)));
  }catch(e){if(current(token))setError(errorText(e));}
  finally{finish(token);}
 }
 const count=source?.pageCount??0;
 let range:number[]=[];let rangeError="";
 if(source){try{range=scanPageRange(count,Number(first),Number(last),MAX_PDF_TEXT_RANGE);}catch(e){rangeError=errorText(e);}}
 const chars=pages.map(p=>p.text).join("\n").length;
 function confirmReplace(){return !pages.length||window.confirm("Replace the current transcribed page text with the selected page range?");}
 async function read(mode:"pdf"|"ocr"|"manual"){
  if(!source||busy||!range.length||!confirmReplace())return;
  if(mode==="ocr"&&range.length>MAX_PDF_OCR_RANGE){setError("Choose up to "+MAX_PDF_OCR_RANGE+" pages for scan recognition.");return;}
  invalidate();setError("");
  if(mode==="manual"){setPages(range.map(page=>({page,text:"",method:"manual",warnings:["Manual transcription. Check against the original page."]})));setPreviewPage(range[0]);return;}
  const {token,signal}=start(mode==="pdf"?"Reading extractable PDF text…":"Preparing scan recognition…");
  try{
   const next=mode==="pdf"?await extractQuestionPdfPages(source,range,signal,(n,total)=>{if(current(token))setProgress("Extracting page "+n+" of "+total+"…");}):await recognizeQuestionScans(source,range,rotation,signal,status=>{if(current(token))setProgress(status);});
   if(current(token)){setPages(next);setPreviewPage(range[0]);setPreview(null);}
  }catch(e){if(current(token))setError(errorText(e));}
  finally{finish(token);}
 }
 async function replacePageWithOcr(page:number){
  if(!source||busy||!pages.some(p=>p.page===page)||!window.confirm("Replace the transcription for page "+page+" with English scan recognition? Other pages stay unchanged."))return;
  invalidate();const {token,signal}=start("Preparing page recognition…");
  try{const [next]=await recognizeQuestionScans(source,[page],rotation,signal,status=>{if(current(token))setProgress(status);});if(current(token))setPages(previous=>previous.map(p=>p.page===page?next:p));}
  catch(e){if(current(token))setError(errorText(e));}finally{finish(token);}
 }
 async function view(page:number){
  if(!source||busy)return;
  setPreviewPage(page);const {token,signal}=start("Rendering source page "+page+"…");
  try{const blob=await scanPreviewBlob(source,page,rotation,signal);if(current(token))setPreview({url:URL.createObjectURL(blob),page,rotation});}
  catch(e){if(current(token))setError(errorText(e));}finally{finish(token);}
 }
 function updatePage(page:number,text:string){invalidate();setPages(previous=>previous.map(p=>p.page===page?{...p,text}:p));setError("");}
 function review(){
  try{onReview(pdfReviewFromPages(pages,verified));setError("");}
  catch(e){setError(errorText(e));}
 }
 return <section className="question-pdf-import" aria-label="PDF and scan import">
  <style>{css}</style>
  <div className="question-toolbar"><label className="pdf-picker">Choose PDF or scan<input type="file" accept={PDF_SCAN_ACCEPT} disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void choose(file);}}/></label></div>
  <small className="question-muted">PDF, JPG or PNG · up to 15 MB. Text and page images are processed on this device. The first use may need to download the reader or recognition assets from Eleeveon; no source files are uploaded.</small>
  {source&&<div className="pdf-source-controls">
   <div className="question-toolbar"><strong className="pdf-name">{source.name} · {count} {count===1?"page":"pages"}</strong></div>
   {source.kind==="pdf"&&<div className="pdf-range"><label>From page<input type="number" disabled={busy} min={1} max={count} value={first} onChange={e=>setFirst(e.target.value)}/></label><label>Through page<input type="number" disabled={busy} min={1} max={count} value={last} onChange={e=>setLast(e.target.value)}/></label></div>}
   {!!rangeError&&<small role="alert">{rangeError}</small>}
   <div className="question-toolbar"><label className="pdf-inline">Rotate scan<select disabled={busy} value={rotation} onChange={e=>{setRotation(Number(e.target.value) as ScanRotation);setPreview(null);}}>{[0,90,180,270].map(n=><option key={n} value={n}>{n}°</option>)}</select></label></div>
   <div className="question-toolbar">
    {source.kind==="pdf"&&<button type="button" className="docs-primary" disabled={busy||!range.length} onClick={()=>void read("pdf")}>Extract PDF text</button>}
    <button type="button" disabled={busy||!range.length||range.length>MAX_PDF_OCR_RANGE} onClick={()=>void read("ocr")}>Recognize scanned pages (English)</button>
    <button type="button" disabled={busy||!range.length} onClick={()=>void read("manual")}>Transcribe manually</button>
   </div>
   <small className="question-muted">Text extraction reads embedded PDF text, not images. For image-only or mixed pages, use English scan recognition (up to five pages at a time), or transcribe manually. OCR may misread Ghanaian letters, French accents, handwriting, equations and layout.</small>
  </div>}
  {busy&&<div className="question-toolbar pdf-status" role="status"><strong>{progress}</strong><button type="button" onClick={cancel}>Cancel</button></div>}
  {error&&<p role="alert" className="question-status">{error}</p>}
  {source&&<div className="pdf-workarea">
   <div className="pdf-preview">
    <div className="question-toolbar"><strong>Original page</strong><label className="pdf-inline">Page<select value={previewPage} disabled={busy} onChange={e=>{setPreviewPage(Number(e.target.value));setPreview(null);}}>{Array.from({length:count},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label><button type="button" disabled={busy} onClick={()=>void view(previewPage)}>View page</button></div>
    {preview&&preview.page===previewPage&&preview.rotation===rotation?<img src={preview.url} alt={"Original page "+preview.page}/>:<p className="question-muted">View the page to check its wording, numbers and diagrams against the transcription.</p>}
   </div>
   <div className="pdf-text-pages">
    {pages.length>0?<><div className="question-toolbar"><strong>Editable text · {chars.toLocaleString()} characters</strong></div>
     {pages.map(p=><section className="pdf-page-text" key={p.page}>
      <div className="question-toolbar"><strong>Page {p.page} · {p.method==="ocr"?"OCR":p.method==="pdf"?"PDF text":"Manual"}{scanTextStatus(p.text)==="empty"?" · Empty":scanTextStatus(p.text)==="limited"?" · Little text":""}</strong><button type="button" disabled={busy} onClick={()=>void view(p.page)}>View original</button><button type="button" disabled={busy} onClick={()=>void replacePageWithOcr(p.page)}>OCR page</button></div>
      {p.confidence!==undefined&&<small className="question-muted">Original OCR confidence: {Math.round(p.confidence)}% (not a guarantee of correctness)</small>}
      {p.warnings.length>0&&<details open={scanTextStatus(p.text)!=="text"||p.method==="ocr"}><summary>Page notes</summary><ul>{p.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
      <label>Transcribed page text<textarea rows={8} disabled={busy} value={p.text} onChange={e=>updatePage(p.page,e.target.value)} placeholder="Type or paste the page text here. Include question numbers, choices and explicit marks."/></label>
     </section>)}
     {chars>MAX_PASTE_CHARACTERS&&<p role="alert">The selected text exceeds the 64,000-character review limit. Edit a smaller batch or select fewer pages.</p>}
     <label className="paste-checkbox"><input type="checkbox" disabled={busy} checked={verified} onChange={e=>setVerified(e.target.checked)}/>I compared the selected page text with the originals, including all questions, marks, options and answers. I understand that any empty page will contribute no questions, and diagrams need to be recreated.</label>
     <button type="button" className="docs-primary" disabled={busy||!verified||!pages.some(p=>p.text.trim())||chars>MAX_PASTE_CHARACTERS} onClick={review}>Review imported questions</button>
    </>:<p className="question-muted">Extract PDF text, recognize the scan or prepare a manual transcription to begin.</p>}
   </div>
  </div>}
 </section>;
}
const css=`
.question-pdf-import{min-width:0}.pdf-picker{flex:1;min-width:0;margin:0!important}.pdf-picker input{width:100%!important}.pdf-source-controls{margin-top:10px;padding:8px;border:1px solid var(--border,#d4dae3);border-radius:8px}.pdf-name{overflow-wrap:anywhere}.pdf-range{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;max-width:380px}.pdf-inline{display:flex!important;flex-direction:row!important;align-items:center;gap:6px;margin:0!important}.pdf-inline select{width:auto!important;min-width:65px}.pdf-status{padding:7px;background:color-mix(in srgb,var(--primary-color,#8a38cb) 9%,var(--surface,#fff));border-radius:7px}.pdf-workarea{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);align-items:start;gap:10px;margin:10px 0}.pdf-preview,.pdf-text-pages{min-width:0}.pdf-preview img{display:block;width:100%;height:auto;object-fit:contain;background:white;border:1px solid var(--border,#d4dae3);border-radius:6px}.pdf-page-text{border:1px solid var(--border,#d4dae3);padding:8px;border-radius:8px;margin:8px 0}.pdf-page-text textarea{font:inherit;white-space:pre-wrap;min-height:110px}.pdf-page-text ul{font-size:12px;padding-left:18px}.pdf-text-pages>.paste-checkbox{margin-bottom:10px!important}
@media(max-width:820px){.pdf-workarea{grid-template-columns:1fr}.pdf-text-pages>.docs-primary{width:100%}.pdf-preview img{max-height:65vh;object-fit:contain}}
`;
