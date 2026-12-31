"use client";
import {createContext,useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import dictionary from "./public-translations.json";
import {readRegionalCountry,type RegionCountry} from "../../lib/region/west-africa";

export type PublicLocale="en"|"fr"|"pt"|"ar";
export const PUBLIC_LOCALES:readonly PublicLocale[]=["en","fr","pt","ar"];
export const LOCALE_NAMES={en:"English",fr:"Français",pt:"Português",ar:"العربية"} as const;
export const preferredLanguage=(country:RegionCountry):PublicLocale=>country==="MR"?"ar":country==="CV"||country==="GW"?"pt":["BJ","TG","CI","SN","BF","ML","NE","GN"].includes(country)?"fr":"en";
export const isPublicLocale=(s:unknown):s is PublicLocale=>PUBLIC_LOCALES.includes(s as PublicLocale);
const translations=dictionary as Record<string,string[]>;
const position={fr:0,pt:1,ar:2};
const key="eleeveon-public-language-v1";
export function translatePublic(value:string,locale:PublicLocale):string{
 if(locale==="en"||!value.trim())return value;
 const normalized=value.trim().replace(/\s+/g," ");
 const exact=translations[normalized]?.[position[locale]];
 if(exact)return value.slice(0,value.length-value.trimStart().length)+exact+value.slice(value.trimEnd().length);
 const receipt=normalized.match(/^Recorded paid: (.+); matching receipts: (.+?)\.(?: (Historical\/imported balances may explain the difference\.))?$/);
 if(receipt){return (translations["Recorded paid: {paid}; matching receipts: {receipts}."]?.[position[locale]]||normalized).replace("{paid}",receipt[1]).replace("{receipts}",receipt[2])+(receipt[3]?" "+translatePublic(receipt[3],locale):"");}
 if(normalized.includes(" — ")){const parts=normalized.split(" — ");return parts.map(v=>translatePublic(v,locale)).join(" — ");}
 const capacityRange=normalized.match(/^([\d,.\s]+)[–-]([\d,.\s]+) places$/i);
 if(capacityRange){
  const rangeTemplate=translations["{min}–{max} places"]?.[position[locale]];
  if(rangeTemplate)return rangeTemplate.replace("{min}",capacityRange[1]).replace("{max}",capacityRange[2]);
 }
 const dynamic:[RegExp,string][]=[
 [/^Show all (\d+) findings$/,"Show all {n} findings"],
 [/^([\d,.\s]+) (student )?places$/i,"{n} student places"],
 [/^Up to ([\d,.\s]+) branches$/,"Up to {n} branches"],
 [/^([\d,.\s]+) days?$/,"{n} days"],
 [/^([\d,.\s]+) day trial$/,"{n} day trial"],
 [/^for ([\d,.\s]+) days$/,"for {n} days"],
 [/^Show all \((\d+)\)$/,"Show all ({n})"],
 [/^Available student places: (.+)\.$/,"Available student places: {n}."],
 ];
 for(const [regex,label] of dynamic){const match=normalized.match(regex);if(match){return (translations[label]?.[position[locale]]||label).replace("{n}",match[1]);}}
 for(const prefix of ["Price per card (","Printing per card (","Margin per student (","Recorded paid (","Fee receipts ("]){if(normalized.startsWith(prefix))return (translations[prefix]?.[position[locale]]||prefix)+normalized.slice(prefix.length);}
 return value;
}
type PublicLanguageContext={locale:PublicLocale;explicit:boolean;setLocale:(l:PublicLocale)=>void;suggest:(c:RegionCountry)=>void;t:(s:string)=>string;tr:<T>(v:T)=>T;number:(n:number,options?:Intl.NumberFormatOptions)=>string;date:(value:number|Date)=>string};
function languageContext(locale:PublicLocale,explicit:boolean,setLocale:PublicLanguageContext["setLocale"],suggest:PublicLanguageContext["suggest"]):PublicLanguageContext{
 const t=(s:string)=>translatePublic(s,locale);
 return {locale,explicit,setLocale,suggest,t,tr:<T,>(v:T):T=>typeof v==="string"?t(v) as T:v,number:(n,o)=>new Intl.NumberFormat(locale,o).format(n),date:v=>new Intl.DateTimeFormat(locale==="en"?"en-GB":locale,{dateStyle:"medium"}).format(v)};
}
const Context=createContext(languageContext("en",false,()=>{},()=>{}));
export const usePublicLanguage=()=>useContext(Context);
export function PublicLanguageProvider({children}:{children:ReactNode}){
 const [state,setState]=useState<{locale:PublicLocale;explicit:boolean}>({locale:"en",explicit:false});
 useEffect(()=>{let stored:unknown;try{stored=localStorage.getItem(key);}catch{}setState(isPublicLocale(stored)?{locale:stored,explicit:true}:{locale:preferredLanguage(readRegionalCountry()),explicit:false});},[]);
 const setLocale=(locale:PublicLocale)=>{setState({locale,explicit:true});try{localStorage.setItem(key,locale);}catch{}};
 const suggest=(country:RegionCountry)=>{
  // A deliberate country change selects that country's default language.
  // A subsequent manual selection remains until the next country change.
  try{localStorage.removeItem(key);}catch{}
  setState({locale:preferredLanguage(country),explicit:false});
 };
 const value=useMemo(()=>languageContext(state.locale,state.explicit,setLocale,suggest),[state]);
 useEffect(()=>{const el=document.documentElement,prev=el.lang;el.lang=state.locale;return()=>{el.lang=prev;};},[state.locale]);
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function PublicLanguageSelector({onSelected}:{onSelected?:()=>void}={}){
 const {locale,setLocale,t}=usePublicLanguage();
 return <select className="ps-language-selector" aria-label={t("Website language")} value={locale} onChange={e=>{if(isPublicLocale(e.target.value)){setLocale(e.target.value);onSelected?.();}}}>{PUBLIC_LOCALES.map(l=><option key={l} value={l} lang={l}>{LOCALE_NAMES[l]}</option>)}</select>;
}
