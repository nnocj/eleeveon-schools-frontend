"use client";
import React,{useMemo} from "react";
import {useAcademicTemplate} from "../../lib/academic-templates/academic-cache";
import type {AcademicKind} from "../../lib/academic-templates/academic-design";
import type {AcademicData} from "../../lib/academic-templates/academic-data";
import {planAcademicPages} from "../../lib/academic-templates/academic-pages";
import AcademicPaper from "./AcademicPaper";
import LegacyDesignPreview from "./LegacyDesignPreview";
export type {AcademicData} from "../../lib/academic-templates/academic-data";
export default function AcademicDesignPreview({kind,data,children,classId,pageBreakAfter=true}:{kind:string;data:AcademicData;children:React.ReactNode;classId?:string;pageBreakAfter?:boolean}){
 if(kind==="Student report"||kind==="Class broadsheet"||kind==="Subject broadsheet")return <LiveAcademicDesign kind={kind} data={data} classId={classId} pageBreakAfter={pageBreakAfter}>{children}</LiveAcademicDesign>;
 // Existing identity and finance templates retain their former independent preview/print path.
 return <LegacyDesignPreview kind={kind} data={data}>{children}</LegacyDesignPreview>;
}
function LiveAcademicDesign({kind,data,children,classId,pageBreakAfter}:{kind:AcademicKind;data:AcademicData;children:React.ReactNode;classId?:string;pageBreakAfter:boolean}){
 const {key,state,active,missing}=useAcademicTemplate(kind,classId);
 const output=useMemo(()=>{if(!active)return null;try{return {pages:planAcademicPages(active,data),error:""};}catch(e){return {pages:[],error:e instanceof Error?e.message:"Design could not be rendered."};}},[active,data]);
 if(key&&!state.ready)return <div data-academic-print-blocked="true" className="report-no-print" aria-busy="true" aria-label="Loading saved report design" style={{height:1}}/>;
 if(missing)return <div className="report-no-print" data-academic-print-blocked="true" role="alert">{state.error||"Select an available report design in Filter."}</div>;
 if(!active)return <>{children}</>;
 if(output?.error)return <div data-academic-print-blocked="true" className="report-no-print" role="alert" style={{padding:12,border:"1px solid var(--border,#ccd2d9)",borderRadius:9,background:"var(--surface,#fff)",fontSize:12}}>{output.error}</div>;
 return <div className="academic-custom-document" style={{display:"grid",justifyItems:"center",gap:8}}>
   {output?.pages.map((page,i)=><div key={i} style={{breakAfter:i<output.pages.length-1||pageBreakAfter?"page":"auto"}}><AcademicPaper design={active} data={data} page={page}/></div>)}
 </div>;
}
