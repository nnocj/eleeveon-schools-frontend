import {decorationData} from "../template-art/motifs";
import {templateFontFamily,loadTemplateFonts} from "../template-art/fonts";
import {recordBarcode} from "../identity/record-barcode";
import {code128Bars} from "../identity/code128";
import {barcodeStyle,validateBarcodeBounds} from "../identity/barcode-design";
import {validateExamDesign,validateExamPublication,type ExamDesign,type ExamPublication,type ExamElement} from "./exam-publication-design";
import {examPreset} from "./exam-publication-presets";
import {cachedExamDesign} from "./exam-publication-api";
import {questionSetMarks} from "./question-set";
import {formatExamDate,normalizeExamColor} from "./exam-layout";
import {validatedExamLogo} from "./exam-branding";
import {effectivePageLayout,type DocumentExportContent} from "./documentExport";
import {pageDimensions,type PageLayout} from "./page-layout";
export type ExamArtwork={data:string;width:number;height:number;fullPage:boolean;instructionText:string;text:string[]};
const line=(label:string,value:string)=>value?label+": "+value:"";
export function publicationFields(source:DocumentExportContent,p:ExamPublication):Record<string,string>{
 return {"Document barcode":source.questionAudience==="key"?"":recordBarcode("document",source.documentId),"School name":source.school,"School logo":p.showLogo?validatedExamLogo(source.examBranding?.logo)?.data??"":"","School motto":source.examBranding?.motto??"","School contact":source.examBranding?.contact??"","Branch name":source.branch,"Academic period":source.period,"Class":line("Class",source.className),"Subject":source.subjectName,"Paper title":source.title,"Document title":source.title,"Candidate signature":"Signature: __________________","Exam type":source.documentType,"Paper code":line("Paper code",p.paperCode||source.questionSet?.layout?.paperCode||""),"Paper number":line("Paper",p.paperNumber),"Exam date":line("Date",formatExamDate(p.date||source.questionSet?.layout?.date||"")),"Duration":line("Duration",p.duration||(source.questionSet?.durationMinutes!=null?source.questionSet.durationMinutes+" minutes":"")),"Total marks":line("Total marks",p.totalMarks||(source.questionSet?String(questionSetMarks(source.questionSet)):"")),"Candidate name":p.candidateName?"Name: ______________________________":"", "Candidate number":p.candidateNumber?(p.format==="wassce"?"Index no.: ______________":"Index / admission no.: ______________"):"", "Candidate class":p.candidateClass?(p.format==="wassce"?"Class: ____":"Class: _____________"):"","Centre number":p.centreNumber?line("Centre",p.centreNumber):p.format==="wassce"||p.format.includes("international")||p.format.includes("bece")||p.format.includes("wassce")?"Centre: __________":"","Instructions":p.instructions?"Instructions\n"+p.instructions:""};
}
export async function resolveExamDesign(scope:string,p:ExamPublication):Promise<ExamDesign|undefined>{
 if(p.format==="original")return;
 if(p.design)return validateExamDesign(p.design,true);
 if(p.format!=="custom")return validateExamDesign(examPreset(p.format),true);
 const row=await cachedExamDesign(scope,p.templateId,p.templateRevision);
 if(!row)throw Error("Download the saved examination format under Examination format before previewing or printing.");
 return row.design;
}
export function examinerCells(e:ExamElement,source?:DocumentExportContent):string[][]{
 const fallback=e.cells??[["Section","Marks"],["A",""],["B",""],["Total",""]];
 if(!e.tableMode||e.tableMode==="manual"||!source?.questionSet)return fallback;
 const set=source.questionSet;
 const names=e.tableMode==="sections"?set.sections.map((s,i)=>s.title||"Section "+(i+1)):set.sections.flatMap(s=>s.questions).map((_,i)=>String(i+1));
 // Limit dynamic grids to the allowed design size. Large papers should use a manually sized section grid.
 if(names.length>38)throw Error("This examiner grid has too many rows. Use a section-based or custom table.");
 return [fallback[0],...names.map(n=>[n,""]),["Total",""]];
}
/** The same cell spans and proportions drive both the designer and printable artwork. */
export function examTableGeometry(e:ExamElement,source?:DocumentExportContent){
 const rows=examinerCells(e,source),count=rows[0].length;
 const columnWeights=e.columnWeights??Array(count).fill(1) as number[],rowWeights=e.tableMode==="manual"&&e.rowWeights?.length===rows.length?e.rowWeights:Array(rows.length).fill(1) as number[];
 const offsets=(weights:number[])=>{const total=weights.reduce((a,b)=>a+b,0);let acc=0;return [0,...weights.map(v=>(acc+=v)/total)];};
 const xs=offsets(columnWeights),ys=offsets(rowWeights);
 const merges=e.tableMode==="manual"?e.merges??[]:[],cells=rows.flatMap((row,r)=>row.flatMap((value,c)=>{
  const m=merges.find(v=>r>=v.row&&r<v.row+v.rows&&c>=v.column&&c<v.column+v.columns);
  if(m&&(r!==m.row||c!==m.column))return [];
  const rs=m?.rows??1,cs=m?.columns??1;
  return [{row:r,column:c,rows:rs,columns:cs,value,x:xs[c],y:ys[r],w:xs[c+cs]-xs[c],h:ys[r+rs]-ys[r]}];
 }));
 return {cells,rows,columnWeights,rowWeights};
}
function dash(ctx:CanvasRenderingContext2D,style:ExamElement["strokeStyle"],width:number){
 ctx.setLineDash(style==="dotted"?[width,width*2]:style==="dashed"?[width*4,width*2]:[]);
 ctx.lineCap=style==="dotted"?"round":"butt";
}
function strokeLine(ctx:CanvasRenderingContext2D,x:number,y:number,x2:number,y2:number,style:ExamElement["strokeStyle"],width:number){
 ctx.lineWidth=Math.max(1,width);dash(ctx,style,ctx.lineWidth);
 const draw=(offset:number)=>{ctx.beginPath();ctx.moveTo(x,y+offset);ctx.lineTo(x2,y2+offset);ctx.stroke();};
 if(style==="double"){ctx.lineWidth=Math.max(1,width/3);draw(-width/2);draw(width/2);}else draw(0);
 ctx.setLineDash([]);
}
function loadImage(data:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("Unable to render examination artwork."));img.src=data;});}
function wrapped(ctx:CanvasRenderingContext2D,text:string,width:number){
 const lines:string[]=[];
 for(const paragraph of text.split(/\r?\n/)){
  let row="";
  for(const word of paragraph.split(/\s+/)){
   if(!word)continue;
   if(ctx.measureText((row?row+" ":"")+word).width<=width){row+=(row?" ":"")+word;continue;}
   if(row){lines.push(row);row="";}
   for(const ch of word){if(row&&ctx.measureText(row+ch).width>width){lines.push(row);row="";}row+=ch;}
  }
  lines.push(row);
 }
 return lines;
}
/** Output is a printable raster only for the designed header; question text stays native/editable. */
export async function renderExamArtwork(design:ExamDesign,source:DocumentExportContent,raw:ExamPublication):Promise<ExamArtwork>{
 const d=validateExamDesign(design,true),p=validateExamPublication(raw),fields=publicationFields(source,p);
 await loadTemplateFonts(document,d.elements.map(e=>e.font));
 const canvas=document.createElement("canvas"),ratio=1800/d.width;
 canvas.width=1800;canvas.height=Math.round(d.height*ratio);
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Examination artwork is unavailable.");
 let overflowInstructions=false;
 const cw=canvas.width,ch=canvas.height;const theme=(c:string)=>p.format!=="custom"&&c.toUpperCase()==="#24466B"?normalizeExamColor(source.examBranding?.primaryColor):c;ctx.fillStyle="#fff";ctx.fillRect(0,0,cw,ch);
 if(d.background)ctx.drawImage(await loadImage(d.background),0,0,cw,ch);
 for(const e of d.elements){
  const x=e.x*cw/100,y=e.y*ch/100,w=e.w*cw/100,h=e.h*ch/100;
  const data=e.field==="School logo"?fields[e.field]:e.image;
  const value=e.field?fields[e.field]??"":e.text;
  if(e.field&&!value&&!data&&!(e.inputStyle&&e.inputStyle!=="none"&&e.field==="Centre number"))continue;
  const radius=Math.min(w/2,h/2,(e.cornerRadius??0)*ratio);
  const frame=(inset=0)=>{ctx.beginPath();if(radius>0&&typeof ctx.roundRect==="function")ctx.roundRect(x+inset,y+inset,w-2*inset,h-2*inset,Math.max(0,radius-inset));else ctx.rect(x+inset,y+inset,w-2*inset,h-2*inset);};
  ctx.save();frame();ctx.clip();
  if(e.fill){ctx.fillStyle=theme(e.fill);ctx.fillRect(x,y,w,h);}
  const stroke=(e.border??.8)*ratio*25.4/72;
  ctx.strokeStyle=theme(e.borderColor??e.color);
  if(e.border&&e.kind!=="line"&&e.kind!=="table"&&(!e.inputStyle||e.inputStyle==="none")){ctx.lineWidth=stroke;dash(ctx,e.strokeStyle,stroke);if(w>stroke&&h>stroke){frame(stroke/2);ctx.stroke();}if(e.strokeStyle==="double"&&w>stroke*4&&h>stroke*4){ctx.lineWidth=stroke/3;frame(stroke*1.5);ctx.stroke();}ctx.setLineDash([]);}
  if(e.decoration){ctx.drawImage(await loadImage(decorationData(e.decoration,d.width*e.w/100,d.height*e.h/100)),x,y,w,h);}
  else if(e.field==="Document barcode"){
   const layout=effectivePageLayout(source),geometry=pageDimensions(layout),scale=Math.min(geometry.contentMm/d.width,(d.purpose==="footer"?Math.max(3,layout.bottom-12):geometry.bodyHeightMm-8)/d.height);
   validateBarcodeBounds(e.w*d.width*scale/100,e.h*d.height*scale/100,e);
   const cfg=barcodeStyle(e),rot=cfg.barcodeRotation,vertical=rot===90||rot===270,ww=vertical?h:w,hh=vertical?w:h,pattern=code128Bars(value),barH=cfg.barcodeShowText?.78:.94;
   ctx.translate(x+w/2,y+h/2);ctx.rotate(rot*Math.PI/180);ctx.translate(-ww/2,-hh/2);ctx.fillStyle=cfg.barcodeBackgroundColor;ctx.fillRect(0,0,ww,hh);ctx.fillStyle=cfg.barcodeForegroundColor;
   for(const bar of pattern.bars){const left=Math.round(bar.x*ww/pattern.width),right=Math.round((bar.x+bar.width)*ww/pattern.width);ctx.fillRect(left,hh*.02,Math.max(1,right-left),hh*barH);}
   if(cfg.barcodeShowText){ctx.font=Math.min(hh*.15,ww/48)+"px monospace";ctx.textBaseline="bottom";ctx.textAlign="center";ctx.fillText(value,ww/2,hh*.98);}
  }
  else if(e.kind==="line"){strokeLine(ctx,x,y+h/2,x+w,y+h/2,e.strokeStyle,Math.min(h/2,stroke));}
  else if(e.kind==="table"){
   const geometry=examTableGeometry(e,source);
   for(const cell of geometry.cells){
    const cx=x+cell.x*w,cy=y+cell.y*h,cellW=cell.w*w,rh=cell.h*h;
    if(rh<4*ratio)throw Error("The examiner table rows are too small. Enlarge the table or choose fewer rows.");
    ctx.strokeStyle=theme(e.borderColor??e.color);ctx.lineWidth=Math.max(1,stroke);dash(ctx,e.strokeStyle,ctx.lineWidth);ctx.strokeRect(cx+ctx.lineWidth/2,cy+ctx.lineWidth/2,cellW-ctx.lineWidth,rh-ctx.lineWidth);ctx.setLineDash([]);
    ctx.fillStyle=theme(e.color);ctx.textBaseline="middle";ctx.textAlign="center";let size=Math.min(e.size*ratio*25.4/72,rh*.65);ctx.font=(cell.row===0||e.bold?"bold ":"")+size+"px "+templateFontFamily(e.font);ctx.fillText(cell.value,cx+cellW/2,cy+rh/2,Math.max(1,cellW-5));
   }
  }
  else if(e.inputStyle&&e.inputStyle!=="none"){
   const label=e.inputLabel||e.field||e.text,actual=e.field==="Centre number"&&p.centreNumber?p.centreNumber:"";
   const size=Math.min(e.size*ratio*25.4/72,h*.40);ctx.font=(e.bold?"bold ":"")+size+"px "+templateFontFamily(e.font);ctx.textAlign="left";ctx.textBaseline="top";ctx.fillStyle=theme(e.color);ctx.fillText(label,x+2,y+1,w-4);
   const start=y+size*1.18,remaining=Math.max(2,h-size*1.18-2);
   if(e.inputStyle==="boxes"){const count=e.digitCount??10,bw=w/count,bh=Math.min(remaining,bw);ctx.lineWidth=Math.max(1,stroke);for(let j=0;j<count;j++){ctx.strokeRect(x+j*bw+ctx.lineWidth/2,start+ctx.lineWidth/2,bw-ctx.lineWidth,bh-ctx.lineWidth);if(actual[j]){ctx.textAlign="center";ctx.fillText(actual[j],x+(j+.5)*bw,start+2,bw-3);}}}
   else{strokeLine(ctx,x,start+remaining*.8,x+w,start+remaining*.8,e.inputStyle==="dots"?"dotted":e.strokeStyle,stroke);if(actual)ctx.fillText(actual,x+2,start,w-4);}
  }
  else if(data){const img=await loadImage(data),s=Math.min(w/img.width,h/img.height);ctx.drawImage(img,x+(w-img.width*s)/2,y+(h-img.height*s)/2,img.width*s,img.height*s);}
  else if(e.kind==="text"&&value){
   ctx.fillStyle=theme(e.color);ctx.textBaseline="top";ctx.textAlign=e.align??"left";
   let size=e.size*ratio*25.4/72,lines:string[]=[];
   for(let attempt=0;attempt<18;attempt++){ctx.font=(e.italic?"italic ":"")+(e.bold?"bold ":"")+size+"px "+templateFontFamily(e.font);lines=wrapped(ctx,value,w-4);if(lines.length*size*1.17<=h-2)break;size*=.9;}
   if(size<6*ratio*25.4/72||lines.length*size*1.17>h){
    if(e.field==="Instructions"){overflowInstructions=true;size=Math.max(6,e.size)*ratio*25.4/72;ctx.font=size+"px Arial";lines=wrapped(ctx,"Instructions follow with the questions.",w-4);if(lines.length*size*1.17>h)lines=[];}
    else throw Error("The "+(e.field||"text")+" layer is too small. Shorten its text or enlarge the layer.");
   }
   const ax=e.align==="center"?x+w/2:e.align==="right"?x+w-2:x+2;
   lines.forEach((line,i)=>ctx.fillText(line,ax,y+1+i*size*1.17)); 
  }
  ctx.restore();
 }
 // Removing a field from a design must actually remove it from the paper.
 const supplementary=overflowInstructions&&fields.Instructions?[fields.Instructions]:[];
 return {data:canvas.toDataURL("image/jpeg",.94),width:cw,height:ch,fullPage:d.placement?d.placement==="cover":d.height/d.width>=.8,instructionText:supplementary.join("\n"),text:d.elements.flatMap(e=>e.kind==="table"?examinerCells(e,source).map(r=>r.join(" | ")):e.field==="School logo"||e.field==="Document barcode"||e.image||e.kind==="line"||e.kind==="shape"?[]:[e.field?fields[e.field]??"":e.text]).filter(Boolean)};
}
export function artworkSize(art:ExamArtwork,layout:PageLayout,geometry:{contentMm:number;bodyHeightMm:number}){
 const w=Math.min(geometry.contentMm,(geometry.bodyHeightMm-8)*art.width/art.height);
 return {widthMm:w,heightMm:w*art.height/art.width};
}
