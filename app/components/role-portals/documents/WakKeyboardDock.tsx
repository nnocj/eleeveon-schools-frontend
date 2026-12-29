"use client";
import {usePublicLanguage} from "../../marketing/PublicLanguage";
import type {CSSProperties,Dispatch,SetStateAction,Ref} from "react";
import {ACCENTS,literalAccents,wakLetter,type WakAccent,type WakKey} from "../../../lib/documents/wak1";
import {WAK_PROFILES,orderedWakProfiles,recommendedWakProfiles,isWakProfile,wakProfileStrip,wakTwiGaStrip,WAK_TWI_GA_MODES,WAK_TWI_GA_MODE_LABELS,type WakTwiGaMode,type WakProfileId,type WakProfileKey} from "../../../lib/documents/wak-profiles";
import {DEFAULT_COUNTRY,WEST_AFRICA,type RegionCountry} from "../../../lib/region/west-africa";
import "./wak-keyboard-dock.css";

const symbols=[["1","2","3","4","5","6","7","8","9","0"],["@", "#", "₵", "$", "%", "&", "(", ")", "-", "+"],["!", "?", "'", '"', ",", ".", ":", ";", "/", "="]];
type Toggle=Dispatch<SetStateAction<boolean>>;
type Props={
 profileId:WakProfileId;
 country?:RegionCountry;currencySymbol?:string;
 chooseProfile:(id:WakProfileId)=>void;
 toneMode:WakTwiGaMode;
 setToneMode:(mode:WakTwiGaMode)=>void;
 alternate:boolean;setAlternate:Toggle;
 symbolsOpen:boolean;setSymbols:Toggle;
 caps:boolean;setCaps:Toggle;
 shift:boolean;setShift:Toggle;
 accentDisplay:readonly WakAccent[];
 apply:(key:WakKey)=>void;
 dismissDock:()=>void;
 onEnter:()=>void;
 active?:"title"|"body";
 advance?:()=>void;
 dockRef?:Ref<HTMLDivElement>;
 dockStyle?:CSSProperties;
 short?:boolean;
 inline?:boolean;
};

/** The genuine Daregine dock surface; both the document editor and the public
 * practice area render this component. The host owns editing/history/storage. */
export default function WakKeyboardDock({profileId,chooseProfile,toneMode,setToneMode,alternate,setAlternate,symbolsOpen,setSymbols,caps,setCaps,shift,setShift,accentDisplay,apply,dismissDock,onEnter,active="body",advance=onEnter,dockRef,dockStyle,short=false,inline=false,country=DEFAULT_COUNTRY,currencySymbol=WEST_AFRICA[country].symbol}:Props){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const profile=WAK_PROFILES[profileId];
 const recommended=recommendedWakProfiles(country);
 const more=orderedWakProfiles(country).filter(id=>!recommended.includes(id));
 const regionalSymbols=symbols.map(row=>row.map(key=>key==="₵"?(currencySymbol==="GH₵"?"₵":currencySymbol):key==="$"&&currencySymbol==="$"?"€":key));
 const keyButton=(label:string,onClick:()=>void,ariaLabel=label,className="",pressed?:boolean,disabled=false)=>
  <button key={ariaLabel} type="button" className={className} aria-label={t(ariaLabel)} aria-pressed={pressed} disabled={disabled} onPointerDown={e=>e.preventDefault()} onClick={onClick}>{t(label)}</button>;
 const upper=caps!==shift;
 const insertLetter=(letter:string)=>{apply({type:"text",text:wakLetter(letter,upper)});if(shift)setShift(false);};
 function stripKey(key:WakProfileKey){
  if(key.kind==="letter")return keyButton(wakLetter(key.letter,upper),()=>insertLetter(key.letter));
  const a=key.accent;const label=profileId==="wak1"?(a==="acute"?"◌́":a==="grave"?"◌̀":a==="tilde"?"◌̃":ACCENTS[a].spacing):ACCENTS[a].spacing;
  return keyButton(label,()=>{apply({type:"accent",accent:a});if(profileId==="wak2"&&alternate)setAlternate(false);},ACCENTS[a].label+" accent",accentDisplay.includes(a)?"wak-selected":"",accentDisplay.includes(a));
 }
 return (
   <div ref={dockRef} className="wak-dock" data-profile={profileId} data-tone-modes={profileId==="wak1"&&!symbolsOpen?"true":undefined} data-short={short?"true":undefined} data-inline={inline?"true":undefined} style={dockStyle} role="group" aria-label={tr("Daregine "+profile.name+" keyboard")} onPointerDown={e=>{if(e.target===e.currentTarget)e.preventDefault();}}>
    <div className="wak-dock-toolbar">
     <div className="wak-dock-profiles" role="group" aria-label={t("Keyboard layout")}>{tr(recommended.map(id=>keyButton(WAK_PROFILES[id].shortName,()=>chooseProfile(id),WAK_PROFILES[id].name+" · "+WAK_PROFILES[id].description,id===profileId?"wak-selected":"",id===profileId)))}
      <label className={"wak-dock-more"+(more.includes(profileId)?" wak-selected":"")}><span aria-hidden="true">{tr(more.includes(profileId)?profile.shortName:"…")}</span><select aria-label={t("More Daregine layouts")} value={more.includes(profileId)?profileId:""} onChange={e=>{if(isWakProfile(e.target.value))chooseProfile(e.target.value);}}>
       <option value="">{t("More layouts")}</option>{tr(more.map(id=><option key={id} value={id}>{tr(WAK_PROFILES[id].name)} · {tr(WAK_PROFILES[id].description)}</option>))}
      </select></label></div>
     <div className="wak-dock-utilities">
      {tr(keyButton("Caps",()=>setCaps(v=>!v),"Caps lock",caps?"wak-selected":"",caps))}
      {tr(keyButton("←",()=>apply({type:"left"}),"Move caret left"))}
      {tr(keyButton("→",()=>apply({type:"right"}),"Move caret right"))}
      {tr(keyButton("↶",()=>apply({type:"undo"}),"Undo"))}
      {tr(keyButton("↷",()=>apply({type:"redo"}),"Redo"))}
      {tr(keyButton("⌄",dismissDock,"Hide keyboard","wak-dock-hide"))}
     </div>
     <span className="wak-sr-only" aria-live="polite">{tr(accentDisplay.length?literalAccents(accentDisplay)+" + letter":"")}</span>
    </div>
    {tr(profileId==="wak1"&&!symbolsOpen&&<div className="wak-tone-modes" role="group" aria-label={t("Ghanaian tone and nasal vowel marks")}>{tr(WAK_TWI_GA_MODES.map(mode=>keyButton(WAK_TWI_GA_MODE_LABELS[mode],()=>setToneMode(mode),WAK_TWI_GA_MODE_LABELS[mode]+" vowel strip",toneMode===mode?"wak-selected":"",toneMode===mode)))}</div>)}
    <div className="wak-dock-row wak-dock-special">{tr(symbolsOpen?Array.from("1234567890").map(n=>keyButton(n,()=>apply({type:"text",text:n}))):(profileId==="wak1"?wakTwiGaStrip(toneMode):wakProfileStrip(profileId,alternate)).map(stripKey))}</div>
    {tr((symbolsOpen?regionalSymbols.slice(1).concat([["[","]","{","}","_","*","/"]]):profile.rows).map((row,i)=><div key={i} className={"wak-dock-row wak-dock-letters wak-dock-letters-"+i}>
     {tr(i===2&&keyButton("⇧",()=>setShift(v=>!v),"Shift","wak-dock-modifier"+(shift?" wak-selected":""),shift,symbolsOpen))}
     {tr(row.map(letter=>symbolsOpen?keyButton(letter,()=>apply({type:"text",text:letter})):keyButton(wakLetter(letter,upper),()=>insertLetter(letter))))}
     {tr(i===2&&keyButton("⌫",()=>apply({type:"backspace"}),"Backspace","wak-dock-modifier"))}
    </div>))}
    <div className="wak-dock-row wak-dock-bottom">
     {tr(keyButton(symbolsOpen?"ABC":"123",()=>setSymbols(v=>!v),"Numbers and symbols","wak-dock-modifier",symbolsOpen))}
     {tr(!symbolsOpen&&profile.alternate.length>0&&keyButton(alternate?"ABC":profileId==="wak2"&&accentDisplay.length?literalAccents(accentDisplay):profile.alternateLabel,()=>setAlternate(v=>!v),alternate?"Return to main language letters":profile.alternateLabel+" characters","wak-dock-modifier wak-layer",alternate))}
     {tr(keyButton(",",()=>apply({type:"text",text:","}),"Comma"))}
     {tr(keyButton("Space",()=>apply({type:"text",text:" "}),"Space","wak-dock-space"))}
     {tr(keyButton(".",()=>apply({type:"text",text:"."}),"Period"))}
     {tr(active==="title"?keyButton("Next",advance,"Next field","wak-dock-modifier wak-dock-enter"):keyButton("↵",onEnter,"New paragraph or line","wak-dock-modifier wak-dock-enter"))}
    </div>
   </div>
 );
}
