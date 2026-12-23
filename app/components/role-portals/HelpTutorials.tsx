"use client";
import React,{useEffect,useState,useRef} from 'react';
import {supportApi,type HelpTutorial} from '../../lib/support/supportApi';
import {getSessionGeneration,isSessionGenerationCurrent,subscribeToSessionGeneration} from '../../lib/auth/sessionGeneration';
import {getStoredActiveMembership} from '../../lib/auth/activeMembership';
import {getAccountId} from '../../lib/sync/syncConfig';
import {IS_INDEPENDENT_RUNTIME} from '../../lib/independent/runtimeMode';
const roles=['developer','platform_team','owner','super_admin','branch_admin','admin','teacher','student','accountant','parent'];
const blank=():HelpTutorial=>({id:'',title:'',category:'',instructions:'',video:'',roles:[],published:false});
// Render a deliberately limited Markdown subset without injecting HTML.
function safeUrl(value:string){try{const u=new URL(value);return u.protocol==='https:'?u.href:null;}catch{return null;}}
function Inline({value}:{value:string}){return <>{value.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((part,i)=>{const link=part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);const url=link&&safeUrl(link[2]);return url&&link?<a key={i} href={url} target="_blank" rel="noopener noreferrer">{link[1]}</a>:part.startsWith('**')&&part.endsWith('**')?<strong key={i}>{part.slice(2,-2)}</strong>:<React.Fragment key={i}>{part}</React.Fragment>;})}</>}
function TutorialContent({item}:{item:HelpTutorial}){
 const lines=item.instructions.split(/\r?\n/);const blocks:React.ReactNode[]=[];
 for(let i=0;i<lines.length;i++){const line=lines[i];if(!line.trim())continue;const image=line.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);const src=image&&safeUrl(image[2]);if(image&&src){blocks.push(<img key={i} src={src} alt={image[1]} loading="lazy" referrerPolicy="no-referrer" style={{maxWidth:'100%',height:'auto'}}/>);continue;}
 const heading=line.match(/^#{1,3}\s+(.+)$/);if(heading){blocks.push(<h4 key={i}><Inline value={heading[1]}/></h4>);continue;}
 const ordered=/^\d+\.\s+/.test(line),bullet=/^[-*]\s+/.test(line);if(ordered||bullet){const start=i,pattern=ordered?/^\d+\.\s+/:/^[-*]\s+/;const items=[];while(i<lines.length&&pattern.test(lines[i])){items.push(<li key={i}><Inline value={lines[i].replace(pattern,'')}/></li>);i++;}i--;blocks.push(ordered?<ol key={start}>{items}</ol>:<ul key={start}>{items}</ul>);continue;}
 blocks.push(<p key={i}><Inline value={line}/></p>);}
 const video=safeUrl(item.video);return <>{blocks}{video&&<a href={video} target="_blank" rel="noopener noreferrer">Watch video</a>}</>;
}
export default function HelpTutorials({manage=false}:{manage?:boolean}){
 const [rows,setRows]=useState<HelpTutorial[]>([]),[draft,setDraft]=useState(blank),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [query,setQuery]=useState(''),[categoryFilter,setCategoryFilter]=useState(''),[preview,setPreview]=useState(false);
 const visible=rows.filter(r=>(!categoryFilter||r.category===categoryFilter)&&[r.title,r.category,r.instructions].some(v=>v.toLowerCase().includes(query.trim().toLowerCase())));
 const remove=async(r:HelpTutorial)=>{if(busy||!window.confirm(`Delete ${r.title}?`))return;setBusy(true);setError('');try{await supportApi.deleteTutorial(r.id);if(draft.id===r.id)setDraft(blank());await load();}catch(e){setError(String(e));}finally{setBusy(false);}};
 const requestId=useRef(0);
 const [offline,setOffline]=useState(false);
 const cacheKey=()=>{const m=getStoredActiveMembership(),account=getAccountId(),generation=getSessionGeneration();return !manage&&!IS_INDEPENDENT_RUNTIME&&account&&m?.id&&m.role&&isSessionGenerationCurrent(generation)?'eleeveon_help_session_v1:'+JSON.stringify([account,m.id,m.role,generation]):null;};
 const load=async()=>{
  const id=++requestId.current,generation=getSessionGeneration(),key=cacheKey();
  const current=()=>id===requestId.current&&isSessionGenerationCurrent(generation)&&key===cacheKey();
  setLoading(true);setError('');setOffline(false);
  try{
   if(!navigator.onLine){
    if(!key)throw new Error('Tutorials require an online connection.');
    const cached=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!cached||!Array.isArray(cached.rows)||Date.now()-cached.savedAt>86400000)throw new Error('No recent tutorials available offline.');
    if(current()){setRows(cached.rows.filter((r:HelpTutorial)=>r.published));setOffline(true);}return;
   }
   const result=(await supportApi.tutorials(manage)).tutorials;
   if(!current())return;
   setRows(result);
   if(key){try{sessionStorage.setItem(key,JSON.stringify({savedAt:Date.now(),rows:result.filter(r=>r.published)}));}catch{}}
  }catch(e){if(current()){setRows([]);setError(String(e));if(key&&navigator.onLine){try{sessionStorage.removeItem(key);}catch{}}}}
  finally{if(current())setLoading(false);}
 };
 useEffect(()=>{void load();const invalidate=()=>{requestId.current++;setRows([]);setDraft(blank());setLoading(false);setOffline(false);};const unsub=subscribeToSessionGeneration(invalidate);const storage=(e:StorageEvent)=>{if(!e.key||['activeMembership','eleeveon_session_generation','eleeveon_logout_in_progress'].includes(e.key))invalidate();};window.addEventListener('storage',storage);return()=>{requestId.current++;unsub();window.removeEventListener('storage',storage);};},[manage]);
 const save=async()=>{setBusy(true);setError('');try{await supportApi.saveTutorial(draft);setDraft(blank());await load();}catch(e){setError(String(e));}finally{setBusy(false);}};
 const field=(key:'title'|'category'|'video'|'instructions',value:string)=>setDraft(d=>({...d,[key]:value}));
 return <section className="center-grid help-tutorials"><style>{`.help-tutorials{display:grid;gap:10px}.help-tutorials article{border:1px solid var(--border,#ddd);border-radius:10px;padding:12px;background:var(--surface,#fff);color:var(--text,#222);min-width:0}.help-tutorials label{display:block;margin:6px 0}.help-tutorials input:not([type=checkbox]),.help-tutorials textarea{display:block;width:100%;box-sizing:border-box;font:inherit;color:inherit;background:transparent;border:1px solid var(--border,#ddd);border-radius:6px;padding:8px}.help-tutorials p{white-space:pre-wrap;overflow-wrap:anywhere}.help-tutorials button{font:inherit;padding:6px 12px;margin:4px;border:1px solid var(--border,#ddd);border-radius:6px;background:var(--surface,#fff);color:inherit}`}</style>
 {offline&&<p>Offline · Previously retrieved tutorials</p>}{!manage&&<button type="button" disabled={loading} onClick={()=>void load()}>Refresh</button>}{error&&<p role="alert">{error}</p>}{loading&&<p>Loading tutorials…</p>}
 <article className="center-card"><label>Search<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search tutorials"/></label><label>Category<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">All categories</option>{Array.from(new Set(rows.map(r=>r.category))).map(c=><option key={c}>{c}</option>)}</select></label></article>
 {manage&&<article className="center-card"><form onSubmit={e=>{e.preventDefault();void save();}}><h3>{draft.id?'Edit tutorial':'New tutorial'}</h3>{(['title','category','video'] as const).map(k=><label key={k}>{k==='video'?'HTTPS video link':k}<input required={k!=='video'} value={draft[k]} onChange={e=>field(k,e.target.value)}/></label>)}<label>Instructions<textarea rows={8} placeholder="## Heading, **bold**, - list, 1. step, [link](https://…), ![image](https://…)" value={draft.instructions} onChange={e=>field('instructions',e.target.value)}/></label><fieldset><legend>Audience (none selected = all roles)</legend>{roles.map(r=><label key={r}><input type="checkbox" checked={draft.roles.includes(r)} onChange={e=>setDraft(d=>({...d,roles:e.target.checked?[...d.roles,r]:d.roles.filter(x=>x!==r)}))}/>{r.replaceAll('_',' ')}</label>)}</fieldset><label><input type="checkbox" checked={draft.published} onChange={e=>setDraft(d=>({...d,published:e.target.checked}))}/>Published</label><button disabled={busy} type="submit">Save</button><button type="button" onClick={()=>setPreview(v=>!v)}>{preview?"Close preview":"Preview"}</button>{preview&&<div><h4>{draft.title}</h4><TutorialContent item={draft}/></div>}<button type="button" onClick={()=>setDraft(blank())}>New</button></form></article>}
 {!loading&&!rows.length&&!error&&<p>No tutorials available.</p>}{Array.from(new Set(visible.map(r=>r.category))).map(category=><article className="center-card" key={category}><h3>{category}</h3>{visible.filter(r=>r.category===category).map(r=><div key={r.id}><h4>{r.title}</h4><TutorialContent item={r}/>{manage&&<><p>{r.published?'Published':'Draft'} · {r.roles.join(', ')||'All roles'}</p><button disabled={busy} onClick={()=>{setDraft(r);setPreview(false);}}>Edit</button><button disabled={busy} onClick={()=>void remove(r)}>Delete</button></>}</div>)}</article>)}
 </section>;
}
