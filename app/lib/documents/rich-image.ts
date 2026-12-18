"use client";
import {MAX_RICH_IMAGE_DATA,jpegBytes,jpegDimensions} from "./rich-document";
/** Decode user-selected raster file on device, draw onto a white canvas,
 * strip metadata and external references, and compress to bounded JPEG.
 */
export async function importRichIllustration(file:File):Promise<{data:string;width:number;height:number}>{
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>12*1024*1024)throw Error("Choose a JPEG, PNG or WebP image under 12 MB.");
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;
  await new Promise<void>((resolve,reject)=>{img.onload=()=>resolve();img.onerror=()=>reject(Error("Could not open this image."));if(img.complete&&img.naturalWidth)resolve();});
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40_000_000)throw Error("Choose a smaller image.");
  const canvas=document.createElement("canvas");const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image editing is unavailable on this device.");
  for(const edge of [960,760,600,480,360,280,200]){
   const scale=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
   for(const quality of [0.82,0.64,0.46,0.30]){
    const data=canvas.toDataURL("image/jpeg",quality);
    if(data.length<=MAX_RICH_IMAGE_DATA){const dims=jpegDimensions(jpegBytes(data));return {data,...dims};}
   }
  }
  throw Error("This image could not fit. Choose a smaller diagram.");
 }finally{URL.revokeObjectURL(url);}
}
