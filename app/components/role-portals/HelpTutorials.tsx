"use client";
import React,{useEffect,useState,useRef} from 'react';
import {supportApi,tutorialWorkspaceKey,type HelpTutorial,type HelpResource} from '../../lib/support/supportApi';
import {getSessionGeneration,isSessionGenerationCurrent,subscribeToSessionGeneration} from '../../lib/auth/sessionGeneration';
import {getStoredActiveMembership} from '../../lib/auth/activeMembership';
import {getAccountId} from '../../lib/sync/syncConfig';
import {offlineTutorials,saveOfflineTutorial,getOfflineResource,removeOfflineTutorial,reconcileOfflineTutorials} from '../../lib/support/tutorial-offline';
import TutorialMediaEditor from './TutorialMediaEditor';
import TutorialMediaPlayer from './TutorialMediaPlayer';
import {PersistentTutorialPlayer} from "./TutorialPlaybackProvider";
import TutorialLibraryCard from "./TutorialLibraryCard";
import TutorialWorkspace from "./TutorialWorkspace";
import {tutorialWorkspaceStyle} from "./tutorial-workspace-style";
import {playableEditions,mediaIds,tutorialCover} from '../../lib/support/tutorial-media';
import {IS_INDEPENDENT_RUNTIME} from '../../lib/independent/runtimeMode';
import {subscribeOnlineServicesSession} from "../../lib/independent/onlineServicesSession";
import {TUTORIAL_AUDIENCES,normalizeTutorialAudiences,tutorialVisibleTo} from "../../lib/support/tutorial-audience";
import {useActiveMembership} from "../../context/active-membership-context";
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
 const video=safeUrl(item.video);return <>{blocks}{video&&<p><a href={video} target="_blank" rel="noopener noreferrer">Watch linked video</a></p>}</>;
}
const size=(n:number)=>n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB";
const MIME_BY_EXT:Record<string,string>={mp4:"video/mp4",webm:"video/webm",mov:"video/quicktime",mp3:"audio/mpeg",m4a:"audio/mp4",ogg:"audio/ogg",wav:"audio/wav",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",pdf:"application/pdf",txt:"text/plain",vtt:"text/vtt",doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",pptx:"application/vnd.openxmlformats-officedocument.presentationml.presentation",zip:"application/zip"};
const offlineScope=()=>{const m=getStoredActiveMembership(),account=getAccountId(),generation=getSessionGeneration();return !IS_INDEPENDENT_RUNTIME&&account&&m?.id&&m.role&&isSessionGenerationCurrent(generation)?JSON.stringify([account,m.id,m.role,generation]):"";};
function transfer(url:string,file:File,mime:string,progress:(pct:number)=>void,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  // Supabase uploadToSignedUrl uses a signed PUT and multipart for Blob/File.
  // Let the browser set its multipart boundary; the Blob has the reserved MIME.
  const xhr=new XMLHttpRequest();xhr.open("PUT",url);xhr.setRequestHeader("x-upsert","false");
  xhr.timeout=15*60*1000;
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.min(100,Math.round(e.loaded/e.total*100)));};
  const cancel=()=>xhr.abort();signal.addEventListener("abort",cancel,{once:true});
  xhr.onloadend=()=>signal.removeEventListener("abort",cancel);
  xhr.onload=()=>{
   if(xhr.status>=200&&xhr.status<300){resolve();return;}
   // Show safe, actionable status; do not echo signed URLs or credentials.
   reject(Error("Storage rejected the file (HTTP "+xhr.status+"). "+
    (xhr.status===413?"The file exceeds the storage size limit.":xhr.status===415?"The bucket does not accept this file type.":xhr.status===401||xhr.status===403?"Check the private tutorial bucket and signed upload authorization.":"Check the configured tutorial bucket and file type.")));
  };
  xhr.onerror=()=>reject(Error("Could not reach tutorial storage. Check the connection and storage configuration."));
  xhr.ontimeout=()=>reject(Error("The upload timed out. Retry with a smaller file or a stronger connection."));
  xhr.onabort=()=>reject(Error("Upload cancelled."));
  if(signal.aborted){signal.removeEventListener("abort",cancel);reject(Error("Upload cancelled."));return;}
  const body=new FormData();body.append("cacheControl","0");body.append("",new Blob([file],{type:mime}),file.name);
  xhr.send(body);
 });
}
function download(url:string,name:string){
 const a=document.createElement("a");a.href=url;a.download=name;a.rel="noopener noreferrer";a.target="_blank";document.body.appendChild(a);a.click();a.remove();
}
export default function HelpTutorials({manage=false}:{manage?:boolean}){
 const {activeMembership}=useActiveMembership();
 const [rows,setRows]=useState<HelpTutorial[]>([]),[draft,setDraft]=useState(blank),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [query,setQuery]=useState(""),[category,setCategory]=useState(""),[selected,setSelected]=useState(""),[editing,setEditing]=useState(false),[preview,setPreview]=useState(false);
 const [offline,setOffline]=useState(false),[offlineOnly,setOfflineOnly]=useState(false),[savedIds,setSavedIds]=useState<string[]>([]),[savedTutorials,setSavedTutorials]=useState<string[]>([]);
 const [uploadStage,setUploadStage]=useState("");
 const [playing,setPlaying]=useState<{id:string;url:string;mime:string;name:string}|null>(null),[maxBytes,setMaxBytes]=useState(50*1048576),[progress,setProgress]=useState<number|null>(null),[uploadFile,setUploadFile]=useState("");
 const libraryRef=useRef<HTMLElement>(null);
 const operation=useRef<AbortController|null>(null),catalogueRequest=useRef<AbortController|null>(null),revision=useRef(0),urlRef=useRef("");
 const activeScope=useRef(tutorialWorkspaceKey());
 const downloadedMode=useRef(offlineOnly);downloadedMode.current=offlineOnly;
 const activeGeneration=useRef(getSessionGeneration());
 const closePlayer=()=>{if(urlRef.current.startsWith("blob:"))URL.revokeObjectURL(urlRef.current);urlRef.current="";setPlaying(null);};
 const current=(rev:number,scope:string,generation:number)=>rev===revision.current&&scope===tutorialWorkspaceKey()&&isSessionGenerationCurrent(generation);
 const refreshSaved=async(scope:string)=>{
  if(!scope)return;
  const saved=await offlineTutorials(scope);
  // Old versions could have cached a catalogue under the wrong role. Never
  // display a stale or misassigned offline tutorial just because it was saved.
  const role=getStoredActiveMembership()?.role;
  const tutorials=saved.tutorials.filter(t=>t.published&&tutorialVisibleTo(t.roles,role));
  const ids=new Set(tutorials.flatMap(t=>(t.resources||[]).map(r=>r.id)));
  const result={tutorials,savedIds:saved.savedIds.filter(id=>ids.has(id))};
  if(scope===offlineScope()){setSavedIds(result.savedIds);setSavedTutorials(tutorials.map(t=>t.id));}
  return result;
 };
 const load=async(forceOffline=false)=>{
  catalogueRequest.current?.abort();const controller=new AbortController();catalogueRequest.current=controller;
  const rev=++revision.current,scope=tutorialWorkspaceKey(),cacheScope=offlineScope(),generation=getSessionGeneration();setLoading(true);setError("");setOffline(false);
  const valid=()=>!controller.signal.aborted&&current(rev,scope,generation);
  try{
   if(!scope)throw Error("Choose a workspace or connect to Eleeveon online services.");
   if(!manage&&!navigator.onLine){
    if(!cacheScope)throw Error("Connect to Eleeveon online services to view tutorials.");
    const saved=await refreshSaved(cacheScope);if(valid()){setRows(saved?.tutorials||[]);setOffline(true);}return;
   }
   const result=await supportApi.tutorials(manage,controller.signal);if(!valid())return;
   const role=getStoredActiveMembership()?.role;
   // Server matching is authoritative. Also filter the local role as a
   // defense against stale catalogues. Independent uses the online identity.
   const authorized=manage||IS_INDEPENDENT_RUNTIME?result.tutorials:result.tutorials.filter(t=>t.published&&tutorialVisibleTo(t.roles,role));
   if(result.maxBytes)setMaxBytes(result.maxBytes);
   if(!manage&&cacheScope){
    try{await reconcileOfflineTutorials(cacheScope,authorized);if(!valid())return;const saved=await refreshSaved(cacheScope);if(!valid())return;
     if(forceOffline){setRows(saved?.tutorials||[]);setOffline(true);return;}
    }catch{/* allow online use if device storage is unavailable */}
   }
   if(!valid())return;setRows(authorized);
   if(manage)setDraft(d=>{const next=authorized.find(t=>t.id===d.id);return next?{...d,resources:next.resources}:d;});
  }catch(e){
   // A device can report "online" even on an unreachable network. Preserve
   // explicitly downloaded content on a network failure, not a server denial.
   if(valid()&&!manage&&forceOffline&&cacheScope&&e instanceof TypeError){
    try{const saved=await refreshSaved(cacheScope);if(valid()){setRows(saved?.tutorials||[]);setOffline(true);return;}}catch{/* show original network error */}
   }
   if(valid()){setRows([]);setError(e instanceof Error?e.message:String(e));}
  }
  finally{if(catalogueRequest.current===controller)catalogueRequest.current=null;if(valid())setLoading(false);}
 };
 useEffect(()=>{
  const initialScope=tutorialWorkspaceKey();
  if(initialScope!==activeScope.current){
   closePlayer();setRows([]);setSelected("");setDraft(blank());setEditing(false);setPreview(false);setSavedIds([]);setSavedTutorials([]);setCategory("");setQuery("");setOfflineOnly(false);downloadedMode.current=false;setBusy(false);setProgress(null);setNotice("");
  }
  activeScope.current=initialScope;activeGeneration.current=getSessionGeneration();
  void load(downloadedMode.current);
  const invalidate=()=>{
   const nextScope=tutorialWorkspaceKey(),nextGeneration=getSessionGeneration();
   if(nextScope===activeScope.current&&nextGeneration===activeGeneration.current&&isSessionGenerationCurrent(nextGeneration))return;
   activeScope.current=nextScope;activeGeneration.current=nextGeneration;
   revision.current++;catalogueRequest.current?.abort();operation.current?.abort();operation.current=null;closePlayer();
   setRows([]);setDraft(blank());setSelected("");setEditing(false);setPreview(false);setSavedIds([]);setSavedTutorials([]);
   setQuery("");setCategory("");setOfflineOnly(false);downloadedMode.current=false;setLoading(false);setBusy(false);setOffline(false);
   setError("");setNotice("");setProgress(null);setUploadFile("");setUploadStage("");
   if(nextScope)void load();
  };
  const unsub=subscribeToSessionGeneration(invalidate),unsubOnline=subscribeOnlineServicesSession(invalidate);
  const storage=(e:StorageEvent)=>{if(!e.key||["activeMembership","activeMembershipId","activeRole","eleeveon_account_id","eleeveon_session_generation","eleeveon_logout_in_progress"].includes(e.key))invalidate();};
  const reconnect=()=>{if(!operation.current&&tutorialWorkspaceKey())void load(downloadedMode.current);};
  window.addEventListener("storage",storage);window.addEventListener("active-membership-changed",invalidate);window.addEventListener("online",reconnect);
  return()=>{revision.current++;catalogueRequest.current?.abort();operation.current?.abort();operation.current=null;if(urlRef.current.startsWith("blob:"))URL.revokeObjectURL(urlRef.current);unsub();unsubOnline();window.removeEventListener("storage",storage);window.removeEventListener("active-membership-changed",invalidate);window.removeEventListener("online",reconnect);};
 },[manage,activeMembership?.id,activeMembership?.role,activeMembership?.accountId]);
 const run=async(action:(signal:AbortSignal,valid:()=>boolean)=>Promise<void>)=>{
  if(operation.current)return;const controller=new AbortController();operation.current=controller;const scope=tutorialWorkspaceKey(),generation=getSessionGeneration();
  const valid=()=>!controller.signal.aborted&&scope===tutorialWorkspaceKey()&&isSessionGenerationCurrent(generation);
  setBusy(true);setError("");setNotice("");
  try{await action(controller.signal,valid);}catch(e){if(valid())setError(e instanceof Error?e.message:String(e));else if(controller.signal.aborted&&scope===tutorialWorkspaceKey()&&isSessionGenerationCurrent(generation))setNotice("Upload cancelled. Any reserved files can be confirmed or cleaned up below.");}
  finally{if(operation.current===controller){operation.current=null;setBusy(false);setProgress(null);setUploadFile("");setUploadStage("");}}
 };
 const save=()=>run(async(_signal,valid)=>{const result=await supportApi.saveTutorial(draft,_signal);if(!valid())return;setDraft(d=>({...d,id:result.id}));setNotice(draft.published?"Tutorial published.":"Draft saved.");await load();});
 const upload=(files:File[])=>run(async(signal,valid)=>{
  if(!draft.id)throw Error("Save the tutorial as a draft before adding files.");
  let completed=0;
  for(const file of files){
  let stage="Validate file";
  try{
  if(!valid())return;
  setUploadFile(`${completed+1} / ${files.length} · ${file.name}`);setProgress(0);setUploadStage(stage);
  const declared=file.type.toLowerCase().split(";")[0].trim();
  const isCaption=file.name.toLowerCase().endsWith(".vtt");
  if(isCaption&&!/^\uFEFF?WEBVTT(?:\s|$)/.test(await file.slice(0,40).text()))throw Error("Choose a valid WebVTT caption file.");
  const mime=isCaption?"text/vtt":declared==="application/x-zip-compressed"?"application/zip":declared==="audio/x-wav"?"audio/wav":declared==="audio/x-m4a"?"audio/mp4":declared&&declared!=="application/octet-stream"?declared:MIME_BY_EXT[file.name.split(".").pop()?.toLowerCase()||""];
  if(isCaption&&file.size>2*1048576)throw Error("WebVTT captions must be 2 MiB or smaller.");
  if(!mime||file.size>maxBytes||!file.size)throw Error("Choose a supported file up to "+size(maxBytes)+".");
  stage="Prepare storage";setUploadStage(stage);
  const {resource,signedUrl}=await supportApi.reserveTutorialResource(draft.id,{name:file.name,mimeType:mime,sizeBytes:file.size},signal);
  if(!valid())return;
  setDraft(d=>({...d,resources:[...(d.resources||[]),resource]}));
  stage="Upload file";setUploadStage(stage);setProgress(0);await transfer(signedUrl,file,mime,p=>{if(valid())setProgress(p);},signal);
  if(!valid())return;stage="Confirm stored file";setUploadStage(stage);setProgress(100);await supportApi.confirmTutorialResource(draft.id,resource.id,signal);if(!valid())return;
  setDraft(d=>({...d,resources:(d.resources||[]).map(r=>r.id===resource.id?{...r,status:"ready"}:r)}));completed++;
  }catch(e){if(signal.aborted)throw e;if(!valid())return;throw Error(file.name+" — "+stage+": "+(e instanceof Error?e.message:String(e))+(completed?" "+completed+" earlier file(s) uploaded.":"")); }
  }
  setNotice(completed===1?"Resource uploaded.":`${completed} resources uploaded.`);await load();
 });
 const removeResource=(r:HelpResource)=>{if(window.confirm("Remove "+r.name+"?"))void run(async(_s,valid)=>{const result=await supportApi.deleteTutorialResource(r.tutorialId,r.id,_s);if(!valid())return;setNotice(result.pendingCleanup?"Resource hidden. Finish storage cleanup after the upload reservation expires.":"Resource removed.");await load();});};
 const openResource=(t:HelpTutorial,r:HelpResource,mode:"play"|"download"|"offline")=>run(async(signal,valid)=>{
  const scope=offlineScope();let blob:Blob|undefined;try{if(scope)blob=await getOfflineResource(scope,t.id,r.id);}catch{/* online use remains available */}if(!valid())return;
  if(mode==="offline"){if(!scope)throw Error("Offline copies require a signed-in school workspace.");if(!navigator.onLine)throw Error("Connect to authorize an offline download.");const {url}=await supportApi.tutorialResourceUrl(t.id,r.id,false,manage,signal);if(!blob){const res=await fetch(url,{signal,cache:"no-store",credentials:"omit"});if(!res.ok)throw Error("Unable to download resource.");blob=await res.blob();}
   if(!valid())return;await saveOfflineTutorial(scope,t,r,blob);await refreshSaved(scope);if(valid())setNotice("Saved on this device.");return;}
  if(offline||!navigator.onLine){if(!blob)throw Error("Save this file offline first.");}
  // Online link authorization is checked again; saved files are only read directly offline.
  let url:string;if(offline||!navigator.onLine){url=URL.createObjectURL(blob!);}else{const link=await supportApi.tutorialResourceUrl(t.id,r.id,mode==="download",manage,signal);if(!valid())return;url=link.url;}
  if(!valid()){if(url.startsWith("blob:"))URL.revokeObjectURL(url);return;}
  if(mode==="download"){download(url,r.name);if(url.startsWith("blob:"))setTimeout(()=>URL.revokeObjectURL(url),60000);return;}
  closePlayer();urlRef.current=url;setPlaying({id:r.id,url,mime:r.mimeType,name:r.name});
 });
 const textDownload=(t:HelpTutorial)=>{const url=URL.createObjectURL(new Blob([t.title+"\n\n"+t.instructions+(t.video?"\n\nVideo: "+t.video:"")],{type:"text/plain;charset=utf-8"}));download(url,t.title.replace(/[\\/:*?"<>|]/g,"_")+".txt");setTimeout(()=>URL.revokeObjectURL(url),60000);};
 const open=(t:HelpTutorial)=>{if(busy)return;closePlayer();setSelected(t.id);if(manage){setDraft({...t,roles:normalizeTutorialAudiences(t.roles),resources:t.resources||[]});setEditing(true);setPreview(false);}};
 const visible=rows.filter(t=>(!category||t.category===category)&&(!offlineOnly||savedTutorials.includes(t.id))&&[t.title,t.category,t.instructions].some(s=>s.toLowerCase().includes(query.toLowerCase().trim())));
 const backToTutorials=()=>{operation.current?.abort();setSelected("");closePlayer();setError("");setNotice("");};
 const active=rows.find(t=>t.id===selected);
 const activeEditions=active?playableEditions(active):[];
 const hasAdditionalFiles=active?.resources?.some(r=>r.status==="ready"&&r.id!==tutorialCover(active)?.id&&r.id!==activeEditions[0]?.videoId);

 const resources=(t:HelpTutorial,admin=false,mediaFiles=false)=><div className="help-resources">{(t.resources||[]).filter(r=>admin||(r.status==="ready"&&r.id!==tutorialCover(t)?.id&&(mediaFiles===playableEditions(t).some(e=>mediaIds(e).includes(r.id))))).map(r=><div className="help-resource" key={r.id}><div className="help-file"><strong>{r.name}</strong><small>{size(r.sizeBytes)}{admin&&r.status!=="ready"?" · "+r.status:savedIds.includes(r.id)?" · Saved offline":""}</small></div><div className="help-actions">
 {r.status==="ready"&&<>{!mediaFiles&&/^(video|audio|image)\//.test(r.mimeType)&&<button type="button" disabled={busy||offline&&!savedIds.includes(r.id)} onClick={()=>void openResource(t,r,"play")}>{r.mimeType.startsWith("image")?"View":"Play"}</button>}<button type="button" disabled={busy||offline&&!savedIds.includes(r.id)} onClick={()=>void openResource(t,r,"download")}>Download</button>{!admin&&<button type="button" disabled={busy||offline||savedIds.includes(r.id)} onClick={()=>void openResource(t,r,"offline")}>{savedIds.includes(r.id)?"Saved":"Save offline"}</button>}</>}
 {admin&&r.status==="pending"&&<button type="button" disabled={busy} onClick={()=>void run(async(_s,valid)=>{await supportApi.confirmTutorialResource(t.id,r.id,_s);if(valid())await load();})}>Confirm upload</button>}
 {admin&&<button type="button" disabled={busy} onClick={()=>removeResource(r)}>{r.status==="deleting"?"Finish cleanup":"Remove"}</button>}</div>
 {playing?.id===r.id&&<div className="help-player">{playing.mime.startsWith("video")?<video controls playsInline preload="metadata" src={playing.url}/>:playing.mime.startsWith("audio")?<audio controls preload="metadata" src={playing.url}/>:<img src={playing.url} alt={playing.name}/>}<button type="button" onClick={closePlayer}>Close</button></div>}</div>)}</div>;
 return <section ref={libraryRef} className="help-tutorials center-list" aria-label="Help and Support">
 <style>{`
 .help-tutorials{display:grid;gap:10px;min-width:0;color:var(--text,#243345)}
 .help-tutorials .center-card{min-width:0;padding:12px;border:1px solid var(--border,#dce6e8);border-radius:12px;background:var(--surface,#fff);color:inherit}
 .help-tutorials .help-bar,.help-tutorials .help-actions{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
 .help-tutorials .help-bar input{flex:1;min-width:100px}.help-tutorials .help-bar select{max-width:210px;min-width:100px}
 .help-tutorials button,.help-tutorials input:not([type=checkbox]),.help-tutorials textarea,.help-tutorials select{font:inherit;color:inherit;border:1px solid var(--border,#dce6e8);border-radius:8px;background:var(--surface,#fff);box-sizing:border-box;padding:8px}
 .help-tutorials button{font-size:12px;font-weight:650;min-height:34px;cursor:pointer}.help-tutorials button.primary{background:var(--dashboard-primary,var(--primary-color,#147d79));color:white;border-color:transparent}
 .help-tutorials button:disabled{opacity:.55;cursor:default}.help-tutorials input:not([type=checkbox]),.help-tutorials textarea,.help-tutorials select{width:100%}
 .help-tutorials label{display:grid;gap:5px;font-size:12px;font-weight:700;margin:7px 0}.help-tutorials label.check{display:flex;gap:6px;align-items:center}.help-tutorials p{white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0}
 .help-tutorials h3{font-size:15px;margin:0 0 8px}.help-tutorials small{font-size:11px;color:var(--muted,#64748b)}
 .help-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.help-tutorials .help-tile{display:flex;text-align:left;align-items:center;gap:10px;min-height:112px;width:100%;background:color-mix(in srgb,var(--surface,#fff) 93%,var(--text,#243345));border-radius:12px;padding:16px}
 .help-tile>span:nth-child(2){display:grid;gap:4px;min-width:0;flex:1}.help-tile strong,.help-file strong{font-size:13px;overflow-wrap:anywhere}.help-tile small{font-weight:400}
 .help-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.help-form .wide{grid-column:1/-1}.help-roles{display:flex;flex-wrap:wrap;gap:4px 12px;border:1px solid var(--border,#dce6e8);border-radius:8px}.help-roles label{margin:2px 0}
 .help-resource{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid var(--border,#dce6e8)}.help-file{display:grid;gap:3px;flex:1;min-width:130px}.help-player{width:100%;margin-top:6px}.help-player video,.help-player img{display:block;max-width:100%;max-height:65vh;width:auto;margin:auto;background:#000}.help-player audio{width:100%}.help-player button{margin-top:6px}
 .help-media-config{border:1px solid var(--border,#dce6e8);border-radius:8px;padding:10px}.help-media-config summary{cursor:pointer;font-weight:700;font-size:12px}.help-edition{border-top:1px solid var(--border,#dce6e8);padding:10px 0;margin-top:8px}.help-track{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1.4fr) minmax(85px,.6fr) auto;align-items:end;gap:6px}.help-track label{min-width:0}.help-track button{margin-bottom:7px}.help-media-player{display:grid;gap:8px;min-width:0;margin:8px 0 12px}.help-media-player video{display:block;width:100%;max-height:65vh;background:#000;border-radius:8px;object-fit:contain}.help-media-player audio{display:none}.help-media-selectors{display:flex;flex-wrap:wrap;gap:8px}.help-media-selectors label{flex:1;min-width:135px;max-width:360px}.help-playback{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.help-playback input[type=range]{width:auto!important;flex:1;min-width:110px;accent-color:var(--dashboard-primary,#147d79);padding:0!important}.help-playback select{width:auto!important}.help-media-player:fullscreen{background:#080b12;color:white;display:flex;flex-direction:column;padding:12px;justify-content:center}.help-media-player:fullscreen video{max-height:75vh;flex:1;min-height:0}.help-media-player:fullscreen button,.help-media-player:fullscreen select{background:#1d2938;color:white}.help-media-player:fullscreen small{color:#dbe7f4}@media(max-width:600px){.help-track{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.help-media-selectors label{min-width:110px;max-width:none}.help-media-player video{max-height:54vh}.help-media-player .help-playback input[type=range]{min-width:85px}}
 .help-tutorials .help-alert{padding:9px;border:1px solid var(--border,#dce6e8);border-radius:8px;background:var(--surface,#fff)}.help-tutorials progress{width:100%}
 @media(max-width:1000px){.help-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:600px){.help-cards,.help-form{grid-template-columns:1fr}.help-tutorials .help-tile{min-height:92px}.help-tutorials .help-bar select{max-width:100%}}
 `}</style><style>{tutorialWorkspaceStyle}</style>
 <div className="help-bar center-card"><input aria-label="Search tutorials" placeholder="Search tutorials" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">All categories</option>{[...new Set(rows.map(t=>t.category))].map(c=><option key={c}>{c}</option>)}</select>
 {manage?<button type="button" className="primary" disabled={busy} onClick={()=>{closePlayer();setDraft(blank());setEditing(true);setSelected("");setPreview(false);}}>+ New tutorial</button>:<button type="button" onClick={()=>{const next=!offlineOnly;setOfflineOnly(next);setSelected("");closePlayer();void load(next);}}>{offlineOnly?"All tutorials":"Downloaded"}</button>}
 <button type="button" disabled={loading||busy} onClick={()=>void load(offlineOnly)}>Refresh</button></div>
 {(!active||manage)&&error&&<div role="alert" className="help-alert">{error}{manage&&error.includes("database setup")&&<p>Run the Hub tutorial database migration in Supabase, then refresh.</p>}</div>}{(!active||manage)&&notice&&<div role="status" className="help-alert">{notice}</div>}
 {offline&&<div className="help-alert">Saved offline tutorials</div>}
 {manage&&editing&&<article className="center-card"><div className="help-bar"><h3 style={{flex:1}}>{draft.id?"Edit tutorial":"New tutorial"}</h3><button type="button" disabled={busy} onClick={()=>{setEditing(false);closePlayer();}}>Close</button></div>
 <form onSubmit={e=>{e.preventDefault();void save();}} className="help-form"><label>Title<input required value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value}))}/></label><label>Category<input required value={draft.category} onChange={e=>setDraft(d=>({...d,category:e.target.value}))}/></label>
 <label className="wide">Instructions<textarea rows={7} value={draft.instructions} onChange={e=>setDraft(d=>({...d,instructions:e.target.value}))} placeholder="Write the tutorial…"/></label><label className="wide">External video link (optional)<input type="url" value={draft.video} onChange={e=>setDraft(d=>({...d,video:e.target.value}))}/></label>
 <fieldset className="wide help-roles"><legend>Available to</legend><label className="check"><input type="checkbox" checked={!draft.roles.length} onChange={()=>setDraft(d=>({...d,roles:[]}))}/>All roles</label>{TUTORIAL_AUDIENCES.map(({role,label})=><label className="check" key={role}><input type="checkbox" checked={draft.roles.includes(role)} disabled={busy||(draft.roles.length===1&&draft.roles.includes(role))} onChange={e=>setDraft(d=>({...d,roles:e.target.checked?[...d.roles,role]:d.roles.filter(x=>x!==role)}))}/>{label}</label>)}</fieldset>
 <TutorialMediaEditor item={draft} disabled={busy} onChange={media=>setDraft(d=>({...d,media}))}/>
 <label className="check"><input type="checkbox" checked={draft.published} onChange={e=>setDraft(d=>({...d,published:e.target.checked}))}/>Published</label><div className="help-actions"><button className="primary" disabled={busy} type="submit">{draft.published?"Publish / Save":"Save draft"}</button><button type="button" onClick={()=>setPreview(x=>!x)}>Preview</button></div></form>
 <div style={{marginTop:10}}><label>Tutorial thumbnail (optional)<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy||!draft.id} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;const ext:Record<string,string>={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"};if(!ext[file.type]||file.size>2*1048576||!file.size){setError("Choose a PNG, JPEG or WebP thumbnail up to 2 MB.");return;}void upload([new File([file],"thumbnail-"+Date.now()+"."+ext[file.type],{type:file.type})]);}}/></label><small>{tutorialCover(draft)?"Current thumbnail: "+tutorialCover(draft)?.name:"Upload a real tutorial screenshot or cover, preferably 4:3. The latest ready thumbnail is shown on the card."}</small><label>Resource files · up to {size(maxBytes)} each<input type="file" multiple accept={Object.keys(MIME_BY_EXT).map(x=>"."+x).join(",")} disabled={busy||!draft.id} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value="";if(files.length)void upload(files);}}/></label>{!draft.id&&<small>Save draft to enable uploads.</small>}{progress!==null&&<><progress max={100} value={progress}/><small role="status">{uploadFile} · {uploadStage} · {progress}%</small><button type="button" onClick={()=>operation.current?.abort()}>Cancel</button></>}{resources(draft,true)}</div>
 {preview&&<div className="center-card"><h3>{draft.title}</h3><TutorialMediaPlayer item={draft} offline={false} savedIds={[]} getScope={offlineScope} onSaved={async()=>{}} manage/><TutorialContent item={draft}/></div>}</article>}
 {!manage&&active&&<TutorialWorkspace key={active.id} item={active} source={libraryRef} onBack={backToTutorials}
 player={playableEditions(active).length>0?<PersistentTutorialPlayer key={active.id} onFloat={backToTutorials} item={active} offline={offline} savedIds={savedIds} getScope={offlineScope} onSaved={()=>refreshSaved(offlineScope())}/>:null}
 instructions={<>{active.instructions||active.video?<TutorialContent item={active}/>:<p>No written instructions for this tutorial.</p>}</>}
 feedback={<>{error&&<div className="help-alert" role="alert">{error}</div>}{notice&&<div className="help-alert" role="status">{notice}</div>}{offline&&<div className="help-alert">Saved offline tutorial</div>}</>}
 resources={hasAdditionalFiles?<section className="help-workspace-files"><h3>Resources</h3>{resources(active)}{playableEditions(active).length>0&&<details className="help-media-config"><summary>Video and narration files</summary>{resources(active,false,true)}</details>}</section>:null}
 actions={<div className="help-actions">{active.instructions&&<button type="button" onClick={()=>textDownload(active)}>Download instructions</button>}{!offline&&active.instructions&&<button type="button" disabled={busy} onClick={()=>void run(async(_s,valid)=>{const scope=offlineScope();if(!scope)throw Error("Sign into a school workspace first.");await saveOfflineTutorial(scope,active);await refreshSaved(scope);if(valid())setNotice("Instructions saved offline.");})}>Save instructions offline</button>}{savedTutorials.includes(active.id)&&<button type="button" disabled={busy} onClick={()=>void run(async(_s,valid)=>{const scope=offlineScope();await removeOfflineTutorial(scope,active.id);await refreshSaved(scope);if(valid()){setNotice("Offline copy removed.");if(offline){setSelected("");await load(true);}}})}>Remove offline copy</button>}</div>}/>}
 <div className="help-cards">{visible.map(t=><article key={t.id} style={{minWidth:0}}><TutorialLibraryCard item={t} offline={offline} saved={savedTutorials.includes(t.id)} manage={manage} getScope={offlineScope} disabled={busy} onOpen={()=>open(t)}/>{manage&&<div className="help-actions"><button type="button" disabled={busy} onClick={()=>open(t)}>Edit</button><button type="button" disabled={busy} onClick={()=>{if(window.confirm("Delete "+t.title+"?"))void run(async(_s,valid)=>{const result=await supportApi.deleteTutorial(t.id,_s);if(valid()){setNotice(result.pendingCleanup?"Tutorial unpublished. Finish cleanup after the upload reservation expires.":"Tutorial deleted.");if(draft.id===t.id){setEditing(false);setDraft(blank());}await load();}});}}>Delete</button></div>}</article>)}</div>
 {!loading&&!visible.length&&!active&&!error&&<div className="center-card" role="status">No {offline?"downloaded ":""}tutorials found.</div>}{loading&&<div role="status" className="help-alert">Loading tutorials…</div>}
 </section>;
}
