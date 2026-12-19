"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {liveQuery} from "dexie";
import {activeDocumentCatalogue} from "../../../lib/documents/document-catalog";
import {groupKey,scopeKey,type DocumentKind,type DocumentGroup} from "../../../lib/documents/document-model";
import {canReuseFrom,matchesReusablePart,partKey,REUSE_KIND_LABELS,reusableKinds,type ReusablePart,type ReuseContext} from "../../../lib/documents/document-reuse";
import {listReusableDocumentParts,refreshReusableDocumentParts,resolveReusableDocumentPart} from "../../../lib/documents/documentStore";
import {richImageCount,richPlainText,type RichDocument} from "../../../lib/documents/rich-document";

const pairKey=(p:{classId:string;subjectId:string})=>JSON.stringify([p.classId,p.subjectId]);
const messageOf=(e:unknown)=>e instanceof Error?e.message:"Could not access this document.";
export default function DocumentReusePanel({context,onInsert,onClose}:{context:ReuseContext;onInsert:(content:RichDocument)=>boolean;onClose:()=>void}){
 const {scope,group,relations,currentDocumentId}=context;
 const pairs=useMemo(()=>activeDocumentCatalogue(scope,relations).pairs,[scope,relations]);
 const kinds=reusableKinds(group.kind);
 const [pair,setPair]=useState(pairKey(group)),[kind,setKind]=useState<DocumentKind>("lesson_note"),[archived,setArchived]=useState(false);
 const [query,setQuery]=useState(""),[selected,setSelected]=useState(""),[limit,setLimit]=useState(40);
 const [state,setState]=useState<{key:string;rows:ReusablePart[];error?:string}>({key:"",rows:[]});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const actualPair=pairs.find(p=>pairKey(p)===pair)??pairs.find(p=>pairKey(p)===pairKey(group));
 const source:DocumentGroup|undefined=actualPair&&kinds.includes(kind)?{classId:actualPair.classId,subjectId:actualPair.subjectId,kind}:undefined;
 const permitted=!!source&&canReuseFrom(context,source);
 const key=JSON.stringify([scopeKey(scope),groupKey(group),source?groupKey(source):"",currentDocumentId??"",archived,permitted]);
 const generation=useRef(key);generation.current=key;
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
 useEffect(()=>{
  setSelected("");setMessage("");setLimit(40);setBusy(false);
  if(!source||!permitted){setState({key,rows:[]});return;}
  let active=true;
  // Dexie serves available pieces immediately; only an explicit refresh contacts the backend.
  const subscription=liveQuery(()=>listReusableDocumentParts(scope,group,source,currentDocumentId,archived)).subscribe({
   next:rows=>{if(active)setState({key,rows});},
   error:e=>{if(active)setState({key,rows:[],error:messageOf(e)});}
  });
  return ()=>{active=false;subscription.unsubscribe();};
 },[key]);
 const rows=permitted&&state.key===key?state.rows:[];
 const filtered=useMemo(()=>rows.filter(p=>matchesReusablePart(p,query)),[rows,query]);
 const choice=filtered.find(p=>partKey(p)===selected);
 const preview=choice?richPlainText(choice.content):"";
 async function refresh(){
  if(!source||!permitted||busy)return;
  if(!navigator.onLine){setMessage("You are offline. Saved local content remains available.");return;}
  const at=key;setBusy(true);setMessage("");
  try{const ok=await refreshReusableDocumentParts(scope,group,source);if(alive.current&&generation.current===at)setMessage(ok?"Source library refreshed.":"Showing saved local content.");}
  catch(e){if(alive.current&&generation.current===at)setMessage(messageOf(e)+" Saved local content remains available.");}
  finally{if(alive.current&&generation.current===at)setBusy(false);}
 }
 async function insert(){
  if(!source||!permitted||!choice||busy)return;
  const at=key;setBusy(true);setMessage("");
  try{
   const part=await resolveReusableDocumentPart(scope,group,source,choice,currentDocumentId,archived);
   if(!alive.current||generation.current!==at)return;
   if(onInsert(part.content)){onClose();return;}
   setMessage("The content could not fit in this document. Review the editor message.");
  }catch(e){if(alive.current&&generation.current===at)setMessage(messageOf(e));}
  finally{if(alive.current&&generation.current===at)setBusy(false);}
 }
 return <section className="doc-reuse" aria-label="Insert saved document content">
  <style>{css}</style>
  <div className="doc-reuse-head"><strong>Insert saved content</strong><button type="button" onClick={onClose} aria-label="Close saved content panel">×</button></div>
  <div className="doc-reuse-filters">
   <label>Class and subject<select value={actualPair?pairKey(actualPair):""} onChange={e=>setPair(e.target.value)} disabled={busy||!pairs.length}>{!pairs.length&&<option value="">No assigned class subjects</option>}{pairs.map(p=><option key={pairKey(p)} value={pairKey(p)}>{p.className} · {p.subjectName}</option>)}</select></label>
   <label>From<select value={kind} onChange={e=>setKind(e.target.value as DocumentKind)} disabled={busy}>{kinds.map(k=><option key={k} value={k}>{REUSE_KIND_LABELS[k]}</option>)}</select></label>
   <label>Search<input maxLength={160} value={query} onChange={e=>{setQuery(e.target.value);setSelected("");setLimit(40);}} placeholder="Title or content" onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}} disabled={busy}/></label>
  </div>
  <div className="doc-reuse-tools"><label><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)} disabled={busy}/> Include archived documents</label><button type="button" disabled={!permitted||busy} onClick={()=>void refresh()}>Refresh source</button></div>
  <div className="doc-reuse-body">
   <div className="doc-reuse-list" aria-label="Matching saved content">
    {!permitted?<p>No authorised source for this document.</p>:state.key!==key?<p role="status">Reading saved content…</p>:state.error?<p role="status">{state.error}</p>:!filtered.length?<p>No matching saved content on this device. Refresh the source when online.</p>:filtered.slice(0,limit).map(p=><button type="button" key={partKey(p)} aria-pressed={selected===partKey(p)} className={selected===partKey(p)?"doc-reuse-selected":""} disabled={busy} onClick={()=>setSelected(partKey(p))}><strong>{p.documentTitle}</strong><small>{p.label}{p.archived?" · Archived":""} · {p.content.blocks.length} block{p.content.blocks.length===1?"":"s"}</small></button>)}
    {filtered.length>limit&&<button type="button" onClick={()=>setLimit(n=>n+40)} disabled={busy}>Show more ({filtered.length-limit} remaining)</button>}
   </div>
   <div className="doc-reuse-review">
    {choice?<><strong>{choice.label} · Text preview</strong><div className="doc-reuse-snippet">{preview.slice(0,1800)||"Illustration or diagram"}{preview.length>1800?"…":""}</div><small>{choice.content.blocks.length} editable block(s) · {richImageCount(choice.content)} image(s)</small><small>Copies content only. Page breaks, marking keys and file attachments are not copied. Review all text before using it in a student paper.</small><button type="button" className="doc-reuse-insert" disabled={busy} onClick={()=>void insert()}>{busy?"Checking source…":"Insert selected content"}</button></>:<p>Select a saved section or prompt to review it before insertion.</p>}
   </div>
  </div>
  {message&&<div role="status" className="doc-reuse-message">{message}</div>}
 </section>;
}
const css=`
.doc-reuse{border:1px solid var(--border,#d4dae3);border-radius:9px;padding:10px;margin:6px 0 12px;min-width:0;background:var(--surface,#fff);font-size:12px}
.doc-reuse-head,.doc-reuse-tools{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}.doc-reuse-head{margin-bottom:8px}
.doc-reuse-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px}.doc-reuse-filters label{min-width:0}.doc-reuse-filters input,.doc-reuse-filters select{width:100%;min-width:0}
.doc-reuse-tools{margin:8px 0}.doc-reuse-tools label{display:flex;align-items:center;gap:5px;margin:0!important}.doc-reuse-tools input{width:auto!important}
.doc-reuse-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:8px;align-items:start}.doc-reuse-list{max-height:300px;overflow:auto;display:flex;flex-direction:column;gap:4px;min-width:0}
.doc-reuse-list button{text-align:left;display:flex;flex-direction:column;gap:3px;align-items:flex-start;overflow-wrap:anywhere;min-width:0;padding:8px!important}.doc-reuse-list button strong,.doc-reuse-list button small{max-width:100%;overflow-wrap:anywhere;white-space:normal}
.doc-reuse-list button.doc-reuse-selected{border-color:var(--primary-color,#8a38cb);background:color-mix(in srgb,var(--primary-color,#8a38cb) 12%,var(--surface,#fff))}
.doc-reuse-review{border:1px solid var(--border,#d4dae3);border-radius:7px;padding:8px;min-width:0;display:flex;flex-direction:column;gap:6px}
.doc-reuse-snippet{white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow:auto;padding:6px;background:color-mix(in srgb,var(--surface,#fff) 90%,#9ca3af);border-radius:5px}
.doc-reuse p{margin:6px;color:var(--muted,#64748b)}.doc-reuse-message{margin-top:6px}
@media(max-width:700px){.doc-reuse-filters{grid-template-columns:1fr 1fr}.doc-reuse-filters label:last-child{grid-column:1/-1}.doc-reuse-body{grid-template-columns:1fr}.doc-reuse-list{max-height:190px}}
`;
