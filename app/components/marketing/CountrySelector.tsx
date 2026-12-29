"use client";
import {useEffect,useRef,useState} from "react";
import {PublicLanguageSelector,usePublicLanguage} from "./PublicLanguage";
import {REGION_COUNTRIES,WEST_AFRICA,type RegionCountry} from "../../lib/region/west-africa";
const star=(x:number,y:number,r:number)=>Array.from({length:10},(_,i)=>{const a=(i*36-90)*Math.PI/180,d=i%2?r*.382:r;return (x+Math.cos(a)*d)+","+(y+Math.sin(a)*d);}).join(" ");
function FlagStar({x,y,r,fill}:{x:number;y:number;r:number;fill:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();
return <polygon points={star(x,y,r)} fill={fill}/>;}
function Horizontal({colors}:{colors:readonly string[]}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();
return <>{tr(colors.map((fill,i)=><rect key={i} x="0" y={i*20/colors.length} width="30" height={20/colors.length+.02} fill={fill}/>))}</>;}
function Vertical({colors}:{colors:readonly string[]}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();
return <>{tr(colors.map((fill,i)=><rect key={i} x={i*30/colors.length} y="0" width={30/colors.length+.02} height="20" fill={fill}/>))}</>;}
export function CountryFlag({country}:{country:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const red="#ce1126",yellow="#fcd116",green="#00853f",white="#fff",blue="#164194";
 const artworks:Record<RegionCountry,React.ReactNode>={
  GH:<><Horizontal colors={[red,yellow,"#006b3f"]}/><FlagStar x={15} y={10} r={3.35} fill="#000"/></>,
  NG:<Vertical colors={["#008753",white,"#008753"]}/>,
  GM:<><rect width="30" height="20" fill={white}/><rect width="30" height="6" fill={red}/><rect y="7" width="30" height="6" fill="#0c1c8c"/><rect y="14" width="30" height="6" fill="#3a7728"/></>,
  SL:<Horizontal colors={["#1eb53a",white,"#0072c6"]}/>,
  LR:<><Horizontal colors={Array.from({length:11},(_,i)=>i%2?white:"#bf0a30")}/><rect width="9.1" height="9.1" fill="#002868"/><FlagStar x={4.55} y={4.55} r={3.05} fill={white}/></>,
  BJ:<><Horizontal colors={[yellow,red]}/><rect width="12" height="20" fill={green}/></>,
  TG:<><Horizontal colors={[green,yellow,green,yellow,green]}/><rect width="12" height="12" fill={red}/><FlagStar x={6} y={6} r={3.6} fill={white}/></>,
  CI:<Vertical colors={["#f77f00",white,"#009e60"]}/>,
  SN:<><Vertical colors={[green,yellow,red]}/><FlagStar x={15} y={10} r={3.9} fill={green}/></>,
  BF:<><Horizontal colors={["#ef2b2d","#009e49"]}/><FlagStar x={15} y={10} r={4} fill={yellow}/></>,
  ML:<Vertical colors={["#14b53a",yellow,red]}/>,
  NE:<><Horizontal colors={["#e05206",white,"#0db02b"]}/><circle cx="15" cy="10" r="2.9" fill="#e05206"/></>,
  GN:<Vertical colors={[red,yellow,"#009460"]}/>,
  GW:<><Horizontal colors={[yellow,"#009e49"]}/><rect width="10" height="20" fill={red}/><FlagStar x={5} y={10} r={3.4} fill="#000"/></>,
  CV:<><rect width="30" height="20" fill="#003893"/><rect y="10" width="30" height="5" fill={white}/><rect y="11.67" width="30" height="1.67" fill={red}/>{tr(Array.from({length:10},(_,i)=><FlagStar key={i} x={11+4.2*Math.sin(i*Math.PI/5)} y={12.5-4.2*Math.cos(i*Math.PI/5)} r={.85} fill={yellow}/>))}</>,
  MR:<><rect width="30" height="20" fill="#00a95c"/><rect width="30" height="3" fill={red}/><rect y="17" width="30" height="3" fill={red}/><path d="M8 9 A7 7 0 0 0 22 9 A7.6 7.6 0 0 1 8 9" fill={yellow}/><FlagStar x={15} y={6.7} r={2.5} fill={yellow}/></>,
 };
 return <svg className="ps-country-flag" aria-hidden="true" viewBox="0 0 30 20" preserveAspectRatio="none">{tr(artworks[country])}</svg>;
}
export default function CountrySelector({country,onChange}:{country:RegionCountry;onChange:(country:RegionCountry)=>void}){
 const {t,tr,locale}=usePublicLanguage();
 const [languageOpen,setLanguageOpen]=useState(false);
 const controls=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  if(!languageOpen)return;
  const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!controls.current?.contains(event.target))setLanguageOpen(false);};
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape")setLanguageOpen(false);};
  document.addEventListener("pointerdown",outside);
  document.addEventListener("keydown",escape);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
 },[languageOpen]);

 return <div className="ps-region-controls" ref={controls}
  onBlur={event=>{if(event.relatedTarget instanceof Node&&!event.currentTarget.contains(event.relatedTarget))setLanguageOpen(false);}}>
  <label className="ps-country-selector">
   <CountryFlag country={country}/><span className="ps-country-code" aria-hidden="true">{tr(country)}</span><span className="ps-country-chevron" aria-hidden="true">⌄</span>
   <select aria-label={t("Country or region")} title={tr(new Intl.DisplayNames([locale],{type:"region"}).of(country)||WEST_AFRICA[country].name)} value={country}
    onFocus={()=>setLanguageOpen(true)} onPointerDown={()=>setLanguageOpen(true)}
    onChange={event=>{onChange(event.target.value as RegionCountry);setLanguageOpen(true);}}>
    {tr(REGION_COUNTRIES.map(code=><option key={code} value={code}>{tr(String.fromCodePoint(...Array.from(code,c=>127397+c.charCodeAt(0))))} {tr(new Intl.DisplayNames([locale],{type:"region"}).of(code)||WEST_AFRICA[code].name)} · {tr(WEST_AFRICA[code].currency)}</option>))}
   </select>
  </label>
  <div className="ps-regional-language" data-open={languageOpen?"true":"false"}>
   <span className="ps-regional-language-label">{t("Website language")}</span>
   <PublicLanguageSelector onSelected={()=>setLanguageOpen(false)}/>
  </div>
 </div>;
}
