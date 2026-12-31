"use client";

import {usePublicLanguage} from "./PublicLanguage";
import {useEffect,useRef,useState} from "react";
import SchoolsBrandMark from "../branding/SchoolsBrandMark";
import "./premium-schools.css";
import AccountabilityDemo from "./AccountabilityDemo";
import RegionalTermNotice,{FinanceCurrencyNote} from "./RegionalTermNotice";
import {useFinanceExampleCurrency,type FinanceExampleCurrency} from "./FinanceExampleCurrency";
import ShowcaseColourPicker from "./ShowcaseColourPicker";
import WakKeyboardShowcase from "./WakKeyboardShowcase";
import {CountryFlag} from "./CountrySelector";
import {RatesCredit,useCurrencyEstimate} from "./RegionalPrice";
import {rateDate} from "../../lib/region/currency-estimate";
import {DEFAULT_COUNTRY,WEST_AFRICA,type RegionCountry} from "../../lib/region/west-africa";
import {WAK_PROFILES,recommendedWakProfiles,type WakProfileId} from "../../lib/documents/wak-profiles";

// Public document marketing receives only fixed, reduced-resolution raster
// previews. Actual report, identity and certificate renderers are not imported
// into this client bundle. Never expose raw HTML/SVG template exports here.
const showcasePreviews = [{"id":"classic_formal","label":"Classic Formal","width":794,"height":1123},{"id":"modern_clean","label":"Modern Clean","width":794,"height":1123},{"id":"compact_print","label":"Compact Print","width":794,"height":1123},{"id":"bordered_traditional","label":"Bordered Traditional","width":794,"height":1123},{"id":"letterhead_premium","label":"Letterhead Premium","width":794,"height":1123},{"id":"side_profile","label":"Side Profile","width":794,"height":1123},{"id":"cambridge","label":"Cambridge","width":794,"height":1123},{"id":"ib","label":"IB","width":794,"height":1123},{"id":"kindergarten","label":"Kindergarten","width":794,"height":1123},{"id":"montessori","label":"Montessori","width":794,"height":1123},{"id":"university_transcript","label":"University Transcript","width":794,"height":1123},{"id":"school_bece_results","label":"Basic education results (BECE-style)","width":794,"height":1123},{"id":"school_wassce_results","label":"Senior secondary results (WASSCE-style)","width":794,"height":1123},{"id":"class-broadsheet","label":"Class broadsheet","width":1123,"height":794},{"id":"subject-broadsheet","label":"Subject broadsheet","width":1123,"height":794}];
const demoColours=["245b9b","753ea0","287353","a1353f","007d83","9b671e"] as const;
function previewShade(color:string){
 if(!/^#[0-9a-f]{6}$/i.test(color))return demoColours[0];
 const rgb=(v:string)=>[0,2,4].map(i=>parseInt(v.slice(i,i+2),16));
 const target=rgb(color.slice(1));
 return [...demoColours].sort((a,b)=>rgb(a).reduce((n,v,i)=>n+(v-target[i])**2,0)-rgb(b).reduce((n,v,i)=>n+(v-target[i])**2,0))[0];
}
const previewUrl=(id:string,color:string,locale:string="en")=>"/marketing/protected-previews/"+(locale==="en"?"":locale+"/")+id+"-"+previewShade(color)+".webp?v="+(showcasePreviews.some(item=>item.id===id)&&!id.startsWith("school_")&&!id.endsWith("-broadsheet")?"9.1":"8.1");
function PreviewShade({color}:{color:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const shade=previewShade(color);return color.toLowerCase()==="#"+shade?null:<small className="ps-quiet" style={{display:"block",marginTop:5}}>{t("Image preview uses the nearest prepared school shade (#")}{tr(shade)}).</small>;
}
function SampleReport({kind="classic_formal",eager=false,rotation=0,color="#245b9b"}:{kind?:string;eager?:boolean;rotation?:number;color?:string}) {
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const preview=showcasePreviews.find(item=>item.id===kind)||showcasePreviews[0];
 const sideways=rotation%180!==0,viewWidth=sideways?preview.height:preview.width,viewHeight=sideways?preview.width:preview.height;
 return <div className={`ps-real-report ps-protected-document ${viewWidth>viewHeight?"ps-real-report-landscape":""}`} style={{aspectRatio:`${viewWidth} / ${viewHeight}`}} onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}>
  <img src={previewUrl(preview.id,color,locale)} alt={tr(preview.label+" — actual Eleeveon template with fictional school and student data")} width={preview.width} height={preview.height} loading={eager?"eager":"lazy"} decoding="async" draggable={false} style={{width:`${preview.width/viewWidth*100}%`,maxWidth:"none",transform:`translate(-50%, -50%) rotate(${rotation}deg)`}}/>
 </div>;
}
function SampleIdentity({allowFlip=false,color="#245b9b"}:{allowFlip?:boolean;color?:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 type Side="front"|"back-barcode"|"back";
 const [side,setSide]=useState<Side|"both">(allowFlip?"both":"front");
 const frame=(view:Side)=>{
  const barcode=view==="back-barcode",src=previewUrl("identity-"+view,color,locale);
  return <div key={view} className="ps-actual-identity-frame ps-protected-document" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={src} alt={tr("Eleeveon sample identity card — "+(barcode?"barcode on back":view==="front"?"QR code on front":"standard back")+", fictional student")} draggable={false} width={380} height={240}/></div>;
 };
 return <div className="ps-actual-identity">{tr(side==="both"?<div className="ps-identity-stack">{tr(frame("front"))}{tr(frame("back-barcode"))}</div>:frame(side))}{tr(allowFlip&&<div className="ps-code-options" role="group" aria-label={t("Identity card preview")}>{tr(([["both","Both sides"],["front","QR front"],["back-barcode","Barcode back"],["back","Standard back"]] as const).map(([id,label])=><button key={id} type="button" className="ps-identity-flip" aria-pressed={side===id} onClick={()=>setSide(id)}>{tr(label)}</button>))}</div>)}</div>;
}
const certificateShowcase=[
 {id:"adinkra-achievement",label:"Adinkra · Achievement",custom:true},
 {id:"adire-achievement",label:"Àdìrẹ · Achievement",custom:true},
 {id:"bogolan-achievement",label:"Bogolan · Achievement",custom:true},
 {id:"ndebele-achievement",label:"Ndebele-inspired geometry · Achievement",custom:true},
 {id:"rwanda-geometry-achievement",label:"Rwanda-inspired geometry · Achievement",custom:true},
 {id:"amazigh-achievement",label:"Amazigh-inspired geometry · Achievement",custom:true},
 {id:"royal-graduation",label:"Royal ornamental · Graduation",custom:true},
 {id:"deco-appreciation",label:"Art Deco · Appreciation",custom:true},
 {id:"achievement",label:"Achievement",custom:false},
 {id:"graduation",label:"Graduation",custom:false},
 {id:"testimonial",label:"Testimonial",custom:false},
 {id:"participation",label:"Participation",custom:false},
 {id:"completion",label:"Completion",custom:false},
 {id:"appreciation",label:"Appreciation",custom:false},
] as const;
function SampleCertificate({color,setColor,country}:{color:string;setColor:(value:string)=>void;country:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const recommended=country==="GH"?"adinkra-achievement":country==="NG"||country==="BJ"?"adire-achievement":country==="ML"?"bogolan-achievement":country==="MR"?"deco-appreciation":"royal-graduation";
 const [kind,setKind]=useState<string>(recommended),[barcode,setBarcode]=useState(true),[rotation,setRotation]=useState(0);
 const index=Math.max(0,certificateShowcase.findIndex(item=>item.id===kind)),item=certificateShowcase[index];
 const changeDesign=(id:string)=>{setKind(id);setRotation(0);};
 const move=(direction:number)=>changeDesign(certificateShowcase[(index+direction+certificateShowcase.length)%certificateShowcase.length].id);
 const src="/marketing/protected-previews/"+(locale==="en"?"":locale+"/")+"certificate-"+item.id+(barcode?"-barcode":"")+"-"+previewShade(color)+".webp?v=17.1";
 const sideways=rotation%180!==0,w=sideways?636:900,h=sideways?900:636;
 return <div className="ps-certificate-gallery">
  <div className="ps-certificate-stage"><div className="ps-real-report ps-protected-document ps-certificate-raster" style={{aspectRatio:w+" / "+h,width:sideways?"min(100%, 320px)":"100%"}} onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={src} alt={tr(item.label+" — "+(item.custom?"Customised Eleeveon certificate example":"Actual Eleeveon certificate template")+", fictional recipient, "+(barcode?"QR and barcode":"QR only"))} width={900} height={636} draggable={false} loading="lazy" decoding="async" style={{width:900/w*100+"%",maxWidth:"none",transform:"translate(-50%, -50%) rotate("+rotation+"deg)"}}/></div></div>
  <div className="ps-certificate-nav" aria-label={t("Certificate design controls")}><button type="button" aria-label={t("Previous certificate design")} onClick={()=>move(-1)}>‹</button><select aria-label={t("Choose certificate sample")} value={item.id} onChange={e=>changeDesign(e.target.value)}>{tr(certificateShowcase.map(d=><option key={d.id} value={d.id}>{tr(d.label)}</option>))}</select><button type="button" aria-label={t("Next certificate design")} onClick={()=>move(1)}>›</button></div>
  <div className="ps-report-navigation ps-certificate-options"><ShowcaseColourPicker value={color} onChange={setColor}/><button type="button" onClick={()=>setRotation(value=>(value+90)%360)} aria-label={t("Rotate certificate preview clockwise")}>{t("↻ Rotate")}</button><span className="ps-certificate-counter" aria-live="polite">{tr(index+1)} / {tr(certificateShowcase.length)}</span></div>
  <div className="ps-code-options ps-certificate-code-options" role="group" aria-label={t("Certificate code preview")}><button type="button" className="ps-identity-flip" aria-pressed={barcode} onClick={()=>setBarcode(true)}>{t("QR + barcode")}</button><button type="button" className="ps-identity-flip" aria-pressed={!barcode} onClick={()=>setBarcode(false)}>{t("QR only")}</button></div>
  {tr(item.id==="adinkra-achievement"&&<p className="ps-certificate-meaning">{t("Adinkrahene: leadership and greatness · Sankofa: learn from the past.")}</p>)}
  {certificateMeanings[item.id]&&<p className="ps-certificate-meaning">{t(certificateMeanings[item.id])}</p>}
  <PreviewShade color={color}/>
 </div>;
}
const certificateMeanings:Record<string,string>={
 "adire-achievement":"Àdìrẹ (Yoruba, Nigeria): Olosupaeleso means moons and fruits. Tops are concentric textile forms. Original vector interpretations.",
 "bogolan-achievement":"Bogolan (Bamana, Mali): Finingoloni Sera Fla refers to two winding paths; the square and cross represent a cushion in a documented example.",
 "ndebele-achievement":"Ndebele-inspired geometry: original diamond and architectural arch forms, with decorative rather than fixed cultural meanings.",
 "rwanda-geometry-achievement":"Rwanda-inspired geometry: original wing and river forms. These are not reproductions of traditional heritage designs.",
 "amazigh-achievement":"Amazigh-inspired geometry: original medallion and woven-diamond compositions. No universal symbolic meaning is claimed."
};
function SampleWorkspace({color}:{color:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const [appearance,setAppearance]=useState<"dark"|"light">("dark");
 return <div className={`ps-phone ${appearance==="light"?"ps-phone-light":""}`} style={{"--ps-demo-color":color} as React.CSSProperties}>
  <div className="ps-phone-top"><SchoolsBrandMark size={32}/><div><strong>{t("Eleeveon Schools")}</strong><small>{t("Main Campus")}</small></div><span className="ps-online" aria-label={t("Online")}/></div>
  <div className="ps-phone-toolbar"><strong>{t("Enter Scores")}</strong><span aria-hidden="true">＋</span><span aria-hidden="true">☷</span></div>
  <div className="ps-phone-card"><div className="ps-class-icon" aria-hidden="true">B7</div><div><strong>{t("Basic 7")}</strong><small>{t("Class subjects")}</small><small>{t("Ready for assessment")}</small></div><span aria-hidden="true">›</span></div>
  <div className="ps-phone-card"><div className="ps-class-icon" aria-hidden="true">B8</div><div><strong>{t("Basic 8")}</strong><small>{t("Class subjects")}</small><small>{t("Ready for assessment")}</small></div><span aria-hidden="true">›</span></div>
  <div className="ps-phone-bottom"><span>{t("Sample workspace")}</span><button type="button" onClick={()=>setAppearance(a=>a==="light"?"dark":"light")} aria-label={tr(appearance==="dark"?"Preview light appearance":"Preview dark appearance")}>{tr(appearance==="dark"?"Light mode":"Dark mode")}</button></div>
 </div>;
}
function SampleNotice({color,fx}:{color:string;fx:FinanceExampleCurrency}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <RegionalTermNotice src={"/marketing/protected-previews/"+(locale==="en"?"":locale+"/")+"term-notice-"+previewShade(color)+".webp?v=13"} fx={fx}/>;
}
const examShowcase=[
 ["bece_combined","BECE-style · combined"],["bece","BECE-style · essay"],["objective_body","Objective questions · two-column layout"],["paper_barcode","Examination paper · barcode"],["answer_barcode","Personalised answer sheet · barcodes"],["mixed_body","Mixed objectives and theory"],["theory_body","Theory and calculations"],["answer_ellipse","Objective answer sheet · ellipses"],["answer_square","Objective answer sheet · squares"], ["school_heading","School examination · first-page heading"],["bece_objective","BECE-style · objective"],["wassce","WASSCE-style · essay"],["wassce_combined","WASSCE-style · combined"],["wassce_objective","WASSCE-style · objective"],["bece_compact","BECE-style · compact"],["wassce_compact","WASSCE-style · compact"],["international","Cambridge-style · practice"],["international_edexcel","Edexcel-style · practice"],["international_compact","International-style · compact"],["school_letterhead","School letterhead"],["lesson_heading","Lesson notes"]
] as const;
function SampleExamination(){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const [kind,setKind]=useState<string>("bece_combined");
 const i=Math.max(0,examShowcase.findIndex(row=>row[0]===kind));
 return <div className="ps-exam-demo"><div className="ps-protected-document ps-exam-sheet" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={"/marketing/protected-previews/"+(locale==="en"?"":locale+"/")+"exam-"+kind+".webp?v="+(kind.endsWith("_barcode")?"14.1":"13b")} alt={tr(examShowcase[i][1]+" — actual Eleeveon document example")} draggable={false} loading="lazy" width={620} height={877}/></div><div className="ps-report-navigation"><button type="button" aria-label={t("Previous format")} onClick={()=>setKind(examShowcase[(i+examShowcase.length-1)%examShowcase.length][0])}>‹</button><select aria-label={t("Choose examination format")} value={kind} onChange={e=>setKind(e.target.value)}>{tr(examShowcase.map(([id,name])=><option key={id} value={id}>{tr(name)}</option>))}</select><button type="button" aria-label={t("Next format")} onClick={()=>setKind(examShowcase[(i+1)%examShowcase.length][0])}>›</button></div></div>;
}
const schoolValueGroups = [
 {title:"Earn more",items:[
  ["Student ID cards","Issue branded cards in batches, set validity periods, renew expired cards and issue replacements when needed."],
  ["Examinations and reports","Prepare school-branded exam papers, objective answer sheets, marking schemes and premium colour report cards. Reduce design costs or recover agreed production costs."],
  ["Certificates and awards","Issue graduation, achievement and participation certificates in batches, with verifiable credentials."],
 ]},
 {title:"Spend less",items:[
  ["Design and typesetting","Use ready-made templates or your own designs for cards, reports, certificates and examination papers."],
  ["Printing preparation","Automatically fill names, photos, results and school branding instead of preparing each document separately."],
  ["Staff time","Reuse question banks, lesson notes and examination layouts; reduce repeated data entry and manual formatting."],
 ]},
 {title:"Protect revenue and trust",items:[
  ["Fees and balances","Track outstanding fees, issue term notices and reconcile payments, receipts and balances."],
  ["QR and barcode verification","Check issued credentials and their validity through Eleeveon, using supported verification codes."],
  ["Accountability and continuity","Review who changed records, keep supported work available offline and manage multiple branches under one school account."],
 ]},
] as const;

// Public, local-only estimates. Currency-specific minor units keep arithmetic exact.
// No foreign prices or exchange rates are inferred from Ghanaian example figures.
const valueDefaults={cards:"300",cardPrice:"50",cardCost:"30",candidates:"300",mockMargin:"10"};
const valueLimit=1_000_000;
function estimateInput(value:string,kind:"count"|"money"|"margin",digits:number){
 if(!value.trim())return null;
 const n=Number(value),factor=10**digits;
 if(!Number.isFinite(n)||n>valueLimit||n<(kind==="margin"?-valueLimit:0))return null;
 if(kind==="count")return Number.isInteger(n)?n:null;
 const minor=Math.round(n*factor);
 return Math.abs(n*factor-minor)<1e-6?minor:null;
}
function estimateAmount(minor:number|null,country:RegionCountry,locale="en"){
 const region=WEST_AFRICA[country],factor=10**region.minorDigits;
 if(minor===null)return "—";
 const decimal=minor%factor===0?0:region.minorDigits;
 const amount=new Intl.NumberFormat(locale+"-"+country,{minimumFractionDigits:decimal,maximumFractionDigits:decimal}).format(Math.abs(minor)/factor);
 return (minor<0?"−":"")+region.symbol+(region.symbol.length>2&&country!=="GH"?" ":"")+amount;
}
function ValueField({label,value,onChange,kind,digits}:{label:string;value:string;onChange:(v:string)=>void;kind:"count"|"money"|"margin";digits:number}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const valid=estimateInput(value,kind,digits)!==null;
 return <label className="ps-value-field">
  <span>{tr(label)}</span>
  <input type="number" inputMode={kind==="count"||!digits?"numeric":"decimal"} step={kind==="count"?1:10**(-digits)}
   min={kind==="margin"?-valueLimit:0} max={valueLimit} value={value} placeholder={tr(kind==="count"?undefined:"Enter amount")}
   aria-invalid={!!value&&!valid} onChange={e=>onChange(e.target.value)}/>
 </label>;
}
function SchoolValueExamples({country}:{country:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const region=WEST_AFRICA[country],digits=region.minorDigits;
 const {result,loading}=useCurrencyEstimate("GHS",region.currency,[50,30,10],country!==DEFAULT_COUNTRY);
 const converted=result?.converted;
 const defaults=country===DEFAULT_COUNTRY?valueDefaults:{...valueDefaults,cardPrice:converted?String(converted[0]):"",cardCost:converted?String(converted[1]):"",mockMargin:converted?String(converted[2]):""};
 const [figures,setFigures]=useState({...defaults});
 // Fill only untouched example fields when the provider responds; never
 // overwrite local amounts already entered by a visitor.
 const changed=useRef(new Set<keyof typeof valueDefaults>());
 useEffect(()=>{
  if(country===DEFAULT_COUNTRY||!converted)return;
  setFigures(previous=>({...previous,...Object.fromEntries((["cardPrice","cardCost","mockMargin"] as const).filter(k=>!changed.current.has(k)).map(k=>[k,defaults[k]]))}));
 },[country,converted]);
 const update=(field:keyof typeof valueDefaults)=>(value:string)=>{changed.current.add(field);setFigures(previous=>({...previous,[field]:value}));};
 const cards=estimateInput(figures.cards,"count",digits),price=estimateInput(figures.cardPrice,"money",digits),cost=estimateInput(figures.cardCost,"money",digits);
 const candidates=estimateInput(figures.candidates,"count",digits),margin=estimateInput(figures.mockMargin,"margin",digits);
 const cardProfit=cards===null||price===null||cost===null?null:cards*(price-cost);
 const mockProfit=candidates===null||margin===null?null:candidates*margin;
 const cardChanged=figures.cards!==defaults.cards||figures.cardPrice!==defaults.cardPrice||figures.cardCost!==defaults.cardCost;
 const mockChanged=figures.candidates!==defaults.candidates||figures.mockMargin!==defaults.mockMargin;
 const moneyLabel=country===DEFAULT_COUNTRY?region.symbol:region.currency;
 return <>
  {tr(country!==DEFAULT_COUNTRY&&<div className="ps-fx-example-note"><p className="ps-country-context"><CountryFlag country={country}/> {tr(new Intl.DisplayNames([locale],{type:"region"}).of(country)||region.name)} · {tr(region.currency)}</p><p>{tr(result?<>{t("Ghana example amounts converted on ")}{tr(localizedDate(result.updatedAt))}{t(". Edit them to reflect your own costs and margins.")}</>:loading?"Converting the Ghana example. You can enter your own local amounts now.":"Currency estimates unavailable. Enter your own local costs and margins.")} <RatesCredit/></p></div>)}
  <div className="ps-school-value-examples" aria-label={t("Explore illustrative income opportunities")}>
  <article className="ps-school-value-example" aria-label={t("Student ID card income estimate")}>
   <div className="ps-value-example-title"><span>{t("Student ID cards")}</span><button type="button" disabled={!cardChanged} aria-label={t("Reset student ID figures")} onClick={()=>setFigures(previous=>({...previous,cards:defaults.cards,cardPrice:defaults.cardPrice,cardCost:defaults.cardCost}))}>{t("Reset")}</button></div>
   <strong aria-live="polite" aria-atomic="true">{tr(estimateAmount(cardProfit,country,locale))}</strong>
   <p>{t("Estimate margins when issuing new ID cards, renewing expired cards or replacing lost cards.")}</p>
   <div className="ps-value-example-fields">
    <ValueField label={t("Number of cards")} value={figures.cards} onChange={update("cards")} kind="count" digits={digits}/>
    <ValueField label={tr("Price per card ("+moneyLabel+")")} value={figures.cardPrice} onChange={update("cardPrice")} kind="money" digits={digits}/>
    <ValueField label={tr("Printing per card ("+moneyLabel+")")} value={figures.cardCost} onChange={update("cardCost")} kind="money" digits={digits}/>
   </div>
   <small aria-live="polite">{tr(cardProfit===null?"Enter valid figures to estimate.":cardProfit<0?"Illustrative gross loss per issuance":"Illustrative gross profit per issuance")}</small>
  </article>
  <article className="ps-school-value-example" aria-label={t("Examination and report card income estimate")}>
   <div className="ps-value-example-title"><span>{t("Mocks, exams & report cards")}</span><button type="button" disabled={!mockChanged} aria-label={t("Reset examination and report card figures")} onClick={()=>setFigures(previous=>({...previous,candidates:defaults.candidates,mockMargin:defaults.mockMargin}))}>{t("Reset")}</button></div>
   <strong aria-live="polite" aria-atomic="true">{tr(estimateAmount(mockProfit,country,locale))}</strong>
   <p>{t("Estimate margins on school-led exams, mock examinations or premium full-colour report cards.")}</p>
   <div className="ps-value-example-fields">
    <ValueField label={t("Students or candidates")} value={figures.candidates} onChange={update("candidates")} kind="count" digits={digits}/>
    <ValueField label={tr("Margin per student ("+moneyLabel+")")} value={figures.mockMargin} onChange={update("mockMargin")} kind="margin" digits={digits}/>
   </div>
   <small aria-live="polite">{tr(mockProfit===null?"Enter valid figures to estimate.":mockProfit<0?"Illustrative gross loss per term":"Illustrative gross profit per term")}</small>
  </article>
 </div></>;
}

function GrowthStory({country}:{country:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <section className="ps-section ps-school-value" id="growth" aria-labelledby="public-school-value-title">
  <div className="ps-wrap">
   <div className="ps-school-value-heading" id="institution">
    <h2 id="public-school-value-title">{t("School revenue and operating costs")}</h2>
    <p>{t("Turn everyday school management and document production into opportunities to recover costs, generate income and deliver a professional service to families.")}</p>
   </div>
   <SchoolValueExamples country={country} key={country}/>
   <div className="ps-school-value-grid" id="school-value">
    {tr(schoolValueGroups.map(group=><article key={group.title} className="ps-school-value-card">
     <h3>{tr(group.title)}</h3>
     <ul className="ps-school-value-list">{tr(group.items.map(([title,description])=><li key={title}><strong>{tr(title)}</strong><span>{tr(description)}</span></li>))}</ul>
    </article>))}
   </div>
   <p className="ps-school-value-note">{t("Examples are illustrative, not guaranteed earnings or recommended charges. Use margins after printing and other direct costs, with appropriate school-approved charges. Printing, materials and other costs are separate from the Eleeveon subscription.")}</p>
  </div>
 </section>;
}
function FinanceStory({color,setColor,fx}:{color:string;setColor:(v:string)=>void;fx:FinanceExampleCurrency}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <section className="ps-section ps-finance" id="finance" aria-labelledby="public-finance-title">
  <div className="ps-wrap ps-finance-layout"><div className="ps-section-copy">
   <h2 id="public-finance-title">{t("Finance management")}</h2>
   <p>{t("Prepare school-branded notices and track fees from the first charge to the final payment.")}</p>
   <ul className="ps-benefits"><li>{t("Class-wide and individual term notices, books and requirements.")}</li><li>{t("Fee balances, payment history and outstanding invoices.")}</li><li>{t("Income, expenses, school-selected currency and focused accountant access.")}</li><li>{t("Optional invoice barcodes and audit evidence.")}</li></ul>
   <a className="ps-secondary" href="#finance-audit">{t("Explore finance audit ")}<span aria-hidden="true">→</span></a>
  </div><figure className="ps-finance-figure"><SampleNotice color={color} fx={fx}/><div className="ps-report-navigation"><ShowcaseColourPicker value={color} onChange={setColor}/></div><PreviewShade color={color}/><figcaption>{t("Actual term notice · Sample data.")}</figcaption></figure></div>
 </section>;
}

const auditExamples=[
 {id:"reconciliation",label:"Reconciliation",description:"Find differences between invoices, receipts and balances without changing the ledger."},
 {id:"history",label:"Finance history",description:"See who changed a financial record, what changed and when."},
 {id:"cashbook",label:"Cashbook",description:"Review fee receipts, other income and expenses by date and payment method."},
 {id:"students",label:"Student audit",description:"Trace student record and enrolment changes."},
 {id:"teachers",label:"Teacher audit",description:"Trace staff records and class or subject assignments."},
] as const;

function FinanceAuditStory({fx}:{fx:FinanceExampleCurrency}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const [selected,setSelected]=useState<(typeof auditExamples)[number]["id"]>("reconciliation");
 const example=auditExamples.find(e=>e.id===selected)??auditExamples[0];
 return <section className="ps-section ps-finance-audit" id="finance-audit" aria-labelledby="public-audit-title">
  <div className="ps-wrap">
   <div className="ps-audit-heading"><h2 id="public-audit-title">{t("Audit and record history")}</h2><p>{t("Investigate discrepancies in finances, student records and staff assignments. Trace changes from device to server.")}</p></div>
   <figure className="ps-audit-figure">
    <div className="ps-audit-selector" role="group" aria-label={t("Choose an audit example")}>{tr(auditExamples.map(e=><button key={e.id} type="button" aria-pressed={selected===e.id} onClick={()=>setSelected(e.id)}>{tr(e.label)}</button>))}</div>
    <label className="ps-audit-mobile-selector"><span>{t("Explore an audit example")}</span><select aria-label={t("Choose an audit example")} value={selected} onChange={e=>setSelected(e.target.value as typeof selected)}>{tr(auditExamples.map(item=><option key={item.id} value={item.id}>{tr(item.label)}</option>))}</select></label>
    <figcaption className="ps-audit-caption" aria-live="polite"><p>{tr(example.description)}</p><small>{t("Interactive demo · Fictional records")}{tr(["reconciliation","history","cashbook"].includes(selected)&&<><br/><FinanceCurrencyNote fx={fx}/></>)}</small></figcaption>
    <div className="ps-audit-preview"><AccountabilityDemo key={selected} view={selected} fx={fx}/></div>
   </figure>
   <details className="ps-disclosure"><summary>{t("What the audit history can verify")}</summary><p>{t("Finance reconciliation flags possible duplicate references, missing links and currency differences. Retained audit events distinguish accepted and rejected changes and can include the submitter, role, before-and-after values and correction reasons. Authorised staff can export evidence for branch-scoped review.")}</p><p>{t("Existing records retain available creation and modification times, device references and revision numbers. Server-confirmed events are recorded from feature activation; missing earlier edits and author identities cannot be reconstructed. Pending device revisions are not a complete offline edit history, and device clocks can differ from server time. Student and teacher audit is restricted to authorised branch administrators; finance audit is available to authorised branch administrators and accountants. Findings require review and do not replace an external accounting audit.")}</p></details>
  </div>
 </section>;
}

const schoolQuestions=[
 {title:"What if our internet connection is unreliable?",answer:"After initial online setup, supported workflows such as score entry save locally and synchronise when connectivity returns. A new device, remote downloads and some services still need internet. Download only the classes or records you need first; interrupted initial downloads can resume."},
 {title:"How do we get help or train new staff?",answer:"Open Hub → Help & Support from your signed-in workspace. Find published instructions, role-specific tutorials, videos and downloadable resources where available. Use Hub messaging to ask Eleeveon Support a question or send a file. Your school can introduce staff to their own workspace rather than training everyone on the entire system."},
 {title:"How do we move from paper or Excel?",answer:"Start with your school and branches, classes, subjects, students and staff. Review existing records and available import options with Eleeveon Support before moving data. You can introduce staff to the system in stages and retain your original records while checking the new setup."},
 {title:"Who can access student, teacher and financial records?",answer:"Owner, Branch Admin, Accountant and Teacher are the four staff portals in the current public offering. Staff sign in with individual accounts and assigned roles; teachers work with assigned classes and subjects and accountants with authorised finance records. The school controls access. Student and parent portals are not part of the current public offering."},
 {title:"Can our annexes or branches use one package?",answer:"Yes, within the selected package’s published school and branch limits. Use one account for your school and its campuses, with branch-specific access and records. Choose the combined number of students you will enrol in Eleeveon across all participating campuses, because the student allowance is shared across that account."},
 {title:"Can we start with only part of our school?",answer:"Yes. In branch setup, choose the academic structure that covers your school, such as KG + Primary + JHS or the full KG + Primary + JHS + SHS option in Ghana. This prepares classes, subjects and assessment settings, not student enrolments. Start with the classes or departments you can afford to manage, within your purchased student places. When you are ready to include more students, increase the account’s allowance through the available package options before enrolling them."},
 {title:"How is the price worked out, and what if we grow?",answer:"Standard pricing calculates the subscription for the student count you select. Growth packages let you reserve one of the published capacity ranges; each card compares its price with Standard at the same reserved allowance and billing period, and shows the difference as your saving. Prices are confirmed by the server, and paid student places activate only after verified payment."},
 {title:"Can we use our own logo, colours and designs?",answer:"Yes. Use your school logo, branding and student or staff photos. Choose system templates or import compatible layouts and backgrounds. Customise borders, ornamental details, Adinkra motifs with their meanings, and typography. Reports, IDs, certificates and examination papers can be prepared for batches; printing and physical production are separate."},
 {title:"Will our records and teaching resources stay with the school?",answer:"Cloud-synchronised records belong to the school account, not one device or teacher. Keep question banks, lesson notes and other documents organised by class and subject across terms. Check that changes are synchronised before replacing a device, export supported records, and review your Cloud backup and restoration options with support."},
 {title:"What happens if a teacher leaves or a device is lost?",answer:"Use the authorised school administration tools to review and remove the departing staff member’s access. Sign in on a replacement device and recover records already synchronised to the school account. Changes that never reached the server may still be on the original device; contact support if a device is lost."},
 {title:"Can we try Eleeveon before paying?",answer:"When a free trial is published, the pricing section shows the available trial and its limits. Registration is subject to eligibility. You can also choose a published paid subscription directly. The server confirms the price before payment; submitting a form or generating a quotation is not a charge."},
 {title:"What happens when our subscription needs renewing?",answer:"Review your package, renewal date and the published billing period in your Owner workspace. If the subscription expires or you want to change package or stop using the service, check the applicable access and retention terms with support. Export supported records in advance if needed."},
 {title:"What if we need to investigate a mistake or payment dispute?",answer:"Use Finance, Students and Teachers audit views to review available record changes, retained device dates and server-confirmed events. Finance reconciliation and cashbook tools help authorised users investigate differences. Audit evidence supports your investigation; it does not guarantee every historical edit is recoverable."},
] as const;

function ConfidenceStory(){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <section className="ps-section ps-confidence" id="confidence" aria-labelledby="public-confidence-title">
  <div className="ps-wrap">
   <div className="ps-section-intro"><h2 id="public-confidence-title">{t("Help and support")}</h2><p>{t("Get support in Eleeveon Hub and find answers to common school concerns.")}</p></div>
   <div className="ps-support-hub">
    <div><h3>{t("Talk to us in Eleeveon Hub")}</h3><p>{t("Message support, share files and follow your conversations without leaving your workspace.")}</p></div>
    <div><h3>{t("Training and tutorials")}</h3><p>{t("Role-based instructions, published videos and downloadable resources in Help & Support.")}</p></div>
    <div className="ps-support-actions"><a className="ps-secondary" href="/login">{t("Sign in to Hub ")}<span aria-hidden="true">↗</span></a><a className="ps-support-contact" href="mailto:schools@eleeveon.com">{t("schools@eleeveon.com")}</a></div>
   </div>
   <div className="ps-faq" aria-label={t("Frequently asked questions")}>
    {tr(schoolQuestions.map(q=><details key={q.title} className="ps-faq-item"><summary>{tr(q.title)}</summary><p>{tr(q.answer)}</p></details>))}
   </div>
  </div>
 </section>;
}

const languageDetails:Record<WakProfileId,string>={
 wak2:"General Ghanaian Latin letters, such as ɛ, ɔ, ŋ, ɖ, ƒ, ɣ, ɩ, ʋ and ʒ.",
 wak1:"Ghanaian tone and nasal vowel marks.",
 wak3:"French letters and accents.",
 wak4:"Hooked and related letters such as ɓ, ɗ, ƙ and ƴ, with tone marks.",
 wak5:"Yoruba and Igbo letters such as ẹ, ọ, ṣ, ị, ụ and ṅ, with tone marks.",
 wak6:"Shared Latin letters such as ɛ, ɔ, ŋ, ɲ, ñ, ɓ, ɗ and ƴ, with accents.",
 wak7:"Portuguese and Creole letters and accents, such as ã, õ, ê and ç.",
};
function FutureWorkspaces({country}:{country:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const region=WEST_AFRICA[country];
 const profiles=recommendedWakProfiles(country);
 const languageExamples=country==="GH"?"Hausa, Twi, Ga, Ewe and other local languages":country==="NG"?"Hausa, Yoruba, Igbo, Fulfulde and other local languages":"local languages";
 return <>
  <section className="ps-section ps-retention" id="documents" aria-labelledby="public-documents-title">
   <div className="ps-wrap">
    <div className="ps-section-intro ps-retention-intro">
     <h2 id="public-documents-title">{t("Documents and teaching resources")}</h2>
     <p>{t("Create school-branded educational documents and organise teaching resources by class and subject so staff can build on previous work.")}</p>
    </div>
    <div className="ps-document-types">
     <article><h3>{t("Test papers & question banks")}</h3><p>{t("Reuse questions, paper versions and marking schemes.")}</p></article>
     <article><h3>{t("Lesson notes")}</h3><p>{t("Edit and duplicate plans across classes and terms.")}</p></article>
     <article><h3>{t("Teaching materials")}</h3><p>{t("Keep worksheets, PDFs, Word files, presentations, links, audio and video together.")}</p></article>
    </div>
    <div className="ps-exam-layout"><div className="ps-section-copy"><h3>{t("Custom examination formats")}</h3><p>{t("Start with plain paper, then apply an editable cover or heading in the workspace.")}</p><ul className="ps-benefits"><li>{t("School, BECE-, WASSCE- and international-style practice formats.")}</li><li>{t("Candidate details, index boxes, mark tables and instructions.")}</li><li>{t("Objectives, columns, dividers and six answer-sheet shapes.")}</li><li>{t("Personalised batch answer sheets and record barcodes.")}</li><li>{t("Page settings, footers, numbering, Word & PDF export.")}</li></ul><p className="ps-quiet">{t("Barcodes support record lookup, not automatic marking.")}</p><p className="ps-quiet">{t("Original practice-paper designs. Not official examination board stationery or endorsed by any examination board.")}</p></div><figure className="ps-finance-figure"><SampleExamination/><figcaption>{t("Actual document templates rendered from the application.")}</figcaption></figure></div>
   </div>
  </section>
  <section className="ps-section ps-language" id="language" aria-labelledby="public-language-title">
   <div className="ps-wrap ps-language-grid">
    <div className="ps-section-copy">
     <h2 id="public-language-title">{t("Language keyboards")}</h2>
     <p>{t("Preparing questions and teaching materials in ")}{tr(languageExamples)}{t(", or French, can mean searching for missing letters and copying accents one by one.")}</p>
     <div className="ps-language-solution">
      <h3>{t("Daregine WAK, built into your workspace.")}</h3>
      <p>{t("Type special letters, tone marks and accents directly in test papers, question banks and lesson notes. Less copying, more time teaching.")}</p>
     </div>
     <div className="ps-country-context"><CountryFlag country={country}/><span>{tr(new Intl.DisplayNames([locale],{type:"region"}).of(country)||region.name)}{t(" · Recommended layouts")}</span></div>
     <details className="ps-disclosure ps-language-details">
      <summary>{t("Language coverage & keyboard layouts")}</summary>
      <div className="ps-language-details-body">
       <p>{tr(region.languages)} </p>
       <ul>{tr(profiles.map(id=><li key={id}><strong>{tr(WAK_PROFILES[id].name)}:</strong> {tr(languageDetails[id])}</li>))}</ul>
       <p>{t("All seven Latin-script layouts are selectable. They support character entry, not every orthography or a translated interface. Use your device’s keyboard for other characters and writing systems. Standalone keyboard development is planned.")}</p>
      </div>
     </details>
    </div>
    <figure className="ps-language-figure">
     <WakKeyboardShowcase country={country} key={country}/>
     <figcaption>{t("Try the actual keyboard. Switch layouts or open all seven in More. Practice text is not saved. Available in supported Eleeveon document editors.")}</figcaption>
    </figure>
   </div>
  </section>
 </>;
}

export function PremiumHero({color="#245b9b"}:{color?:string}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 return <section className="ps-hero ps-wrap" aria-labelledby="public-hero-title">
  <div className="ps-hero-copy">
   <p className="ps-product-label"><span aria-hidden="true"/>{t(" Eleeveon Schools Cloud")}</p>
   <h1 id="public-hero-title">{t("Your school.")}<br/>{t("Your standards.")}<br/><span>{t("Your signature.")}</span></h1>
   <p>{t("School management and educational document production in one platform. Eleeveon helps schools operate more efficiently, present themselves more professionally, protect their revenue and create additional value for families.")}</p>
   <div className="ps-actions"><a className="ps-primary" href="#pricing">{t("Explore Cloud plans ")}<span aria-hidden="true">↗</span></a><a className="ps-secondary" href="#growth">{t("See the value for your school ")}<span aria-hidden="true">↓</span></a></div>
   <div className="ps-hero-proof"><span>{t("Premium school branding")}</span><span>{t("Focused teacher workspaces")}</span><span>{t("Offline-capable essentials")}</span></div>
  </div>
  <figure className="ps-hero-figure">
   <div className="ps-hero-art">
    <div className="ps-hero-paper"><SampleReport eager color={color}/></div>
    <div className="ps-hero-id"><SampleIdentity color={color}/></div>
    
   </div>
   <figcaption>{t("Actual Eleeveon report and identity card templates · Fictional data.")}</figcaption>
  </figure>
 </section>;
}
export default function PremiumSchoolsShowcase({color,setColor,country=DEFAULT_COUNTRY}:{color:string;setColor:(value:string)=>void;country?:RegionCountry}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

 const [kind,setKind]=useState<string>(showcasePreviews[0].id);
 const financeCurrency=useFinanceExampleCurrency(country);

 const [rotation,setRotation]=useState(0);
 const selectPreview=(next:string)=>{setKind(next);setRotation(0);};
 const currentPreviewIndex=showcasePreviews.findIndex(item=>item.id===kind);
 const cyclePreview=(step:number)=>selectPreview(showcasePreviews[(currentPreviewIndex+step+showcasePreviews.length)%showcasePreviews.length].id);
 return <div className="ps-showcase">
  <GrowthStory country={country}/>
  <section className="ps-section ps-reports" id="capabilities" aria-labelledby="public-report-title">
   <div className="ps-wrap ps-report-layout">
    <div className="ps-section-copy">
     <h2 id="public-report-title">{t("Student reports and assessment results")}</h2>
     <p>{t("Present student progress with professional, school-branded reports.")}</p>
     <ul className="ps-benefits"><li>{t("Continuous assessments, speed tests, entrance exams, midterms, mocks and custom assessments.")}</li><li>{t("More than 10 report templates, including BECE- and WASSCE-inspired results.")}</li><li>{t("Class and subject broadsheets.")}</li><li>{t("School colours, logo, student photos, grading, remarks, positions, totals and other configurable document options.")}</li><li>{t("Daily and term-based attendance and teacher remarks.")}</li></ul>
     <div className="ps-preview-controls" aria-label={t("Report sample")}>
      <p>{t("Import a compatible design or create your own template.")}</p><span className="ps-control-label">{t("Explore sample designs")}</span>
      <div className="ps-report-navigation"><select aria-label={t("Choose report template")} value={kind} onChange={e=>selectPreview(e.target.value)} style={{maxWidth:"100%",minWidth:0,font:"inherit",padding:"8px",borderRadius:8}}>{tr(showcasePreviews.map(d=><option key={d.id} value={d.id}>{tr(d.label)}</option>))}</select><button type="button" onClick={()=>cyclePreview(1+Math.floor(Math.random()*(showcasePreviews.length-1)))} aria-label={t("Shuffle report template")}>{t("Shuffle")}</button></div>
      <ShowcaseColourPicker value={color} onChange={setColor}/><PreviewShade color={color}/>
     </div>
    </div>
    <figure className="ps-report-figure">
     <div className="ps-preview-stage"><SampleReport kind={kind} color={color} rotation={rotation}/></div>
     <div className="ps-report-navigation" aria-label={t("Report preview controls")}>
       <button type="button" onClick={()=>cyclePreview(-1)} aria-label={t("Previous report template")}>←</button>
       <span aria-live="polite">{tr(showcasePreviews[currentPreviewIndex].label)}</span>
       <button type="button" onClick={()=>cyclePreview(1)} aria-label={t("Next report template")}>→</button>
       <button type="button" onClick={()=>setRotation(value=>(value+90)%360)} aria-label={t("Rotate preview clockwise")}>{t("↻ Rotate")}</button>
     </div>
     <figcaption>{t("Actual Eleeveon templates · Fictional sample data.")}</figcaption>
    </figure>
   </div>
  </section>
  <section className="ps-section ps-wrap ps-workspace" id="workspaces" aria-labelledby="public-workspace-title">
   <figure className="ps-phone-figure"><div className="ps-phone-stage"><SampleWorkspace color={color}/></div><figcaption>{t("Illustrative mobile score-entry view.")}</figcaption></figure>
   <div className="ps-section-copy">
    <h2 id="public-workspace-title">{t("Staff portals")}</h2>
    <p>{t("Four focused staff portals: Owner, Branch Admin, Accountant and Teacher.")}</p>
    <div className="ps-role-list"><div><strong>{t("Owner")}</strong><span>{t("School and branch oversight, access and subscription")}</span></div><div><strong>{t("Branch Admin")}</strong><span>{t("Students, teachers, reports, finance and setup")}</span></div><div><strong>{t("Accountant")}</strong><span>{t("Fees, income, expenses and finance audit")}</span></div><div><strong>{t("Teacher")}</strong><span>{t("Assigned classes, subjects, assessments and documents")}</span></div></div><div className="ps-workspace-features"><span>{t("Desktop & mobile")}</span><span>{t("Light & dark themes")}</span><span>{t("Branch colours")}</span><span>{t("Offline-capable essentials")}</span><span>{t("Eleeveon Hub")}</span></div>
   </div>
  </section>
  <section className="ps-section ps-essentials" id="essentials" aria-labelledby="public-essentials-title">
   <div className="ps-wrap">
    <div className="ps-section-intro"><h2 id="public-essentials-title">{t("Identity cards and certificates")}</h2><p>{t("Design once, reuse student and staff records, and issue in batches.")}</p></div>
    <div className="ps-essential-grid">
     <article className="ps-essential-card"><div className="ps-essential-art ps-identity-art"><SampleIdentity allowFlip color={color}/></div><div className="ps-essential-copy"><h3>{t("Identity cards")}</h3><p>{t("Populate both sides from school records and photos. Use QR verification and optional Code 128 barcodes; scan with a camera, saved image or compatible barcode reader.")}</p><p className="ps-quiet">{t("Actual template · Demo codes only.")}</p></div></article>
     <article className="ps-essential-card"><div className="ps-essential-art"><SampleCertificate key={country} country={country} color={color} setColor={setColor}/></div><div className="ps-essential-copy"><h3>{t("Certificates and awards")}</h3><p>{t("Customise graduation certificates, awards and testimonials. Explore ornament collections with meanings, royal scrolls, Art Deco borders and typography.")}</p><p>{t("Choose your colours, fonts and border styles, or import your own design background. Design once and personalise certificates from school records.")}</p><p>{t("Issue individually or in batches, filter recipients by assessment results, and verify certificates by QR or look them up by barcode.")}</p><details className="ps-certificate-details"><summary>{t("Customisation options")}</summary><ul><li>{t("Choose motifs by name or meaning from ornamental, botanical, geometric and cultural collections.")}</li><li>{t("Place motifs on individual corners, edges or all around; alternate symbols, adjust size, gap, thickness, colours, opacity and rotation, or use a watermark.")}</li><li>{t("Change fonts, letter spacing, alignment and text styling. Import your own background, add the school logo and save reusable templates.")}</li></ul></details><p className="ps-quiet">{t("Actual system templates and customisation examples · Fictional recipients and demo codes.")}</p></div></article>
    </div>
   </div>
  </section>
  <FinanceStory color={color} setColor={setColor} fx={financeCurrency}/>
  <FinanceAuditStory fx={financeCurrency}/>
  <FutureWorkspaces country={country}/>
  <ConfidenceStory/>
 </div>;
}
