import {MAX_PASTE_CHARACTERS,recognizeQuestionPaste,type PasteResult} from "./question-paste";

/** Bounded local source reader. Only text extraction and page rasterization;
 * no PDF navigation, embedded action, annotation, attachment or form handling. */
export const PDF_SCAN_ACCEPT=".pdf,.jpg,.jpeg,.png";
export const MAX_SCAN_FILE_BYTES=15*1024*1024;
export const MAX_PDF_PAGES=80,MAX_PDF_TEXT_RANGE=20,MAX_PDF_OCR_RANGE=5;
const MAX_TEXT_ITEMS=20000,MAX_PAGE_TEXT=40000,MAX_IMAGE_PIXELS=16000000;
export type ScanRotation=0|90|180|270;
export type PdfTextItem={str:string;transform:number[];width:number;height:number;hasEOL?:boolean;dir?:string};
export type SourcePageText={page:number;text:string;method:"pdf"|"ocr"|"manual";warnings:string[];confidence?:number};
export type QuestionScanSource={name:string;kind:"pdf"|"image";pageCount:number;readText:(page:number,signal?:AbortSignal)=>Promise<SourcePageText>;renderPage:(page:number,rotation:ScanRotation,quality:"preview"|"ocr",signal?:AbortSignal)=>Promise<HTMLCanvasElement>;close:()=>Promise<void>};
type PdfRenderTask={promise:Promise<void>;cancel:()=>void};
type PdfPage={rotate:number;getTextContent:()=>Promise<{items:unknown[]}>;getViewport:(options:{scale:number;rotation?:number})=>{width:number;height:number};render:(options:Record<string,unknown>)=>PdfRenderTask;cleanup:()=>void};
type PdfDocument={numPages:number;getPage:(n:number)=>Promise<PdfPage>};
type PdfLoadingTask={promise:Promise<PdfDocument>;destroy:()=>Promise<void>};
type PdfEngine={GlobalWorkerOptions:{workerSrc:string};getDocument:(options:Record<string,unknown>)=>PdfLoadingTask};
type OcrWorker={recognize:(image:HTMLCanvasElement)=>Promise<{data:{text:string;confidence:number}}> ;terminate:()=>Promise<unknown>};
type OcrEngine={createWorker:(language:string,oem:number,options:Record<string,unknown>)=>Promise<OcrWorker>};
type ScanFile=Pick<File,"name"|"size"|"arrayBuffer">;
const asset=(relative:string)=>new URL("/eleeveon-document-import/"+relative,window.location.origin).href;
const abortError=()=>new DOMException("Recognition cancelled.","AbortError");
function checkAbort(signal?:AbortSignal){if(signal?.aborted)throw abortError();}
export function scanPageRange(count:number,first:number,last:number,max:number):number[]{
 if(!Number.isInteger(count)||count<1||count>MAX_PDF_PAGES||!Number.isInteger(first)||!Number.isInteger(last)||first<1||last<first||last>count)throw Error("Choose a valid page range.");
 if(last-first+1>max)throw Error("Choose up to "+max+" pages per operation.");
 return Array.from({length:last-first+1},(_,i)=>first+i);
}
export function scanTextStatus(text:string):"empty"|"limited"|"text"{
 const n=(text.match(/[\p{L}\p{N}]/gu)??[]).length;
 return !text.trim()?"empty":n<20?"limited":"text";
}
/** Preserve the order of the PDF text stream, joining glyph runs by baseline
 * and spacing. Do not infer columns, question boundaries, answers or marks.
 * Warn when the layout may not be linear. */
export function assemblePdfPageText(items:readonly unknown[],page:number):SourcePageText{
 if(items.length>MAX_TEXT_ITEMS)throw Error("Page "+page+" contains too many text fragments. Split or transcribe it.");
 const lines:string[]=[];let line="",prev:PdfTextItem|undefined,unusual=false,size=0;
 function flush(){if(line.trim())lines.push(line.trimEnd());line="";prev=undefined;}
 for(const raw of items){
  if(!raw||typeof raw!=="object"||!("str" in raw))continue;
  const item=raw as PdfTextItem;
  if(typeof item.str!=="string"||!Array.isArray(item.transform)||item.transform.length!==6||item.transform.some(n=>!Number.isFinite(n))||!Number.isFinite(item.width)||!Number.isFinite(item.height))throw Error("Invalid text geometry on page "+page+".");
  const text=item.str.replace(/\r\n?/g,"\n").replace(/\u0000/g,"");
  size+=text.length;if(size>MAX_PAGE_TEXT)throw Error("Page "+page+" contains too much text. Split or transcribe it.");
  const t=item.transform,h=Math.max(1,Math.abs(item.height),Math.hypot(t[2],t[3])),normal=Math.abs(t[1])<h*.16&&Math.abs(t[2])<h*.16&&item.dir!=="rtl"&&item.dir!=="ttb";
  if(!normal)unusual=true;
  if(prev){
   const p=prev.transform,ph=Math.max(1,Math.abs(prev.height),Math.hypot(p[2],p[3]));
   const standard=normal&&Math.abs(p[1])<ph*.16&&Math.abs(p[2])<ph*.16&&prev.dir!=="rtl"&&prev.dir!=="ttb";
   if(standard){
    const dy=t[5]-p[5],gap=t[4]-(p[4]+prev.width);
    if(Math.abs(dy)>Math.max(2,Math.min(ph,h)*.55)||t[4]<p[4]-ph){if(dy>ph||t[4]<p[4]-ph&&Math.abs(dy)<ph)unusual=true;flush();}
    else if(gap>Math.max(1,Math.min(ph,h)*.18)&&line&&!/\s$/.test(line)&&!/^\s/.test(text)){line+=" ";if(gap>Math.max(ph,h)*4)unusual=true;}
   }else if(line&&!/\s$/.test(line)&&!/^\s/.test(text))line+=" ";
  }
  line+=text;prev=item;if(item.hasEOL||text.endsWith("\n"))flush();
 }
 flush();
 const text=lines.join("\n").normalize("NFC");
 if(text.length>MAX_PAGE_TEXT)throw Error("Page "+page+" contains too much text. Split or transcribe it.");
 const warnings:string[]=[];
 if(unusual)warnings.push("Reading order may be complex (columns, rotated or non-linear text). Compare with the original page.");
 const status=scanTextStatus(text);
 if(status==="empty")warnings.push("No extractable text. This may be a scanned or image-only page; use scan recognition or manual transcription.");
 else if(status==="limited")warnings.push("Little extractable text. Images or scanned questions may be missing; compare with the original and use scan recognition if needed.");
 if(text.includes("\uFFFD")||/[\uE000-\uF8FF]/.test(text))warnings.push("Unmapped characters may need correction.");
 return {page,text,method:"pdf",warnings};
}
export function makeOcrPage(page:number,text:string,confidence:number):SourcePageText{
 if(typeof text!=="string"||text.length>MAX_PAGE_TEXT)throw Error("Page "+page+" recognition exceeds the text limit.");
 const confidenceValue=Number.isFinite(confidence)?Math.max(0,Math.min(100,confidence)):0;
 const warnings=["Machine transcription using an English print model. Compare every number, character, choice, mark and answer with the original. Ghanaian-language letters, French accents, handwriting, mathematical symbols and columns may be misread."];
 if(confidenceValue<75)warnings.push("Low recognition confidence. Retranscribe uncertain text.");
 if(scanTextStatus(text)!=="text")warnings.push("Little or no text was recognized. Transcribe the source manually or use a clearer scan.");
 return {page,text:text.replace(/\r\n?/g,"\n").replace(/\u0000/g,"").normalize("NFC"),method:"ocr",confidence:confidenceValue,warnings};
}
export function pdfReviewFromPages(pages:readonly SourcePageText[],verified:boolean):PasteResult{
 if(!verified)throw Error("Review the selected page text against the originals first.");
 if(!pages.length||pages.length>MAX_PDF_TEXT_RANGE||new Set(pages.map(p=>p.page)).size!==pages.length||pages.some(p=>!Number.isInteger(p.page)||p.page<1||p.page>MAX_PDF_PAGES))throw Error("Select page text to review.");
 const ordered=[...pages].sort((a,b)=>a.page-b.page);
 const raw=ordered.map(p=>p.text).join("\n");
 if(!raw.trim())throw Error("No transcribed text. Use OCR or enter the text manually.");
 if(raw.length>MAX_PASTE_CHARACTERS)throw Error("Use up to 64,000 characters per review. Split the selected pages into smaller batches.");
 const result=recognizeQuestionPaste(raw);
 const issues=ordered.flatMap(p=>[
  ...p.warnings.map(reason=>({line:0,text:"",reason:"Page "+p.page+": "+reason})),
  ...(!p.text.trim()?[{line:0,text:"",reason:"Page "+p.page+" has no transcribed text and was explicitly left empty."}]:[])
 ]);
 return {...result,unassigned:[{line:0,text:"",reason:"PDF/scan import is editable text only. Compare question numbering, symbols, choices, marks, answers and unassigned text with the original. Diagrams and layout must be recreated in the editor."},...issues,...result.unassigned]};
}
/** Race slow operations with cancellation and a time limit. Clean up resources
 * when the underlying library eventually resolves after an abandoned load. */
async function bounded<T>(promise:Promise<T>,signal:AbortSignal|undefined,ms:number,onStop?:()=>void,onLate?:(value:T)=>void):Promise<T>{
 let stopped=false,stop:()=>void=()=>{},timer:ReturnType<typeof setTimeout>|undefined;
 try{
  promise.then(value=>{if(stopped){try{onLate?.(value);}catch{/* cleanup must not reject */}}},()=>{});
  const cancelWork=()=>{stopped=true;try{onStop?.();}catch{/* cleanup must not mask cancellation */}};
  if(signal?.aborted){cancelWork();throw abortError();}
  const deadline=new Promise<never>((_,reject)=>{
   const cancel=(reason:Error)=>{cancelWork();reject(reason);};
   stop=()=>cancel(abortError());
   signal?.addEventListener("abort",stop,{once:true});
   timer=setTimeout(()=>cancel(Error("The local reader took too long. Try fewer pages or a smaller scan.")),ms);
  });
  return await Promise.race([promise,deadline]);
 }finally{if(timer!==undefined)clearTimeout(timer);signal?.removeEventListener("abort",stop);}
}
function checkedSize(w:number,h:number){
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w>12000||h>12000||w*h>MAX_IMAGE_PIXELS)throw Error("Use a scan with at most 16 megapixels and 12,000 pixels per side.");
}
/** Verify PNG/JPEG signatures and dimensions before browser decode. */
export function scanImageDimensions(bytes:Uint8Array):{kind:"png"|"jpeg";width:number;height:number}{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(bytes.length>=24&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)&&view.getUint32(8)===13&&view.getUint32(12)===0x49484452){
  const width=view.getUint32(16),height=view.getUint32(20);checkedSize(width,height);return {kind:"png",width,height};
 }
 if(bytes.length>4&&bytes[0]===0xff&&bytes[1]===0xd8){
  let pos=2;
  while(pos+4<=bytes.length&&pos<bytes.length){
   if(bytes[pos++]!==0xff)break;while(pos<bytes.length&&bytes[pos]===0xff)pos++;
   if(pos>=bytes.length)break;const marker=bytes[pos++];
   if(marker===0xda||marker===0xd9)break;
   if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
   if(pos+2>bytes.length)break;const length=view.getUint16(pos);if(length<2||pos+length>bytes.length)break;
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&length>=8){
    const height=view.getUint16(pos+3),width=view.getUint16(pos+5);checkedSize(width,height);return {kind:"jpeg",width,height};
   }
   pos+=length;
  }
 }
 throw Error("Choose a valid JPEG or PNG scan.");
}
function canvas(w:number,h:number){
 const result=document.createElement("canvas");result.width=Math.max(1,Math.ceil(w));result.height=Math.max(1,Math.ceil(h));
 return result;
}
function scaledSize(w:number,h:number,quality:"preview"|"ocr",upscale:boolean){
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Invalid page size.");
 const max=quality==="ocr"?2400:1100,scale=Math.min(upscale?4:1,max/Math.max(w,h),Math.sqrt(5_800_000/(w*h)));
 return {width:w*scale,height:h*scale,scale};
}
function verifyPage(page:number,count:number){scanPageRange(count,page,page,1);}
function dispose(value:Promise<unknown>|undefined){void value?.catch(()=>{});}
async function openPdf(file:ScanFile,bytes:Uint8Array,signal?:AbortSignal):Promise<QuestionScanSource>{
 const root=asset("pdf/");
 // The named vendor modules are checked in as same-origin static assets,
 // loaded only for this workspace. Webpack must not bundle the dynamic URL.
 const mod=await bounded(import(/* webpackIgnore: true */ root+"pdf.min.mjs") as Promise<PdfEngine>,signal,30000);
 checkAbort(signal);mod.GlobalWorkerOptions.workerSrc=root+"pdf.worker.min.mjs";
 const task=mod.getDocument({data:bytes,verbosity:0,cMapUrl:root+"cmaps/",cMapPacked:true,standardFontDataUrl:root+"standard_fonts/",wasmUrl:root+"wasm/",iccUrl:root+"iccs/",useWorkerFetch:true,isEvalSupported:false,enableXfa:false,stopAtErrors:true,maxImageSize:MAX_IMAGE_PIXELS,canvasMaxAreaInBytes:24*1024*1024,disableAutoFetch:true});
 let documentProxy:PdfDocument;
 try{
  documentProxy=await bounded(task.promise,signal,45000,()=>dispose(task.destroy()));
  if(!Number.isInteger(documentProxy.numPages)||documentProxy.numPages<1||documentProxy.numPages>MAX_PDF_PAGES)throw Error("Choose a PDF with up to "+MAX_PDF_PAGES+" pages.");
 }catch(e){
  dispose(task.destroy());
  if(e instanceof Error&&e.name==="PasswordException")throw Error("This PDF is password-protected. Open and export an unlocked copy if authorized.");
  throw e;
 }
 let closed=false;
 const close=async()=>{if(closed)return;closed=true;await task.destroy();};
 async function getPage(n:number,signal?:AbortSignal){if(closed)throw Error("The PDF is closed.");verifyPage(n,documentProxy.numPages);return bounded(documentProxy.getPage(n),signal,30000);}
 return {name:file.name,kind:"pdf",pageCount:documentProxy.numPages,close,
  async readText(n,signal){
   const page=await getPage(n,signal);
   try{const data=await bounded(page.getTextContent(),signal,30000);checkAbort(signal);return assemblePdfPageText(data.items,n);}
   finally{page.cleanup();}
  },
  async renderPage(n,rotation,quality,signal){
   const page=await getPage(n,signal);
   let raster:HTMLCanvasElement|undefined;
   try{
    const angle=(page.rotate+rotation)%360,base=page.getViewport({scale:1,rotation:angle}),size=scaledSize(base.width,base.height,quality,true),viewport=page.getViewport({scale:size.scale,rotation:angle});
    raster=canvas(viewport.width,viewport.height);const ctx=raster.getContext("2d",{alpha:false});if(!ctx)throw Error("Could not create a page preview.");
    const rendering=page.render({canvas:raster,canvasContext:ctx,viewport,annotationMode:0,background:"#ffffff"});
    await bounded(rendering.promise,signal,45000,()=>rendering.cancel());checkAbort(signal);return raster;
   }catch(e){if(raster){raster.width=0;raster.height=0;}throw e;}
   finally{page.cleanup();}
  }
 };
}
async function openImage(file:ScanFile,bytes:Uint8Array,signal?:AbortSignal):Promise<QuestionScanSource>{
 const info=scanImageDimensions(bytes);
 if(typeof createImageBitmap!=="function")throw Error("Image scan decoding is unavailable in this browser. Use a supported browser or copy transcribed text into the importer.");
 const blob=new Blob([bytes.buffer as ArrayBuffer],{type:info.kind==="png"?"image/png":"image/jpeg"});
 const bitmap=await bounded(createImageBitmap(blob),signal,30000,undefined,value=>value.close());
 try{checkedSize(bitmap.width,bitmap.height);checkAbort(signal);}catch(e){bitmap.close();throw e;}
 let closed=false;
 return {name:file.name,kind:"image",pageCount:1,async close(){if(!closed){closed=true;bitmap.close();}},
  async readText(n,signal){checkAbort(signal);verifyPage(n,1);return {page:n,text:"",method:"manual",warnings:["Image scan has no embedded text. Use English OCR or transcribe it manually."]};},
  async renderPage(n,rotation,quality,signal){
   checkAbort(signal);verifyPage(n,1);if(closed)throw Error("The image is closed.");
   const size=scaledSize(bitmap.width,bitmap.height,quality,false),swap=rotation===90||rotation===270;
   const result=canvas(swap?size.height:size.width,swap?size.width:size.height),ctx=result.getContext("2d",{alpha:false});if(!ctx)throw Error("Could not create scan preview.");
   ctx.fillStyle="#fff";ctx.fillRect(0,0,result.width,result.height);ctx.translate(result.width/2,result.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(bitmap,-size.width/2,-size.height/2,size.width,size.height);
   return result;
  }
 };
}
export async function openQuestionScan(file:ScanFile,signal?:AbortSignal):Promise<QuestionScanSource>{
 checkAbort(signal);
 const ext=/\.([^.]+)$/.exec(file.name)?.[1].toLowerCase();
 if(!ext||!["pdf","jpg","jpeg","png"].includes(ext))throw Error("Choose a PDF, JPG or PNG file.");
 if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>MAX_SCAN_FILE_BYTES)throw Error("Choose a nonempty PDF or scan up to 15 MB.");
 const raw=await bounded(file.arrayBuffer(),signal,30000);checkAbort(signal);
 if(raw.byteLength!==file.size||raw.byteLength>MAX_SCAN_FILE_BYTES)throw Error("The file size changed.");
 const bytes=new Uint8Array(raw);
 if(ext==="pdf"){
  if(bytes.length<8||new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-")throw Error("Choose a valid PDF file.");
  return openPdf(file,bytes,signal);
 }
 return openImage(file,bytes,signal);
}
export async function extractQuestionPdfPages(source:QuestionScanSource,pages:readonly number[],signal?:AbortSignal,onProgress?:(page:number,total:number)=>void):Promise<SourcePageText[]>{
 if(source.kind!=="pdf"||!pages.length||pages.length>MAX_PDF_TEXT_RANGE||new Set(pages).size!==pages.length)throw Error("Choose up to "+MAX_PDF_TEXT_RANGE+" PDF pages.");
 const result:SourcePageText[]=[];let total=0;
 for(let i=0;i<pages.length;i++){checkAbort(signal);verifyPage(pages[i],source.pageCount);onProgress?.(i+1,pages.length);const page=await source.readText(pages[i],signal);total+=page.text.length;if(total>MAX_PASTE_CHARACTERS)throw Error("Extracted text exceeds 64,000 characters. Choose fewer pages.");result.push(page);}
 return result;
}
export async function recognizeQuestionScans(source:QuestionScanSource,pages:readonly number[],rotation:ScanRotation,signal?:AbortSignal,onProgress?:(message:string)=>void):Promise<SourcePageText[]>{
 if(!pages.length||pages.length>MAX_PDF_OCR_RANGE||new Set(pages).size!==pages.length)throw Error("Choose up to "+MAX_PDF_OCR_RANGE+" pages for recognition.");
 for(const n of pages)verifyPage(n,source.pageCount);
 checkAbort(signal);const root=asset("ocr/");
 onProgress?.("Preparing the local English recognition engine…");
 const {default:engine}=await bounded(import(/* webpackIgnore: true */ root+"tesseract.esm.min.js") as Promise<{default:OcrEngine}>,signal,30000);
 checkAbort(signal);
 let worker:OcrWorker|undefined;
 let statusPage=0,totalText=0;
 try{
  worker=await bounded(engine.createWorker("eng",1,{workerPath:root+"worker.min.js",workerBlobURL:false,corePath:root+"tesseract-core-lstm.js",langPath:root,gzip:true,cacheMethod:"none",logger:(m:{status?:string;progress?:number})=>{if(!signal?.aborted)onProgress?.((statusPage?"Page "+statusPage+" · ":"")+(m.status??"Reading")+(Number.isFinite(m.progress)?" "+Math.round((m.progress??0)*100)+"%":""));},errorHandler:()=>{}}),signal,90000,undefined,value=>dispose(value.terminate()));
  const result:SourcePageText[]=[];
  for(const n of pages){
   checkAbort(signal);statusPage=n;onProgress?.("Rendering page "+n+"…");
   const raster=await source.renderPage(n,rotation,"ocr",signal);
   try{
    const response=await bounded(worker.recognize(raster),signal,90000,()=>dispose(worker?.terminate()));
    const page=makeOcrPage(n,response.data.text,response.data.confidence);totalText+=page.text.length;
    if(totalText>MAX_PASTE_CHARACTERS)throw Error("Recognized text exceeds 64,000 characters. Choose fewer pages.");
    result.push(page);
   }finally{raster.width=0;raster.height=0;}
  }
  checkAbort(signal);return result;
 }finally{if(worker)dispose(worker.terminate());}
}
export async function scanPreviewBlob(source:QuestionScanSource,page:number,rotation:ScanRotation,signal?:AbortSignal):Promise<Blob>{
 const raster=await source.renderPage(page,rotation,"preview",signal);
 try{return await bounded(new Promise<Blob>((resolve,reject)=>raster.toBlob(blob=>blob?resolve(blob):reject(Error("Could not create a source preview.")),"image/png")),signal,15000);}
 finally{raster.width=0;raster.height=0;}
}
