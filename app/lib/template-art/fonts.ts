import type {CSSProperties} from "react";
import type {TemplateStyle} from "./design-style";
const embedded=new Set<string>(["Playfair Display","Cormorant Garamond","Caveat","Bodoni Moda","Raleway"]);
export const templateFontFamily=(name?:string)=>name&&embedded.has(name)?'"'+name+'", Georgia, serif':name||"Arial";
const loaded=new WeakMap<Document,Map<string,Promise<unknown>>>();
export async function loadTemplateFonts(doc:Document,names:Iterable<string|undefined>){
 let cache=loaded.get(doc);if(!cache){cache=new Map();loaded.set(doc,cache);}
 const desired=new Set(names);
 if(!Array.from(desired).some(n=>n&&embedded.has(n)))return;
 const {TEMPLATE_FONT_ASSETS}=await import("./font-assets");
 await Promise.all(TEMPLATE_FONT_ASSETS.filter(a=>desired.has(a.family)).map(a=>{
  const key=a.family+":"+a.weight+":"+a.style;
  if(cache!.has(key))return cache!.get(key);
  const promise=(async()=>{const Ctor=doc.defaultView?.FontFace??FontFace;const face=new Ctor(a.family,'url(data:font/woff2;base64,'+a.data+')',{weight:String(a.weight),style:a.style});await face.load();doc.fonts.add(face);})().catch(e=>{cache!.delete(key);throw e;});
  cache!.set(key,promise);return promise;
 }));
}
export async function loadPrintedTemplateFonts(doc:Document){
 return loadTemplateFonts(doc,Array.from(doc.querySelectorAll<HTMLElement>("[data-template-font]")).map(el=>el.dataset.templateFont));
}
export function templateTextStyle(e:TemplateStyle&{field:string;kind?:string;image?:string}){
 if(/\b(?:QR|barcode)$/.test(e.field))return {};
 const styles:CSSProperties={opacity:e.opacity,transform:e.rotation?("rotate("+e.rotation+"deg)"):undefined,...(e.kind!=="shape"&&e.kind!=="table"&&!e.image?{letterSpacing:e.letterSpacing===undefined?undefined:e.letterSpacing+"em",lineHeight:e.lineHeight,textTransform:e.textCase==="uppercase"||e.textCase==="lowercase"?e.textCase:undefined,fontVariant:e.textCase==="small-caps"?"small-caps":undefined,textDecoration:e.underline?"underline":undefined,textShadow:e.textShadow?"0.05em 0.075em 0.12em #0004":undefined}: {})};
 return Object.fromEntries(Object.entries(styles).filter(([,v])=>v!==undefined)) as CSSProperties;
}
