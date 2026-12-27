"use client";

import React,{createContext,useContext,useMemo,useState,useEffect,type ReactNode} from "react";
import {createPortal} from "react-dom";
import type {PaperViewMode} from "../../../lib/documents/paper-view";
import type {PageLayout} from "../../../lib/documents/page-layout";
import type {DocumentKind} from "../../../lib/documents/document-model";

const tabs=["file","home","insert","layout","content","review","view"] as const;
export type AuthoringTab=typeof tabs[number];
type RibbonHost=AuthoringTab|"quick";
type Targets=Partial<Record<RibbonHost,HTMLDivElement|null>>;
type RibbonContextValue={paperView:PaperViewMode;setPaperView:(value:PaperViewMode)=>void;paperRuler:boolean;setPaperRuler:(value:boolean)=>void;paperLayout?:PageLayout;paperWatermark?:string;paperHeading?:ReactNode;paperCover?:ReactNode;paperFooter?:ReactNode;paperRunningHeader?:string;hasPublication?:boolean;suspended:boolean;active:AuthoringTab;setActive:(tab:AuthoringTab)=>void;targets:Targets;refs:Record<RibbonHost,(node:HTMLDivElement|null)=>void>};
const RibbonContext=createContext<RibbonContextValue|null>(null);
export function useAuthoringRibbon(){return useContext(RibbonContext);}
export function AuthoringRibbonProvider({children,initial="home",suspended=false,paperLayout,paperWatermark,paperHeading,paperCover,paperFooter,paperRunningHeader,hasPublication}:{children:ReactNode;initial?:AuthoringTab;suspended?:boolean;paperLayout?:PageLayout;paperWatermark?:string;paperHeading?:ReactNode;paperCover?:ReactNode;paperFooter?:ReactNode;paperRunningHeader?:string;hasPublication?:boolean}){
 const [paperView,setPaperView]=useState<PaperViewMode>("fit"),[paperRuler,setPaperRuler]=useState(false);
 const [active,setActive]=useState<AuthoringTab>(initial),[targets,setTargets]=useState<Targets>({});
 // Stable callback refs are essential: changing tabs does not remount controls,
 // close an import review, reset a selection or move the WAK writing surface.
 const refs=useMemo(()=>Object.fromEntries(([...tabs,"quick"] as const).map(tab=>[tab,(node:HTMLDivElement|null)=>setTargets(previous=>previous[tab]===node?previous:{...previous,[tab]:node})])) as RibbonContextValue["refs"],[]);
 const context=useMemo(()=>({active,setActive,targets,refs,suspended,paperLayout,paperWatermark,paperHeading,paperCover,paperFooter,paperRunningHeader,hasPublication,paperView,setPaperView,paperRuler,setPaperRuler}),[active,targets,refs,suspended,paperLayout,paperWatermark,paperHeading,paperCover,paperFooter,paperRunningHeader,hasPublication,paperView,paperRuler]);
 return <RibbonContext.Provider value={context}>{children}</RibbonContext.Provider>;
}
function contentLabel(kind:DocumentKind){return kind==="lesson_note"?"Lesson":kind==="material"?"Materials":"Questions";}
export function AuthoringRibbon({kind,disabled=false,reviewing=false,collapseOnMobile=false}:{kind:DocumentKind;disabled?:boolean;reviewing?:boolean;collapseOnMobile?:boolean}){
 const context=useAuthoringRibbon();
 const [collapsed,setCollapsed]=useState(false);
 useEffect(()=>{if(collapseOnMobile&&window.matchMedia("(max-width: 759px), (max-width: 900px) and (any-pointer: coarse)").matches)setCollapsed(true);},[]);
 if(!context)return null;
 const labels:Record<AuthoringTab,string>={file:"File",home:"Home",insert:"Insert",layout:"Layout",content:contentLabel(kind),review:"Review",view:"View"};
 return <div className="author-ribbon" data-collapsed={collapsed}>
  <div className="author-ribbon-nav">
   <nav aria-label="Document ribbon" className="author-ribbon-tabs">
    {tabs.map(tab=><button type="button" key={tab} aria-pressed={context.active===tab} aria-controls={"author-panel-"+tab} className={context.active===tab?"is-active":""} onClick={()=>{context.setActive(tab);setCollapsed(false);}}>{labels[tab]}</button>)}
   </nav>
   <fieldset className="author-quick-tools" disabled={disabled} hidden={collapsed} style={collapsed?{display:"none"}:undefined}><div ref={context.refs.quick}/></fieldset>
   <button type="button" className="author-ribbon-collapse" aria-label={collapsed?"Expand ribbon":"Collapse ribbon"} aria-expanded={!collapsed} onClick={()=>setCollapsed(v=>!v)}>{collapsed?"⌄":"⌃"}</button>
  </div>
  {reviewing&&<small className="author-review-status" role="status">Question selection is open. Finish or close the review before saving.</small>}
  <fieldset className="author-ribbon-fieldset" disabled={disabled} hidden={collapsed} style={collapsed?{display:"none"}:undefined}>
   {tabs.map(tab=><div key={tab} id={"author-panel-"+tab} role="group" aria-label={labels[tab]+" tools"} className="author-ribbon-panel" hidden={context.active!==tab} style={context.active!==tab?{display:"none"}:undefined}>
    <div className="author-ribbon-groups" ref={context.refs[tab]}>
     {tab==="view"&&<div className="author-ribbon-group" role="group" aria-label="Paper view"><div className="author-ribbon-controls">
      <label>Paper width<select aria-label="Paper width" value={context.paperView} onChange={e=>context.setPaperView(e.target.value==="actual"?"actual":"fit")}><option value="fit">Fit width</option><option value="actual">Actual width</option></select></label>
      <button type="button" aria-pressed={context.paperRuler} onClick={()=>context.setPaperRuler(!context.paperRuler)}>Ruler</button>
     </div><small className="author-ribbon-label">Paper view · continuous editing</small></div>}
    </div>
   </div>)}
  </fieldset>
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
 return createPortal(<div className="author-ribbon-group" role="group" aria-label={label}><div className="author-ribbon-controls">{children}</div><small className="author-ribbon-label">{label}</small></div>,target);
}

/** The language switch stays outside the horizontally scrolling ribbon tabs. */
export function AuthoringQuickSlot({children}:{children:ReactNode}){
 const context=useAuthoringRibbon();
 if(!context)return <>{children}</>;
 return context.targets.quick?createPortal(children,context.targets.quick):null;
}
