"use client";
import {usePublicLanguage} from "./PublicLanguage";
import {useEffect,useState} from "react";
import {DEFAULT_COUNTRY,WEST_AFRICA,type RegionCountry} from "../../lib/region/west-africa";
import {formatRegionalMoney,isFreshRateTimestamp,rateDate,validCurrencyEstimate,type CurrencyEstimate,type CurrencyEstimateRequest} from "../../lib/region/currency-estimate";

type EstimateState={key:string;result?:CurrencyEstimate;failed?:boolean};
const cache=new Map<string,{value:CurrencyEstimate;expiresAt:number}>();
const running=new Map<string,Promise<CurrencyEstimate>>();
async function getEstimate(key:string,request:CurrencyEstimateRequest){
 const previous=cache.get(key);
 if(previous&&previous.expiresAt>Date.now()&&isFreshRateTimestamp(previous.value.updatedAt))return previous.value;
 const pending=running.get(key);if(pending)return pending;
 const promise=(async()=>{
  const query=new URLSearchParams({from:request.from,to:request.to,amounts:request.amounts.join(",")});
  const controller=new AbortController();
  const timer=window.setTimeout(()=>controller.abort(),10000);
  const response=await fetch("/api/public/currency-estimate?"+query,{signal:controller.signal,credentials:"omit"}).finally(()=>window.clearTimeout(timer));
  const value:unknown=await response.json();
  if(!response.ok||!validCurrencyEstimate(value,request))throw Error("Currency estimate unavailable.");
  if(cache.size>=100)cache.delete(cache.keys().next().value!);
  cache.set(key,{value,expiresAt:Date.now()+15*60_000});return value;
 })();
 running.set(key,promise);
 try{return await promise;}finally{running.delete(key);}
}
/** One local estimate request per settled input; no polling or auth. */
export function useCurrencyEstimate(from:string,to:string,amounts:readonly number[],enabled=true){
 const active=enabled&&from!==to&&amounts.length>0&&amounts.every(n=>Number.isFinite(n)&&n>=0&&n<=1e12);
 const key=active?JSON.stringify({from,to,amounts:amounts.map(n=>Number(n.toFixed(4)))}):"";
 const [state,setState]=useState<EstimateState|null>(null);
 useEffect(()=>{
  if(!key)return;
  let alive=true;
  const timer=window.setTimeout(()=>{
   const request=JSON.parse(key) as CurrencyEstimateRequest;
   getEstimate(key,request).then(result=>{if(alive)setState({key,result});},()=>{if(alive)setState({key,failed:true});});
  },250);
  return()=>{alive=false;window.clearTimeout(timer);};
 },[key]);
 const shown=state?.key===key?state:null;
 return {result:key&&shown?.result&&isFreshRateTimestamp(shown.result.updatedAt)?shown.result:null,loading:!!key&&!shown,failed:!!key&&!!shown?.failed};
}
export function RatesCredit(){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <a href="https://www.exchangerate-api.com" target="_blank" rel="noopener noreferrer">{t("Rates By Exchange Rate API")}</a>;
}
/** Regional equivalent is the prominent figure; the unmodified commercial
 * price remains below. A failed provider never replaces the actual amount. */
export default function RegionalPrice({amount,currency,country=DEFAULT_COUNTRY,original,className}:{amount:number;currency:string;country?:RegionCountry;original:string;className?:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const target=WEST_AFRICA[country].currency,source=currency.toUpperCase();
 const converted=source!==target;
 const {result,loading}=useCurrencyEstimate(source,target,[amount],converted&&amount>0);
 const formatted=(n:number)=>locale==="en"?formatRegionalMoney(n,country):new Intl.NumberFormat(locale,{style:"currency",currency:target,maximumFractionDigits:WEST_AFRICA[country].minorDigits}).format(n);
 const displayed=result?formatted(result.converted[0]):converted&&amount===0?formatted(0):!converted?(locale==="en"&&country===DEFAULT_COUNTRY?original:formatted(amount)):original;
 return <>
  <strong className={className}>{tr(displayed)}</strong>
  {tr(converted&&amount>0&&<small className="ps-regional-price-note">
   {tr(result?<>{t("Approx. · Billed ")}{tr(original)}{t(" · Rates ")}{tr(localizedDate(result.updatedAt))}{tr(country===DEFAULT_COUNTRY&&<> · <RatesCredit/></>)}</>:loading?<>{t("Billed ")}{tr(original)}{t(" · Converting to ")}{tr(target)}…</>:<>{t("Billed ")}{tr(original)} · {tr(target)}{t(" estimate unavailable")}</>)}
  </small>)}
 </>;
}
