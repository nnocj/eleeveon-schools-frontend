import {validateExamDesign,validateExamPublication,type ExamDesign,type ExamPublication} from "./exam-publication-design";
import {examPreset} from "./exam-publication-presets";
import {cachedExamDesign} from "./exam-publication-api";
import {questionSetMarks} from "./question-set";
import {formatExamDate,normalizeExamColor} from "./exam-layout";
import {validatedExamLogo} from "./exam-branding";
import type {DocumentExportContent} from "./documentExport";
import type {PageLayout} from "./page-layout";
export type ExamArtwork={data:string;width:number;height:number;fullPage:boolean;instructionText:string;text:string[]};
const line=(label:string,value:string)=>value?label+": "+value:"";
export function publicationFields(source:DocumentExportContent,p:ExamPublication):Record<string,string>{
 return {"School name":source.school,"School logo":p.showLogo?validatedExamLogo(source.examBranding?.logo)?.data??"":"","School motto":source.examBranding?.motto??"","School contact":source.examBranding?.contact??"","Branch name":source.branch,"Academic period":source.period,"Class":line("Class",source.className),"Subject":source.subjectName,"Paper title":source.title,"Exam type":source.documentType,"Paper code":line("Paper code",p.paperCode||source.questionSet?.layout?.paperCode||""),"Paper number":line("Paper",p.paperNumber),"Exam date":line("Date",formatExamDate(p.date||source.questionSet?.layout?.date||"")),"Duration":line("Duration",p.duration||(source.questionSet?.durationMinutes!=null?source.questionSet.durationMinutes+" minutes":"")),"Total marks":line("Total marks",p.totalMarks||(source.questionSet?String(questionSetMarks(source.questionSet)):"")),"Candidate name":p.candidateName?"Name: ______________________________":"", "Candidate number":p.candidateNumber?(p.format==="wassce"?"Index no.: ______________":"Index / admission no.: ______________"):"", "Candidate class":p.candidateClass?(p.format==="wassce"?"Class: ____":"Class: _____________"):"","Centre number":p.centreNumber?line("Centre",p.centreNumber):p.format==="wassce"?"Centre: __________":"","Instructions":p.instructions?"Instructions\n"+p.instructions:""};
}
export async function resolveExamDesign(scope:string,p:ExamPublication):Promise<ExamDesign|undefined>{
 if(p.format==="original")return;
 if(p.format!=="custom")return validateExamDesign(examPreset(p.format),true);
 const row=await cachedExamDesign(scope,p.templateId,p.templateRevision);
 if(!row)throw Error("Download the saved examination format under Examination format before previewing or printing.");
 return row.design;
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
  if(e.field&&!value&&!data)continue;
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  if(e.fill){ctx.fillStyle=theme(e.fill);ctx.fillRect(x,y,w,h);}
  if(e.border){ctx.strokeStyle=theme(e.borderColor??e.color);ctx.lineWidth=e.border*ratio*25.4/72;ctx.strokeRect(x,y,w,h);}
  if(data){const img=await loadImage(data),s=Math.min(w/img.width,h/img.height);ctx.drawImage(img,x+(w-img.width*s)/2,y+(h-img.height*s)/2,img.width*s,img.height*s);}
  else if(e.kind!=="shape"&&value){
   ctx.fillStyle=theme(e.color);ctx.textBaseline="top";ctx.textAlign=e.align??"left";
   let size=e.size*ratio*25.4/72,lines:string[]=[];
   for(let attempt=0;attempt<18;attempt++){ctx.font=(e.italic?"italic ":"")+(e.bold?"bold ":"")+size+"px "+(e.font??"Arial");lines=wrapped(ctx,value,w-4);if(lines.length*size*1.17<=h-2)break;size*=.9;}
   if(size<6*ratio*25.4/72||lines.length*size*1.17>h){
    if(e.field==="Instructions"){overflowInstructions=true;size=Math.max(6,e.size)*ratio*25.4/72;ctx.font=size+"px Arial";lines=wrapped(ctx,"Instructions follow with the questions.",w-4);if(lines.length*size*1.17>h)lines=[];}
    else throw Error("The "+(e.field||"text")+" layer is too small. Shorten its text or enlarge the layer.");
   }
   const ax=e.align==="center"?x+w/2:e.align==="right"?x+w-2:x+2;
   lines.forEach((line,i)=>ctx.fillText(line,ax,y+1+i*size*1.17)); 
  }
  ctx.restore();
 }
 const shown=new Set(d.elements.map(e=>e.field));
 const supplementary=[...(["Paper code","Paper number","Exam date","Duration","Total marks","Candidate name","Candidate number","Candidate class","Centre number","Instructions"] as const).filter(k=>!shown.has(k)||k==="Instructions"&&overflowInstructions).map(k=>fields[k]).filter(Boolean)];
 return {data:canvas.toDataURL("image/jpeg",.94),width:cw,height:ch,fullPage:d.height/d.width>=.8,instructionText:supplementary.join("\n"),text:Object.entries(fields).filter(([k,v])=>k!=="School logo"&&v).map(([,v])=>v)};
}
export function artworkSize(art:ExamArtwork,layout:PageLayout,geometry:{contentMm:number;bodyHeightMm:number}){
 const w=Math.min(geometry.contentMm,(geometry.bodyHeightMm-8)*art.width/art.height);
 return {widthMm:w,heightMm:w*art.height/art.width};
}
