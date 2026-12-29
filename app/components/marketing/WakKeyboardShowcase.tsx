"use client";

import {usePublicLanguage} from "./PublicLanguage";
import {useLayoutEffect,useRef,useState} from "react";
import WakKeyboardDock from "../role-portals/documents/WakKeyboardDock";
import {composeWakText,deleteWakGrapheme,literalAccents,moveWakCaret,queueWakAccent,replaceWakSelection,type WakAccent,type WakEdit,type WakKey} from "../../lib/documents/wak1";
import {WAK_PROFILES,defaultWakProfile,type WakProfileId,type WakTwiGaMode} from "../../lib/documents/wak-profiles";
import {DEFAULT_COUNTRY,WEST_AFRICA,type RegionCountry} from "../../lib/region/west-africa";
import {configuredWakPhysicalKey,defaultWakShortcuts} from "../../lib/documents/wak-shortcuts";

const MAX_TEXT=2000;
const MAX_HISTORY=80;
const empty=():WakEdit=>({value:"",selection:{start:0,end:0}});

/** Public practice host for the same actual Daregine keyboard as Documents.
 * No school data, authoring session, network calls or persisted preferences. */
export default function WakKeyboardShowcase({country=DEFAULT_COUNTRY}:{country?:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const [profileId,setProfileId]=useState<WakProfileId>(()=>defaultWakProfile(country));
 const [toneMode,setToneMode]=useState<WakTwiGaMode>("nasal");
 const [alternate,setAlternate]=useState(false),[symbolsOpen,setSymbols]=useState(false);
 const [caps,setCaps]=useState(false),[shift,setShift]=useState(false),[open,setOpen]=useState(true);
 const [accentDisplay,showAccents]=useState<WakAccent[]>([]);
 const pending=useRef<WakAccent[]>([]);
 const [edit,setEdit]=useState<WakEdit>(empty);
 const current=useRef<WakEdit>(empty());
 const input=useRef<HTMLTextAreaElement>(null);
 const history=useRef<{undo:WakEdit[];redo:WakEdit[]}>({undo:[],redo:[]});
 const restore=useRef<WakEdit|null>(null);
 const composing=useRef(false);
 const profile=WAK_PROFILES[profileId];

 function setPending(next:WakAccent[]){pending.current=next;showAccents(next);}
 function read():WakEdit{
  const el=input.current;
  if(el&&el.value===current.current.value){
   current.current={value:el.value,selection:{start:el.selectionStart??el.value.length,end:el.selectionEnd??el.value.length}};
  }
  return current.current;
 }
 function remember(previous:WakEdit){
  history.current.undo.push(previous);
  if(history.current.undo.length>MAX_HISTORY)history.current.undo.shift();
  history.current.redo=[];
 }
 function commit(next:WakEdit,save=true){
  const previous=read();
  if(save&&next.value!==previous.value)remember(previous);
  current.current=next;restore.current=next;
  // A new object also commits caret-only operations.
  setEdit({...next});
 }
 useLayoutEffect(()=>{
  const next=restore.current;restore.current=null;
  const el=input.current;
  if(next&&el){
   try{el.focus({preventScroll:true});el.setSelectionRange(next.selection.start,next.selection.end);}catch{/* Native selection remains available. */}
  }
 },[edit]);

 function apply(key:WakKey){
  if(composing.current)return;
  const previous=read();
  if(key.type==="accent"){
   const queued=queueWakAccent(pending.current,key.accent);setPending(queued.pending);
   if(queued.literal)commit(replaceWakSelection(previous.value,previous.selection,queued.literal,MAX_TEXT));
   else commit(previous,false);
   return;
  }
  if(key.type==="cancelAccent"){setPending([]);commit(previous,false);return;}
  if(key.type==="undo"||key.type==="redo"){
   setPending([]);
   const h=history.current,from=key.type==="undo"?h.undo:h.redo,to=key.type==="undo"?h.redo:h.undo;
   const next=from.pop();if(next){to.push(previous);commit(next,false);}else commit(previous,false);
   return;
  }
  if(key.type==="backspace"&&pending.current.length){setPending(pending.current.slice(0,-1));commit(previous,false);return;}
  if(key.type==="text"){
   const text=composeWakText(pending.current,key.text);setPending([]);
   commit(replaceWakSelection(previous.value,previous.selection,text,MAX_TEXT));return;
  }
  setPending([]);
  if(key.type==="backspace"||key.type==="delete")commit(deleteWakGrapheme(previous.value,previous.selection,key.type==="backspace"?"backward":"forward"));
  else if(key.type==="left"||key.type==="right")commit(moveWakCaret(previous.value,previous.selection,key.type),false);
 }
 function chooseProfile(id:WakProfileId){
  if(id===profileId)return;
  setProfileId(id);setPending([]);setToneMode("nasal");setAlternate(false);setSymbols(false);setCaps(false);setShift(false);
 }
 function dismiss(){setPending([]);setOpen(false);input.current?.blur();}
 const shortcuts=defaultWakShortcuts(profileId);
 return <div className="ps-wak-demo">
  <div className="ps-wak-demo-heading">
   <div><strong>{t("Daregine ")}<span>{tr(profile.name)}</span></strong><small>{tr(profile.description)}</small></div>
   <button type="button" onClick={()=>{setPending([]);commit(empty());}} disabled={!edit.value&&!accentDisplay.length}>{t("Clear")}</button>
  </div>
  <div className="ps-wak-input-area">
   <label htmlFor="ps-wak-practice">{t("Try typing here")}</label>
   <textarea id="ps-wak-practice" ref={input} value={edit.value} maxLength={MAX_TEXT}
    rows={3} inputMode={open?"none":undefined} spellCheck={false} placeholder={t("Tap the keyboard or type your own text…")}
    onSelect={()=>read()} onFocus={()=>read()}
    onChange={e=>{
     const previous=current.current,el=e.currentTarget;
     if(previous.value!==el.value)remember(previous);
     current.current={value:el.value,selection:{start:el.selectionStart??el.value.length,end:el.selectionEnd??el.value.length}};
     setEdit(current.current);setPending([]);
    }}
    onCompositionStart={()=>{composing.current=true;setPending([]);}} onCompositionEnd={()=>{composing.current=false;}}
    onKeyDown={e=>{
     if(!open||composing.current||e.nativeEvent.isComposing)return;
     const key=configuredWakPhysicalKey(profileId,{key:e.key,code:e.code,altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:e.shiftKey,capsLock:e.getModifierState("CapsLock"),altGraph:e.getModifierState("AltGraph"),isComposing:e.nativeEvent.isComposing},pending.current,shortcuts);
     if(key){e.preventDefault();e.stopPropagation();apply(key);}
    }}/>
   {tr(accentDisplay.length>0&&<small className="ps-wak-pending" aria-live="polite">{t("Next letter: ")}{tr(literalAccents(accentDisplay))}{t(" + character")}</small>)}
  </div>
  {tr(open?<WakKeyboardDock inline country={country} currencySymbol={WEST_AFRICA[country].symbol} profileId={profileId} chooseProfile={chooseProfile}
   toneMode={toneMode} setToneMode={setToneMode} alternate={alternate} setAlternate={setAlternate}
   symbolsOpen={symbolsOpen} setSymbols={setSymbols} caps={caps} setCaps={setCaps} shift={shift} setShift={setShift}
   accentDisplay={accentDisplay} apply={apply} dismissDock={dismiss} onEnter={()=>apply({type:"text",text:"\n"})}/>
   :<div className="ps-wak-reopen"><button type="button" onClick={()=>setOpen(true)}>{t("Show Daregine keyboard")}</button><span>{t("You can use your device keyboard in the text area.")}</span></div>)}
 </div>;
}
