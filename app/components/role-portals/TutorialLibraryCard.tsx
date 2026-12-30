"use client";
import React,{useEffect,useRef,useState} from "react";
import {supportApi,type HelpTutorial} from "../../lib/support/supportApi";
import {getOfflineResource} from "../../lib/support/tutorial-offline";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {tutorialAudienceLabel} from "../../lib/support/tutorial-audience";
import {deviceLabel,playableEditions,tutorialCover} from "../../lib/support/tutorial-media";

export default function TutorialLibraryCard({item,offline,saved,manage,getScope,onOpen,disabled=false}:{
 item:HelpTutorial;offline:boolean;saved:boolean;manage:boolean;getScope:()=>string;onOpen:()=>void;disabled?:boolean;
}){
 const cover=tutorialCover(item),editions=playableEditions(item),host=useRef<HTMLButtonElement>(null);
 const [visible,setVisible]=useState(false),[preview,setPreview]=useState("");
 useEffect(()=>{
  if(!cover||visible)return;
  if(typeof IntersectionObserver==="undefined"){setVisible(true);return;}
  const node=host.current;if(!node)return;
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:"100px"});
  observer.observe(node);return()=>observer.disconnect();
 },[cover?.id,visible]);
 useEffect(()=>{
  setPreview("");
  if(!cover||!visible)return;
  const generation=getSessionGeneration(),scope=getScope();let cancelled=false,objectUrl="";
  const valid=()=>!cancelled&&scope===getScope()&&isSessionGenerationCurrent(generation);
  void (async()=>{
   try{
    if(offline||!navigator.onLine){
     if(!scope)return;
     const blob=await getOfflineResource(scope,item.id,cover.id);
     if(!blob||!valid())return;
     objectUrl=URL.createObjectURL(blob);setPreview(objectUrl);
    }else{
     const {url}=await supportApi.tutorialResourceUrl(item.id,cover.id,false,manage);
     if(valid())setPreview(url);
    }
   }catch{/* A missing cover must not prevent opening the tutorial. */}
  })();
  return()=>{cancelled=true;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[item.id,cover?.id,visible,offline,getScope,manage]);
 const devices=editions.map(e=>deviceLabel[e.device]).filter(d=>d!=="All devices");
 return <button ref={host} type="button" className="help-tutorial-card" onClick={onOpen} disabled={disabled} aria-label={item.title}>
  <span className="help-tutorial-thumbnail">
   {preview?<img src={preview} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setPreview("")}/>:<span className="help-thumbnail-art" aria-hidden="true"><span className="help-art-window"><span className="help-art-top"><i/><i/><i/></span><span className="help-art-body"><span className="help-art-nav"/><span className="help-art-lines"><i/><i/><i/></span></span></span></span>}
   {editions.length>0&&<span className="help-thumbnail-play" aria-hidden="true"><i/></span>}
  </span>
  <span className="help-tutorial-caption"><strong>{item.title}</strong><small>{[item.category,devices.join(" · ")|| (editions.length?"Video":""),manage?(item.published?"Published":"Draft")+" · "+tutorialAudienceLabel(item.roles):saved?"Saved offline":""].filter(Boolean).join(" · ")}</small></span>
 </button>;
}
