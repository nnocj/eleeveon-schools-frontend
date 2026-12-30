"use client";
import React,{useEffect,useRef,useState} from "react";
import {supportApi,type HelpTutorial,type TutorialEdition} from "../../lib/support/supportApi";
import {getOfflineResource,saveOfflineTutorial} from "../../lib/support/tutorial-offline";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
import {tutorialFloatingStyle} from "./tutorial-floating-style";
import {deviceLabel,playableEditions,preferredNarration,primaryEdition,voicePreference,tutorialCover} from "../../lib/support/tutorial-media";

const VOICE_PREF="eleeveon.help.narration";
const prefer=()=>{try{return localStorage.getItem(VOICE_PREF)||"";}catch{return "";}};
const formatTime=(n:number)=>{n=Math.max(0,Math.floor(n||0));return Math.floor(n/60)+":"+String(n%60).padStart(2,"0");};
export type TutorialPlayerProps={item:HelpTutorial;offline:boolean;savedIds:string[];getScope:()=>string;onSaved:()=>Promise<unknown>;manage?:boolean;floating?:boolean;onFloat?:()=>void};
type Props=TutorialPlayerProps;
export default function TutorialMediaPlayer(props:Props){
 const {item,offline,savedIds,manage}=props;
 const available=playableEditions(item);
 // Downloaded mode prioritizes a locally available video, not a missing preferred device.
 const viewable=offline?available.filter(e=>savedIds.includes(e.videoId)):available;
 if(!available.length)return null;
 if(!viewable.length)return <div className="help-alert">No video version saved on this device. Connect to download a video version.</div>;
 return <MediaPlayer key={item.id+":"+offline+":"+viewable.map(e=>e.device+e.videoId).join("|")} {...props} editions={viewable} manage={manage}/>;
}

function MediaPlayer({item,offline,savedIds,getScope,onSaved,manage=false,floating=false,onFloat,editions}:Props&{editions:TutorialEdition[]}){
 const pick=()=>primaryEdition(editions,typeof window!=="undefined"&&window.matchMedia("(max-width: 700px), (pointer: coarse)").matches)!;
 const [device,setDevice]=useState(()=>pick().device),[retry,setRetry]=useState(0);
 const edition=editions.find(e=>e.device===device)||pick();
 const playableAudio=edition.narrations.filter(t=>!offline||savedIds.includes(t.resourceId));
 const playableCaptions=edition.captions.filter(t=>!offline||savedIds.includes(t.resourceId));
 const voiceFor=(e:TutorialEdition)=>{const eligible={...e,narrations:e.narrations.filter(t=>!offline||savedIds.includes(t.resourceId))};const preference=prefer(),id=preferredNarration(eligible,preference);if(eligible.narrations.some(t=>t.resourceId===id))return id;if(offline&&id&&preference!=="original")return eligible.narrations[0]?.resourceId||"";return "";};
 const [audioId,setAudioId]=useState(()=>voiceFor(pick())),[captionId,setCaptionId]=useState("");
 const audioTrack=playableAudio.find(t=>t.resourceId===audioId);
 const captionTrack=playableCaptions.find(t=>t.resourceId===captionId);
 const [videoUrl,setVideoUrl]=useState(""),[audioUrl,setAudioUrl]=useState(""),[captionUrl,setCaptionUrl]=useState("");
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[savedProgress,setSavedProgress]=useState("");
 const [playing,setPlaying]=useState(false),[duration,setDuration]=useState(0),[time,setTime]=useState(0),[rate,setRate]=useState(1),[muted,setMuted]=useState(false),[full,setFull]=useState(false),[expanded,setExpanded]=useState(false);
 const video=useRef<HTMLVideoElement>(null),audio=useRef<HTMLAudioElement>(null),surface=useRef<HTMLDivElement>(null);
 const intent=useRef(false),started=useRef(false),sequence=useRef(0),saveAbort=useRef<AbortController|null>(null),live=useRef(true),seeking=useRef(false);
 const bufferTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const clearBuffer=()=>{if(bufferTimer.current!==null){clearTimeout(bufferTimer.current);bufferTimer.current=null;}};
 const urls=useRef(new Map<string,string>()),blobs=useRef(new Set<string>());
 const scope=useRef(getScope()),generation=useRef(getSessionGeneration());
 const savedList=useRef(savedIds);savedList.current=savedIds;
 const allowed=()=>live.current&&scope.current===getScope()&&isSessionGenerationCurrent(generation.current);
 function stop(){clearBuffer();intent.current=false;started.current=false;video.current?.pause();audio.current?.pause();setPlaying(false);}
 function revokeAll(){for(const url of blobs.current)URL.revokeObjectURL(url);blobs.current.clear();urls.current.clear();}
 useEffect(()=>{
  live.current=true;
  const handle=()=>setFull(document.fullscreenElement===surface.current);
  document.addEventListener("fullscreenchange",handle);
  return()=>{clearBuffer();live.current=false;sequence.current++;intent.current=false;saveAbort.current?.abort();video.current?.pause();audio.current?.pause();revokeAll();document.removeEventListener("fullscreenchange",handle);};
 },[]);
 useEffect(()=>{
  if(!expanded)return;
  const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setExpanded(false);}};
  document.addEventListener("keydown",escape,true);return()=>document.removeEventListener("keydown",escape,true);
 },[expanded]);
 async function toggleFullscreen(){
  if(expanded){setExpanded(false);return;}
  if(document.fullscreenElement===surface.current){await document.exitFullscreen?.().catch(()=>{});return;}
  try{if(!document.fullscreenEnabled||!surface.current?.requestFullscreen)throw Error("Unavailable");await surface.current.requestFullscreen();}
  catch{setExpanded(true);}
 }
 const readyResource=(id:string)=>{const r=item.resources?.find(r=>r.id===id&&r.status==="ready");if(!r)throw Error("This tutorial file is unavailable. Refresh the catalogue.");return r;};
 async function mediaUrl(id:string,signal:AbortSignal,asCaption=false){
  const resource=readyResource(id),key=id+(asCaption?":caption":"");
  const cached=urls.current.get(key);
  if(cached)return cached;
  let url:string;
  if(offline){
   const blob=await getOfflineResource(scope.current,item.id,id);
   if(!blob||blob.size!==resource.sizeBytes)throw Error("This file has not been saved on this device.");
   if(!allowed()||signal.aborted)throw Error("Selection changed.");
   url=URL.createObjectURL(asCaption?new Blob([blob],{type:"text/vtt"}):blob);
  }else{
   const result=await supportApi.tutorialResourceUrl(item.id,id,false,manage,signal);
   if(!allowed()||signal.aborted)throw Error("Selection changed.");
   url=result.url;
   if(asCaption){
    const res=await fetch(url,{signal,cache:"no-store",credentials:"omit"});
    if(!res.ok)throw Error("Unable to load captions.");
    const blob=await res.blob();
    if(blob.size!==resource.sizeBytes||!/^\uFEFF?WEBVTT(?:\s|$)/.test(await blob.slice(0,40).text()))throw Error("The caption file is not valid WebVTT.");
    if(!allowed()||signal.aborted)throw Error("Selection changed.");
    url=URL.createObjectURL(new Blob([blob],{type:"text/vtt"}));
   }
  }
  if(!allowed()||signal.aborted){if(url.startsWith("blob:"))URL.revokeObjectURL(url);throw Error("Selection changed.");}
  if(url.startsWith("blob:"))blobs.current.add(url);
  urls.current.set(key,url);return url;
 }
 // Resolve playback only inside the opened tutorial, never from library cards.
 useEffect(()=>{
  const controller=new AbortController(),request=++sequence.current;
  const current=()=>allowed()&&!controller.signal.aborted&&request===sequence.current;
  stop();setLoading(true);setError("");setNotice("");
  const load=async()=>{
   try{
    const v=await mediaUrl(edition.videoId,controller.signal);
    if(!current())return;setVideoUrl(v);
    const a=audioTrack?await mediaUrl(audioTrack.resourceId,controller.signal):"";
    if(!current())return;setAudioUrl(a);
    const c=captionTrack?await mediaUrl(captionTrack.resourceId,controller.signal,true):"";
    if(!current())return;setCaptionUrl(c);
   }catch(e){if(current())setError(e instanceof Error?e.message:String(e));}
   finally{if(current())setLoading(false);}
  };
  void load();
  return()=>{controller.abort();};
 },[retry,edition.device,edition.videoId,audioTrack?.resourceId,captionTrack?.resourceId,offline]);
 useEffect(()=>{
  if(video.current){video.current.muted=muted||!!audioTrack;video.current.playbackRate=rate;}
  if(audio.current){audio.current.muted=muted;audio.current.playbackRate=rate;}
 },[audioTrack,videoUrl,audioUrl,muted,rate]);
 function chooseDevice(next:TutorialEdition){
  stop();setVideoUrl("");setAudioUrl("");setCaptionUrl("");setDuration(0);setTime(0);
  setDevice(next.device);setAudioId(voiceFor(next));setCaptionId("");setNotice("");
 }
 function chooseVoice(id:string){
  stop();setAudioUrl("");setAudioId(id);const track=playableAudio.find(t=>t.resourceId===id);
  try{localStorage.setItem(VOICE_PREF,track?voicePreference(track):"original");}catch{}
 }
 function seek(n:number){
  const v=video.current,a=audio.current;if(!v||!Number.isFinite(n))return;
  const next=Math.max(0,Math.min(n,Number.isFinite(v.duration)?v.duration:n));
  seeking.current=true;v.currentTime=next;if(a&&Number.isFinite(a.duration))a.currentTime=Math.min(next,a.duration);setTime(next);
 }
 function align(force=false){
  const v=video.current,a=audio.current;
  if(!v)return;
  setTime(v.currentTime);
  if(a&&audioTrack&&Number.isFinite(a.duration)&&v.currentTime<a.duration&&Math.abs(a.currentTime-v.currentTime)>(force ? .08 : .3))a.currentTime=v.currentTime;
 }
 async function play(){
  const v=video.current,a=audioTrack?audio.current:null;
  if(!v||!videoUrl||loading||!allowed()||audioTrack&&(!a||!audioUrl))return;
  setError("");setNotice("");intent.current=true;started.current=false;
  if(v.ended)seek(0);
  seeking.current=false;
  try{
   if(a){a.muted=muted;a.playbackRate=rate;align(true);}
   v.muted=muted||!!a;v.playbackRate=rate;
   // Both play calls are initiated directly in the user's click handler, not after a network request.
   const promises=[v.play()];if(a)promises.push(a.play());await Promise.all(promises);
   if(!allowed()||!intent.current){v.pause();a?.pause();return;}
   started.current=true;align(true);setPlaying(true);
  }catch{if(allowed()){stop();setError("Playback could not start. Press Play again, or choose a different narration.");}}
 }
 function buffer(){
  if(!intent.current||!started.current||seeking.current)return;
  // A seek or a brief decoder stall is normal, especially with a separately
  // uploaded narration. Only pause both tracks for a sustained buffer.
  if(bufferTimer.current!==null)return;
  bufferTimer.current=setTimeout(()=>{
   bufferTimer.current=null;
   if(!intent.current||!started.current||seeking.current||!allowed())return;
   const v=video.current,a=audioTrack?audio.current:null;
   if(v&&v.readyState>=3&&(!a||a.readyState>=3)){align(true);return;}
   stop();setNotice("Playback paused while buffering. Press Play to resume.");
  },600);
 }
 async function downloadVideo(){
  if(!allowed()||saving)return;
  setError("");
  try{
   const resource=readyResource(edition.videoId);
   const url=offline?videoUrl:(await supportApi.tutorialResourceUrl(item.id,resource.id,true,manage)).url;
   if(!url||!allowed())return;
   const link=document.createElement("a");link.href=url;link.download=resource.name;link.rel="noopener noreferrer";link.target="_blank";document.body.appendChild(link);link.click();link.remove();
  }catch(e){if(allowed())setError(e instanceof Error?e.message:String(e));}
 }
 async function saveVersion(){
  if(manage||offline||saving||!scope.current||!allowed())return;
  const controller=new AbortController();saveAbort.current=controller;
  const valid=()=>allowed()&&!controller.signal.aborted;
  const cover=tutorialCover(item);
  const ids=[edition.videoId,...(audioTrack?[audioTrack.resourceId]:[]),...(captionTrack?[captionTrack.resourceId]:[]),...(cover?[cover.id]:[])];
  setError("");setNotice("");setSaving(true);stop();
  try{
   for(let i=0;i<ids.length;i++){
    if(!valid())return;
    const r=readyResource(ids[i]);setSavedProgress(`Saving ${i+1} / ${ids.length} · ${r.name}`);
    const {url}=await supportApi.tutorialResourceUrl(item.id,r.id,false,manage,controller.signal);if(!valid())return;
    let blob=await getOfflineResource(scope.current,item.id,r.id);
    if(!blob||blob.size!==r.sizeBytes){const result=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit"});if(!result.ok)throw Error("Unable to save "+r.name);blob=await result.blob();}
    if(!valid())return;
    await saveOfflineTutorial(scope.current,item,r,blob);if(!valid())return;
    await onSaved();
   }
   if(valid())setNotice("Selected tutorial version saved on this device.");
  }catch(e){if(valid())setError(e instanceof Error?e.message:String(e));}
  finally{if(saveAbort.current===controller){saveAbort.current=null;if(live.current){setSaving(false);setSavedProgress("");}}}
 }
 const checkedIds=[edition.videoId,...(audioTrack?[audioTrack.resourceId]:[]),...(captionTrack?[captionTrack.resourceId]:[])];
 const versionSaved=checkedIds.every(id=>savedList.current.includes(id));
 const failed=(message:string)=>{stop();setError(message);};
 const allReady=!!videoUrl&&(!audioTrack||!!audioUrl)&&!loading;
 return <div className={"help-media-player"+(expanded?" help-media-expanded":"")} data-device={edition.device} ref={surface}>
  {manage&&<style>{tutorialFloatingStyle}</style>}
  <div className="help-media-selectors">
   {editions.length>1&&<label>Device version<select value={edition.device} disabled={saving} onChange={e=>{const next=editions.find(t=>t.device===e.target.value);if(next)chooseDevice(next);}}>{editions.map(e=><option value={e.device} key={e.device}>{deviceLabel[e.device]}</option>)}</select></label>}
   {!!playableAudio.length&&<label>Narration<select value={audioTrack?.resourceId||""} disabled={saving} onChange={e=>chooseVoice(e.target.value)}><option value="">Original video audio</option>{playableAudio.map(t=><option key={t.resourceId} value={t.resourceId}>{t.label}</option>)}</select></label>}
   {!!playableCaptions.length&&<label>Captions<select value={captionTrack?.resourceId||""} disabled={saving} onChange={e=>{stop();setCaptionUrl("");setCaptionId(e.target.value);}}><option value="">Off</option>{playableCaptions.map(t=><option key={t.resourceId} value={t.resourceId}>{t.label}</option>)}</select></label>}
  </div>
   <video ref={video} src={videoUrl||undefined} playsInline preload="metadata" muted={muted||!!audioTrack} onLoadedMetadata={e=>{const v=e.currentTarget;setDuration(Number.isFinite(v.duration)?v.duration:0);v.playbackRate=rate;}} onTimeUpdate={()=>align()} onSeeking={()=>{seeking.current=true;align(true);}} onSeeked={()=>{seeking.current=false;align(true);}} onWaiting={buffer} onEnded={stop} onError={()=>failed("Unable to play video. Check the connection or refresh the tutorial.")}>
    {captionUrl&&captionTrack&&<track key={captionUrl} kind="captions" src={captionUrl} srcLang={captionTrack.language} label={captionTrack.label} default onLoad={e=>{e.currentTarget.track.mode="showing";}}/>}
   </video>
   {audioTrack&&<audio ref={audio} src={audioUrl||undefined} preload="metadata" muted={muted} onLoadedMetadata={e=>{const a=e.currentTarget;const v=video.current;a.playbackRate=rate;if(v&&Number.isFinite(v.duration)&&Math.abs(v.duration-a.duration)>2)setNotice("Narration timing differs from the video; check the uploaded track.");align(true);}} onWaiting={buffer} onError={()=>failed("Unable to play this narration. Select another voice or refresh.")}/>}
   <div className="help-playback">
    <button disabled={!allReady||saving} onClick={()=>playing?stop():void play()} aria-label={playing?"Pause":"Play"}>{playing?"Ⅱ Pause":"▶ Play"}</button>
    <input type="range" aria-label="Playback position" min={0} max={duration||1} step={.1} value={Math.min(time,duration||0)} disabled={!duration||loading} onChange={e=>seek(Number(e.target.value))}/>
    <small>{formatTime(time)} / {formatTime(duration)}</small>
    <button aria-label={muted?"Unmute":"Mute"} onClick={()=>setMuted(m=>!m)}>{muted?"Unmute":"Mute"}</button>
    <select aria-label="Playback speed" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[.75,1,1.25,1.5,2].map(n=><option key={n} value={n}>{n}×</option>)}</select>
    <button type="button" className="help-fullscreen-button" onClick={()=>void toggleFullscreen()}>{full||expanded?"Exit fullscreen":"Fullscreen"}</button>
    {!manage&&!floating&&onFloat&&<button type="button" className="help-float-button" disabled={!allReady||saving||full||expanded} onClick={onFloat} title="Keep watching while working in the app">▣ Float</button>}
   </div>
   {loading&&<small role="status">Preparing playback…</small>}
  <div className="help-actions help-media-downloads"><button disabled={saving||!videoUrl} onClick={()=>void downloadVideo()}>Download video</button>{!manage&&!offline&&scope.current&&<><button disabled={saving||versionSaved} onClick={()=>void saveVersion()}>{versionSaved?"Selected version saved":"Save selected version offline"}</button>{saving&&<><small role="status">{savedProgress}</small><button onClick={()=>saveAbort.current?.abort()}>Cancel</button></>}</>}</div>
  {offline&&edition.narrations.length>playableAudio.length&&<small>Only downloaded narrations are available offline.</small>}
  {error&&<div role="alert" className="help-alert">{error}<button disabled={saving} onClick={()=>{stop();setVideoUrl("");setAudioUrl("");setCaptionUrl("");setDuration(0);setTime(0);revokeAll();setRetry(n=>n+1);}}>Reload player</button></div>}{notice&&<small role="status">{notice}</small>}
 </div>;
}
