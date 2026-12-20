"use client";

import React,{createContext,useContext,useMemo,useState,useLayoutEffect,useId,useRef,type ReactNode} from "react";
import {createPortal} from "react-dom";
import AuthoringDialog from "./AuthoringDialog";
import type {PaperViewMode} from "../../../lib/documents/paper-view";
import type {PageLayout} from "../../../lib/documents/page-layout";
import type {DocumentKind} from "../../../lib/documents/document-model";

const tabs=["file","home","insert","layout","content","review","view"] as const;
export type AuthoringTab=typeof tabs[number];
type RibbonHost=AuthoringTab|"quick";
type Targets=Partial<Record<RibbonHost,HTMLDivElement|null>>;
type RibbonContextValue={paperView:PaperViewMode;setPaperView:(value:PaperViewMode)=>void;paperRuler:boolean;setPaperRuler:(value:boolean)=>void;paperLayout?:PageLayout;paperWatermark?:string;suspended:boolean;active:AuthoringTab;setActive:(tab:AuthoringTab)=>void;targets:Targets;refs:Record<RibbonHost,(node:HTMLDivElement|null)=>void>;compact:boolean;openGroup:string|null;setOpenGroup:React.Dispatch<React.SetStateAction<string|null>>;blocked:boolean;setBlocked:(value:boolean)=>void};
const RibbonContext=createContext<RibbonContextValue|null>(null);
// Match WAK's touch breakpoints, including compact landscape phones.
const compactQuery="(max-width: 759px), (max-width: 900px) and (any-pointer: coarse), (max-width: 1100px) and (any-pointer: coarse) and (max-height: 600px)";
export function useAuthoringRibbon(){return useContext(RibbonContext);}
export function AuthoringRibbonProvider({children,initial="home",suspended=false,paperLayout,paperWatermark}:{children:ReactNode;initial?:AuthoringTab;suspended?:boolean;paperLayout?:PageLayout;paperWatermark?:string}){
 const [paperView,setPaperView]=useState<PaperViewMode>("fit"),[paperRuler,setPaperRuler]=useState(false);
 const [active,setActive]=useState<AuthoringTab>(initial),[targets,setTargets]=useState<Targets>({});
 const [compact,setCompact]=useState(false),[openGroup,setOpenGroup]=useState<string|null>(null),[blocked,setBlocked]=useState(false);
 useLayoutEffect(()=>{
  const mq=window.matchMedia(compactQuery),update=()=>{setCompact(mq.matches);setOpenGroup(null);};update();
  if(mq.addEventListener)mq.addEventListener("change",update);else mq.addListener(update);
  return()=>{if(mq.removeEventListener)mq.removeEventListener("change",update);else mq.removeListener(update);};
 },[]);
 useLayoutEffect(()=>{if(suspended||blocked)setOpenGroup(null);},[suspended,blocked]);
 // Stable callback refs are essential: changing tabs does not remount controls.
 const refs=useMemo(()=>Object.fromEntries(([...tabs,"quick"] as const).map(tab=>[tab,(node:HTMLDivElement|null)=>setTargets(previous=>previous[tab]===node?previous:{...previous,[tab]:node})])) as RibbonContextValue["refs"],[]);
 const context=useMemo(()=>({active,setActive,targets,refs,suspended,paperLayout,paperWatermark,paperView,setPaperView,paperRuler,setPaperRuler,compact,openGroup,setOpenGroup,blocked,setBlocked}),[active,targets,refs,suspended,paperLayout,paperWatermark,paperView,paperRuler,compact,openGroup,blocked]);
 return <RibbonContext.Provider value={context}>{children}</RibbonContext.Provider>;
}
function contentLabel(kind:DocumentKind){return kind==="lesson_note"?"Lesson":kind==="material"?"Materials":"Questions";}
export function AuthoringRibbon({kind,disabled=false,reviewing=false}:{kind:DocumentKind;disabled?:boolean;reviewing?:boolean}){
 const context=useAuthoringRibbon();
 const [collapsed,setCollapsed]=useState(false);
 const setBlocked=context?.setBlocked;
 useLayoutEffect(()=>{setBlocked?.(disabled);},[setBlocked,disabled]);
 if(!context)return null;
 const labels:Record<AuthoringTab,string>={file:"File",home:"Home",insert:"Insert",layout:"Layout",content:contentLabel(kind),review:"Review",view:"View"};
 return <div className="author-ribbon" data-compact={context.compact?"true":"false"}>
  <style>{css}</style>
  <div className="author-ribbon-nav">
   <nav aria-label="Document ribbon" className="author-ribbon-tabs">
    {tabs.map(tab=><button type="button" key={tab} aria-pressed={context.active===tab} aria-controls={"author-panel-"+tab} className={context.active===tab?"is-active":""} onClick={()=>{context.setOpenGroup(null);context.setActive(tab);setCollapsed(false);}}>{labels[tab]}</button>)}
   </nav>
   <fieldset className="author-quick-tools" disabled={disabled}><div ref={context.refs.quick}/></fieldset>
   <button type="button" className="author-ribbon-collapse" aria-label={collapsed?"Expand ribbon":"Collapse ribbon"} aria-expanded={!collapsed} onClick={()=>{context.setOpenGroup(null);setCollapsed(v=>!v);}}>{collapsed?"⌄":"⌃"}</button>
  </div>
  {reviewing&&<small className="author-review-status" role="status">Question selection is open. Finish or close the review before saving.</small>}
  <fieldset className="author-ribbon-fieldset" disabled={disabled} hidden={collapsed} style={collapsed?{display:"none"}:undefined}>
   {tabs.map(tab=><div key={tab} id={"author-panel-"+tab} role="group" aria-label={labels[tab]+" tools"} className="author-ribbon-panel" hidden={context.active!==tab} style={context.active!==tab?{display:"none"}:undefined}>
    <div className="author-ribbon-groups" ref={context.refs[tab]}/>
   </div>)}
  </fieldset>
  <RibbonSlot tab="view" label="Paper view"><label>Paper width<select aria-label="Paper width" value={context.paperView} onChange={e=>context.setPaperView(e.target.value==="actual"?"actual":"fit")}><option value="fit">Fit width</option><option value="actual">Actual width</option></select></label>
   <button type="button" aria-pressed={context.paperRuler} onClick={()=>context.setPaperRuler(!context.paperRuler)}>Ruler</button></RibbonSlot>
 </div>;
}

/** Keep a single, stable DOM host for a group's real controls. A mobile group
 * opens with the established viewport modal, without moving the paper or
 * remounting an import/file input. Desktop shows the same controls inline. */
function RibbonGroup({context,tab,label,children}:{context:RibbonContextValue;tab:AuthoringTab;label:string;children:ReactNode}){
 const id=useId(),inline=useRef<HTMLDivElement>(null),modal=useRef<HTMLDivElement>(null);
 const [host,setHost]=useState<HTMLDivElement|null>(null);
 const {compact,active,blocked,openGroup,setOpenGroup}=context;
 const open=compact&&active===tab&&!blocked&&openGroup===id;
 useLayoutEffect(()=>{
  const element=document.createElement("div");setHost(element);return()=>{element.remove();};
 },[]);
 useLayoutEffect(()=>{
  if(!host)return;
  const parent=open?modal.current:inline.current;
  if(parent&&host.parentElement!==parent)parent.appendChild(host);
 },[host,open]);
 useLayoutEffect(()=>()=>{setOpenGroup(previous=>previous===id?null:previous);},[id,setOpenGroup]);
 function close(){setOpenGroup(previous=>previous===id?null:previous);}
 return <div className="author-ribbon-group" role="group" aria-label={label}>
  <button type="button" className="author-group-trigger" aria-haspopup="dialog" aria-expanded={open} onPointerDown={e=>e.preventDefault()} onClick={()=>setOpenGroup(previous=>previous===id?null:id)}>{label}<span aria-hidden="true">⌄</span></button>
  <div ref={inline} hidden={compact}/>
  <small className="author-ribbon-label">{label}</small>
  {open&&<AuthoringDialog title={label} onClose={close}><fieldset className="author-compact-tools" disabled={blocked}><div ref={modal}/></fieldset></AuthoringDialog>}
  {host&&createPortal(<div className="author-ribbon-controls" onClick={e=>{
   // A tool button can open its own configuration dialog. Close the group in
   // the same event so only that dialog remains. Inputs/selects can stay open;
   // the persistent host also keeps hidden file inputs alive during selection.
   if(open&&e.target instanceof Element&&e.target.closest("button:not(:disabled)"))close();
  }}>{children}</div>,host)}
 </div>;
}
/** Move the actual controls to a stable host, not a second set of buttons.
 * For an editor used outside the full-window shell, retain its inline tools. */
export function RibbonSlot({tab,label,children,visible=true}:{tab:AuthoringTab;label:string;children:ReactNode;visible?:boolean}){
 const context=useAuthoringRibbon();
 if(!visible)return null;
 if(!context)return <>{children}</>;
 if(context.suspended&&tab!=="file"&&tab!=="view")return null;
 const target=context.targets[tab];
 if(!target)return null;
 return createPortal(<RibbonGroup context={context} tab={tab} label={label}>{children}</RibbonGroup>,target);
}

/** The language switch stays outside the horizontally scrolling ribbon tabs. */
export function AuthoringQuickSlot({children}:{children:ReactNode}){
 const context=useAuthoringRibbon();
 if(!context)return <>{children}</>;
 return context.targets.quick?createPortal(children,context.targets.quick):null;
}

const css=`
.author-ribbon .author-group-trigger{display:none}
.author-ribbon .author-ribbon-group>div[hidden]{display:none!important}
.author-ribbon[data-compact="false"] .author-ribbon-group{max-width:none;flex:none}
.author-ribbon[data-compact="false"] .author-ribbon-controls{flex-wrap:nowrap}
.author-ribbon[data-compact="false"] .author-ribbon-controls :is(.rich-toolbar,.rich-format,.question-toolbar,.wak-editor-bar,.lesson-tools){flex-wrap:nowrap}
.author-ribbon[data-compact="true"] .author-ribbon-group{flex:0 0 auto;max-width:none;border:0;padding:0}
.author-ribbon[data-compact="true"] .author-ribbon-label{display:none}
.author-ribbon[data-compact="true"] .author-ribbon-panel{padding:3px 5px}
.author-ribbon[data-compact="true"] .author-ribbon-groups{gap:4px;align-items:center}
.docs-workspace .author-ribbon[data-compact="true"] .author-group-trigger{display:flex;align-items:center;gap:8px;padding:5px 9px;min-height:34px;white-space:nowrap;font-size:12px;font-weight:650;border-radius:6px}
.author-ribbon[data-compact="true"] .author-group-trigger[aria-expanded="true"]{border-color:var(--primary-color,#8428b5);background:color-mix(in srgb,var(--primary-color,#8428b5) 12%,var(--surface,#fff))}
.author-ribbon[data-compact="true"] .author-group-trigger span{color:var(--muted,#64748b)}
.docs-editor-page[data-wak-docked="true"] .author-ribbon[data-compact="true"] .author-ribbon-fieldset:not([hidden]){display:block}
.author-compact-tools{border:0;padding:0;margin:0;min-width:0}
.author-compact-tools .author-ribbon-controls{display:flex;align-items:center;flex-wrap:wrap;gap:8px;min-width:0}
.author-compact-tools .author-ribbon-controls :is(.rich-toolbar,.rich-format,.rich-section-head,.question-toolbar,.question-meta,.lesson-tools,.lesson-summary,.lesson-add,.lesson-section-controls,.wak-editor-bar){display:flex;flex-wrap:wrap;align-items:center;gap:8px;min-width:0;max-width:100%;margin:0;padding:0;border:0}
.author-compact-tools .author-ribbon-controls :is(button,select,input:not([type="file"])){min-height:40px;border:1px solid var(--border,#d4dae3);border-radius:8px;padding:7px 12px;background:var(--surface,#fff);color:var(--text,#172033);font:inherit;max-width:100%}
.author-compact-tools .author-ribbon-controls button:disabled{opacity:.45}
.author-compact-tools .author-ribbon-controls label{min-width:0;max-width:100%;flex-wrap:wrap}
.author-compact-tools .author-ribbon-controls button[aria-pressed="true"],.author-compact-tools .author-ribbon-controls :is(.rich-active,.question-selected,.lesson-active,.wak-selected){border-color:var(--primary-color,#8428b5);background:color-mix(in srgb,var(--primary-color,#8428b5) 12%,var(--surface,#fff))}
@media print{.author-compact-tools{display:none!important}}
`;
