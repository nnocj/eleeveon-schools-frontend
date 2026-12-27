import {validateSectionLayout,sectionWidths} from "./question-layout";
import {pageDimensions,pageNumberText,type PageLayout} from "./page-layout";
import type {ExamArtwork} from "./exam-publication-render";
import {CSS_PX_PER_MM} from "./paper-view";
import {paginateDocument,PAGE_MEASURE_SAFETY,type PageToken} from "./page-pagination";

type Item={node:HTMLElement;after:number};
type Result={pages:HTMLElement[];host:HTMLElement;setZoom:(fit:boolean)=>void;goTo:(page:number)=>void;dispose:()=>void};
const isText=(node:HTMLElement)=>node.matches(".rich-print-text,.body,.resource");
const bounds=(text:string)=>{
 const offsets=[0];
 if(typeof Intl.Segmenter==="function"){
  for(const s of new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(text))offsets.push(s.index+s.segment.length);
 }else{let i=0;for(const part of Array.from(text)){i+=part.length;if(!/\p{M}/u.test(text[i]??""))offsets.push(i);}}
 return offsets;
};
/** Print text nodes are generated as direct styled spans, plus a separate
 * list label. Slice each span independently so even a substring contained in
 * a single formatted run retains its font, bold, highlight and tone marks. */
function textFragment(node:HTMLElement,start:number,end:number):HTMLElement{
 const copy=node.cloneNode(false) as HTMLElement,marker=node.querySelector<HTMLElement>("[data-print-list-marker]");
 let offset=0;
 if(marker&&start===0)copy.append(marker.cloneNode(true));
 for(const child of Array.from(node.childNodes)){
  if(child===marker)continue;
  const text=child.textContent??"",next=offset+text.length,a=Math.max(start,offset),b=Math.min(end,next);
  if(b>a){const part=child.cloneNode(false);part.textContent=text.slice(a-offset,b-offset);copy.append(part);}
  offset=next;
 }
 if(start>0){copy.style.textIndent="0";copy.style.marginTop="0";}
 if(end<offset)copy.style.marginBottom="0";
 return copy;
}
function tableFragment(node:HTMLElement,start:number,end:number){
 const t=node.cloneNode(false) as HTMLTableElement,source=node as HTMLTableElement;
 if(source.tHead)t.append(source.tHead.cloneNode(true));
 const body=node.ownerDocument.createElement("tbody");
 Array.from(source.tBodies).flatMap(b=>Array.from(b.rows)).slice(start,end).forEach(row=>body.append(row.cloneNode(true)));
 t.append(body);return t;
}
function flowTokens(source:HTMLElement):PageToken<Item>[]{
 const tokens:PageToken<Item>[]=[];
 const push=(node:HTMLElement,after=0,keepNext=false)=>{
  if(node.classList.contains("document-column-break"))tokens.push({kind:"column"});
  else tokens.push({kind:"item",value:{node,after},keepNext});
 };
 for(const child of Array.from(source.children) as HTMLElement[]){
  if(child.matches(".document-watermark,.preview-running"))continue;
  if(child.classList.contains("document-flow")){
   tokens.push({kind:"section",columns:Number(child.style.columnCount) as 1|2|3,nextPage:child.classList.contains("document-page-start"),layout:child.dataset.sectionLayout?validateSectionLayout(JSON.parse(child.dataset.sectionLayout)):undefined});
   for(const el of Array.from(child.children) as HTMLElement[]){
    if(el.classList.contains("exam-group")){
     if(el.dataset.keepTogether==="true"&&!el.querySelector(".document-column-break")){push(el);continue;}
     const items=Array.from(el.children) as HTMLElement[];
     items.forEach((n,i)=>push(n,i===items.length-1?5*96/72:0,/^H[234]$/.test(n.tagName)||el.classList.contains("question")&&i===0&&items.length>1));
    }else push(el,0,/^H[234]$/.test(el.tagName));
   }
  }else push(child,0,child.tagName==="HEADER");
 }
 return tokens;
}
export const PAGINATED_PRINT_CSS=`
 .pagination-measure{position:absolute!important;left:-100000px!important;top:0!important;visibility:hidden!important;pointer-events:none!important;display:block!important;padding:0!important;margin:0!important;min-height:0!important;width:auto!important;box-shadow:none!important}
 .page-item{display:flow-root;min-width:0;overflow-wrap:anywhere}
 .paginated-host{width:100%;padding:12px 10px;box-sizing:border-box;overflow-x:auto}
 .page-wrap{position:relative;margin:0 auto 14px;flex:none}
 main.paginated-sheet{position:relative;width:var(--page-width)!important;height:var(--page-height)!important;min-height:0!important;padding:0!important;margin:0!important;transform-origin:top left;overflow:visible;box-sizing:border-box}
 .page-main{position:absolute!important;top:var(--page-top);left:var(--page-left);right:var(--page-right);height:var(--page-content-height);min-width:0}
 .page-band{display:grid;align-items:start;min-width:0;grid-template-columns:repeat(var(--page-columns),minmax(0,1fr));column-gap:var(--page-gap)}
 .page-cell{min-width:0;display:flow-root}
 .page-running{position:absolute!important;left:var(--page-left);right:var(--page-right);display:flex;align-items:center;justify-content:center;text-align:center;color:#555;font-size:9pt;line-height:1.12;overflow-wrap:anywhere;white-space:pre-wrap;min-width:0}
 .page-running-top{top:2mm;height:calc(var(--page-top) - 4mm)}
 .page-running-bottom{bottom:2mm;height:calc(var(--page-bottom) - 4mm)}
 .page-running span{display:block;max-width:100%}
 .paginated-sheet .document-watermark{position:absolute!important;top:50%;left:50%;max-height:56%;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .paginated-sheet .rich-print-image,.pagination-measure .rich-print-image{max-width:100%}
 .paginated-sheet .rich-print-table,.pagination-measure .rich-print-table{table-layout:fixed}
 .paginated-sheet .exam-break,.pagination-measure .exam-break{break-before:auto}
 .toolbar{z-index:5}.toolbar .page-status{margin-right:auto;font-size:12px;color:#475569;flex:1}.toolbar input{width:58px;min-height:34px;font:inherit;padding:4px}
 @media print{
  .paginated-host{padding:0!important;overflow:visible!important;width:auto!important}
  .page-wrap{width:auto!important;height:calc(var(--page-height) - .4mm)!important;margin:0!important;break-after:page;page-break-after:always;overflow:visible!important}
  .page-wrap:last-child{break-after:auto;page-break-after:auto}
  main.paginated-sheet{height:calc(var(--page-height) - .4mm)!important;transform:none!important;box-shadow:none!important;break-inside:avoid;page-break-inside:avoid;margin:0!important}
  .paginated-sheet .page-band,.paginated-sheet .page-cell,.paginated-sheet .page-item{break-inside:avoid}
  .pagination-measure{display:none!important}
 }
`;
/** One measurement and page tree serves both screen and print. If content
 * cannot be split without loss, throw and leave the native-print source intact. */
export function makePaginatedPrint(source:HTMLElement,layout:PageLayout,runningHeader:string,footerArt?:ExamArtwork,hasCover=false):Result{
 const doc=source.ownerDocument,win=doc.defaultView;if(!win)throw Error("Preview window is unavailable.");
 const g=pageDimensions(layout),px=CSS_PX_PER_MM,width=g.contentMm*px,height=g.bodyHeightMm*px-PAGE_MEASURE_SAFETY;
 const measureRoot=doc.createElement("main");measureRoot.className=source.className+" pagination-measure";measureRoot.setAttribute("aria-hidden","true");
 const measureCell=doc.createElement("div");measureCell.className="page-cell";measureRoot.append(measureCell);
 doc.body.append(measureRoot);
 const cache=new WeakMap<Item,Map<number,number>>();
 const wrap=(item:Item)=>{const wrapper=doc.createElement("div");wrapper.className="page-item";wrapper.style.paddingBottom=item.after+"px";wrapper.append(item.node.cloneNode(true));return wrapper;};
 function measure(item:Item,w:number){
  const saved=cache.get(item);if(saved?.has(w))return saved.get(w)!;
  measureCell.style.width=w+"px";
  const wrapper=wrap(item);measureCell.replaceChildren(wrapper);
  const h=wrapper.getBoundingClientRect().height;
  if(wrapper.scrollWidth>w+2)throw Error("Content is wider than its column.");
  const values=saved??new Map<number,number>();values.set(w,Math.max(0.1,h));cache.set(item,values);return Math.max(0.1,h);
 }
 function split(item:Item,w:number,available:number):[Item,Item]|null{
  const node=item.node;
  if(node.classList.contains("exam-group")&&node.dataset.keepTogether==="true"){
   if(measure(item,w)<=height)return null;
   const children=Array.from(node.children);
   for(let i=children.length-1;i>=1;i--){
    const a=node.cloneNode(false) as HTMLElement,b=node.cloneNode(false) as HTMLElement;
    children.slice(0,i).forEach(c=>a.append(c.cloneNode(true)));children.slice(i).forEach(c=>b.append(c.cloneNode(true)));
    const left={node:a,after:0},right={node:b,after:item.after};
    if(measure(left,w)<=available)return [left,right];
   }
   return null;
  }
  if(isText(node)){
   const marker=node.querySelector("[data-print-list-marker]"),text=(node.textContent??"").slice(marker?.textContent?.length??0),offsets=bounds(text);
   if(offsets.length<3)return null;
   let low=1,high=offsets.length-2,best=0;
   while(low<=high){const m=(low+high)>>1;const a={node:textFragment(node,0,offsets[m]),after:0};if(measure(a,w)<=available){best=m;low=m+1;}else high=m-1;}
   if(!best)return null;
   // Prefer a nearby word boundary, without throwing away existing content
   // or changing the stored paragraph. The remainder begins at that boundary.
   for(let i=best;i>=Math.max(1,best-24);i--)if(/\s$/u.test(text.slice(0,offsets[i]))){best=i;break;}
   const at=offsets[best];return [{node:textFragment(node,0,at),after:0},{node:textFragment(node,at,text.length),after:item.after}];
  }
  if(node.tagName==="TABLE"){
   const rows=Array.from((node as HTMLTableElement).tBodies).reduce((n,b)=>n+b.rows.length,0);
   for(let i=rows-1;i>=1;i--){const a={node:tableFragment(node,0,i),after:0};if(measure(a,w)<=available)return [a,{node:tableFragment(node,i,rows),after:item.after}];}
  }
  return null;
 }
 const host=doc.createElement("div");host.className="paginated-host";
 const pages:HTMLElement[]=[],wrappers:HTMLElement[]=[];
 const size=(el:HTMLElement)=>{
  const props:Record<string,number>={"--page-width":g.widthMm,"--page-height":g.heightMm,"--page-top":layout.top,"--page-right":layout.right,"--page-bottom":layout.bottom,"--page-left":layout.left,"--page-gap":layout.gapMm};
  Object.entries(props).forEach(([k,v])=>el.style.setProperty(k,v+"mm"));
  el.style.setProperty("--page-content-height",height+"px");
 };
 try{
  // Reduce very tall illustrations for the selected paper before measuring,
  // with captions still measured independently. Original nodes remain intact.
  const tokens=flowTokens(source).map(t=>{
   if(t.kind!=="item"||!t.value.node.classList.contains("rich-print-image"))return t;
   const node=t.value.node.cloneNode(true) as HTMLElement,img=node.querySelector("img");
   if(img){img.style.maxHeight=Math.max(20,height-75)+"px";img.style.objectFit="contain";}
   return {...t,value:{...t.value,node}};
  });
  const plan=paginateDocument(tokens,{width,height,gap:layout.gapMm*px},{measure,split});
  const watermark=source.querySelector(".document-watermark");
  function running(sheet:HTMLElement,text:string,side:"top"|"bottom"){
   if(!text&&!(side==="bottom"&&footerArt))return;
   const el=doc.createElement("div");el.className="page-running page-running-"+side;const span=doc.createElement("span");span.textContent=text;
   if(side==="bottom"){el.style.flexDirection="column";el.style.alignItems=layout.numbering?.align==="left"?"flex-start":layout.numbering?.align==="right"?"flex-end":"center";if(footerArt){const image=doc.createElement("img");image.src=footerArt.data;image.alt="Footer design";image.style.cssText="display:block;align-self:center;max-width:100%;height:auto;max-height:"+Math.max(3,layout.bottom-12)+"mm;object-fit:contain;";el.append(image);}}
   if(text)el.append(span);sheet.append(el);
  }
  plan.forEach((p,index)=>{
   const shell=doc.createElement("div");shell.className="page-wrap";size(shell);
   const sheet=doc.createElement("main");sheet.className=source.className+" paginated-sheet";sheet.setAttribute("aria-label","Page "+(index+1));size(sheet);
   if(watermark)sheet.append(watermark.cloneNode(true));
   running(sheet,runningHeader,"top");
   const content=doc.createElement("div");content.className="page-main";
   p.bands.forEach(b=>{
    if(!b.cells.some(c=>c.items.length))return;
    const band=doc.createElement("div");band.className="page-band";band.style.setProperty("--page-columns",String(b.columns));
    if(b.layout){band.style.columnGap=b.layout.gap+"mm";band.style.gridTemplateColumns=sectionWidths(b.layout).map(v=>v+"fr").join(" ");band.style.position="relative";
     if(b.layout.divider!=="none"&&b.columns>1){let cumulative=0;const widths=sectionWidths(b.layout);widths.slice(0,-1).forEach((v,i)=>{cumulative+=v;const line=doc.createElement("span");line.setAttribute("aria-hidden","true");line.style.cssText="position:absolute;top:0;bottom:0;border-left:"+b.layout!.dividerWidth+"pt "+b.layout!.divider+" "+b.layout!.dividerColor+";pointer-events:none;left:calc("+cumulative+"% + "+((i+.5)-(b.columns-1)*cumulative/100)*b.layout!.gap+"mm);";band.append(line);});}}

    b.cells.forEach(c=>{const cell=doc.createElement("div");cell.className="page-cell";c.items.forEach(item=>cell.append(wrap(item)));band.append(cell);});content.append(band);
   });
   sheet.append(content);
   const number=pageNumberText(layout,index,plan.length,hasCover);
   running(sheet,[layout.footerText,number].filter(Boolean).join(" · "),"bottom");
   shell.append(sheet);host.append(shell);pages.push(sheet);wrappers.push(shell);
  });
  source.after(host);
  // Verify rendered geometry before removing the fallback. If an unusual
  // browser, font, row or equation overflows, use the native browser engine.
  for(const sheet of pages){
   const content=sheet.querySelector<HTMLElement>(".page-main")!;
   if(content.scrollHeight>content.clientHeight+1||content.scrollWidth>content.clientWidth+2)throw Error("Page content does not fit.");
   for(const el of Array.from(sheet.querySelectorAll<HTMLElement>(".page-running"))){
    const span=el.querySelector("span")!;let size=9;
    while(span&&span.getBoundingClientRect().height>el.clientHeight&&size>7){el.style.fontSize=--size+"pt";}
    if(span&&span.getBoundingClientRect().height>el.clientHeight+1)throw Error("Running header or footer does not fit.");
   }
  }
 }catch(e){host.remove();throw e;}finally{measureRoot.remove();}
 let fit=true;
 const setZoom=(value:boolean)=>{
  fit=value;const physicalWidth=g.widthMm*px,physicalHeight=g.heightMm*px,s=fit?Math.min(1,Math.max(1,host.clientWidth-22)/physicalWidth):1;
  wrappers.forEach((wrap,i)=>{wrap.style.width=physicalWidth*s+"px";wrap.style.height=physicalHeight*s+"px";pages[i].style.transform=s===1?"none":"scale("+s+")";});
 };
 const resize=()=>setZoom(fit);win.addEventListener("resize",resize);
 return {pages,host,setZoom,goTo:index=>wrappers[Math.max(0,Math.min(wrappers.length-1,index-1))]?.scrollIntoView({block:"start",behavior:"auto"}),dispose:()=>{win.removeEventListener("resize",resize);host.remove();}};
}
