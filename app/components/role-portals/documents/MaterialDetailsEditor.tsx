"use client";
import {RibbonSlot} from "./AuthoringRibbon";
import React,{useEffect,useState} from "react";
import { MATERIAL_ACCEPT,MATERIAL_TYPES,materialFileSize,type MaterialInfo } from "../../../lib/documents/material-model";
type Props={value:MaterialInfo;url:string;busy:boolean;onChange:(value:MaterialInfo)=>void;onUrlChange:(url:string)=>void;onAttach:(file:File)=>void;onDownload?:()=>void};
export default function MaterialDetailsEditor({value,url,busy,onChange,onUrlChange,onAttach,onDownload}:Props){
 const [tagText,setTagText]=useState(value.tags.join(", "));
 const parseTags=(s:string)=>Array.from(new Set(s.split(",").map(t=>t.trim()).filter(Boolean)));
 useEffect(()=>{if(JSON.stringify(parseTags(tagText))!==JSON.stringify(value.tags))setTagText(value.tags.join(", "));},[value.tags]);
 return <div className="docs-material-editor">
  <RibbonSlot tab="content" label="Resource information"><div className="docs-form-grid">
   <label>Resource type<select value={value.type} onChange={e=>onChange({...value,type:e.target.value as MaterialInfo["type"]})}>{MATERIAL_TYPES.map(t=><option key={t}>{t}</option>)}</select></label>
   <label>Topic<input maxLength={120} value={value.topic} onChange={e=>onChange({...value,topic:e.target.value})} placeholder="e.g. Fractions"/></label>
  </div>
  <label>Tags (optional)<input value={tagText} maxLength={327} onChange={e=>{setTagText(e.target.value);onChange({...value,tags:parseTags(e.target.value)});}} placeholder="Separate up to 8 tags with commas"/></label>
  <label>Resource link (optional)<input type="url" maxLength={2048} value={url} onChange={e=>onUrlChange(e.target.value)} placeholder="https://"/></label></RibbonSlot>
  <RibbonSlot tab="content" label="Attachment"><div className="docs-file-panel">
   {value.attachment?<div className="docs-file-row"><span aria-hidden="true">📎</span><span><strong>{value.attachment.name}</strong><small>{materialFileSize(value.attachment.sizeBytes)}</small></span><div className="docs-actions">{onDownload&&<button type="button" disabled={busy} onClick={onDownload}>Download original</button>}<button type="button" disabled={busy} onClick={()=>onChange({...value,attachment:undefined})}>Remove file</button></div></div>:<span className="docs-muted">No file attached.</span>}
   <label className="docs-file-picker">{busy?"Preparing file…":value.attachment?"Replace file":"Attach a file"}<input disabled={busy} type="file" accept={MATERIAL_ACCEPT} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)onAttach(f);}}/></label>
   <small className="docs-muted">PDF, Word, Excel, PowerPoint, text, images, audio and video up to 8 MB. Use a shared link for larger files.</small>
  </div></RibbonSlot>
  <style>{`.docs-material-editor{margin:12px 0}.docs-file-panel{padding:12px;border:1px solid var(--border,#d4dae3);border-radius:10px;display:grid;gap:9px}.docs-file-row{display:flex;flex-wrap:wrap;align-items:center;gap:9px;min-width:0}.docs-file-row>span:nth-child(2){flex:1;min-width:100px;overflow-wrap:anywhere}.docs-file-row small{display:block;color:var(--muted,#64748b);margin-top:3px}.docs-modal .docs-file-picker,.docs-workspace .docs-file-picker{position:relative;display:flex;align-items:center;justify-content:center;min-height:42px;width:fit-content;max-width:100%;box-sizing:border-box;padding:8px 14px;margin:0;border-radius:9px;border:1px dashed var(--primary-color,#8a38cb);cursor:pointer}.docs-file-picker input{position:absolute;inset:0;opacity:0;cursor:pointer;height:100%;margin:0}.docs-file-picker:focus-within{outline:2px solid var(--primary-color,#8a38cb)}`}</style>
 </div>;
}
