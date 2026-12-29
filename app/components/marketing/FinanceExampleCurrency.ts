"use client";
import {usePublicLanguage,type PublicLocale} from "./PublicLanguage";
import {useMemo} from "react";
import {DEFAULT_COUNTRY,WEST_AFRICA,type RegionCountry} from "../../lib/region/west-africa";
import {useCurrencyEstimate} from "./RegionalPrice";

export type FinanceExampleCurrency={
 locale?:PublicLocale;currency:string;requestedCurrency:string;symbol:string;digits:number;rate:number;updatedAt?:number;loading:boolean;convert:(n:number)=>number;
};
// Use the same public estimate API as pricing, with a reference amount large
// enough to retain precision after the provider's minor-unit rounding. This
// is fictional display data only, never a rate for posting school payments.
export function useFinanceExampleCurrency(country:RegionCountry):FinanceExampleCurrency{
 const {locale}=usePublicLanguage();
 const target=WEST_AFRICA[country];
 const {result,loading}=useCurrencyEstimate("GHS",target.currency,[1_000_000]);
 const estimated=result?result.converted[0]/1_000_000:0;
 const rate=target.currency==="GHS"?1:estimated>0&&Number.isFinite(estimated)?estimated:0;
 const actual=rate?target:WEST_AFRICA[DEFAULT_COUNTRY];
 const appliedRate=rate||1;
 return useMemo(()=>{
  const factor=10**actual.minorDigits;
  return {locale,currency:actual.currency,requestedCurrency:target.currency,symbol:actual.symbol,digits:actual.minorDigits,rate:appliedRate,updatedAt:rate?result?.updatedAt:undefined,loading,
   convert:(n:number)=>Math.round(n*appliedRate*factor)/factor};
 },[locale,actual.currency,actual.symbol,actual.minorDigits,target.currency,appliedRate,loading,rate,result?.updatedAt]);
}
export function financeExampleNumber(n:number,fx:FinanceExampleCurrency){
 return new Intl.NumberFormat(fx.locale||"en",{minimumFractionDigits:fx.digits,maximumFractionDigits:fx.digits}).format(n);
}
export function financeExampleMoney(n:number,fx:FinanceExampleCurrency){
 return fx.symbol+" "+financeExampleNumber(n,fx);
}
export function noticeExampleAmounts(fx:FinanceExampleCurrency){
 const [tuition,materials,activities,paid,arrears]=[400,75,25,100,50].map(fx.convert);
 const factor=10**fx.digits;
 const exact=(n:number)=>Math.round(n*factor)/factor;
 const total=exact(tuition+materials+activities);
 const balance=exact(total-paid);
 return {tuition,materials,activities,total,paid,balance,arrears,payable:exact(balance+arrears)};
}
