"use client";

import {usePublicLanguage} from "./PublicLanguage";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import RegionalPrice from "./RegionalPrice";
import {DEFAULT_COUNTRY,type RegionCountry} from "../../lib/region/west-africa";
import {publicCloudCatalogue,publicDisplayName,publicFeatureKeys,publicFeatureLabel} from "../../lib/commercial/publicCloudOffers";
import {acquisitionDetailsMatch,commercialCheckoutPath,publishedFeaturesMatch,quoteMatches,trialRegistrationPath,type CatalogueEntry,type Option,type Quote,type QuoteRequest,type Acquisition} from "../../lib/commercial/publicCatalogue";

export const formatPrice=(amount:number,currency="GHS")=>{
 try{return new Intl.NumberFormat("en-GH",{style:"currency",currency,minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);}
 catch{return `${currency} ${amount.toLocaleString("en-GH",{maximumFractionDigits:2})}`;}
};
export function validStudentCount(value:string):number|null {
 if(!/^\d+$/.test(value))return null;
 const n=Number(value);return Number.isSafeInteger(n)&&n>=1&&n<=1000000?n:null;
}
export function BranchAllowance({maxBranches}:{maxBranches:number|null|undefined}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <div className="ps-price-allowance"><span>{t("Campuses & branches")}</span><strong>{tr(maxBranches==null?"No plan branch limit":maxBranches===1?"1 branch":`Up to ${maxBranches.toLocaleString()} branches`)}</strong></div>;
}
export function StudentAllowance({label="Student allowance",value}:{label?:string;value:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <div className="ps-price-allowance"><span>{tr(label)}</span><strong>{tr(value)}</strong></div>;
}
export function StudentCountField({value,onChange,invalid,label="Student places"}:{value:string;onChange:(value:string)=>void;invalid?:boolean;label?:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const n=validStudentCount(value);
 return <label className="ps-price-field"><span>{tr(label)}</span><div className="ps-price-stepper">
   <button type="button" aria-label={t("Remove 10 student places")} onClick={()=>onChange(String(Math.max(1,(n??10)-10)))}>−</button>
   <input type="number" inputMode="numeric" min={1} max={1000000} step={1} value={value} aria-label={tr(label)} aria-invalid={invalid||undefined} onChange={e=>onChange(e.target.value)}/>
   <button type="button" aria-label={t("Add 10 student places")} onClick={()=>onChange(String(Math.min(1000000,(n??0)+10)))}>+</button>
 </div></label>;
}
export function PackageFeatures({flags,labels}:{flags?:Record<string,boolean>|null;labels?:string[]}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const included=labels??publicFeatureKeys().filter(k=>flags?.[k]===true).map(k=>publicFeatureLabel(k)!);
 const unavailable=labels?[]:publicFeatureKeys().filter(k=>flags?.[k]===false).map(k=>publicFeatureLabel(k)!);
 return <details className="ps-package-details"><summary>{t("Package features")}</summary>
  {tr(included.length?<ul>{tr(included.map(feature=><li key={feature} className="ps-feature-yes">{tr(feature)}</li>))}</ul>:<p>{t("Confirm included features with support before purchase.")}</p>)}
  {tr(unavailable.length>0&&<p>{t("Not included: ")}{tr(unavailable.join(", "))}.</p>)}
 </details>;
}

const termLabel=(o:Pick<Option,"period"|"durationDays">)=>o.period==="termly"?"Termly · 4 months":o.period==="monthly"?"Monthly":o.period==="yearly"?"Yearly":o.period==="custom"?`${o.durationDays} days`:"Trial";
const pricePeriod=(q:Quote)=>q.acquisition==="trial"?(q.trialDays?`${q.trialDays} day trial`:"Trial access"):q.period==="termly"?"per term (4 months)":q.period==="monthly"?"per month":q.period==="yearly"?"per year":`for ${q.durationDays} days`;
const optionKey=(o:Option)=>`${o.period}:${o.durationDays??""}`;
type SavedQuote={name:string;quote:Quote;request:QuoteRequest};
type QuoteState={key:string;quote?:Quote;error?:string};
async function json<T>(res:Response):Promise<T>{
 const data=await res.json();
 if(!res.ok)throw Error(typeof data?.message==="string"?data.message:"Quotation unavailable.");
 return data as T;
}

/** Both the full pricing cards and the phased-adoption calculator use the
 * same published catalogue and the same server quotation validation. */
async function requestPublishedQuote(apiBase:string,plan:CatalogueEntry,request:QuoteRequest,signal:AbortSignal):Promise<Quote>{
 const quote=await json<Quote>(await fetch(`${apiBase}/billing/commercial/quote`,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",cache:"no-store",signal,body:JSON.stringify(request)}));
 if(!quoteMatches(quote,request)||!acquisitionDetailsMatch(plan,request,quote)||!publishedFeaturesMatch(plan.featureFlags,quote.featureFlags)||!Number.isFinite(quote.amount)||quote.amount<0||typeof quote.currency!=="string")throw Error("Quotation does not match the published offer.");
 return quote;
}

export function usePublicCloudCatalogue(apiBase:string){
 const [plans,setPlans]=useState<CatalogueEntry[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[reload,setReload]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();setLoading(true);setError(false);setPlans([]);
  fetch(`${apiBase}/billing/commercial/catalogue`,{cache:"no-store",credentials:"omit",signal:abort.signal}).then(r=>json<{plans:CatalogueEntry[]}>(r)).then(data=>{
   if(abort.signal.aborted)return;
   if(!Array.isArray(data.plans))throw Error("Invalid catalogue.");
   setPlans(publicCloudCatalogue(data.plans));
  }).catch(()=>{if(!abort.signal.aborted)setError(true);}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});
  return()=>abort.abort();
 },[apiBase,reload]);
 return {plans,loading,error,retry:()=>setReload(n=>n+1)};
}
export type PublicCloudCatalogue=ReturnType<typeof usePublicCloudCatalogue>;
function ConfiguredCard({plan,acquisition,apiBase,initialStudents,countRevision,saved,onSave,country,controlledPeriodKey,onPeriodKeyChange,extraClassName,headerLabel,description,children}:{country:RegionCountry;plan:CatalogueEntry;acquisition:Acquisition;apiBase:string;initialStudents:number;countRevision:number;saved:SavedQuote[];onSave:(item:SavedQuote)=>void;controlledPeriodKey?:string;onPeriodKeyChange?:(value:string)=>void;extraClassName?:string;headerLabel?:string;description?:string;children?:ReactNode}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const trial=acquisition==="trial";
 const options=useMemo(()=>plan.options.filter(o=>o.acquisition===acquisition),[plan,acquisition]);
 const periods=useMemo(()=>Array.from(new Map(options.filter(o=>o.period!=="none").map(o=>[optionKey(o),o])).values()),[options]);
 const [localPeriodKey,setLocalPeriodKey]=useState(()=>optionKey(options.find(o=>o.period==="termly")??options[0]));
 const periodKey=controlledPeriodKey??localPeriodKey;
 const changePeriodKey=(value:string)=>{setLocalPeriodKey(value);onPeriodKeyChange?.(value);};
 const selected=options.filter(o=>optionKey(o)===periodKey);
 const hasLimited=selected.some(o=>o.capacity.kind==="limited"),hasUnlimited=selected.some(o=>o.capacity.kind==="unlimited");
 const [mode,setMode]=useState<"limited"|"unlimited">("limited");
 const capacity=hasLimited&&hasUnlimited?mode:hasLimited?"limited":"unlimited";
 const initialCount=()=>{
  if(!trial)return initialStudents;
  const limited=options.filter(o=>o.capacity.kind==="limited").map(o=>o.capacity as Extract<Option["capacity"],{kind:"limited"}>);
  if(!limited.length||limited.some(c=>initialStudents>=c.min&&initialStudents<=c.max))return initialStudents;
  const candidates=limited.flatMap(c=>[c.min,c.max]);
  return candidates.sort((a,b)=>Math.abs(a-initialStudents)-Math.abs(b-initialStudents))[0];
 };
 const [students,setStudents]=useState(()=>String(initialCount()));
 const n=validStudentCount(students);
 const matching=selected.find(o=>capacity==="unlimited"?o.capacity.kind==="unlimited":n!==null&&o.capacity.kind==="limited"&&n>=o.capacity.min&&n<=o.capacity.max);
 const request:QuoteRequest|null=matching?{planId:plan.planId,version:plan.version,acquisition,period:matching.period,...(matching.durationDays===undefined?{}:{durationDays:matching.durationDays}),students:capacity==="unlimited"?null:n}:null;
 const key=request?JSON.stringify(request):"";
 const [result,setResult]=useState<QuoteState|null>(null);
 const [retry,setRetry]=useState(0);
 // Preserve a student count handed in from a public URL, using an eligible trial capacity by default.
 useEffect(()=>{setStudents(String(initialCount()));},[initialStudents,countRevision]);
 // Server owns the price. One debounced request per valid configuration;
 // abort stale in-flight work and never show or enable checkout on stale data.
 useEffect(()=>{
  if(!key)return;
  const controller=new AbortController();
  const r=JSON.parse(key) as QuoteRequest;
  const timer=window.setTimeout(async()=>{
   try{
    const q=await requestPublishedQuote(apiBase,plan,r,controller.signal);
    if(!controller.signal.aborted)setResult({key,quote:q});
   }catch(e){if(!controller.signal.aborted)setResult({key,error:e instanceof Error?e.message:"Quotation unavailable."});}
  },550);
  return()=>{controller.abort();window.clearTimeout(timer);};
 },[key,apiBase,plan,retry]);
 const shown=result?.key===key?result:null;
 const quote=shown?.quote;
 const trialPath=quote&&request?trialRegistrationPath(quote,request):null;
 const checkout=quote?.checkoutEnabled&&request?commercialCheckoutPath(request):null;
 const title=publicDisplayName(plan.name,trial);
 const ranges=selected.flatMap(o=>o.capacity.kind==="limited"?[`${o.capacity.min.toLocaleString()}–${o.capacity.max.toLocaleString()}`]:[]);
 const quotedCount=quote?quote.students:request?.students;
 const allowance=quotedCount===null?"Unlimited students":quotedCount!==undefined?`${quotedCount.toLocaleString()} student places`:"Select valid capacity";
 return <article className={`ps-plan-panel ps-price-card${extraClassName?` ${extraClassName}`:""}`} aria-label={tr(title)}>
  <div className="ps-price-card-head"><h3>{tr(title)}</h3><span>{tr(headerLabel??(trial?"Free trial":"Cloud subscription"))}</span></div>
  {description&&<p className="ps-standard-price-description">{t(description)}</p>}
  <div className="ps-price-fields">
   {tr(!trial&&<label className="ps-price-field"><span>{t("Billing period")}</span><select value={periodKey} onChange={e=>{setResult(null);changePeriodKey(e.target.value);setMode("limited");}}>{tr(periods.map(o=><option key={optionKey(o)} value={optionKey(o)}>{tr(termLabel(o))}</option>))}</select></label>)}
   {tr(hasLimited&&hasUnlimited&&<label className="ps-price-field"><span>{t("Capacity type")}</span><select value={mode} onChange={e=>{setResult(null);setMode(e.target.value as typeof mode);}}><option value="limited">{t("Choose student places")}</option><option value="unlimited">{t("Unlimited students")}</option></select></label>)}
   {tr(capacity==="limited"?<StudentCountField value={students} onChange={value=>{if(validStudentCount(value)!==n)setResult(null);setStudents(value);}} invalid={!matching}/>:<div className="ps-price-unlimited">{t("Unlimited student places")}</div>)}
  </div>
  <div className="ps-price-total" aria-live="polite">
   {tr(quote?<RegionalPrice amount={quote.amount} currency={quote.currency} country={country} original={formatPrice(quote.amount,quote.currency)}/>:<strong>{tr(!request?"—":shown?.error?"Unavailable":"Calculating…")}</strong>)}
   <span>{tr(quote?pricePeriod(quote):!request?"Choose a valid student allowance":shown?.error?"Could not confirm the quote":"Confirming published price")}</span>
  </div>
  {tr(!request&&<p className="ps-price-note" role="status">{tr(n===null?"Enter a whole number from 1 to 1,000,000.":`Available student places: ${ranges.join(", ")||"None for this period"}.`)}</p>)}
  {tr(shown?.error&&<button className="ps-price-text-button" type="button" onClick={()=>{setResult(null);setRetry(v=>v+1);}}>{t("Retry quotation")}</button>)}
  <div className="ps-price-allowances"><StudentAllowance value={allowance}/><BranchAllowance maxBranches={plan.maxBranches}/></div>
  <PackageFeatures flags={quote?.featureFlags??plan.featureFlags}/>
  {tr(quote&&request&&!quote.wholeGhs&&<p className="ps-price-note">{t("This price is not supported by the current payment system.")}</p>)}
  <div className="ps-price-card-actions">
   {tr(trialPath?<a className="ps-primary" href={trialPath}>{t("Start free trial ")}<span aria-hidden="true">↗</span></a>:checkout?<a className="ps-primary" href={checkout}>{t("Choose plan ")}<span aria-hidden="true">↗</span></a>:<button className="ps-primary" type="button" disabled>{tr(quote?trial?"Trial registration unavailable":quote.period==="custom"?"Quotation only":"Checkout unavailable":"Choose plan")}</button>)}
   {tr(quote&&request&&<button className="ps-price-text-button" type="button" disabled={saved.length>=3||saved.some(s=>JSON.stringify(s.request)===key)} onClick={()=>onSave({name:title,quote,request})}>{t("Save to compare")}</button>)}
  </div>
  {children}
 </article>;
}

type LimitedCapacity=Extract<Option["capacity"],{kind:"limited"}>;
type GrowthPackage={plan:CatalogueEntry;option:Option;capacity:LimitedCapacity};
type GrowthQuoteState={key:string;growth?:Quote;standard?:Quote;error?:string};

function GrowthPackageCard({item,standardPlan,standardOption,apiBase,country}:{item:GrowthPackage;standardPlan:CatalogueEntry;standardOption:Option;apiBase:string;country:RegionCountry}){
 const {t,tr}=usePublicLanguage();
 const count=item.capacity.max;
 const growthRequest:QuoteRequest={planId:item.plan.planId,version:item.plan.version,acquisition:"subscription",period:item.option.period,...(item.option.durationDays===undefined?{}:{durationDays:item.option.durationDays}),students:count};
 const standardRequest:QuoteRequest={planId:standardPlan.planId,version:standardPlan.version,acquisition:"subscription",period:standardOption.period,...(standardOption.durationDays===undefined?{}:{durationDays:standardOption.durationDays}),students:count};
 const key=JSON.stringify({growth:growthRequest,standard:standardRequest});
 const [result,setResult]=useState<GrowthQuoteState|null>(null),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  const timer=window.setTimeout(async()=>{
   try{
    const [growth,standard]=await Promise.all([
     requestPublishedQuote(apiBase,item.plan,growthRequest,controller.signal),
     requestPublishedQuote(apiBase,standardPlan,standardRequest,controller.signal),
    ]);
    if(!controller.signal.aborted)setResult({key,growth,standard});
   }catch(e){if(!controller.signal.aborted)setResult({key,error:e instanceof Error?e.message:"Pricing comparison unavailable."});}
  },220);
  return()=>{controller.abort();window.clearTimeout(timer);};
 },[apiBase,key,item.plan,standardPlan,retry]);
 const shown=result?.key===key?result:null;
 const growth=shown?.growth,standard=shown?.standard;
 const saving=growth&&standard&&growth.currency===standard.currency?standard.amount-growth.amount:null;
 const checkout=growth?.checkoutEnabled?commercialCheckoutPath(growthRequest):null;
 const range=`${item.capacity.min.toLocaleString()}–${item.capacity.max.toLocaleString()} ${t("places")}`;
 return <article className="ps-plan-panel ps-growth-package" aria-label={`${t("Growth package")} ${range}`}>
  <div className="ps-growth-package-head"><span>{tr(range)}</span><small>{t("GROWTH")}</small></div>
  <div className="ps-growth-package-price" aria-live="polite">
   {growth?<RegionalPrice className="ps-growth-package-amount" amount={growth.amount} currency={growth.currency} country={country} original={formatPrice(growth.amount,growth.currency)}/>:<strong>{tr(shown?.error?"Unavailable":"Calculating…")}</strong>}
   <small>{tr(growth?pricePeriod(growth):item.option.period==="termly"?"per term (4 months)":item.option.period==="monthly"?"per month":"per year")}</small>
  </div>
  <div className="ps-growth-package-comparison">
   {standard?<span>{t("Standard at ")}{count.toLocaleString()}{t(" places")}: <RegionalPrice className="ps-growth-standard-amount" amount={standard.amount} currency={standard.currency} country={country} original={formatPrice(standard.amount,standard.currency)}/></span>:<span>{t("Comparing with Standard at the same capacity")}</span>}
   {saving!==null&&saving>0?<strong className="ps-growth-saving">{t("Save ")}<RegionalPrice className="ps-growth-saving-amount" amount={saving} currency={growth!.currency} country={country} original={formatPrice(saving,growth!.currency)}/></strong>:saving===0?<strong className="ps-growth-no-saving">{t("Same price as Standard")}</strong>:saving!==null&&saving<0?<strong className="ps-growth-no-saving">{t("Standard costs less by ")}<RegionalPrice className="ps-growth-saving-amount" amount={Math.abs(saving)} currency={standard!.currency} country={country} original={formatPrice(Math.abs(saving),standard!.currency)}/></strong>:null}
  </div>
  {shown?.error&&<button className="ps-price-text-button" type="button" onClick={()=>{setResult(null);setRetry(n=>n+1);}}>{t("Retry comparison")}</button>}
  <div className="ps-growth-package-action">
   {checkout?<a className="ps-primary" href={checkout}>{t("Choose package")} <span aria-hidden="true">↗</span></a>:<button className="ps-primary" type="button" disabled>{t(growth?"Checkout unavailable":"Confirming price")}</button>}
  </div>
 </article>;
}

export default function CloudPricingCards({apiBase,initialStudents,countRevision=0,country=DEFAULT_COUNTRY,catalogue}:{apiBase:string;initialStudents:number;countRevision?:number;country?:RegionCountry;catalogue:PublicCloudCatalogue}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();
 const {plans,loading,error,retry}=catalogue;
 const [saved,setSaved]=useState<SavedQuote[]>([]);
 const standardPlan=plans.find(p=>/standard/i.test(`${p.name} ${p.code}`)&&p.options.some(o=>o.acquisition==="subscription"));
 const growthPlans=plans.filter(p=>/growth/i.test(`${p.name} ${p.code}`)&&p.options.some(o=>o.acquisition==="subscription"));
 const standardPeriods=standardPlan?Array.from(new Map(standardPlan.options.filter(o=>o.acquisition==="subscription"&&["monthly","termly","yearly"].includes(o.period)).map(o=>[optionKey(o),o])).values()):[];
 const defaultStandardPeriod=standardPeriods.find(o=>o.period==="termly")??standardPeriods[0];
 const defaultStandardPeriodKey=defaultStandardPeriod?optionKey(defaultStandardPeriod):"termly:";
 const [sharedPeriodKey,setSharedPeriodKey]=useState(defaultStandardPeriodKey);
 const activePeriodKey=standardPeriods.some(o=>optionKey(o)===sharedPeriodKey)?sharedPeriodKey:defaultStandardPeriodKey;
 useEffect(()=>{if(loading)setSaved([]);},[loading]);
 if(loading)return <p className="ps-price-note" role="status">{t("Loading Cloud plans…")}</p>;
 if(error)return <div className="ps-plan-panel" role="alert"><p>{t("Cloud configurations could not be loaded.")}</p><button type="button" className="ps-price-text-button" onClick={retry}>{t("Retry")}</button></div>;
 if(!plans.length)return null;
 const useStandardGrowthLayout=!!standardPlan&&growthPlans.length>0&&standardPeriods.length>0;
 const growthPackages:GrowthPackage[]=useStandardGrowthLayout?growthPlans.flatMap(plan=>plan.options.filter(o=>o.acquisition==="subscription"&&optionKey(o)===activePeriodKey&&o.capacity.kind==="limited").map(option=>({plan,option,capacity:option.capacity as LimitedCapacity}))).filter(item=>standardPlan!.options.some(o=>o.acquisition==="subscription"&&optionKey(o)===activePeriodKey&&o.capacity.kind==="limited"&&item.capacity.max>=o.capacity.min&&item.capacity.max<=o.capacity.max)).sort((a,b)=>a.capacity.min-b.capacity.min):[];
 const consumedPlanIds=new Set(useStandardGrowthLayout?[standardPlan!.planId,...growthPlans.map(p=>p.planId)]:[]);
 const entries=plans.filter(plan=>!consumedPlanIds.has(plan.planId)).flatMap(plan=>Array.from(new Set(plan.options.map(o=>o.acquisition))).map(acquisition=>({plan,acquisition}))).sort((a,b)=>Number(a.acquisition==="trial")-Number(b.acquisition==="trial"));
 return <>
  {tr(useStandardGrowthLayout&&<section className="ps-standard-growth" aria-label={t("Standard and Growth Cloud pricing")}>
   <ConfiguredCard plan={standardPlan!} acquisition="subscription" apiBase={apiBase} initialStudents={initialStudents} countRevision={countRevision} country={country} saved={saved} onSave={item=>setSaved(s=>s.length>=3||s.some(q=>JSON.stringify(q.request)===JSON.stringify(item.request))?s:[...s,item])} controlledPeriodKey={activePeriodKey} onPeriodKeyChange={setSharedPeriodKey} extraClassName="ps-standard-price-card" headerLabel="Standard · Per-student pricing" description="Pay according to the student places you choose. Change the number to see your Standard subscription price.">
    <div className="ps-growth-offer-intro"><h3>{t("Would you rather reserve more student places and save?")}</h3><p>{t("Choose a fixed Growth capacity below. Savings are calculated against the Standard price for that same reserved student allowance and billing period.")}</p></div>
    {growthPackages.length?<div className="ps-growth-package-grid">{tr(growthPackages.map((item,i)=>{const standardOption=standardPlan!.options.find(o=>o.acquisition==="subscription"&&optionKey(o)===activePeriodKey&&o.capacity.kind==="limited"&&item.capacity.max>=o.capacity.min&&item.capacity.max<=o.capacity.max)!;return <GrowthPackageCard key={`${item.plan.planId}:${item.capacity.min}:${item.capacity.max}:${i}`} item={item} standardPlan={standardPlan!} standardOption={standardOption} apiBase={apiBase} country={country}/>;}))}</div>:<p className="ps-price-note">{t("Growth capacity packages are not published for this billing period.")}</p>}
    {growthPackages.length>0&&<p className="ps-price-note ps-growth-guidance">{t("Growth may not be the most cost-effective option for every school. Compare each package with the Standard price shown for the same student capacity, then choose the option that best suits your school's expected enrolment and budget.")}</p>}
   </ConfiguredCard>
  </section>)}
  <div className="ps-pricing-grid" aria-label={t("Other configured Cloud packages")}>{tr(entries.map(({plan,acquisition})=><ConfiguredCard key={`${plan.planId}:${plan.version}:${acquisition}`} plan={plan} acquisition={acquisition} apiBase={apiBase} initialStudents={initialStudents} countRevision={countRevision} country={country} saved={saved} onSave={item=>setSaved(s=>s.length>=3||s.some(q=>JSON.stringify(q.request)===JSON.stringify(item.request))?s:[...s,item])}/>))}</div>
  {tr(saved.length>0&&<section className="ps-price-comparison" aria-label={t("Saved quotations")}><div className="ps-price-card-head"><h3>{t("Compare quotations")}</h3><button type="button" className="ps-price-text-button" onClick={()=>setSaved([])}>{t("Clear all")}</button></div><div className="ps-pricing-grid">{tr(saved.map(s=><article className="ps-plan-panel" key={JSON.stringify(s.request)}><h4>{tr(s.name)}</h4><RegionalPrice className="ps-price-comparison-amount" amount={s.quote.amount} currency={s.quote.currency} country={country} original={formatPrice(s.quote.amount,s.quote.currency)}/><p>{tr(s.quote.students===null?"Unlimited students":`${s.quote.students.toLocaleString()} student places`)} · {tr(pricePeriod(s.quote))}</p><button className="ps-price-text-button" onClick={()=>setSaved(v=>v.filter(x=>x!==s))}>{t("Remove")}</button></article>))}</div><p className="ps-price-note">{t("Compare equivalent student capacities and billing periods. Reopen a card for a current quotation.")}</p></section>)}
 </>;
}
