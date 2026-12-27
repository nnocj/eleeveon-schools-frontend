"use client";

import {useState} from "react";
import SchoolsBrandMark from "../branding/SchoolsBrandMark";
import "./premium-schools.css";
import AccountabilityDemo from "./AccountabilityDemo";
import ShowcaseColourPicker from "./ShowcaseColourPicker";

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
function SampleCertificate({color,setColor}:{color:string;setColor:(value:string)=>void}){
 const [kind,setKind]=useState("achievement"),[barcode,setBarcode]=useState(true);
 const src=barcode?"/marketing/protected-previews/certificate-"+kind+"-barcode-"+previewShade(color)+".webp?v=14.1":previewUrl("certificate-"+kind,color);
 return <div style={{width:"100%",minWidth:0}}><div className="ps-protected-document" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={src} alt={"Eleeveon sample "+kind+" certificate, "+(barcode?"QR code and barcode":"QR code only")+", fictional recipient"} width={1123} height={794} draggable={false} loading="lazy" style={{display:"block",width:"100%",height:"auto",borderRadius:3}}/></div><div className="ps-report-navigation"><select aria-label="Choose certificate sample" value={kind} onChange={e=>setKind(e.target.value)}><option value="achievement">Achievement</option><option value="graduation">Graduation</option><option value="testimonial">Testimonial</option></select><ShowcaseColourPicker value={color} onChange={setColor}/></div><div className="ps-code-options ps-certificate-code-options" role="group" aria-label="Certificate code preview"><button type="button" className="ps-identity-flip" aria-pressed={barcode} onClick={()=>setBarcode(true)}>QR + barcode</button><button type="button" className="ps-identity-flip" aria-pressed={!barcode} onClick={()=>setBarcode(false)}>QR only</button></div><PreviewShade color={color}/></div>;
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
 ["bece","BECE-style · essay"],["objective_body","Objective questions · two-column layout"],["paper_barcode","Examination paper · barcode"],["answer_barcode","Personalised answer sheet · barcodes"],["mixed_body","Mixed objectives and theory"],["theory_body","Theory and calculations"],["answer_ellipse","Objective answer sheet · ellipses"],["answer_square","Objective answer sheet · squares"], ["school_heading","School examination · first-page heading"],["bece_combined","BECE-style · combined"],["bece_objective","BECE-style · objective"],["wassce","WASSCE-style · essay"],["wassce_combined","WASSCE-style · combined"],["wassce_objective","WASSCE-style · objective"],["bece_compact","BECE-style · compact"],["wassce_compact","WASSCE-style · compact"],["international","Cambridge-style · practice"],["international_edexcel","Edexcel-style · practice"],["international_compact","International-style · compact"],["school_letterhead","School letterhead"],["lesson_heading","Lesson notes"]
] as const;
function SampleExamination(){
 const [kind,setKind]=useState<string>("bece");
 const i=Math.max(0,examShowcase.findIndex(row=>row[0]===kind));
 return <div className="ps-exam-demo"><div className="ps-protected-document ps-exam-sheet" onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}><img src={"/marketing/protected-previews/exam-"+kind+".webp?v="+(kind.endsWith("_barcode")?"14.1":"13b")} alt={examShowcase[i][1]+" — actual Eleeveon document example"} draggable={false} loading="lazy" width={620} height={877}/></div><div className="ps-report-navigation"><button type="button" aria-label="Previous format" onClick={()=>setKind(examShowcase[(i+examShowcase.length-1)%examShowcase.length][0])}>‹</button><select aria-label="Choose examination format" value={kind} onChange={e=>setKind(e.target.value)}>{examShowcase.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select><button type="button" aria-label="Next format" onClick={()=>setKind(examShowcase[(i+1)%examShowcase.length][0])}>›</button></div></div>;
}
const schoolValueGroups = [
 {
  title:"Reduce operating costs",
  items:[
   ["Student and staff ID cards","Reuse existing profiles, photos and branding instead of paying for each card to be laid out separately."],
   ["Certificates and awards","Personalise graduation certificates, testimonials and awards in batches to reduce individual design costs."],
   ["Examinations and answer sheets","Prepare school-branded papers, objectives, answer sheets and marking schemes without repeated typesetting."],
   ["Reports and administrative documents","Generate reports, broadsheets and notices from school records rather than repeatedly entering and formatting data."],
   ["Teaching resources and staff time","Reuse question banks, lesson notes and materials across terms; reduce avoidable administrative work."],
  ],
 },
 {
  title:"Recover and protect revenue",
  items:[
   ["Outstanding school fees","Use clear term notices and student fee balances to follow up on money already owed."],
   ["Payment records","Keep receipts and payment histories connected to students and invoices to investigate payment queries."],
   ["Financial discrepancies","Review reconciliation findings, duplicate references and recorded balances before small inconsistencies become larger problems."],
   ["Accountability","Review accepted changes and pending device revisions in Finance, Students and Teachers to support investigations."],
   ["Reliable operations","Continue supported work during internet interruptions and help avoid repeated work after connectivity returns."],
  ],
 },
 {
  title:"Create growth opportunities",
  items:[
   ["New admissions","Present a professional school identity to prospective families through branded reports, IDs and examination samples."],
   ["Student retention","Build parent confidence through consistent reporting, clearer fee communication and accessible records."],
   ["Credential services","Manage replacement cards and certificate reissues efficiently, with transparent, appropriate production charges where applicable."],
   ["Revision and enrichment resources","Build school-owned mock papers and worksheets to support revision and enrichment programmes."],
   ["Additional classes and branches","Reuse templates, records and standard working processes as your institution expands."],
  ],
 },
] as const;

function SchoolValueStory(){
 return <section className="ps-section ps-school-value" id="school-value" aria-labelledby="public-school-value-title">
  <div className="ps-wrap">
   <div className="ps-school-value-heading">
    <h2 id="public-school-value-title">Save money. Protect revenue.<br/><span>Grow your school.</span></h2>
    <p>Get more value from the records and work your school already has. Eleeveon connects everyday school operations to practical opportunities for savings, better collections and sustainable growth.</p>
   </div>
   <div className="ps-school-value-grid">
    {schoolValueGroups.map(group=><article key={group.title} className="ps-school-value-card">
     <h3>{group.title}</h3>
     <ul className="ps-school-value-list">{group.items.map(([title,description])=><li key={title}><strong>{title}</strong><span>{description}</span></li>)}</ul>
    </article>)}
   </div>
   <p className="ps-school-value-note">Actual financial benefits depend on your school’s costs, adoption and collection practices. Printing and materials remain separate; additional admissions and revenue are opportunities, not guaranteed results.</p>
  </div>
 </section>;
}
function FinanceStory({color,setColor}:{color:string;setColor:(v:string)=>void}){
 return <section className="ps-section ps-finance" id="finance" aria-labelledby="public-finance-title"><div className="ps-wrap ps-finance-layout"><div className="ps-section-copy"><h2 id="public-finance-title">Make every term’s finances clearer.</h2><p>Prepare next-term fees, books and requirements with a school-branded notice. Give parents a clear account of upcoming charges and any recorded outstanding balance.</p><ul className="ps-benefits"><li>Class-wide and individual student notices.</li><li>Fee tracking, payment history and outstanding invoice balances.</li><li>Optional invoice barcodes on custom term notices for quick record lookup.</li><li>Record income and expenses within the finance workspace.</li><li>Give authorised accountants focused access to financial operations.</li><li>Investigate discrepancies and changes in the finance Audit workspace.</li></ul><div className="ps-finance-links"><a className="ps-secondary" href="#finance-audit">Explore audit and accountability <span aria-hidden="true">→</span></a><a className="ps-secondary" href="/login">Open your workspace <span aria-hidden="true">↗</span></a></div></div><figure className="ps-finance-figure"><SampleNotice color={color}/><div className="ps-report-navigation"><ShowcaseColourPicker value={color} onChange={setColor}/></div><PreviewShade color={color}/><figcaption>Actual term notice template · fictional records and illustrative amounts only.</figcaption></figure></div></section>;
}

const auditExamples=[
 {id:"reconciliation",desktopHeight:511,mobileHeight:903,label:"Reconciliation",title:"Find discrepancies before they become bigger problems.",description:"Compare invoices, receipts and recorded outstanding balances. Review duplicate references, missing links, currency mismatches and other findings without automatically changing the ledger.",alt:"Eleeveon Finance Audit reconciliation showing currency-separated ledger totals and two invoice discrepancy findings"},
 {id:"history",desktopHeight:444,mobileHeight:990,label:"Finance history",title:"Know who submitted a financial change, and when.",description:"See separate device-reported save and server event times, the authenticated submitter, role, recorded device, selected before-and-after values and correction reasons. Review rejected financial changes separately from accepted records.",alt:"Eleeveon Finance Audit history showing an invoice update and deleted duplicate expense, with device and server timestamps"},
 {id:"cashbook",desktopHeight:265,mobileHeight:701,label:"Cashbook",title:"Review how money was received and spent.",description:"Group confirmed fee receipts, other income and expenses by date, currency and payment method. Keep fee collections separate from other income, filter records, and export or print the available evidence.",alt:"Eleeveon Finance Audit cashbook with separate columns for fee receipts, other income and expenses by date, currency and payment method"},
 {id:"students",desktopHeight:520,mobileHeight:1055,label:"Student audit",title:"Keep student records accountable.",description:"Branch administrators can review synchronized student creations, edits, deletions, restorations and enrolment changes. See the submitting user, the recorded device time, server acceptance and selected changes without duplicating private contact details or photos in the audit history.",alt:"Eleeveon Students Audit history showing creation of a fictional student and an enrolment update with separate device and server times"},
 {id:"teachers",desktopHeight:520,mobileHeight:1055,label:"Teacher audit",title:"Know how staff records and assignments changed.",description:"Review accepted teacher record changes, class teacher assignments and changes to subject teacher assignments. Branch administrators can identify the submitting account, compare retained fields and distinguish pending device changes from server-confirmed activity.",alt:"Eleeveon Teachers Audit history showing a fictional teacher creation and subject teacher assignment change"},

] as const;

function FinanceAuditStory(){
 const [selected,setSelected]=useState<(typeof auditExamples)[number]["id"]>("reconciliation");
 const example=auditExamples.find(e=>e.id===selected)??auditExamples[0];
 return <section className="ps-section ps-finance-audit" id="finance-audit" aria-labelledby="public-audit-title">
  <div className="ps-wrap">
   <div className="ps-audit-heading"><div><h2 id="public-audit-title">Accountability where it matters most.</h2><p>People and finances deserve careful oversight. Eleeveon Schools brings audit tools to Finance, Students and Teachers, giving authorised school leaders a clearer record of changes and the evidence they need to investigate concerns.</p></div>
   <ul className="ps-benefits"><li>Who submitted a change, what changed, and when.</li><li>Separate device save and server acceptance times.</li><li>Branch-scoped access and exportable audit evidence.</li><li>Read-only finance reconciliation and cashbook review.</li></ul></div>
   <figure className="ps-audit-figure">
    <div className="ps-audit-selector" role="group" aria-label="Choose an audit example">{auditExamples.map(e=><button key={e.id} type="button" aria-pressed={selected===e.id} onClick={()=>setSelected(e.id)}>{e.label}</button>)}</div>
    <div className="ps-audit-preview"><AccountabilityDemo key={selected} view={selected} onView={setSelected}/></div>
    <figcaption className="ps-audit-caption" aria-live="polite"><div><h3>{example.title}</h3><p>{example.description}</p></div><small>Interactive sample workspace · fictional records only.</small></figcaption>
   </figure>
   <p className="ps-audit-note">Record history also displays retained creation and modification timestamps, device references and revision numbers for existing records. Verified audit events record server changes from the time the feature is enabled; missing earlier edits or author identities cannot be reconstructed. Device changes show the latest pending local revisions, not an independently verified history of every offline edit. Device clocks may differ from server time. Student and teacher audit history is restricted to authorised branch administrators; financial audit is available to authorised branch administrators and accountants. Findings require review; this is not an external accounting audit.</p>
  </div>
 </section>;
}

function GrowthStory(){
 return <section className="ps-section ps-growth" id="growth" aria-labelledby="public-growth-title">
  <div className="ps-wrap">
   <div className="ps-growth-intro">
    <h2 id="public-growth-title">Build an institution families can trust.<br/><span>And staff can confidently serve.</span></h2>
    <p>Great education is your mission. A strong, sustainable institution makes it possible. Eleeveon Schools gives staff the tools to present your school professionally, communicate with families and manage the daily work that supports a strong institution.</p>
   </div>
   <div className="ps-growth-layout">
    <div className="ps-growth-benefits">
     <article><h3>Make a strong first impression.</h3><p>Show prospective families what a well-organised school looks like through premium, school-branded sample reports, identity cards and term notices.</p><a href="#capabilities">See the document experience <span aria-hidden="true">→</span></a></article>
     <article><h3>Give parents confidence.</h3><p>Help families understand their children’s progress with clear academic records, attendance and remarks. A consistent, professional experience gives parents a clearer understanding of the school’s work.</p><a href="#institution">Explore the school identity <span aria-hidden="true">→</span></a></article>
     <article><h3>Keep fee records clear.</h3><p>Make fees clear, record payments and review outstanding balances. Give administrators the records they need to follow up on unpaid fees and investigate financial discrepancies.</p><a href="#finance">Explore finance and notices <span aria-hidden="true">→</span></a></article>
     <article><h3>Build consistent ways of working.</h3><p>Standardise score entry, reporting and everyday administration. Build repeatable processes as classes and branches grow, so your staff can spend more time supporting students.</p><a href="#workspaces">See how staff work <span aria-hidden="true">→</span></a></article>
    </div>
   </div>
   <div className="ps-growth-action"><a className="ps-primary" href="#pricing">Explore Cloud plans <span aria-hidden="true">↗</span></a><a className="ps-secondary" href="#school-value">Explore savings and growth <span aria-hidden="true">↓</span></a></div>
  </div>
 </section>;
}

function ConfidenceStory(){
 return <section className="ps-section ps-confidence" id="confidence" aria-labelledby="public-confidence-title">
  <div className="ps-wrap">
   <div className="ps-confidence-intro">
    <h2 id="public-confidence-title">Your school deserves a system you can trust.</h2>
    <p>A school’s work cannot wait for the perfect connection or depend entirely on one person. Here is how Eleeveon is designed to support your institution day after day.</p>
   </div>
   <div className="ps-confidence-grid">
    <article><h3>What if our internet connection is unreliable?</h3><p>After initial setup, supported workflows such as score entry can save work locally and synchronise when connectivity returns. New-device setup, remote file downloads and some other services still need an internet connection.</p><a href="#workspaces">Explore offline-capable workflows <span aria-hidden="true">→</span></a></article>
    <article><h3>Who can access our student records?</h3><p>Staff use their own sign-in and assigned roles. Teachers work with their authorised classes and subjects; branch administrators manage their branch. Review staff access as responsibilities change, and keep credentials private.</p></article>
    <article><h3>What happens to our records over time?</h3><p>Cloud-synchronised school records are linked to the institution, not a single device. Export supported documents and check that changes have synchronised before replacing a device. Review backup, retention and restoration options for your Cloud plan with support.</p><a href="#documents">See the institutional knowledge vision <span aria-hidden="true">→</span></a></article>
    <article><h3>What if our staff need assistance?</h3><p>Open Eleeveon Hub from your signed-in workspace to start a conversation with Eleeveon Support. Share the details of your question or issue directly instead of leaving staff to figure everything out alone.</p><a href="/login">Sign in to access Hub <span aria-hidden="true">→</span></a></article>
   </div>
   <div className="ps-confidence-plan"><div><h3>Know what you are committing to.</h3><p>Compare the available Cloud plans, school capacity and billing periods. Explore trial options when published, and review your confirmed price before continuing through checkout.</p></div><a className="ps-secondary" href="#pricing">Review Cloud plans <span aria-hidden="true">↗</span></a></div>
  </div>
 </section>;
}

function InstitutionStory(){
 return <section className="ps-section ps-institution" id="institution" aria-labelledby="public-institution-title">
  <div className="ps-wrap">
   <div className="ps-institution-intro">
    <h2 id="public-institution-title">Build a school that runs on systems.<br/><span>Not on memory.</span></h2>
    <p>Would your school run smoothly if your most experienced administrator were absent tomorrow? Give your staff consistent processes and connected school records, rather than making them depend on scattered files and individual memory.</p>
   </div>
   <blockquote className="ps-philosophy">Your school is more than its classrooms, buildings and personnel. It is an institution whose knowledge, identity and standards deserve to be preserved and strengthened.</blockquote>
   <div className="ps-principles">
    <article><h3>Strengthen your identity.</h3><p>Give parents and students a consistent, professional experience through the school documents they receive.</p><a href="#capabilities">Explore academic documents <span aria-hidden="true">→</span></a></article>
    <article><h3>Empower your staff.</h3><p>Give teachers focused workspaces for assessment, reporting and attendance instead of unnecessary administrative complexity.</p><a href="#workspaces">Explore the workspace <span aria-hidden="true">→</span></a></article>
    <article><h3>Preserve your knowledge.</h3><p>Build on what your teachers have created, rather than starting over each academic year. Use the Documents workspace to organise and reuse examination papers, lesson notes and teaching resources.</p><a href="#documents">Explore the Documents workspace <span aria-hidden="true">→</span></a></article>
   </div>
  </div>
 </section>;
}

function FutureWorkspaces(){
 return <>
  <section className="ps-section ps-retention" id="documents" aria-labelledby="public-documents-title">
   <div className="ps-wrap">
    <div className="ps-section-intro ps-retention-intro">
     
     <h2 id="public-documents-title">When a teacher leaves your school, does their knowledge leave with them?</h2>
     <p>Think about the examination questions, lesson notes and teaching resources your staff have created over the years. Can a new teacher build on that work, or must they start again? Eleeveon’s Documents workspace helps schools organise teaching resources and develop them over time.</p>
    </div>
    <div className="ps-retention-grid">
     <article className="ps-retention-card ps-retention-before"><h3>When resources stay scattered</h3><ul><li>Examination papers on personal devices</li><li>Lesson notes kept in separate files</li><li>Materials difficult for new teachers to find</li></ul><p>Valuable work can become inaccessible when staff change.</p></article>
     <article className="ps-retention-card ps-retention-after"><h3>When resources stay with the institution</h3><ul><li>Organised by class and subject</li><li>Accessible to authorised staff</li><li>Reusable across academic periods</li></ul><p>Each new academic year can build on the work of the last.</p></article>
    </div>
    <div className="ps-document-types">
     <article><h3>Tests and examinations</h3><p>Prepare questions early, assemble branded papers, retain question banks and marking schemes, and adapt previous papers.</p></article>
     <article><h3>Lesson notes</h3><p>Prepare and organise editable teaching plans. Update or duplicate notes for another class, term or academic year.</p></article>
     <article><h3>Teaching materials</h3><p>Keep class and subject resources together: worksheets, PDFs, Word files, presentations, audio, video and resource links. Teachers can build on materials prepared in previous terms rather than starting again.</p></article>
    </div>
    <div className="ps-exam-layout"><div className="ps-section-copy"><h3>Prepare papers worthy of your school.</h3><p>Start on plain paper, write and format your questions, then apply a configurable examination cover or heading without leaving the authoring workspace.</p><ul className="ps-benefits"><li>School-branded, BECE-style, WASSCE-style and international-style practice formats.</li><li>Candidate details, index boxes, examiner mark tables and editable instructions.</li><li>Margins, page numbering, footers, print layout, Word and PDF export.</li><li>Insert numbered objective questions, configurable columns and dividers, and reusable section layouts.</li><li>Design printable answer sheets with six response shapes and automatically fill class student details in batches.</li><li>Add record barcodes to saved papers and personalised answer sheets for quick lookup; no automatic marking is performed.</li><li>Reuse question banks, generate paper versions and prepare matching marking schemes.</li></ul><p className="ps-quiet">Original practice-paper designs. Not official examination board stationery or endorsed by any examination board.</p></div><figure className="ps-finance-figure"><SampleExamination/><figcaption>Actual document templates rendered from the application.</figcaption></figure></div>
   </div>
  </section>
  <section className="ps-section ps-language" id="language" aria-labelledby="public-language-title">
   <div className="ps-wrap ps-language-grid">
    <div className="ps-section-copy">
     <p className="ps-development-label">Daregine WAK · Language input</p>
     <h2 id="public-language-title">Your language should never be a limitation.</h2>
     <p>There is something particularly meaningful about allowing children to learn computing without making their own alphabet feel like an inconvenience.</p>
     <p className="ps-language-principle"><strong>Your language belongs in the digital world.</strong></p>
     <p>Preparing teaching materials in Ga, Twi or French should feel as natural as preparing them in English. Daregine WAK brings Ghanaian alphabet characters, tone marks and French accents into supported Eleeveon Schools document editors, so teachers can concentrate on what they are writing and help children see their languages as part of the digital world.</p>
     <ul className="ps-benefits"><li>WAK-1: dedicated Twi and Ga typing with direct nasal vowels and tone-marked vowels.</li><li>WAK-2: broader Ghanaian alphabet. WAK-3: French. Native typing remains available.</li><li>Designed for creating tests, lesson notes and other supported documents.</li></ul>
    </div>
    <figure className="ps-language-figure">
     <div className="ps-language-art">
      <div className="ps-wak-name">Daregine <strong>WAK-1</strong></div>
      <div className="ps-wak-letters" aria-label="Examples of African alphabet characters">{["ɛ","ɔ","ŋ","ã","ɛ̃","ɔ̃","á","à"].map(letter=><span key={letter}>{letter}</span>)}</div>
      <div className="ps-accent-example"><span>◌́ + ɛ</span><strong>ɛ́</strong><span>◌̃ + ɔ</span><strong>ɔ̃</strong></div>
      <p>Twi &amp; Ga · Tone and nasal vowels</p>
     </div>
     <figcaption>WAK-1 character illustration · Available within supported document editors; standalone keyboard development is planned.</figcaption>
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
   <p>Run a school families can trust, staff can work in confidently and parents can be proud to recommend. Strengthen your identity with premium documents, focused everyday workspaces and connected school records.</p>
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
  <InstitutionStory/>
  <section className="ps-section ps-reports" id="capabilities" aria-labelledby="public-report-title">
   <div className="ps-wrap ps-report-layout">
    <div className="ps-section-copy">
     <h2 id="public-report-title">More than a report card.<br/>A lasting impression.</h2>
     <p>What impression do your school’s reports leave on parents? Present student progress in beautifully designed documents that reflect the standards your school stands for.</p>
     <ul className="ps-benefits"><li>Continuous assessment, speed tests, entrance exams, midterms, mocks and other school-defined assessments.</li><li>More than 10 student report templates, including school-issued BECE- and WASSCE-inspired results layouts.</li><li>Separate class and subject broadsheets with multiple templates.</li><li>School colours, logo, student photos, grading, remarks, positions, totals and other configurable document options.</li><li>Daily and term-based attendance and teacher remarks.</li></ul>
     <div className="ps-preview-controls" aria-label="Report sample">
      <p>Your school, your design. Import a compatible template or create your own document layout in the integrated designer.</p><span className="ps-control-label">Explore sample designs</span>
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
    <h2 id="public-workspace-title">Give your teachers something to thank you for.</h2>
    <p>Why should your staff spend their time navigating complicated dashboards? Administrators go straight to school operations, and teachers find the classes and subjects they work with.</p>
    <ul className="ps-benefits"><li>Designed around real day-to-day school tasks.</li><li>Focused navigation on smaller and larger screens.</li><li>School and branch accent colours, light and dark appearance preferences.</li><li>Role-based workspace switching and access to the in-app Eleeveon Hub.</li><li>Essential workflows can continue during interruptions in connectivity and synchronise when online.</li></ul>
   </div>
  </section>
  <section className="ps-section ps-essentials" id="essentials" aria-labelledby="public-essentials-title">
   <div className="ps-wrap">
    <div className="ps-section-intro"><h2 id="public-essentials-title">Professionally presented.<br/>Practically useful.</h2><p>Put the essentials in one connected school experience, from academic records to identity and financial administration.</p></div>
    <div className="ps-essential-grid">
     <article className="ps-essential-card"><div className="ps-essential-art ps-identity-art"><SampleIdentity allowFlip color={color}/></div><div className="ps-essential-copy"><h3>Design once. Issue identity cards in batches.</h3><p>Use existing student and staff records, photos and school branding to populate each card automatically. Prepare the front and back together, with QR verification for issued credentials and optional Code 128 barcodes for internal record lookup, instead of retyping and individually designing every card. Authorised staff can scan with a camera, a saved image or a compatible keyboard-mode barcode reader.</p><p className="ps-quiet">Preview the QR front and barcode back of the actual card template. Demo codes do not identify an issued credential.</p></div></article>
     <article className="ps-essential-card"><div className="ps-essential-art"><SampleCertificate color={color} setColor={setColor}/></div><div className="ps-essential-copy"><h3>Recognise achievement without repeated design work.</h3><p>Design certificates once, select recipients and automatically personalise every award, graduation certificate or testimonial. Filter eligible students by configured assessment results, such as average, total, position, subject score or mock aggregate where available. Print the entire batch and verify issued certificates by their individual QR links, or add a barcode for authorised staff to find the certificate record.</p><p className="ps-quiet">Actual certificate designs with fictional records and demonstration codes; not issued certificates.</p></div></article>
    </div>
   </div>
  </section>
  <SchoolValueStory/>
  <FinanceStory color={color} setColor={setColor}/>
  <FinanceAuditStory/>
  <FutureWorkspaces/>
  <ConfidenceStory/>
  <section className="ps-section ps-cloud" aria-labelledby="public-cloud-title">
   <div className="ps-wrap ps-cloud-grid"><div><h2 id="public-cloud-title">Connected where you need it. Ready when the connection is not.</h2><p>Start with Eleeveon Schools Cloud. Keep school records connected across authorised devices and make essential work less dependent on uninterrupted connectivity.</p><a className="ps-primary ps-light-action" href="#pricing">Choose a Cloud plan <span aria-hidden="true">↗</span></a></div>
    <div className="ps-cloud-points"><div><strong>One school identity</strong><p>School and branch branding carries through key documents and workspaces.</p></div><div><strong>Focused access</strong><p>Authorised users work with the information relevant to their responsibilities.</p></div><div><strong>Flexible access</strong><p>Use supported desktop and mobile browsers. Offline availability varies by workflow and requires initial setup.</p></div></div>
   </div>
  </section>
 </div>;
}
