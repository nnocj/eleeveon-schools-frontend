import {pageDimensions,type PageLayout} from "./page-layout";
export type PaperViewMode="fit"|"actual";
export const CSS_PX_PER_MM=96/25.4;
/** Page geometry in CSS pixels. Fit scales the dimensions and margins, but
 * deliberately keeps type at an editable size; exports own pagination. */
export function paperViewMetrics(layout:PageLayout,available:number,mode:PaperViewMode){
 const g=pageDimensions(layout),physicalWidth=g.widthMm*CSS_PX_PER_MM;
 const width=mode==="actual"?physicalWidth:Math.min(physicalWidth,Number.isFinite(available)&&available>0?available:physicalWidth);
 const px=width/g.widthMm;
 return {width,height:g.heightMm*px,left:layout.left*px,right:layout.right*px,top:layout.top*px,bottom:layout.bottom*px,
  contentWidth:g.contentMm*px,widthMm:g.widthMm,heightMm:g.heightMm,scale:px/CSS_PX_PER_MM};
}
export function rulerTicks(widthMm:number){
 if(!Number.isFinite(widthMm)||widthMm<=0||widthMm>500)return [];
 return Array.from({length:Math.floor(widthMm/5)+1},(_,i)=>({mm:i*5,percent:i*5/widthMm*100,major:i%2===0,label:i%4===0?String(i/2):undefined}));
}
