"use client";

import React, {useId, useLayoutEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";

/**
 * Keep legacy developer dialogs in the browser's top layer. The app shell
 * has its own scrolling and stacking contexts, so increasing a descendant's
 * z-index cannot reliably put that dialog above the header.
 * Existing form state, save handlers and theme variables are retained.
 */
const css=`
.developer-viewport-dialog{
 position:fixed!important;inset:0!important;margin:0!important;
 width:100%!important;height:100%!important;height:100dvh!important;
 max-width:none!important;max-height:none!important;min-height:0!important;
 padding:0!important;border:0!important;background:transparent!important;
 overflow:hidden!important;overscroll-behavior:contain;
}
.developer-viewport-dialog:not([open]){display:none!important}
.developer-viewport-dialog[open]{display:block!important}
.developer-viewport-dialog::backdrop{background:transparent}
.developer-viewport-dialog > :is(.dp-overlay,.backup-modal-backdrop,.designer-modal-backdrop,.studio-modal-backdrop,.devdb-modal-backdrop,.deverrors-modal-backdrop,.devflags-modal-backdrop,.integration-modal-backdrop,.release-modal-backdrop,.devteam-modal-backdrop){
 position:fixed!important;inset:0!important;box-sizing:border-box!important;
 width:100%!important;height:100%!important;height:100dvh!important;
 max-height:none!important;overflow:hidden!important;isolation:isolate;
 grid-template-rows:minmax(0,1fr);
 padding-top:max(10px,env(safe-area-inset-top,0px))!important;
 padding-bottom:max(10px,env(safe-area-inset-bottom,0px))!important;
}
.developer-viewport-dialog > .dp-overlay{padding-inline:0!important;padding-top:env(safe-area-inset-top,0px)!important;padding-bottom:env(safe-area-inset-bottom,0px)!important}
.developer-viewport-dialog .dp-sheet{
 max-height:100%!important;min-height:0!important;overflow:hidden!important;
}
.developer-viewport-dialog :is(.dp-sheet-body,.dp-option-list){
 flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;
}
.developer-viewport-dialog :is(.dp-sheet-header,.dp-sheet-footer){flex-shrink:0}
.developer-viewport-dialog .dp-sheet-header{min-width:0}
.developer-viewport-dialog .dp-sheet-header>button{flex-shrink:0}
.developer-viewport-dialog :is(.backup-modal,.designer-modal,.studio-modal,.devdb-modal,.deverrors-modal,.devflags-modal,.integration-modal,.release-modal,.devteam-modal){
 max-height:100%!important;min-height:0!important;max-width:100%!important;
 overflow-y:auto!important;overscroll-behavior:contain!important;
}
.developer-viewport-dialog :is(.backup-modal-head,.designer-modal-head,.studio-modal-head,.devdb-modal-head,.deverrors-modal-head,.devflags-modal-head,.integration-modal-head,.release-modal-head,.devteam-modal-head){
 position:sticky!important;top:0!important;z-index:5!important;
 background:inherit!important;
}
.developer-viewport-dialog :is(.backup-modal-head,.designer-modal-head,.studio-modal-head,.devdb-modal-head,.deverrors-modal-head,.devflags-modal-head,.integration-modal-head,.release-modal-head,.devteam-modal-head)>button{flex-shrink:0}
@media(max-height:460px){
 .developer-viewport-dialog .dp-sheet-header,.developer-viewport-dialog .dp-sheet-footer{padding-block:8px}
 .developer-viewport-dialog .dp-sheet-header p{display:none}
}
@media print{.developer-viewport-dialog{display:none!important}}
`;

export default function DeveloperViewportPortal({children,onEscape}:{children:React.ReactNode;onEscape?:()=>void}){
 const anchor=useRef<HTMLSpanElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const titleId=useId();
 const [appearance,setAppearance]=useState<{style:React.CSSProperties;native:boolean}|null>(null);
 useLayoutEffect(()=>{
  const source=anchor.current;
  if(!source)return;
  const computed=getComputedStyle(source);
  const values:Record<string,string>={};
  for(const name of Array.from(computed))if(name.startsWith("--"))values[name]=computed.getPropertyValue(name);
  // Some engines do not enumerate inherited custom properties.
  for(const name of ["--primary-color","--surface","--card-bg","--card","--bg","--text","--border","--muted","--dp-primary","--dp-primary-text","--dp-bg","--dp-card","--dp-surface","--dp-text","--dp-muted","--dp-border","--dp-soft","--dp-muted-dot","--dev-primary"]){
   const value=computed.getPropertyValue(name);if(value)values[name]=value;
  }
  setAppearance({style:{...values,fontFamily:computed.fontFamily,fontSize:computed.fontSize,color:computed.color} as React.CSSProperties,native:!!source.closest(".platform-native")});
 },[]);
 useLayoutEffect(()=>{
  const element=dialog.current;
  if(!appearance||!element)return;
  const heading=element.querySelector("h2,h3");
  if(heading){if(!heading.id)heading.id=titleId;element.setAttribute("aria-labelledby",heading.id);}
  else element.setAttribute("aria-label","Developer workspace dialog");
  if(!element.open)element.showModal();
  return ()=>{if(element.open)element.close();};
 },[appearance,titleId]);
 return <>
  <span ref={anchor} style={{display:"none"}} aria-hidden="true"/>
  {appearance&&createPortal(
   <dialog ref={dialog} className={(appearance.native?"platform-native ":"")+"developer-viewport-dialog"} style={appearance.style} onCancel={e=>{e.preventDefault();onEscape?.();}}>
    <style>{css}</style>{children}
   </dialog>,document.body
  )}
 </>;
}
