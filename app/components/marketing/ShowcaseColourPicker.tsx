"use client";
import {usePublicLanguage} from "./PublicLanguage";
import {useState} from "react";

function toHex(h:number,s:number,v:number) {
 const f=(n:number)=>{const k=(n+h/60)%6;return Math.round(255*(v/100)*(1-s/100*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,"0");};
 return `#${f(5)}${f(3)}${f(1)}`;
}
function fromHex(hex:string) {
 if(/^#[0-9a-f]{3}$/i.test(hex))hex="#"+hex.slice(1).split("").map(c=>c+c).join("");
 if(!/^#[0-9a-f]{6}$/i.test(hex))hex="#245b9b";
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
 const max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min;
 const h=!d?0:max===r?60*((g-b)/d%6):max===g?60*((b-r)/d+2):60*((r-g)/d+4);
 return [(h+360)%360,max?100*d/max:0,max*100];
}
export default function ShowcaseColourPicker({value,onChange,buttonLabel="School colour"}:{value:string;onChange:(value:string)=>void;buttonLabel?:string}) {
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const [open,setOpen]=useState(false);
 const [draft,setDraft]=useState(value);
 const [hsv,setHsv]=useState(()=>fromHex(value));
 const [h,s,v]=hsv;
 function update(i:number,n:number) {const next=[...hsv];next[i]=n;setHsv(next);const hex=toHex(next[0],next[1],next[2]);setDraft(hex);onChange(hex);}
 function enter(raw:string) {setDraft(raw);if(/^#?[0-9a-f]{6}$/i.test(raw)){const hex=raw.startsWith("#")?raw:`#${raw}`;setHsv(fromHex(hex));onChange(hex);}}
 return <div style={{width:"100%",minWidth:0}}>
 <button type="button" aria-expanded={open} onClick={()=>{if(!open){setDraft(value);setHsv(fromHex(value));}setOpen(!open);}} style={{display:"inline-flex",alignItems:"center",gap:8,maxWidth:"100%"}}><span aria-hidden="true" style={{width:24,height:24,borderRadius:5,background:value,border:"1px solid #888",flexShrink:0}}/>{tr(buttonLabel?buttonLabel+" ":"")}{tr(value)}</button>
 {tr(open&&<div style={{display:"grid",gap:10,padding:12,marginTop:8,border:"1px solid #a0a0a0",borderRadius:10,width:"100%",maxWidth:340,boxSizing:"border-box"}}>
 {tr(([ ["Hue",h,359,"linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red)"],["Saturation",s,100,`linear-gradient(to right, ${toHex(h,0,v)}, ${toHex(h,100,v)})`],["Brightness",v,100,`linear-gradient(to right, #000, ${toHex(h,s,100)})`] ] as const).map(([label,n,max,background],i)=><label key={label} style={{display:"grid",gap:3,fontSize:13}}>{tr(label)}<input aria-label={tr(label)} type="range" min={0} max={max} step={1} value={Math.round(n)} onChange={e=>update(i,Number(e.target.value))} style={{width:"100%",height:28,margin:0,appearance:"none",WebkitAppearance:"none",background,borderRadius:8,touchAction:"pan-y",accentColor:value}}/></label>))}
 <label style={{display:"grid",gap:4,fontSize:13}}>{t("HEX colour")}<input value={draft} onChange={e=>enter(e.target.value)} onBlur={()=>setDraft(value)} spellCheck={false} autoComplete="off" maxLength={7} style={{width:"100%",minWidth:0,boxSizing:"border-box",fontSize:16,padding:8}}/></label>
 <button type="button" onClick={()=>setOpen(false)}>{t("Done")}</button></div>)}
 </div>;
}
