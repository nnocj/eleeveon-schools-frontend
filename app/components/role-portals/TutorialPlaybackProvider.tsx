"use client";
import React,{createContext,useCallback,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import TutorialMediaPlayer,{type TutorialPlayerProps} from "./TutorialMediaPlayer";
import {subscribeToSessionGeneration,getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {tutorialFloatingStyle} from "./tutorial-floating-style";

type Entry={token:object;anchor:HTMLDivElement;props:TutorialPlayerProps;scope:string;generation:number;onFloat:()=>void;floating:boolean;theme:Record<string,string>};
type Runtime={attach:(entry:Entry)=>void;update:(token:object,props:TutorialPlayerProps)=>void;detach:(token:object)=>void};
const Context=createContext<Runtime|null>(null);
const themeKeys=["--text","--muted","--bg","--background","--surface","--surface-2","--border","--dashboard-primary","--primary-color","--font-family","--font-size"];
function themeFrom(el:HTMLElement){
 const computed=getComputedStyle(el),values:Record<string,string>={};
 for(const key of themeKeys){const value=computed.getPropertyValue(key).trim();if(value)values[key]=value;}
 values["font-family"]=computed.fontFamily;values["color-scheme"]=computed.colorScheme;
 return values;
}
function setTheme(el:HTMLElement,theme:Record<string,string>){for(const [key,value] of Object.entries(theme))el.style.setProperty(key,value);}
function current(entry:Entry){return !!entry.scope&&entry.props.getScope()===entry.scope&&isSessionGenerationCurrent(entry.generation);}
function allowedPath(){return /^\/(owner|branch-admin|teacher|accountant|developer|platform-team|customer-service|marketing|staff|school-admin|student|parent|profile)(\/|$)/.test(location.pathname);}
function moveMedia(el:HTMLElement,target:HTMLElement){
 if(el.parentElement===target)return;
 // moveBefore preserves the media and its playback state where supported.
 const atomic=(target as HTMLElement&{moveBefore?:(node:Node,before:Node|null)=>void}).moveBefore;
 if(typeof atomic==="function"&&el.isConnected&&target.isConnected){try{atomic.call(target,el,null);return;}catch{}}
 // Fallback moves the existing element, not a newly created player. Resume
 // any playing media if the browser pauses it when reparenting.
 const playing=Array.from(el.querySelectorAll<HTMLMediaElement>("video,audio")).filter(m=>!m.paused&&!m.ended);
 target.appendChild(el);
 for(const m of playing){if(m.paused)void m.play().catch(()=>{});}
}
function viewport(){const v=window.visualViewport;return {w:Math.max(1,v?.width??innerWidth),h:Math.max(1,v?.height??innerHeight),left:v?.offsetLeft??0,top:v?.offsetTop??0};}
function applyRect(el:HTMLElement,x:number,y:number,w:number,h:number){
 const v=viewport(),margin=8;
 const width=Math.max(Math.min(240,v.w-2*margin),Math.min(w,v.w-2*margin));
 const minHeight=el.classList.contains("help-floating-minimized")?44:195;
 const height=Math.max(Math.min(minHeight,v.h-2*margin),Math.min(h,v.h-2*margin));
 const left=Math.max(v.left+margin,Math.min(x,v.left+v.w-width-margin)),top=Math.max(v.top+margin,Math.min(y,v.top+v.h-height-margin));
 Object.assign(el.style,{left:left+"px",top:top+"px",width:width+"px",height:height+"px"});
}
function initialRect(el:HTMLElement,portrait:boolean){
 const v=viewport(),width=Math.min(portrait?340:480,v.w-16),height=Math.min(portrait?Math.max(340,width*1.35):Math.max(246,width*.68),v.h-16);
 applyRect(el,v.left+v.w-width-12,v.top+v.h-height-12,width,height);
}
function FloatingControls({mount,title,onClose}:{mount:HTMLElement;title:string;onClose:()=>void}){
 const [minimized,setMinimized]=useState(false),expandedSize=useRef({w:480,h:320});
 const toggleMinimized=()=>{
  const r=mount.getBoundingClientRect();
  if(!minimized){expandedSize.current={w:r.width,h:r.height};mount.classList.add("help-floating-minimized");applyRect(mount,r.left,r.top,r.width,44);}
  else{mount.classList.remove("help-floating-minimized");applyRect(mount,r.left,r.top,expandedSize.current.w,expandedSize.current.h);}
  setMinimized(!minimized);
 };
 const drag=useRef<{id:number;kind:"move"|"resize";x:number;y:number;left:number;top:number;w:number;h:number}|null>(null);
 const begin=(event:React.PointerEvent<HTMLElement>,kind:"move"|"resize")=>{
  if(event.button!==0||document.fullscreenElement)return;
  if((event.target as HTMLElement).closest("button"))return;
  const r=mount.getBoundingClientRect();
  drag.current={id:event.pointerId,kind,x:event.clientX,y:event.clientY,left:r.left,top:r.top,w:r.width,h:r.height};
  event.currentTarget.setPointerCapture(event.pointerId);event.preventDefault();
 };
 const move=(event:React.PointerEvent<HTMLElement>)=>{const d=drag.current;if(!d||d.id!==event.pointerId)return;
  const dx=event.clientX-d.x,dy=event.clientY-d.y;
  applyRect(mount,d.left+(d.kind==="move"?dx:0),d.top+(d.kind==="move"?dy:0),d.w+(d.kind==="resize"?dx:0),d.h+(d.kind==="resize"?dy:0));
 };
 const end=()=>{drag.current=null;};
 const adjust=(kind:"move"|"resize",dx:number,dy:number)=>{const r=mount.getBoundingClientRect();applyRect(mount,r.left+(kind==="move"?dx:0),r.top+(kind==="move"?dy:0),r.width+(kind==="resize"?dx:0),r.height+(kind==="resize"?dy:0));};
 const keys=(event:React.KeyboardEvent,kind:"move"|"resize")=>{const d:Record<string,number[]>={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-24],ArrowDown:[0,24]};if(d[event.key]){event.preventDefault();adjust(kind,d[event.key][0],d[event.key][1]);}};
 useEffect(()=>{const clamp=()=>{const r=mount.getBoundingClientRect();applyRect(mount,r.left,r.top,r.width,r.height);};window.addEventListener("resize",clamp);window.visualViewport?.addEventListener("resize",clamp);window.visualViewport?.addEventListener("scroll",clamp);return()=>{window.removeEventListener("resize",clamp);window.visualViewport?.removeEventListener("resize",clamp);window.visualViewport?.removeEventListener("scroll",clamp);};},[mount]);
 return <><header className="help-floating-header"><div className="help-floating-drag" tabIndex={0} aria-label="Move floating tutorial; arrow keys move it" onKeyDown={e=>keys(e,"move")} onPointerDown={e=>begin(e,"move")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}><span aria-hidden="true">⠿</span><strong title={title}>{title}</strong></div>
 {!minimized&&<><button type="button" aria-label="Make floating video smaller" title="Smaller" onClick={()=>adjust("resize",-48,-40)}>−</button><button type="button" aria-label="Make floating video larger" title="Larger" onClick={()=>adjust("resize",48,40)}>+</button></>}<button type="button" aria-label={minimized?"Restore floating tutorial":"Minimize floating tutorial"} title={minimized?"Restore video":"Minimize video"} onClick={toggleMinimized}>{minimized?"▴":"▾"}</button><button type="button" aria-label="Close floating tutorial" title="Close" onClick={onClose}>×</button></header>
 {!minimized&&<div className="help-floating-resize" tabIndex={0} aria-label="Resize floating tutorial; arrow keys resize it" title="Drag to resize" onKeyDown={e=>keys(e,"resize")} onPointerDown={e=>begin(e,"resize")} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>}</>;
}

export default function TutorialPlaybackProvider({children}:{children:React.ReactNode}){
 const [entry,setEntry]=useState<Entry|null>(null);
 const mount=useRef<HTMLDivElement|null>(null),active=useRef<Entry|null>(null);
 const publish=useCallback((next:Entry|null)=>{active.current=next;setEntry(next);},[]);
 const close=useCallback(()=>{const el=mount.current;el?.querySelectorAll<HTMLMediaElement>("video,audio").forEach(m=>m.pause());if(document.fullscreenElement&&el?.contains(document.fullscreenElement))void document.exitFullscreen?.().catch(()=>{});el?.remove();publish(null);},[publish]);
 const attach=useCallback((next:Entry)=>{
  if(!current(next))return;
  let el=mount.current;
  if(!el){el=document.createElement("div");mount.current=el;}
  el.className="help-tutorials help-player-mount";el.removeAttribute("style");
  moveMedia(el,next.anchor);
  publish(next);
 },[publish]);
 const update=useCallback((token:object,props:TutorialPlayerProps)=>{
  const e=active.current;if(e?.token!==token)return;
  publish({...e,props});
 },[publish]);
 const detach=useCallback((token:object)=>{const e=active.current;if(e?.token===token&&!e.floating)close();},[close]);
 const runtime=useMemo(()=>({attach,update,detach}),[attach,update,detach]);
 const float=()=>{
  const e=active.current,el=mount.current;if(!e||!el||!current(e))return;
  const next={...e,floating:true,theme:themeFrom(e.anchor)};
  setTheme(el,next.theme);
  // Move before closing the full-screen tutorial dialog. The very same
  // video/audio nodes persist independently of the Hub/page's lifetime.
  el.className="help-tutorials help-player-mount help-floating-player";
  moveMedia(el,document.body);
  initialRect(el,el.querySelector(".help-media-player")?.getAttribute("data-device")==="mobile");
  publish(next);e.onFloat();
 };
 useEffect(()=>{
  if(!entry)return;
  const check=()=>{const e=active.current;if(e&&(!current(e)||(e.floating&&!allowedPath())))close();};
  const storage=(event:StorageEvent)=>{if(!event.key||["activeMembership","activeMembershipId","activeRole","eleeveon_account_id","eleeveon_session_generation","eleeveon_logout_in_progress"].includes(event.key))check();};
  const unsubscribe=subscribeToSessionGeneration(check);
  window.addEventListener("storage",storage);window.addEventListener("active-membership-changed",check);window.addEventListener("popstate",check);window.addEventListener("pagehide",close);
  // Local only; no API calls. Covers same-tab membership/route writes which
  // do not emit a storage event. Runs only while a tutorial is open.
  const timer=window.setInterval(check,400);
  check();return()=>{unsubscribe();window.removeEventListener("storage",storage);window.removeEventListener("active-membership-changed",check);window.removeEventListener("popstate",check);window.removeEventListener("pagehide",close);clearInterval(timer);};
 },[!!entry,close]);
 useEffect(()=>()=>{mount.current?.querySelectorAll<HTMLMediaElement>("video,audio").forEach(m=>m.pause());mount.current?.remove();},[]);
 return <Context.Provider value={runtime}>{children}{entry&&mount.current&&createPortal(<><style>{tutorialFloatingStyle}</style>{entry.floating&&<FloatingControls mount={mount.current} title={entry.props.item.title} onClose={close}/>}<TutorialMediaPlayer key={entry.scope+":"+entry.props.item.id} {...entry.props} floating={entry.floating} onFloat={float}/></>,mount.current)}</Context.Provider>;
}

export function PersistentTutorialPlayer({onFloat,...props}:TutorialPlayerProps&{onFloat:()=>void}){
 const runtime=useContext(Context),anchor=useRef<HTMLDivElement>(null),token=useRef({}),latest=useRef({props,onFloat});latest.current={props,onFloat};
 const {item,offline,savedIds}=props;
 useLayoutEffect(()=>{
  if(!runtime||!anchor.current||!props.getScope())return;
  const key=token.current;
  const p=latest.current.props;
  runtime.attach({anchor:anchor.current,token:key,props:p,scope:p.getScope(),generation:getSessionGeneration(),onFloat:()=>latest.current.onFloat(),floating:false,theme:themeFrom(anchor.current)});
  return()=>runtime.detach(key);
 },[runtime,item.id]);
 useLayoutEffect(()=>{runtime?.update(token.current,latest.current.props);},[runtime,item,offline,savedIds]);
 return runtime&&props.getScope()?<div ref={anchor} className="help-player-anchor"/>:<TutorialMediaPlayer {...props}/>;
}
