"use client";
import React,{useEffect,useLayoutEffect,useRef,type ReactNode} from "react";
import BranchViewportPortal from "../shell/BranchViewportPortal";
import {inlineSelection,setInlineSelection} from "../../../lib/documents/rich-inline-dom";

let lastWritingField:HTMLElement|null=null;
let lastSelection:FocusBookmark|null=null;
/** Remember the page's last writing field even when a ribbon button takes focus. */
export function useRememberAuthoringCaret(){
 useEffect(()=>{
  const record=(event:FocusEvent)=>{
   const el=event.target;if(!(el instanceof HTMLElement)||!el.closest(".docs-editor-canvas")||el.closest(".authoring-tool-modal"))return;
   if(el.isContentEditable||el instanceof HTMLTextAreaElement||el instanceof HTMLInputElement&&el.type==="text"){lastWritingField=el;lastSelection=bookmark(el);}
  };
  const recordSelection=()=>{if(document.activeElement===lastWritingField){const next=bookmark(lastWritingField);if(next&&typeof next.start==="number")lastSelection=next;}};
  document.addEventListener("focusin",record);document.addEventListener("selectionchange",recordSelection);document.addEventListener("select",recordSelection,true);
  return()=>{document.removeEventListener("focusin",record);document.removeEventListener("selectionchange",recordSelection);document.removeEventListener("select",recordSelection,true);lastWritingField=null;lastSelection=null;};
 },[]);
}
type FocusBookmark={el:HTMLElement;start?:number|null;end?:number|null};
function bookmark(el:HTMLElement|null):FocusBookmark|null{
 if(!el?.isConnected)return null;
 if(el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement)return {el,start:el.selectionStart,end:el.selectionEnd};
 const range=inlineSelection(el);return {el,start:range?.start,end:range?.end};
}
function restore(bookmark:FocusBookmark|null){
 if(!bookmark?.el.isConnected)return;
 const {el,start,end}=bookmark;
 if(el.closest("[inert]"))return;
 el.focus({preventScroll:true});
 if((el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement)&&typeof start==="number"&&typeof end==="number"){try{el.setSelectionRange(start,end);}catch{}}
 else if(el.isContentEditable&&typeof start==="number"&&typeof end==="number")setInlineSelection(el,{start,end});
}
/** Keep the editor mounted and its scroll surface unchanged while tools are open. */
export default function AuthoringDialog({title,onClose,children,id}:{title:string;onClose:()=>void;children:ReactNode;id?:string}){
 const dialog=useRef<HTMLElement>(null),close=useRef<HTMLButtonElement>(null),closeRef=useRef(onClose);
 closeRef.current=onClose;
 useLayoutEffect(()=>{
  const previous=document.activeElement as HTMLElement|null;
  const current=bookmark(lastWritingField);const saved=typeof current?.start==="number"?current:lastSelection?.el===lastWritingField?lastSelection:current;
  const node=dialog.current;
  if(!node)return;
  const layer=node.closest(".branch-viewport-layer");
  const inerted=Array.from(document.body.children).filter((el):el is HTMLElement=>el instanceof HTMLElement&&el!==layer&&!el.inert&&!["SCRIPT","STYLE","LINK"].includes(el.tagName));
  inerted.forEach(el=>{el.inert=true;});
  close.current?.focus({preventScroll:true});
  const key=(event:KeyboardEvent)=>{
   if(layer?.closest("[inert]"))return;
   if(event.key==="Escape"){event.preventDefault();event.stopImmediatePropagation();closeRef.current();return;}
   if(event.key!=="Tab")return;
   const list=Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), a[href], [contenteditable=true], [tabindex="0"]')).filter(el=>el.getClientRects().length>0&&!el.closest("[inert]"));
   const first=list[0],last=list[list.length-1],active=document.activeElement;
   if(!first){event.preventDefault();node.focus();return;}
   if(!node.contains(active)||(event.shiftKey?active===first:active===last)){event.preventDefault();(event.shiftKey?last:first)?.focus();}
  };
  window.addEventListener("keydown",key,true);
  return()=>{window.removeEventListener("keydown",key,true);inerted.forEach(el=>{el.inert=false;});
   requestAnimationFrame(()=>{const active=document.activeElement;if(active instanceof HTMLElement&&active!==document.body&&active!==previous&&active.closest(".docs-editor-canvas"))return;
    // Do not focus a detached old question after inserting/moving questions.
    if(saved?.el.isConnected)restore(saved);else if(previous?.isConnected&&!previous.closest("[inert]"))previous.focus({preventScroll:true});});
  };
 },[]);
 return <BranchViewportPortal themeSourceClass=".docs-workspace"><div className="ba-modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section ref={dialog} id={id} className="ba-modal docs-modal authoring-tool-modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==="Enter"&&e.target instanceof HTMLInputElement&&!["button","file","checkbox","radio","color"].includes(e.target.type))e.preventDefault();}}>
   <style>{css}</style>
   <header className="ba-modal-head docs-modal-head"><h2>{title}</h2><button ref={close} type="button" className="ba-modal-close" aria-label={"Close "+title} onClick={onClose}>×</button></header>
   <div className="authoring-tool-body">{children}</div>
  </section>
 </div></BranchViewportPortal>;
}
const css=`
.authoring-tool-modal .authoring-tool-body{min-width:0}
.authoring-tool-modal .docs-modal-head{padding:3px 0 9px;margin-bottom:8px}
.authoring-tool-modal .docs-modal-head h2{font-size:17px}
.authoring-tool-modal .authoring-tool-body>.docs-editor-properties,.authoring-tool-modal .authoring-tool-body>.docs-editor-downloads{margin:0;padding:0;border:0;background:transparent}
.authoring-tool-modal .rich-format,.authoring-tool-modal .rich-paragraph,.authoring-tool-modal .rich-find{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.authoring-tool-modal .rich-paragraph label,.authoring-tool-modal .rich-color{flex:1 1 130px}
.authoring-tool-modal .question-option{display:flex;gap:6px;align-items:center}
.authoring-tool-modal .question-option>label{flex:1;min-width:0}
@media(max-width:640px){.authoring-tool-modal .docs-modal-head{padding:0 0 8px}.authoring-tool-modal :is(input,select,textarea){font-size:16px}}
`;
