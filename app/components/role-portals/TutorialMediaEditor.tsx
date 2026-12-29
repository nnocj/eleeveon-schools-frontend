"use client";
import React from "react";
import type {HelpTutorial,TutorialEdition,TutorialMedia,TutorialTrack} from "../../lib/support/supportApi";
import {devices,deviceLabel,editionsOf} from "../../lib/support/tutorial-media";

const voices=["Female · West African English","Male · West African English","Female · African-American English","Male · African-American English"];
export default function TutorialMediaEditor({item,onChange,disabled}:{
 item:HelpTutorial;onChange:(media:TutorialMedia)=>void;disabled:boolean;
}){
 const editions=editionsOf(item),ready=(item.resources||[]).filter(r=>r.status==="ready");
 const videos=ready.filter(r=>r.mimeType.startsWith("video/"));
 const update=(next:TutorialEdition[])=>onChange({version:1,editions:next});
 const edit=(index:number,patch:Partial<TutorialEdition>)=>update(editions.map((e,i)=>i===index?{...e,...patch}:e));
 function tracks(edition:TutorialEdition,index:number,kind:"narrations"|"captions"){
  const list=edition[kind],isAudio=kind==="narrations",files=ready.filter(r=>isAudio?r.mimeType.startsWith("audio/"):r.mimeType==="text/vtt");
  const patch=(next:TutorialTrack[])=>edit(index,{[kind]:next,...(isAudio&&!next.some(t=>t.resourceId===edition.defaultNarrationId)?{defaultNarrationId:""}:{})});
  return <div><strong>{isAudio?"Narration":"Captions"}</strong>
   {list.map((t,i)=><div className="help-track" key={t.resourceId}>
    <label>File<select disabled={disabled} aria-label={`Track file ${i+1}`} value={t.resourceId} onChange={e=>{const id=e.target.value;edit(index,{[kind]:list.map((x,j)=>j===i?{...x,resourceId:id}:x),...(isAudio&&edition.defaultNarrationId===t.resourceId?{defaultNarrationId:id}:{})});}}>{files.filter(r=>r.id===t.resourceId||!list.some(x=>x.resourceId===r.id)).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label>Label<input disabled={disabled} value={t.label} list={isAudio?"eleeveon-voice-labels":undefined} maxLength={100} onChange={e=>patch(list.map((t,j)=>j===i?{...t,label:e.target.value}:t))}/></label>
    <label>Language<input disabled={disabled} value={t.language} maxLength={35} placeholder="en-GH" onChange={e=>patch(list.map((t,j)=>j===i?{...t,language:e.target.value}:t))}/></label>
    <button type="button" disabled={disabled} onClick={()=>patch(list.filter((_,j)=>j!==i))}>Remove track</button>
   </div>)}
   <label>Add {isAudio?"narration":"captions"}<select value="" disabled={disabled||list.length>=8||!files.some(r=>!list.some(t=>t.resourceId===r.id))} onChange={e=>{const r=files.find(r=>r.id===e.target.value);if(r){const suggestion=isAudio?voices.find(v=>!list.some(t=>t.label===v))||r.name.replace(/\.[^.]+$/,""):"English";const label=list.some(t=>t.label===suggestion)?r.name:suggestion;edit(index,{[kind]:[...list,{resourceId:r.id,label,language:"en-GH"}],...(isAudio&&!list.length?{defaultNarrationId:r.id}:{})});}}}><option value="">Select uploaded file</option>{files.filter(r=>!list.some(t=>t.resourceId===r.id)).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
  </div>;
 }
 return <details className="wide help-media-config" open={editions.length>0||undefined}>
  <summary>Video versions, narration and captions</summary>
  <datalist id="eleeveon-voice-labels">{voices.map(v=><option key={v} value={v}/>)}</datalist>
  {!videos.length&&<p><small>Save the draft, then upload the video, optional narration audio and WebVTT (.vtt) caption files below.</small></p>}
  {videos.length>0&&<><small>Use a silent visual video for selectable narration. Upload audio and captions timed to that exact video.</small>
  {editions.map((e,i)=><div className="help-edition" key={e.device}>
   <div className="help-bar"><strong style={{flex:1}}>{deviceLabel[e.device]}</strong><button type="button" disabled={disabled} onClick={()=>update(editions.filter((_,j)=>j!==i))}>Remove version</button></div>
   <label>Video<select disabled={disabled} value={e.videoId} onChange={event=>{if(e.narrations.length||e.captions.length){if(!window.confirm("Changing the video clears its track assignments. The uploaded files will be kept."))return;edit(i,{videoId:event.target.value,narrations:[],captions:[],defaultNarrationId:""});}else edit(i,{videoId:event.target.value});}}>{videos.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
   {tracks(e,i,"narrations")}
   {e.narrations.length>0&&<label>Default narration<select disabled={disabled} value={e.defaultNarrationId} onChange={event=>edit(i,{defaultNarrationId:event.target.value})}><option value="">Original video audio</option>{e.narrations.map(t=><option key={t.resourceId} value={t.resourceId}>{t.label}</option>)}</select></label>}
   {tracks(e,i,"captions")}
  </div>)}
  <label>Add video version<select value="" disabled={disabled||editions.length>=devices.length} onChange={e=>{const device=devices.find(d=>d===e.target.value);if(device)update([...editions,{device,videoId:videos[0].id,narrations:[],captions:[],defaultNarrationId:""}]);}}><option value="">Select device</option>{devices.filter(d=>!editions.some(e=>e.device===d)).map(d=><option key={d} value={d}>{deviceLabel[d]}</option>)}</select></label></>}
 </details>;
}
