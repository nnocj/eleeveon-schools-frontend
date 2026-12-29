"use client";
import React,{useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import type {HelpTutorial} from "../../lib/support/supportApi";

const themeKeys=["--text","--muted","--bg","--background","--surface","--surface-2","--border","--dashboard-primary","--primary-color","--font-family","--font-size"];
export default function TutorialWorkspace({item,source,onBack,player,instructions,resources,feedback,actions}:{
 item:HelpTutorial;source:React.RefObject<HTMLElement|null>;onBack:()=>void;
 player:React.ReactNode;instructions:React.ReactNode;resources:React.ReactNode;feedback:React.ReactNode;actions:React.ReactNode;
}){
 const dialog=useRef<HTMLDialogElement>(null),back=useRef<HTMLButtonElement>(null);
 const [theme,setTheme]=useState<React.CSSProperties>({});
 useLayoutEffect(()=>{
  const root=dialog.current;if(!root)return;
  const previous=document.activeElement as HTMLElement|null;
  const computed=getComputedStyle(source.current||document.documentElement);
  const values:Record<string,string>={};
  for(const key of themeKeys){const value=computed.getPropertyValue(key).trim();if(value)values[key]=value;}
  Object.assign(values,{fontFamily:computed.fontFamily,colorScheme:computed.colorScheme});
  setTheme(values);
  const body=document.body,html=document.documentElement,oldBody=body.style.overflow,oldHtml=html.style.overflow;
  body.style.overflow="hidden";html.style.overflow="hidden";
  if(typeof root.showModal==="function"){if(!root.open)root.showModal();}else root.setAttribute("open","");
  back.current?.focus({preventScroll:true});
  return()=>{
   if(root.open&&typeof root.close==="function")root.close();else root.removeAttribute("open");
   body.style.overflow=oldBody;html.style.overflow=oldHtml;
   if(previous?.isConnected)previous.focus({preventScroll:true});
  };
 },[source]);
 if(typeof document==="undefined")return null;
 return createPortal(<dialog ref={dialog} className="help-tutorials help-tutorial-workspace" style={theme} aria-labelledby="help-tutorial-title" onCancel={e=>{e.preventDefault();if(!document.fullscreenElement)onBack();}}>
  <header className="help-workspace-header">
   <button ref={back} type="button" className="help-workspace-back" onClick={onBack} aria-label="Back to tutorials">← Tutorials</button>
   <div className="help-workspace-title"><strong id="help-tutorial-title">{item.title}</strong>{item.category&&<small>{item.category}</small>}</div>
  </header>
  <div className="help-workspace-scroll">
   {feedback}
   <div className={"help-workspace-content"+(player?"":" help-workspace-text-only")}>
    {player&&<section className="help-workspace-video" aria-label="Tutorial video">{player}</section>}
    <div className="help-workspace-guide"><section className="help-workspace-instructions"><h3>Instructions</h3>{instructions}{actions}</section>{resources}</div>
   </div>
  </div>
 </dialog>,document.body);
}
