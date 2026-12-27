"use client";
import React,{useState} from "react";
import Students from "./Students";
import Teachers from "./Teachers";
import FinanceAuditWorkspace from "./finance/FinanceAuditWorkspace";
import {branchWorkspaceCss} from "./finance/branchWorkspaceCss";

/** Same contextual navigation as Finance; mount just the active workspace so
 * shared add/search/filter/print/more actions never target a hidden register. */
export default function PeopleRecordsWorkspace({area}:{area:"students"|"teachers"}){
  const [view,setView]=useState<"register"|"audit">("register");
  return <div className="ba-workspace-wrapper ba-finance-workspace">
    <style>{branchWorkspaceCss}</style>
    <div className="ba-contextual-actions ba-report-subtabs ba-finance-subtabs report-no-print" aria-label={area==="students"?"Student workspaces":"Teacher workspaces"}>
      <div className="ba-report-subtab-list ba-finance-subtab-list" role="group" aria-label="Record sections">
        {([["register","Register"],["audit","Audit"]] as const).map(([key,label])=><button type="button" key={key} aria-pressed={view===key} className={view===key?"is-active":""} onClick={()=>{setView(key);const pane=document.querySelector<HTMLElement>(".role-shell.workspace-locked-scroll .app-content");if(pane)pane.scrollTop=0;}}>{label}</button>)}
      </div>
    </div>
    {view==="audit"?<FinanceAuditWorkspace area={area}/>:area==="students"?<Students/>:<Teachers/>}
  </div>;
}
