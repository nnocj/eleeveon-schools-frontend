"use client";
import React,{createContext,useContext,useEffect,useRef,useState} from "react";
import {apiClient} from "../../lib/api/apiClient";
import {getSessionGeneration,isSessionGenerationCurrent} from "../../lib/auth/sessionGeneration";
export type HubActivityRow={id:string;version:number;revision:string;unreadCount:number};
export type HubActivityData={items:HubActivityRow[];totalUnread:number;unreadCases:number;requestStartedAt?:number};
type ActivityState={data:HubActivityData|null;status:"idle"|"ready"|"stale"|"denied";refresh:()=>void};
export const HubActivityContext=createContext<ActivityState|null>(null);
const POLL_MS=45000;
/** One small, non-overlapping activity check while the portal is visible and connected.
 * Nothing is persisted on the device; no school sync or legacy realtime access. */
export function useHubActivity(enabled:boolean,identity:string):ActivityState{
 const [result,setResult]=useState<{identity:string;data:HubActivityData|null;status:ActivityState["status"]}>({identity:"",data:null,status:"idle"});
 const trigger=useRef<()=>void>(()=>{});
 useEffect(()=>{
  if(!enabled||!identity){trigger.current=()=>{};return;}
  let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|null=null,rerun=false,failures=0;
  const generation=getSessionGeneration(),valid=()=>!stopped&&isSessionGenerationCurrent(generation);
  const visible=()=>document.visibilityState==="visible"&&navigator.onLine;
  function clear(){if(timer!==undefined)clearTimeout(timer);timer=undefined;}
  function schedule(delay:number){clear();if(valid()&&visible())timer=setTimeout(()=>void run(),delay);}
  async function run(){
   clear();if(!valid()||!visible())return;
   if(controller){rerun=true;return;}
   const request=new AbortController();controller=request;const startedAt=Date.now();
   try{
    const data=await apiClient<HubActivityData>("/platform-operations/hub/activity",{signal:request.signal});
    if(!valid()||request.signal.aborted)return;
    failures=0;setResult({identity,data:{...data,requestStartedAt:startedAt},status:"ready"});
   }catch(e){
    if(!valid()||request.signal.aborted)return;
    const status=(e as {status?:number})?.status;
    if(status===401||status===403){setResult({identity,data:null,status:"denied"});stopped=true;return;}
    failures++;setResult(old=>({identity,data:old.identity===identity?old.data:null,status:"stale"}));
   }finally{
    if(controller===request)controller=null;
    if(rerun){rerun=false;schedule(0);}else schedule(Math.min(POLL_MS*2**Math.min(failures,3),360000));
   }
  }
  function visibility(){if(!visible()){clear();rerun=false;controller?.abort();}else if(controller){rerun=true;}else schedule(0);}
  function refresh(){if(visible()&&valid())void run();}
  trigger.current=refresh;
  document.addEventListener("visibilitychange",visibility);window.addEventListener("online",visibility);window.addEventListener("offline",visibility);
  schedule(0);
  return()=>{stopped=true;clear();controller?.abort();trigger.current=()=>{};document.removeEventListener("visibilitychange",visibility);window.removeEventListener("online",visibility);window.removeEventListener("offline",visibility);};
 },[enabled,identity]);
 return {data:enabled&&result.identity===identity?result.data:null,status:enabled&&result.identity===identity?result.status:"idle",refresh:()=>trigger.current()};
}
export function useHubActivityForWorkspace(identity:string){
 const shared=useContext(HubActivityContext),local=useHubActivity(!shared,identity);
 return shared||local;
}
