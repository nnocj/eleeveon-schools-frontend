"use client";
import {usePublicLanguage,type PublicLocale} from "./PublicLanguage";
import {useEffect,useState} from "react";
import {financeExampleMoney,noticeExampleAmounts,type FinanceExampleCurrency} from "./FinanceExampleCurrency";
import {RatesCredit} from "./RegionalPrice";
import {rateDate} from "../../lib/region/currency-estimate";

export function FinanceCurrencyNote({fx}:{fx:FinanceExampleCurrency}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return fx.currency===fx.requestedCurrency?fx.updatedAt?<>{tr(fx.currency)}{t(" equivalent · Rates ")}{localizedDate(fx.updatedAt)} · <RatesCredit/></>:<>{tr(fx.currency)}{t(" example")}</>:fx.loading?<>{t("GHS example · Converting to ")}{tr(fx.requestedCurrency)}…</>:<>{t("GHS example · ")}{tr(fx.requestedCurrency)}{t(" estimate unavailable")}</>;
}
// Render only the monetary text of the pre-existing protected 620×877
// term-notice raster. All original structure, branding, table borders and
// layout remain raster pixels; no school notice renderer is sent to the site.
export function composeRegionalNotice(image:HTMLImageElement,fx:FinanceExampleCurrency,locale:PublicLocale="en"){
 const canvas=document.createElement("canvas");
 canvas.width=620;canvas.height=877;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas unavailable");
 if(image.naturalWidth!==620||image.naturalHeight!==877)throw Error("Unexpected preview dimensions");
 ctx.drawImage(image,0,0);
 const amounts=noticeExampleAmounts(fx);
 const fields=[
  [317,({en:"Amount",fr:"Montant",pt:"Valor",ar:"المبلغ"}[locale])+" ("+fx.currency+")",true,8.8,13],
  [343,financeExampleMoney(amounts.tuition,fx),false,8.8,13],
  [369,financeExampleMoney(amounts.materials,fx),false,8.8,13],
  [395,financeExampleMoney(amounts.activities,fx),false,8.8,13],
  [422,financeExampleMoney(amounts.total,fx),true,8.8,13],
  [448,financeExampleMoney(amounts.paid,fx),false,8.8,13],
  [474,financeExampleMoney(amounts.balance,fx),false,8.8,13],
  [500,financeExampleMoney(amounts.arrears,fx),false,8.8,13],
  [528,financeExampleMoney(amounts.payable,fx),true,11,16],
 ] as const;
 for(const [y,value,bold,size,height] of fields){
  const pixel=ctx.getImageData(432,y,1,1).data;
  ctx.fillStyle=`rgb(${pixel[0]},${pixel[1]},${pixel[2]})`;
  ctx.fillRect(415,y-height/2,168,height);
  ctx.fillStyle=y===528?"#173650":"#172a3c";
  ctx.font=`${bold?"bold ":""}${size}px Arial, sans-serif`;
  ctx.textAlign="right";ctx.textBaseline="middle";
  ctx.fillText(value,580,y,162);
 }
 return canvas.toDataURL("image/png");
}
export default function RegionalTermNotice({src,fx}:{src:string;fx:FinanceExampleCurrency}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const regional=fx.currency!=="GHS"||locale!=="en";
 const key=src+"|"+fx.currency+"|"+fx.rate+"|"+locale;
 const [rendered,setRendered]=useState<{key:string;src?:string;failed?:boolean}|null>(null);
 useEffect(()=>{
  if(!regional)return;
  let alive=true;
  const img=new Image();
  img.onload=()=>{if(!alive)return;try{setRendered({key,src:composeRegionalNotice(img,fx,locale)});}catch{setRendered({key,failed:true});}};
  img.onerror=()=>{if(alive)setRendered({key,failed:true});};
  img.src=src;
  return()=>{alive=false;};
 },[key,src,regional,fx,locale]);
 const result=rendered?.key===key?rendered:null;
 const shown=regional&&result?.src?result.src:!regional||result?.failed?src:undefined;
 const amounts=noticeExampleAmounts(fx);
 const alt=regional&&result?.src?"Actual Eleeveon fictional next-term notice, "+fx.currency+" equivalent. Total payable "+financeExampleMoney(amounts.payable,fx):"Actual Eleeveon next-term fees and requirements notice, fictional Ghanaian cedi sample";
 return <>
  <div className="ps-notice-sample ps-protected-document" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}>
   {tr(shown?<img src={shown} alt={locale==="en"?alt:t("Term notice")+" — "+fx.currency} width={620} height={877} loading="lazy" draggable={false}/>:<div role="status" className="ps-notice-preparing">{t("Preparing ")}{tr(fx.currency)}{t(" notice…")}</div>)}
  </div>
  <small className="ps-quiet ps-finance-currency-note" aria-live="polite">{tr(regional&&result?.failed?<>{t("GHS notice · ")}{tr(fx.currency)}{t(" preview unavailable")}</>:regional&&!result?<>{t("Preparing ")}{tr(fx.currency)}{t(" preview")}</>:<FinanceCurrencyNote fx={fx}/>)}</small>
 </>;
}
