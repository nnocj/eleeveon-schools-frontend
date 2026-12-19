import {type DrawingObject,type DrawingPoint,type RichDrawingBlock,type RichImageBlock} from "./rich-document";
const xml=(v:string)=>v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]??c));
/** Coordinates shared between vector preview and the OOXML custom paths. */
export function drawingPaths(o:DrawingObject):DrawingPoint[][]{
 if(o.kind==="pen")return [o.points];
 if(o.kind==="arrow")return [[{x:0,y:500},{x:1000,y:500}],[{x:Math.max(0,1000-14/o.width*1000),y:0},{x:1000,y:500},{x:Math.max(0,1000-14/o.width*1000),y:1000}]];
 return [[{x:0,y:500},{x:1000,y:500}]];
}
export function drawingTransform(o:DrawingObject){return `translate(${o.x} ${o.y}) rotate(${o.rotation} ${o.width/2} ${o.height/2})`;}
export function drawingPathData(o:DrawingObject){return drawingPaths(o).map(p=>p.map((v,i)=>(i?"L":"M")+v.x*o.width/1000+" "+v.y*o.height/1000).join(" ")).join(" ");}
export function drawingSvgMarkup(scene:RichDrawingBlock):string{
 const objects=scene.objects.map((o,i)=>{
  const {width:w,height:h}=o,paint=`fill="${o.fill}" stroke="${o.stroke}" stroke-width="${o.strokeWidth}" stroke-linejoin="round" stroke-linecap="round"`;
  let shape:string;
  if(o.kind==="rect")shape=`<rect width="${w}" height="${h}" ${paint}/>`;
  else if(o.kind==="ellipse")shape=`<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}" ${paint}/>`;
  else if(o.kind==="triangle")shape=`<polygon points="${w/2},0 ${w},${h} 0,${h}" ${paint}/>`;
  else if(o.kind==="image")shape=`<image width="${w}" height="${h}" href="${o.data}" xlink:href="${o.data}" preserveAspectRatio="none"/>`;
  else if(o.kind==="text")shape=`<clipPath id="label-${i}"><rect width="${w}" height="${h}"/></clipPath><rect width="${w}" height="${h}" fill="${o.fill}"/><text clip-path="url(#label-${i})" fill="${o.stroke}" font-family="Arial, Noto Sans, sans-serif" font-size="${o.fontSize}" font-weight="${o.bold?700:400}" xml:space="preserve">${o.text.split(/\r?\n/).map((line,j)=>`<tspan x="3" y="${o.fontSize+3+j*o.fontSize*1.2}">${xml(line)}</tspan>`).join("")}</text>`;
  else shape=`<path d="${drawingPathData(o)}" stroke="${o.stroke}" stroke-width="${o.strokeWidth}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`;
  return `<g transform="${drawingTransform(o)}">${shape}</g>`;
 }).join("");
 return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}"><rect width="100%" height="100%" fill="#FFFFFF"/>${objects}</svg>`;
}
// Encode well-formed UTF-8 even if pasted content contains an unpaired surrogate.
const svgUrl=(markup:string)=>"data:image/svg+xml;base64,"+btoa(Array.from(new TextEncoder().encode(markup),b=>String.fromCharCode(b)).join(""));
export function drawingSvgDataUrl(scene:RichDrawingBlock){return svgUrl(drawingSvgMarkup(scene));}
export function imageDisplayDimensions(b:RichImageBlock){return b.layout?.rotation===90||b.layout?.rotation===270?{width:b.height,height:b.width}:{width:b.width,height:b.height};}
export function imageLayoutDataUrl(b:RichImageBlock){
 if(!b.layout?.rotation)return b.data;
 const {width:w,height:h}=imageDisplayDimensions(b);
 return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g transform="translate(${w/2} ${h/2}) rotate(${b.layout.rotation})"><image x="${-b.width/2}" y="${-b.height/2}" width="${b.width}" height="${b.height}" href="${b.data}" xlink:href="${b.data}"/></g></svg>`);
}
