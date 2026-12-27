import {validateExamDesign,type ExamDesign} from "./exam-publication-design";
const bytes=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v)).length;
async function shrinkImage(data:string,limit:number):Promise<string>{
 if(data.length<=limit)return data;
 const image=new Image();image.src=data;await image.decode();
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)throw Error("Image processing unavailable.");
 for(const max of [1800,1400,1100,850,650,450,320]){
  const scale=Math.min(1,max/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [.9,.82,.72,.6,.45]){const result=canvas.toDataURL("image/webp",quality);if(result.startsWith("data:image/webp")&&result.length<=limit)return result;}
 }
 throw Error("One design image is too large for a portable document. Use a smaller image.");
}
/** Retain the exact geometry and styles. Only oversize embedded raster artwork
 * is recompressed in the document copy, never the published branch template. */
export async function prepareDocumentDesign(raw:ExamDesign,other?:ExamDesign){
 const design=validateExamDesign(raw,true),available=449_000-(other?bytes(other):0);
 if(bytes(design)<=available)return design;
 const images=[...(design.background?[design.background]:[]),...design.elements.flatMap(e=>e.image?[e.image]:[])],imageBytes=images.reduce((sum,x)=>sum+x.length,0),overhead=bytes(design)-imageBytes;
 if(available-overhead<10_000||!images.length)throw Error("The document's template artwork is too large. Simplify its header or footer.");
 const ratio=Math.min(1,(available-overhead-4000)/imageBytes);
 const background=design.background?await shrinkImage(design.background,Math.floor(design.background.length*ratio)):"";
 const elements=await Promise.all(design.elements.map(async e=>e.image?{...e,image:await shrinkImage(e.image,Math.floor(e.image.length*ratio))}:e));
 const result=validateExamDesign({...design,background,elements},true);if(bytes(result)>available)throw Error("The document's template artwork is too large. Simplify its header or footer.");return result;
}
