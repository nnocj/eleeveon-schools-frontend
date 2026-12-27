"use client";
import React,{useEffect,useState} from "react";
import {renderExamArtwork,resolveExamDesign,artworkSize,type ExamArtwork} from "../../../lib/documents/exam-publication-render";
import type {ExamDesign,ExamPublication} from "../../../lib/documents/exam-publication-design";
import {pageDimensions,type PageLayout} from "../../../lib/documents/page-layout";
import type {DocumentExportContent} from "../../../lib/documents/documentExport";
export type LiveArtworkState={art?:ExamArtwork;design?:ExamDesign;error?:string};
export function useLiveArtwork(scope:string,source:DocumentExportContent|undefined,config:ExamPublication|undefined):LiveArtworkState{
 const [state,setState]=useState<LiveArtworkState>({});
 // Body typing does not invalidate artwork unless a dynamic subject, title or examiner grid changes.
 const key=JSON.stringify([scope,config,source?.title,source?.school,source?.branch,source?.className,source?.subjectName,source?.period,source?.documentType,source?.examBranding,source?.questionSet?.durationMinutes,source?.questionSet?.layout,source?.questionSet?.sections.map(s=>[s.title,s.questions.map(q=>q.marks)])]);
 useEffect(()=>{let alive=true;if(!source||!config||config.format==="original"){setState({});return;}
 const timer=setTimeout(()=>{void(async()=>{try{const design=await resolveExamDesign(scope,config);if(!design)return;const art=await renderExamArtwork(design,source,config);if(alive)setState({design,art});}catch(e){if(alive)setState({error:e instanceof Error?e.message:"Unable to render the paper format."});}})();},120);return()=>{alive=false;clearTimeout(timer);};},[key]);
 return config&&config.format!=="original"?state:{};
}
export function LiveDocumentArtwork({state,layout,footer,onEdit}:{state:LiveArtworkState;layout:PageLayout;footer?:boolean;onEdit?:(selected?:string)=>void}){
 if(state.error)return <div role="status" className="doc-art-error">{state.error}</div>;
 if(!state.art||!state.design)return null;
 const {art,design}=state,g=pageDimensions(layout),size=footer?{widthMm:Math.min(g.contentMm,Math.max(3,layout.bottom-12)*art.width/art.height)}:artworkSize(art,layout,g);
 return <div className="doc-artwork" style={{width:size.widthMm/g.contentMm*100+"%",position:"relative",margin:"0 auto",lineHeight:0}}>
 <img src={art.data} alt={footer?"Document footer":"Document format"} style={{width:"100%",height:"auto",display:"block"}}/>
 {onEdit&&<button title="Edit design" aria-label="Edit document design" type="button" className="doc-art-edit" onClick={event=>{const r=event.currentTarget.getBoundingClientRect();const x=(event.clientX-r.left)/r.width*100,y=(event.clientY-r.top)/r.height*100;const selected=[...design.elements].reverse().find(e=>x>=e.x&&x<=e.x+e.w&&y>=e.y&&y<=e.y+e.h);onEdit(selected?.id);}}/>}
 </div>;
}
