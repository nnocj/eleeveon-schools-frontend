/** Public-display currency estimates. Never use these values for a payment,
 * fee invoice, checkout request or accounting transaction. */
import {REGION_COUNTRIES,WEST_AFRICA,type RegionCountry} from "./west-africa";
export type CurrencyEstimateRequest={from:string;to:string;amounts:number[]};
export type CurrencyEstimate={from:string;to:string;amounts:number[];converted:number[];updatedAt:number};
const DAY=86400_000;
const currencies=new Set<string>(REGION_COUNTRIES.map(c=>WEST_AFRICA[c].currency));
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
export function parseCurrencyEstimateRequest(params:URLSearchParams):CurrencyEstimateRequest|null{
 const from=params.get("from")??"",to=params.get("to")??"",raw=params.get("amounts")??"";
 if(!/^[A-Z]{3}$/.test(from)||!currencies.has(to)||raw.length>100)return null;
 const parts=raw.split(",");
 if(parts.length<1||parts.length>3||parts.some(x=>!/^\d{1,13}(?:\.\d{1,4})?$/.test(x)))return null;
 const amounts=parts.map(Number);
 if(amounts.some(n=>!Number.isFinite(n)||n<0||n>1e12))return null;
 return {from,to,amounts};
}
export function isFreshRateTimestamp(updatedAt:number,now=Date.now()){
 return Number.isFinite(updatedAt)&&updatedAt<=now+300_000&&updatedAt>=now-2*DAY;
}
export function convertFromProvider(payload:unknown,request:CurrencyEstimateRequest,now=Date.now()):CurrencyEstimate|null{
 if(!object(payload)||payload.result!=="success"||payload.base_code!=="GHS"||!object(payload.rates)||typeof payload.time_last_update_unix!=="number")return null;
 const updatedAt=payload.time_last_update_unix*1000;
 if(!isFreshRateTimestamp(updatedAt,now))return null;
 const from=payload.rates[request.from],to=payload.rates[request.to];
 if(typeof from!=="number"||typeof to!=="number"||!Number.isFinite(from)||!Number.isFinite(to)||from<=0||to<=0)return null;
 const country=REGION_COUNTRIES.find(c=>WEST_AFRICA[c].currency===request.to);
 if(!country)return null;
 const digits=WEST_AFRICA[country].minorDigits,factor=10**digits;
 const converted=request.amounts.map(n=>Math.round(n*to/from*factor)/factor);
 if(converted.some(n=>!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*factor))))return null;
 return {...request,converted,updatedAt};
}
export function validCurrencyEstimate(value:unknown,request:CurrencyEstimateRequest,now=Date.now()):value is CurrencyEstimate{
 return object(value)&&value.from===request.from&&value.to===request.to&&Array.isArray(value.amounts)&&value.amounts.length===request.amounts.length&&value.amounts.every((n,i)=>n===request.amounts[i])
  &&Array.isArray(value.converted)&&value.converted.length===request.amounts.length&&value.converted.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0)
  &&typeof value.updatedAt==="number"&&isFreshRateTimestamp(value.updatedAt,now);
}
export function formatRegionalMoney(amount:number,country:RegionCountry){
 const region=WEST_AFRICA[country],digits=region.minorDigits;
 const fraction=Number.isInteger(amount)?0:digits;
 const value=new Intl.NumberFormat("en-"+country,{minimumFractionDigits:fraction,maximumFractionDigits:digits}).format(Math.abs(amount));
 return (amount<0?"−":"")+region.symbol+(region.symbol.length>2&&country!=="GH"?" ":"")+value;
}
export function rateDate(updatedAt:number){
 return new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeZone:"UTC"}).format(updatedAt);
}
