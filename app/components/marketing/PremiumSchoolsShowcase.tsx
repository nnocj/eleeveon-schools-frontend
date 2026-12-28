"use client";

import {useState} from "react";
import SchoolsBrandMark from "../branding/SchoolsBrandMark";
import "./premium-schools.css";
import AccountabilityDemo from "./AccountabilityDemo";
import ShowcaseColourPicker from "./ShowcaseColourPicker";
import WakKeyboardShowcase from "./WakKeyboardShowcase";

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
const previewUrl=(id:string,color:string)=>"/marketing/protected-previews/"+id+"-"+previewShade(color)+".webp?v="+(showcasePreviews.some(item=>item.id===id)&&!id.startsWith("school_")&&!id.endsWith("-broadsheet")?"9.1":"8.1");
function PreviewShade({color}:{color:string}){
 const shade=previewShade(color);return color.toLowerCase()==="#"+shade?null:<small className="ps-quiet" style={{display:"block",marginTop:5}}>Image preview uses the nearest prepared school shade (#{shade}).</small>;
}
function SampleReport({kind="classic_formal",eager=false,rotation=0,color="#245b9b"}:{kind?:string;eager?:boolean;rotation?:number;color?:string}) {
 const preview=showcasePreviews.find(item=>item.id===kind)||showcasePreviews[0];
 const sideways=rotation%180!==0,viewWidth=sideways?preview.height:preview.width,viewHeight=sideways?preview.width:preview.height;
 return <div className={`ps-real-report ps-protected-document ${viewWidth>viewHeight?"ps-real-report-landscape":""}`} style={{aspectRatio:`${viewWidth} / ${viewHeight}`}} onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}>
  <img src={previewUrl(preview.id,color)} alt={preview.label+" — actual Eleeveon template with fictional school and student data"} width={preview.width} height={preview.height} loading={eager?"eager":"lazy"} decoding="async" draggable={false} style={{width:`${preview.width/viewWidth*100}%`,maxWidth:"none",transform:`translate(-50%, -50%) rotate(${rotation}deg)`}}/>
 </div>;
}
function SampleIdentity({allowFlip=false,color="#245b9b"}:{allowFlip?:boolean;color?:string}){
 type Side="front"|"back-barcode"|"back";
 const [side,setSide]=useState<Side|"both">(allowFlip?"both":"front");
 const frame=(view:Side)=>{
  const barcode=view==="back-barcode",src=barcode?"/marketing/protected-previews/identity-back-barcode-"+previewShade(color)+".webp?v=14.1":previewUrl("identity-"+view,color);
  return <div key={view} className="ps-actual-identity-frame ps-protected-document" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={src} alt={"Eleeveon sample identity card — "+(barcode?"barcode on back":view==="front"?"QR code on front":"standard back")+", fictional student"} draggable={false} width={380} height={240}/></div>;
 };
 return <div className="ps-actual-identity">{side==="both"?<div className="ps-identity-stack">{frame("front")}{frame("back-barcode")}</div>:frame(side)}{allowFlip&&<div className="ps-code-options" role="group" aria-label="Identity card preview">{([["both","Both sides"],["front","QR front"],["back-barcode","Barcode back"],["back","Standard back"]] as const).map(([id,label])=><button key={id} type="button" className="ps-identity-flip" aria-pressed={side===id} onClick={()=>setSide(id)}>{label}</button>)}</div>}</div>;
}
const certificateShowcase=[
 {id:"adinkra-achievement",label:"Adinkra · Achievement",custom:true},
 {id:"royal-graduation",label:"Royal ornamental · Graduation",custom:true},
 {id:"deco-appreciation",label:"Art Deco · Appreciation",custom:true},
 {id:"achievement",label:"Achievement",custom:false},
 {id:"graduation",label:"Graduation",custom:false},
 {id:"testimonial",label:"Testimonial",custom:false},
 {id:"participation",label:"Participation",custom:false},
 {id:"completion",label:"Completion",custom:false},
 {id:"appreciation",label:"Appreciation",custom:false},
] as const;
function SampleCertificate({color,setColor}:{color:string;setColor:(value:string)=>void}){
 const [kind,setKind]=useState<string>(certificateShowcase[0].id),[barcode,setBarcode]=useState(true),[rotation,setRotation]=useState(0);
 const index=Math.max(0,certificateShowcase.findIndex(item=>item.id===kind)),item=certificateShowcase[index];
 const changeDesign=(id:string)=>{setKind(id);setRotation(0);};
 const move=(direction:number)=>changeDesign(certificateShowcase[(index+direction+certificateShowcase.length)%certificateShowcase.length].id);
 const src="/marketing/protected-previews/certificate-"+item.id+(barcode?"-barcode":"")+"-"+previewShade(color)+".webp?v=17.1";
 const sideways=rotation%180!==0,w=sideways?636:900,h=sideways?900:636;
 return <div className="ps-certificate-gallery">
  <div className="ps-certificate-stage"><div className="ps-real-report ps-protected-document ps-certificate-raster" style={{aspectRatio:w+" / "+h,width:sideways?"min(100%, 320px)":"100%"}} onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={src} alt={item.label+" — "+(item.custom?"Customised Eleeveon certificate example":"Actual Eleeveon certificate template")+", fictional recipient, "+(barcode?"QR and barcode":"QR only")} width={900} height={636} draggable={false} loading="lazy" decoding="async" style={{width:900/w*100+"%",maxWidth:"none",transform:"translate(-50%, -50%) rotate("+rotation+"deg)"}}/></div></div>
  <div className="ps-certificate-nav" aria-label="Certificate design controls"><button type="button" aria-label="Previous certificate design" onClick={()=>move(-1)}>‹</button><select aria-label="Choose certificate sample" value={item.id} onChange={e=>changeDesign(e.target.value)}>{certificateShowcase.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select><button type="button" aria-label="Next certificate design" onClick={()=>move(1)}>›</button></div>
  <div className="ps-report-navigation ps-certificate-options"><ShowcaseColourPicker value={color} onChange={setColor}/><button type="button" onClick={()=>setRotation(value=>(value+90)%360)} aria-label="Rotate certificate preview clockwise">↻ Rotate</button><span className="ps-certificate-counter" aria-live="polite">{index+1} / {certificateShowcase.length}</span></div>
  <div className="ps-code-options ps-certificate-code-options" role="group" aria-label="Certificate code preview"><button type="button" className="ps-identity-flip" aria-pressed={barcode} onClick={()=>setBarcode(true)}>QR + barcode</button><button type="button" className="ps-identity-flip" aria-pressed={!barcode} onClick={()=>setBarcode(false)}>QR only</button></div>
  {item.id==="adinkra-achievement"&&<p className="ps-certificate-meaning">Adinkrahene: leadership and greatness · Sankofa: learn from the past.</p>}
  <PreviewShade color={color}/>
 </div>;
}
function SampleWorkspace({color}:{color:string}){
 const [appearance,setAppearance]=useState<"dark"|"light">("dark");
 return <div className={`ps-phone ${appearance==="light"?"ps-phone-light":""}`} style={{"--ps-demo-color":color} as React.CSSProperties}>
  <div className="ps-phone-top"><SchoolsBrandMark size={32}/><div><strong>Eleeveon Schools</strong><small>Main Campus</small></div><span className="ps-online" aria-label="Online"/></div>
  <div className="ps-phone-toolbar"><strong>Enter Scores</strong><span aria-hidden="true">＋</span><span aria-hidden="true">☷</span></div>
  <div className="ps-phone-card"><div className="ps-class-icon" aria-hidden="true">B7</div><div><strong>Basic 7</strong><small>Class subjects</small><small>Ready for assessment</small></div><span aria-hidden="true">›</span></div>
  <div className="ps-phone-card"><div className="ps-class-icon" aria-hidden="true">B8</div><div><strong>Basic 8</strong><small>Class subjects</small><small>Ready for assessment</small></div><span aria-hidden="true">›</span></div>
  <div className="ps-phone-bottom"><span>Sample workspace</span><button type="button" onClick={()=>setAppearance(a=>a==="light"?"dark":"light")} aria-label={appearance==="dark"?"Preview light appearance":"Preview dark appearance"}>{appearance==="dark"?"Light mode":"Dark mode"}</button></div>
 </div>;
}
function SampleNotice({color}:{color:string}){
 return <div className="ps-notice-sample ps-protected-document" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={"/marketing/protected-previews/term-notice-"+previewShade(color)+".webp?v=13"} alt="Actual Eleeveon next-term fees and requirements notice, using fictional school and student details" width={620} height={877} loading="lazy" draggable={false}/></div>;
}
const examShowcase=[
 ["bece_combined","BECE-style · combined"],["bece","BECE-style · essay"],["objective_body","Objective questions · two-column layout"],["paper_barcode","Examination paper · barcode"],["answer_barcode","Personalised answer sheet · barcodes"],["mixed_body","Mixed objectives and theory"],["theory_body","Theory and calculations"],["answer_ellipse","Objective answer sheet · ellipses"],["answer_square","Objective answer sheet · squares"], ["school_heading","School examination · first-page heading"],["bece_objective","BECE-style · objective"],["wassce","WASSCE-style · essay"],["wassce_combined","WASSCE-style · combined"],["wassce_objective","WASSCE-style · objective"],["bece_compact","BECE-style · compact"],["wassce_compact","WASSCE-style · compact"],["international","Cambridge-style · practice"],["international_edexcel","Edexcel-style · practice"],["international_compact","International-style · compact"],["school_letterhead","School letterhead"],["lesson_heading","Lesson notes"]
] as const;
function SampleExamination(){
 const [kind,setKind]=useState<string>("bece_combined");
 const i=Math.max(0,examShowcase.findIndex(row=>row[0]===kind));
 return <div className="ps-exam-demo"><div className="ps-protected-document ps-exam-sheet" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={"/marketing/protected-previews/exam-"+kind+".webp?v="+(kind.endsWith("_barcode")?"14.1":"13b")} alt={examShowcase[i][1]+" — actual Eleeveon document example"} draggable={false} loading="lazy" width={620} height={877}/></div><div className="ps-report-navigation"><button type="button" aria-label="Previous format" onClick={()=>setKind(examShowcase[(i+examShowcase.length-1)%examShowcase.length][0])}>‹</button><select aria-label="Choose examination format" value={kind} onChange={e=>setKind(e.target.value)}>{examShowcase.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select><button type="button" aria-label="Next format" onClick={()=>setKind(examShowcase[(i+1)%examShowcase.length][0])}>›</button></div></div>;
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

// Public, local-only estimates. Work in pesewas for exact currency arithmetic.
const valueDefaults={cards:"300",cardPrice:"50",cardCost:"30",candidates:"40",mockMargin:"10"};
const valueLimit=1_000_000;
function estimateInput(value:string,kind:"count"|"money"|"margin"){
 if(!value.trim())return null;
 const n=Number(value);
 if(!Number.isFinite(n)||n>(valueLimit)||n<(kind==="margin"?-valueLimit:0))return null;
 if(kind==="count")return Number.isInteger(n)?n:null;
 const cents=Math.round(n*100);
 return Math.abs(n*100-cents)<1e-6?cents:null;
}
const estimateMoney=new Intl.NumberFormat("en-GH",{maximumFractionDigits:0});
const estimateMoneyWithPesewas=new Intl.NumberFormat("en-GH",{minimumFractionDigits:2,maximumFractionDigits:2});
function estimateAmount(cents:number|null){
 return cents===null?"—":(cents<0?"−":"")+"GH₵"+(cents%100===0?estimateMoney:estimateMoneyWithPesewas).format(Math.abs(cents)/100);
}
function ValueField({label,value,onChange,kind}:{label:string;value:string;onChange:(v:string)=>void;kind:"count"|"money"|"margin"}){
 const valid=estimateInput(value,kind)!==null;
 return <label className="ps-value-field">
  <span>{label}</span>
  <input type="number" inputMode={kind==="count"?"numeric":"decimal"} step={kind==="count"?1:0.01}
   min={kind==="margin"?-valueLimit:0} max={valueLimit} value={value}
   aria-invalid={!valid} onChange={e=>onChange(e.target.value)}/>
 </label>;
}
function SchoolValueExamples(){
 const [figures,setFigures]=useState({...valueDefaults});
 const update=(field:keyof typeof valueDefaults)=>(value:string)=>setFigures(previous=>({...previous,[field]:value}));
 const cards=estimateInput(figures.cards,"count"),price=estimateInput(figures.cardPrice,"money"),cost=estimateInput(figures.cardCost,"money");
 const candidates=estimateInput(figures.candidates,"count"),margin=estimateInput(figures.mockMargin,"margin");
 const cardProfit=cards===null||price===null||cost===null?null:cards*(price-cost);
 const mockProfit=candidates===null||margin===null?null:candidates*margin;
 const cardChanged=figures.cards!==valueDefaults.cards||figures.cardPrice!==valueDefaults.cardPrice||figures.cardCost!==valueDefaults.cardCost;
 const mockChanged=figures.candidates!==valueDefaults.candidates||figures.mockMargin!==valueDefaults.mockMargin;
 return <div className="ps-school-value-examples" aria-label="Explore illustrative income opportunities">
  <article className="ps-school-value-example" aria-label="Student ID card income estimate">
   <div className="ps-value-example-title"><span>Student ID cards</span><button type="button" disabled={!cardChanged} aria-label="Reset student ID figures" onClick={()=>setFigures(previous=>({...previous,cards:valueDefaults.cards,cardPrice:valueDefaults.cardPrice,cardCost:valueDefaults.cardCost}))}>Reset</button></div>
   <strong aria-live="polite" aria-atomic="true">{estimateAmount(cardProfit)}</strong>
   <p>Estimate margins when issuing new ID cards, renewing expired cards or replacing lost cards.</p>
   <div className="ps-value-example-fields">
    <ValueField label="Number of cards" value={figures.cards} onChange={update("cards")} kind="count"/>
    <ValueField label="Price per card (GH₵)" value={figures.cardPrice} onChange={update("cardPrice")} kind="money"/>
    <ValueField label="Printing per card (GH₵)" value={figures.cardCost} onChange={update("cardCost")} kind="money"/>
   </div>
   <small aria-live="polite">{cardProfit===null?"Enter valid figures to estimate.":cardProfit<0?"Illustrative gross loss per issuance":"Illustrative gross profit per issuance"}</small>
  </article>
  <article className="ps-school-value-example" aria-label="Examination and report card income estimate">
   <div className="ps-value-example-title"><span>Mocks, exams &amp; report cards</span><button type="button" disabled={!mockChanged} aria-label="Reset examination and report card figures" onClick={()=>setFigures(previous=>({...previous,candidates:valueDefaults.candidates,mockMargin:valueDefaults.mockMargin}))}>Reset</button></div>
   <strong aria-live="polite" aria-atomic="true">{estimateAmount(mockProfit)}</strong>
   <p>Estimate margins on school-led exams, mock examinations or premium full-colour report cards.</p>
   <div className="ps-value-example-fields">
    <ValueField label="Students or candidates" value={figures.candidates} onChange={update("candidates")} kind="count"/>
    <ValueField label="Margin per student (GH₵)" value={figures.mockMargin} onChange={update("mockMargin")} kind="margin"/>
   </div>
   <small aria-live="polite">{mockProfit===null?"Enter valid figures to estimate.":mockProfit<0?"Illustrative gross loss per term":"Illustrative gross profit per term"}</small>
  </article>
 </div>;
}

function GrowthStory(){
 return <section className="ps-section ps-school-value" id="growth" aria-labelledby="public-school-value-title">
  <div className="ps-wrap">
   <div className="ps-school-value-heading" id="institution">
    <h2 id="public-school-value-title">Earn more. Spend less.<br/><span>Grow your school.</span></h2>
    <p>Turn everyday school management and document production into opportunities to recover costs, generate income and deliver a professional service to families.</p>
   </div>
   <SchoolValueExamples/>
   <div className="ps-school-value-grid" id="school-value">
    {schoolValueGroups.map(group=><article key={group.title} className="ps-school-value-card">
     <h3>{group.title}</h3>
     <ul className="ps-school-value-list">{group.items.map(([title,description])=><li key={title}><strong>{title}</strong><span>{description}</span></li>)}</ul>
    </article>)}
   </div>
   <p className="ps-school-value-note">Examples are illustrative, not guaranteed earnings or recommended charges. Use margins after printing and other direct costs, with appropriate school-approved charges. Printing, materials and other costs are separate from the Eleeveon subscription.</p>
  </div>
 </section>;
}
function FinanceStory({color,setColor}:{color:string;setColor:(v:string)=>void}){
 return <section className="ps-section ps-finance" id="finance" aria-labelledby="public-finance-title">
  <div className="ps-wrap ps-finance-layout"><div className="ps-section-copy">
   <h2 id="public-finance-title">Make every term’s finances clearer.</h2>
   <p>Prepare school-branded notices and track fees from the first charge to the final payment.</p>
   <ul className="ps-benefits"><li>Class-wide and individual term notices, books and requirements.</li><li>Fee balances, payment history and outstanding invoices.</li><li>Income, expenses and focused accountant access.</li><li>Optional invoice barcodes and audit evidence.</li></ul>
   <a className="ps-secondary" href="#finance-audit">Explore finance audit <span aria-hidden="true">→</span></a>
  </div><figure className="ps-finance-figure"><SampleNotice color={color}/><div className="ps-report-navigation"><ShowcaseColourPicker value={color} onChange={setColor}/></div><PreviewShade color={color}/><figcaption>Actual term notice · Sample data.</figcaption></figure></div>
 </section>;
}

const auditExamples=[
 {id:"reconciliation",desktopHeight:511,mobileHeight:903,label:"Reconciliation",title:"Find financial discrepancies.",description:"Compare invoices, receipts and balances; review duplicate references, missing links and currency mismatches without changing the ledger.",alt:"Eleeveon Finance Audit reconciliation showing currency-separated ledger totals and two invoice discrepancy findings"},
 {id:"history",desktopHeight:444,mobileHeight:990,label:"Finance history",title:"Trace financial changes.",description:"See device and server times, submitter, role, device, before-and-after values and correction reasons. Accepted and rejected changes remain separate.",alt:"Eleeveon Finance Audit history showing an invoice update and deleted duplicate expense, with device and server timestamps"},
 {id:"cashbook",desktopHeight:265,mobileHeight:701,label:"Cashbook",title:"Review income and expenditure.",description:"Group fee receipts, other income and expenses by date, currency and payment method. Filter, print or export evidence.",alt:"Eleeveon Finance Audit cashbook with separate columns for fee receipts, other income and expenses by date, currency and payment method"},
 {id:"students",desktopHeight:520,mobileHeight:1055,label:"Student audit",title:"Keep student records accountable.",description:"Review student creation, edits, deletions, restorations and enrolment changes with user and device/server timestamps, without duplicating private contacts or photos.",alt:"Eleeveon Students Audit history showing creation of a fictional student and an enrolment update with separate device and server times"},
 {id:"teachers",desktopHeight:520,mobileHeight:1055,label:"Teacher audit",title:"Trace staff and assignment changes.",description:"Review teacher records, class teacher and subject assignments, with retained field changes and pending versus server-confirmed activity.",alt:"Eleeveon Teachers Audit history showing a fictional teacher creation and subject teacher assignment change"},

] as const;

function FinanceAuditStory(){
 const [selected,setSelected]=useState<(typeof auditExamples)[number]["id"]>("reconciliation");
 const example=auditExamples.find(e=>e.id===selected)??auditExamples[0];
 return <section className="ps-section ps-finance-audit" id="finance-audit" aria-labelledby="public-audit-title">
  <div className="ps-wrap">
   <div className="ps-audit-heading"><div><h2 id="public-audit-title">Accountability where it matters most.</h2><p>Trace changes across Finance, Students and Teachers, with evidence to investigate concerns.</p></div>
   <ul className="ps-benefits"><li>Who submitted a change, what changed, and when.</li><li>Separate device save and server acceptance times.</li><li>Branch-scoped access and exportable audit evidence.</li><li>Read-only finance reconciliation and cashbook review.</li></ul></div>
   <figure className="ps-audit-figure">
    <div className="ps-audit-selector" role="group" aria-label="Choose an audit example">{auditExamples.map(e=><button key={e.id} type="button" aria-pressed={selected===e.id} onClick={()=>setSelected(e.id)}>{e.label}</button>)}</div>
    <div className="ps-audit-preview"><AccountabilityDemo key={selected} view={selected}/></div>
    <figcaption className="ps-audit-caption" aria-live="polite"><div><h3>{example.title}</h3><p>{example.description}</p></div><small>Interactive sample workspace · fictional records only.</small></figcaption>
   </figure>
   <details className="ps-disclosure"><summary>What the audit history can verify</summary><p>Existing records retain available creation and modification times, device references and revision numbers. Server-confirmed events are recorded from feature activation; missing earlier edits and author identities cannot be reconstructed. Pending device revisions are not a complete offline edit history, and device clocks can differ from server time. Student and teacher audit is restricted to authorised branch administrators; finance audit is available to authorised branch administrators and accountants. Findings require review and do not replace an external accounting audit.</p></details>
  </div>
 </section>;
}

const schoolQuestions=[
 {title:"What if our internet connection is unreliable?",answer:"After initial online setup, supported workflows such as score entry save locally and synchronise when connectivity returns. A new device, remote downloads and some services still need internet. Download only the classes or records you need first; interrupted initial downloads can resume."},
 {title:"How do we get help or train new staff?",answer:"Open Hub → Help & Support from your signed-in workspace. Find published instructions, role-specific tutorials, videos and downloadable resources where available. Use Hub messaging to ask Eleeveon Support a question or send a file. Your school can introduce staff to their own workspace rather than training everyone on the entire system."},
 {title:"How do we move from paper or Excel?",answer:"Start with your school and branches, classes, subjects, students and staff. Review existing records and available import options with Eleeveon Support before moving data. You can introduce staff to the system in stages and retain your original records while checking the new setup."},
 {title:"Who can access student, teacher and financial records?",answer:"Owner, Branch Admin, Accountant and Teacher are the four staff portals in the current public offering. Staff sign in with individual accounts and assigned roles; teachers work with assigned classes and subjects and accountants with authorised finance records. The school controls access. Student and parent portals are not part of the current public offering."},
 {title:"Can our annexes or branches use one package?",answer:"Yes, within the selected package’s published school and branch limits. Use one account for your school and its campuses, with branch-specific access and records. Choose the combined student population, including each campus, because the student allowance is shared across that account."},
 {title:"How is the price worked out, and what if we grow?",answer:"Choose a student allowance and available billing period in a pricing card. Student-priced subscriptions use the published rate or tiers and any minimum charge; fixed or trial plans show their configured allowance. For supported paid student-capacity plans, an Owner can review a server-priced increase as the school grows. Access changes only after verified payment."},
 {title:"Can we use our own logo, colours and designs?",answer:"Yes. Use your school logo, branding and student or staff photos. Choose system templates or import compatible layouts and backgrounds. Customise borders, ornamental details, Adinkra motifs with their meanings, and typography. Reports, IDs, certificates and examination papers can be prepared for batches; printing and physical production are separate."},
 {title:"Will our records and teaching resources stay with the school?",answer:"Cloud-synchronised records belong to the school account, not one device or teacher. Keep question banks, lesson notes and other documents organised by class and subject across terms. Check that changes are synchronised before replacing a device, export supported records, and review your Cloud backup and restoration options with support."},
 {title:"What happens if a teacher leaves or a device is lost?",answer:"Use the authorised school administration tools to review and remove the departing staff member’s access. Sign in on a replacement device and recover records already synchronised to the school account. Changes that never reached the server may still be on the original device; contact support if a device is lost."},
 {title:"Can we try Eleeveon before paying?",answer:"When a free trial is published, the pricing section shows the available trial and its limits. Registration is subject to eligibility. You can also choose a published paid subscription directly. The server confirms the price before payment; submitting a form or generating a quotation is not a charge."},
 {title:"What happens when our subscription needs renewing?",answer:"Review your package, renewal date and the published billing period in your Owner workspace. If the subscription expires or you want to change package or stop using the service, check the applicable access and retention terms with support. Export supported records in advance if needed."},
 {title:"What if we need to investigate a mistake or payment dispute?",answer:"Use Finance, Students and Teachers audit views to review available record changes, retained device dates and server-confirmed events. Finance reconciliation and cashbook tools help authorised users investigate differences. Audit evidence supports your investigation; it does not guarantee every historical edit is recoverable."},
] as const;

function ConfidenceStory(){
 return <section className="ps-section ps-confidence" id="confidence" aria-labelledby="public-confidence-title">
  <div className="ps-wrap">
   <div className="ps-section-intro"><h2 id="public-confidence-title">Help at every step.</h2><p>Get support in Eleeveon Hub and find answers to common school concerns.</p></div>
   <div className="ps-support-hub">
    <div><h3>Talk to us in Eleeveon Hub</h3><p>Message support, share files and follow your conversations without leaving your workspace.</p></div>
    <div><h3>Learn at your own pace</h3><p>Role-based instructions, published videos and downloadable resources in Help &amp; Support.</p></div>
    <div className="ps-support-actions"><a className="ps-secondary" href="/login">Sign in to Hub <span aria-hidden="true">↗</span></a><a className="ps-support-contact" href="mailto:schools@eleeveon.com">Contact us before signing up</a></div>
   </div>
   <div className="ps-faq" aria-label="Frequently asked questions">
    {schoolQuestions.map(q=><details key={q.title} className="ps-faq-item"><summary>{q.title}</summary><p>{q.answer}</p></details>)}
   </div>
  </div>
 </section>;
}

function FutureWorkspaces(){
 return <>
  <section className="ps-section ps-retention" id="documents" aria-labelledby="public-documents-title">
   <div className="ps-wrap">
    <div className="ps-section-intro ps-retention-intro">
     <h2 id="public-documents-title">Keep your school’s knowledge with your school.</h2>
     <p>Create school-branded educational documents and organise teaching resources by class and subject so staff can build on previous work.</p>
    </div>
    <div className="ps-document-types">
     <article><h3>Test papers &amp; question banks</h3><p>Reuse questions, paper versions and marking schemes.</p></article>
     <article><h3>Lesson notes</h3><p>Edit and duplicate plans across classes and terms.</p></article>
     <article><h3>Teaching materials</h3><p>Keep worksheets, PDFs, Word files, presentations, links, audio and video together.</p></article>
    </div>
    <div className="ps-exam-layout"><div className="ps-section-copy"><h3>Prepare examinations in your own format.</h3><p>Start with plain paper, then apply an editable cover or heading in the workspace.</p><ul className="ps-benefits"><li>School, BECE-, WASSCE- and international-style practice formats.</li><li>Candidate details, index boxes, mark tables and instructions.</li><li>Objectives, columns, dividers and six answer-sheet shapes.</li><li>Personalised batch answer sheets and record barcodes.</li><li>Page settings, footers, numbering, Word &amp; PDF export.</li></ul><p className="ps-quiet">Barcodes support record lookup, not automatic marking.</p><p className="ps-quiet">Original practice-paper designs. Not official examination board stationery or endorsed by any examination board.</p></div><figure className="ps-finance-figure"><SampleExamination/><figcaption>Actual document templates rendered from the application.</figcaption></figure></div>
   </div>
  </section>
  <section className="ps-section ps-language" id="language" aria-labelledby="public-language-title">
   <div className="ps-wrap ps-language-grid">
    <div className="ps-section-copy">
     <h2 id="public-language-title">Every language belongs in the digital classroom.</h2>
     <p>Daregine WAK brings special alphabet characters, vowel marks and accents into Eleeveon’s document editors.</p>
     <p className="ps-language-community">Akan (Fante and Twi), Dagaare, Dagbani, Dangme, Ewe, Ga, Gonja, Hausa, Kasem, Nzema and many more — every language community is welcome.</p>
     <ul className="ps-benefits"><li>WAK-1: general Ghanaian alphabet, with letters such as ɛ, ɔ, ŋ, ɖ, ƒ, ɣ, ɩ, ʋ and ʒ, plus accent marks.</li><li>WAK-2: tone-focused Ghanaian language layout, with quick access to high, low and nasal vowel marks.</li><li>WAK-3: French letters and accents.</li></ul>
     <p className="ps-quiet">Use your device’s own keyboard for other languages and characters. Dedicated WAK keys vary by layout.</p>
    </div>
    <figure className="ps-language-figure">
     <WakKeyboardShowcase/>
     <figcaption>Try the actual Daregine keyboard: switch between W1, W2 and W3 within the same keyboard. Practice text is not saved. Available in supported Eleeveon document editors; standalone keyboard development is planned.</figcaption>
    </figure>
   </div>
  </section>
 </>;
}

export function PremiumHero({color="#245b9b"}:{color?:string}){
 return <section className="ps-hero ps-wrap" aria-labelledby="public-hero-title">
  <div className="ps-hero-copy">
   <p className="ps-product-label"><span aria-hidden="true"/> Eleeveon Schools Cloud</p>
   <h1 id="public-hero-title">Your school.<br/>Your standards.<br/><span>Your signature.</span></h1>
   <p>School management and educational document production in one platform. Manage people, assessments and finances, and create professional reports, ID cards, certificates and examination papers.</p>
   <div className="ps-actions"><a className="ps-primary" href="#pricing">Explore Cloud plans <span aria-hidden="true">↗</span></a><a className="ps-secondary" href="#growth">See the value for your school <span aria-hidden="true">↓</span></a></div>
   <div className="ps-hero-proof"><span>Premium school branding</span><span>Focused teacher workspaces</span><span>Offline-capable essentials</span></div>
  </div>
  <figure className="ps-hero-figure">
   <div className="ps-hero-art">
    <div className="ps-hero-paper"><SampleReport eager color={color}/></div>
    <div className="ps-hero-id"><SampleIdentity color={color}/></div>
    <div className="ps-art-caption"><SchoolsBrandMark size={26}/> <strong>Made for your school</strong></div>
   </div>
   <figcaption>Actual Eleeveon report and identity card templates · Fictional data.</figcaption>
  </figure>
 </section>;
}
export default function PremiumSchoolsShowcase({color,setColor}:{color:string;setColor:(value:string)=>void}){
 const [kind,setKind]=useState<string>(showcasePreviews[0].id);

 const [rotation,setRotation]=useState(0);
 const selectPreview=(next:string)=>{setKind(next);setRotation(0);};
 const currentPreviewIndex=showcasePreviews.findIndex(item=>item.id===kind);
 const cyclePreview=(step:number)=>selectPreview(showcasePreviews[(currentPreviewIndex+step+showcasePreviews.length)%showcasePreviews.length].id);
 return <div className="ps-showcase">
  <GrowthStory/>
  <section className="ps-section ps-reports" id="capabilities" aria-labelledby="public-report-title">
   <div className="ps-wrap ps-report-layout">
    <div className="ps-section-copy">
     <h2 id="public-report-title">More than a report card.<br/>A lasting impression.</h2>
     <p>Present student progress with professional, school-branded reports.</p>
     <ul className="ps-benefits"><li>Continuous assessments, speed tests, entrance exams, midterms, mocks and custom assessments.</li><li>More than 10 report templates, including BECE- and WASSCE-inspired results.</li><li>Class and subject broadsheets.</li><li>School colours, logo, student photos, grading, remarks, positions, totals and other configurable document options.</li><li>Daily and term-based attendance and teacher remarks.</li></ul>
     <div className="ps-preview-controls" aria-label="Report sample">
      <p>Import a compatible design or create your own template.</p><span className="ps-control-label">Explore sample designs</span>
      <div className="ps-report-navigation"><select aria-label="Choose report template" value={kind} onChange={e=>selectPreview(e.target.value)} style={{maxWidth:"100%",minWidth:0,font:"inherit",padding:"8px",borderRadius:8}}>{showcasePreviews.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select><button type="button" onClick={()=>cyclePreview(1+Math.floor(Math.random()*(showcasePreviews.length-1)))} aria-label="Shuffle report template">Shuffle</button></div>
      <ShowcaseColourPicker value={color} onChange={setColor}/><PreviewShade color={color}/>
     </div>
    </div>
    <figure className="ps-report-figure">
     <div className="ps-preview-stage"><SampleReport kind={kind} color={color} rotation={rotation}/></div>
     <div className="ps-report-navigation" aria-label="Report preview controls">
       <button type="button" onClick={()=>cyclePreview(-1)} aria-label="Previous report template">←</button>
       <span aria-live="polite">{showcasePreviews[currentPreviewIndex].label}</span>
       <button type="button" onClick={()=>cyclePreview(1)} aria-label="Next report template">→</button>
       <button type="button" onClick={()=>setRotation(value=>(value+90)%360)} aria-label="Rotate preview clockwise">↻ Rotate</button>
     </div>
     <figcaption>Actual Eleeveon templates · Fictional sample data.</figcaption>
    </figure>
   </div>
  </section>
  <section className="ps-section ps-wrap ps-workspace" id="workspaces" aria-labelledby="public-workspace-title">
   <figure className="ps-phone-figure"><div className="ps-phone-stage"><SampleWorkspace color={color}/></div><figcaption>Illustrative mobile score-entry view.</figcaption></figure>
   <div className="ps-section-copy">
    <h2 id="public-workspace-title">A workspace for each role.</h2>
    <p>Four focused staff portals: Owner, Branch Admin, Accountant and Teacher.</p>
    <div className="ps-role-list"><div><strong>Owner</strong><span>School and branch oversight, access and subscription</span></div><div><strong>Branch Admin</strong><span>Students, teachers, reports, finance and setup</span></div><div><strong>Accountant</strong><span>Fees, income, expenses and finance audit</span></div><div><strong>Teacher</strong><span>Assigned classes, subjects, assessments and documents</span></div></div><div className="ps-workspace-features"><span>Desktop &amp; mobile</span><span>Light &amp; dark themes</span><span>Branch colours</span><span>Offline-capable essentials</span><span>Eleeveon Hub</span></div>
   </div>
  </section>
  <section className="ps-section ps-essentials" id="essentials" aria-labelledby="public-essentials-title">
   <div className="ps-wrap">
    <div className="ps-section-intro"><h2 id="public-essentials-title">Credentials made easy.</h2><p>Design once, reuse student and staff records, and issue in batches.</p></div>
    <div className="ps-essential-grid">
     <article className="ps-essential-card"><div className="ps-essential-art ps-identity-art"><SampleIdentity allowFlip color={color}/></div><div className="ps-essential-copy"><h3>Identity cards</h3><p>Populate both sides from school records and photos. Use QR verification and optional Code 128 barcodes; scan with a camera, saved image or compatible barcode reader.</p><p className="ps-quiet">Actual template · Demo codes only.</p></div></article>
     <article className="ps-essential-card"><div className="ps-essential-art"><SampleCertificate color={color} setColor={setColor}/></div><div className="ps-essential-copy"><h3>Certificates and awards</h3><p>Make graduation certificates, achievement awards, testimonials and more your own. Explore Adinkra symbols with their meanings, royal scrolls, Art Deco borders and stylish typography.</p><p>Choose your colours, fonts and border styles, or import your own design background. Design once and personalise certificates from school records.</p><p>Issue individually or in batches, filter recipients by assessment results, and verify certificates by QR or look them up by barcode.</p><details className="ps-certificate-details"><summary>Customisation options</summary><ul><li>Choose Adinkra symbols by name or meaning, or select ornamental, floral, geometric and other styles.</li><li>Place motifs on individual corners, edges or all around; alternate symbols, adjust size, gap, thickness, colours, opacity and rotation, or use a watermark.</li><li>Change fonts, letter spacing, alignment and text styling. Import your own background, add the school logo and save reusable templates.</li></ul></details><p className="ps-quiet">Actual system templates and customisation examples · Fictional recipients and demo codes.</p></div></article>
    </div>
   </div>
  </section>
  <FinanceStory color={color} setColor={setColor}/>
  <FinanceAuditStory/>
  <FutureWorkspaces/>
  <ConfidenceStory/>
 </div>;
}
