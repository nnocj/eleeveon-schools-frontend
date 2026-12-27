import {sectionWidths,type SectionLayout} from "./question-layout";
import type {ColumnCount} from "./page-layout";

/** Disposable pagination plan for the read-only print surface. The document
 * model remains unmodified; adapters measure the very elements to be printed. */
export type PageToken<T>={kind:"item";value:T;keepNext?:boolean}|{kind:"page"}|{kind:"column"}|{kind:"section";columns:ColumnCount;nextPage?:boolean;layout?:SectionLayout};
export type PageCell<T>={height:number;items:T[]};
export type PageBand<T>={columns:ColumnCount;cells:PageCell<T>[];height:number;layout?:SectionLayout};
export type PlannedPage<T>={bands:PageBand<T>[]};
export type PaginationAdapter<T>={measure:(value:T,width:number)=>number;split:(value:T,width:number,available:number)=>[T,T]|null};
export type PaginationGeometry={width:number;height:number;gap:number;maxPages?:number};
export const PAGE_MEASURE_SAFETY=2; // subpixel rounding / print device tolerances
export function paginateDocument<T>(tokens:readonly PageToken<T>[],geometry:PaginationGeometry,adapter:PaginationAdapter<T>):PlannedPage<T>[]{
 const {width,height,gap,maxPages=200}=geometry;
 if(![width,height,gap].every(Number.isFinite)||width<=0||height<=0||gap<0)throw Error("Invalid printable area.");
 const pages:PlannedPage<T>[]=[];
 let page:PlannedPage<T>,band:PageBand<T>,column=0,columns:ColumnCount=1,sectionLayout:SectionLayout|undefined;
 const makeBand=(n:ColumnCount):PageBand<T>=>({columns:n,layout:sectionLayout,cells:Array.from({length:n},()=>({height:0,items:[]})),height:0});
 const hasContent=(p:PlannedPage<T>)=>p.bands.some(b=>b.cells.some(c=>c.items.length));
 function newPage(){if(pages.length>=maxPages)throw Error("Page preview exceeds its limit.");band=makeBand(columns);page={bands:[band]};pages.push(page);column=0;}
 function balanceBand(band:PageBand<T>){
  const cfg=band.layout;if(!cfg||cfg.columns<2)return;
  const all=band.cells.flatMap(c=>c.items);if(all.length<cfg.columns||all.some(item=>adapter.measure(item,(width-(cfg.columns-1)*cfg.gap*96/25.4)*Math.min(...sectionWidths(cfg))/100)>height))return;
  const widths=sectionWidths(cfg).map(w=>(width-(cfg.columns-1)*cfg.gap*96/25.4)*w/100);
  const tryFit=(limit:number)=>{const cells=widths.map(()=>({height:0,items:[] as T[]}));let c=0;for(const item of all){let h=adapter.measure(item,widths[c]);while(cells[c].height+h>limit+.01){if(++c>=cells.length)return null;h=adapter.measure(item,widths[c]);}cells[c].items.push(item);cells[c].height+=h;}return cells;};
  let lo=0,hi=band.height,best=tryFit(hi);if(!best)return;
  for(let i=0;i<16;i++){const mid=(lo+hi)/2,fit=tryFit(mid);if(fit){best=fit;hi=mid;}else lo=mid;}
  const h=Math.max(...best.map(c=>c.height));if(h<=band.height+.01){band.cells=best;band.height=h;}
 }
 function startBand(n:ColumnCount){balanceBand(band);columns=n;const fresh=makeBand(n);if(!band.cells.some(c=>c.items.length))page.bands[page.bands.length-1]=fresh;else page.bands.push(fresh);band=fresh;column=0;}
 function advance(){if(column+1<columns){column++;}else newPage();}
 function usedAbove(){return page.bands.slice(0,-1).reduce((sum,b)=>sum+b.height,0);}
 const available=()=>height-usedAbove()-band.cells[column].height;
 const measure=(item:T,w:number)=>{const h=adapter.measure(item,w);if(!Number.isFinite(h)||h<=0)throw Error("Content cannot be measured.");return h;};
 function place(item:T,h:number){const c=band.cells[column];c.items.push(item);c.height+=h;band.height=Math.max(band.height,c.height);}
 newPage();
 let operations=0;
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i];
  if(token.kind==="page"){if(hasContent(page!))newPage();continue;}
  if(token.kind==="column"){if(hasContent(page!))advance();continue;}
  if(token.kind==="section"){
   sectionLayout=token.layout;
   if(token.nextPage&&hasContent(page!)){columns=token.columns;newPage();}
   else startBand(token.columns);
   continue;
  }
  let item=token.value,first=true;
  while(true){
   if(++operations>15000)throw Error("Page preview is too complex.");
   const w=sectionLayout?(width-(columns-1)*sectionLayout.gap*96/25.4)*sectionWidths(sectionLayout)[column]/100:(width-(columns-1)*gap)/columns;
   if(w<=0)throw Error("Columns do not fit.");
   const h=measure(item,w);
   let left=available();
   // Move a short heading and the following short item together where
   // possible. Never prevent progress for a heading + oversized paragraph.
   const next=tokens[i+1];
   if(first&&token.keepNext&&next?.kind==="item"&&h<=left){
    const combined=h+measure(next.value,w);
    if(combined<=height&&combined>left){advance();left=available();if(combined>left&&usedAbove()>0){newPage();left=available();}}
   }
   if(h<=left){place(item,h);break;}
   // Keep ordinary items together. Only split content that cannot fit a
   // whole empty column, or if the remaining column is substantially usable.
   const canSplit=h>height||left>=Math.min(100,height*.2);
   const cut=canSplit&&left>0?adapter.split(item,w,left):null;
   if(cut){
    const a=measure(cut[0],w),b=measure(cut[1],w);
    if(a>left||b>=h-.01)throw Error("Content split did not make progress.");
    place(cut[0],a);item=cut[1];first=false;advance();continue;
   }
   if(!hasContent(page!)&&column===0)throw Error("An indivisible item exceeds the printable area.");
   // A partially used band can fill every column without fitting even the
   // first line of an item. Advancing starts a fresh page after the last column.
   advance();
  }
 }
 for(const p of pages)for(const band of p.bands)balanceBand(band);
 const useful=pages.filter(p=>hasContent(p));
 return useful.length?useful:pages.slice(0,1);
}
