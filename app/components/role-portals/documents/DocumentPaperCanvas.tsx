"use client";
import React,{useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {DEFAULT_PAGE_LAYOUT,pageNumberText} from "../../../lib/documents/page-layout";
import {paperViewMetrics,rulerTicks} from "../../../lib/documents/paper-view";
import {useAuthoringRibbon} from "./AuthoringRibbon";

/** Local editing view only. The stored document and export remain unchanged. */
export function DocumentPaperHeading(){const r=useAuthoringRibbon();return r?<>{r.paperRunningHeader&&<div className="doc-live-running-header">{r.paperRunningHeader}</div>}{r.paperHeading}</>:null;}
export function DocumentPaperFooter(){const r=useAuthoringRibbon();if(!r)return null;const l=r.paperLayout??DEFAULT_PAGE_LAYOUT;const label=[l.footerText,pageNumberText(l,r.paperCover?1:0,undefined,!!r.paperCover)].filter(Boolean).join(" · ");return (label||r.paperFooter)?<footer className="doc-live-footer" style={{textAlign:l.numbering?.align??"center"}}>{r.paperFooter}{label&&<small>{label}</small>}</footer>:null;}
export default function DocumentPaperCanvas({children,fragment=false}:{children:ReactNode;fragment?:boolean}){
 const ribbon=useAuthoringRibbon();
 const viewport=useRef<HTMLDivElement>(null),[available,setAvailable]=useState(0);
 const layout=ribbon?.paperLayout??DEFAULT_PAGE_LAYOUT,mode=ribbon?.paperView??"fit";
 const metrics=useMemo(()=>paperViewMetrics(layout,available,mode),[layout,available,mode]);
 useLayoutEffect(()=>{
  const el=viewport.current;if(!el)return;
  const measure=()=>setAvailable(el.clientWidth);
  measure();const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
  observer?.observe(el);window.addEventListener("resize",measure);
  return()=>{observer?.disconnect();window.removeEventListener("resize",measure);};
 },[]);
 const style={
  "--rich-paper-color":layout.paperColor??"#FFFFFF","--rich-paper-ink":layout.textColor??"#18212D","--rich-paper-width":metrics.width+"px","--rich-paper-height":metrics.height+"px",
  "--rich-paper-top":(fragment?Math.min(metrics.top,24):metrics.top)+"px","--rich-paper-right":metrics.right+"px",
  "--rich-paper-bottom":(fragment?Math.min(metrics.bottom,24):metrics.bottom)+"px","--rich-paper-left":metrics.left+"px"
 } as React.CSSProperties;
 const ticks=useMemo(()=>rulerTicks(metrics.widthMm),[metrics.widthMm]);
 if(!ribbon)return <>{children}</>;
 return <div ref={viewport} className="document-paper-viewport" data-paper-view={mode}>
  <style>{css}</style>
  <div className="document-paper-width" style={style}>
   {ribbon.paperRuler&&<div className="document-paper-ruler" aria-label={layout.paperSize+" "+layout.orientation+", "+metrics.widthMm+" by "+metrics.heightMm+" millimetres, left margin "+layout.left+" mm, right margin "+layout.right+" mm"}>
    <div className="document-paper-ruler-margins" style={{left:metrics.left,width:metrics.contentWidth}}/>
    {ticks.map(t=><span className={t.major?"paper-tick paper-tick-major":"paper-tick"} key={t.mm} style={{left:t.percent+"%"}}>{t.label!==undefined&&<small>{t.label}</small>}</span>)}
    <span className="document-paper-ruler-unit">cm</span>
   </div>}
   {!fragment&&ribbon.paperCover&&<div className="doc-live-cover" style={{padding:"var(--rich-paper-top) var(--rich-paper-right) var(--rich-paper-bottom) var(--rich-paper-left)"}}>{ribbon.paperRunningHeader&&<div className="doc-live-running-header">{ribbon.paperRunningHeader}</div>}{ribbon.paperCover}<footer className="doc-live-footer" style={{textAlign:layout.numbering?.align??"center"}}>{ribbon.paperFooter}<small>{[layout.footerText,pageNumberText(layout,0,undefined,true)].filter(Boolean).join(" · ")}</small></footer></div>}
   {children}
  </div>
 </div>;
}
const css=`
.document-paper-viewport{width:100%;min-width:0;max-width:100%;overflow-x:auto;overscroll-behavior-x:contain;padding:0 0 3px;scrollbar-width:thin}
.document-paper-width{box-sizing:border-box;width:var(--rich-paper-width);max-width:none;margin-inline:auto;min-width:0}
.document-paper-viewport[data-paper-view="actual"] .document-paper-width{margin-inline:auto}
.document-paper-viewport .rich-layout.rich-paper-surface,.document-paper-viewport .question-paper-field{width:100%;max-width:none;min-width:0;box-sizing:border-box;padding:var(--rich-paper-top) var(--rich-paper-right) var(--rich-paper-bottom) var(--rich-paper-left)}
.document-paper-viewport .question-paper-field{background:var(--rich-paper-color,#fff);color:var(--rich-paper-ink,#18212d)}
.document-paper-viewport .rich-layout.rich-paper-surface:not(.rich-paper-fragment){min-height:var(--rich-paper-height)}
.document-paper-viewport .rich-layout.rich-paper-fragment{min-height:260px}
.document-paper-ruler{background:var(--surface,#fff);color:var(--muted,#64748b);height:25px;position:relative;margin-bottom:5px;overflow:hidden;border:1px solid var(--border,#d4dae3);border-radius:2px;font-size:10px}
.document-paper-ruler-margins{position:absolute;top:0;bottom:0;background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff));border-inline:1px solid var(--primary-color,#8a38cb)}
.paper-tick{position:absolute;bottom:0;height:5px;border-left:1px solid currentColor;pointer-events:none}.paper-tick-major{height:10px}
.paper-tick small{position:absolute;bottom:9px;left:2px;font-size:9px;font-weight:400}
.document-paper-ruler-unit{position:absolute;right:3px;top:2px;font-size:9px}
.doc-live-cover{position:relative;box-sizing:border-box;background:var(--rich-paper-color,#fff);color:var(--rich-paper-ink,#18212d);width:100%;min-height:var(--rich-paper-height);display:flex;flex-direction:column;gap:10px;border:1px solid #cdd2db;box-shadow:0 2px 10px #00000012;margin-bottom:14px}.doc-live-running-header{font:10px Arial;text-align:center;color:#555;margin-bottom:8px;position:relative;z-index:1}.doc-live-footer{order:99999;margin-top:auto;padding-top:12px;font:10px Arial;color:#555;position:relative;z-index:1}.doc-live-footer small{display:block;margin-top:3px}.doc-artwork{order:0;z-index:1}.doc-art-edit{position:absolute!important;inset:0!important;border:0!important;background:transparent!important;padding:0!important;cursor:pointer;width:100%;height:100%;border-radius:0!important}.doc-art-edit:hover,.doc-art-edit:focus-visible{outline:1px dashed var(--primary-color,#245b9b)}.doc-art-error{font-size:11px;color:#92400e;padding:6px}.doc-live-cover .doc-live-footer{position:absolute;bottom:3px;left:var(--rich-paper-left);right:var(--rich-paper-right);max-height:var(--rich-paper-bottom);padding-top:0;overflow:hidden}.doc-live-cover .doc-live-running-header{position:absolute;top:5px;left:var(--rich-paper-left);right:var(--rich-paper-right)}
@media print{.document-paper-ruler,.doc-art-edit{display:none}}
`;
