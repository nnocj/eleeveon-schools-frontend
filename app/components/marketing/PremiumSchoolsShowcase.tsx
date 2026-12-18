"use client";

import {useState, type CSSProperties} from "react";
import SchoolsBrandMark from "../branding/SchoolsBrandMark";
import "./premium-schools.css";

type DocumentType="student"|"exam"|"class";
const sampleSubjects=[
  ["English Language",42,40,82,"A"],["Mathematics",45,48,93,"A"],
  ["Integrated Science",39,43,82,"A"],["Social Studies",41,39,80,"A"],
  ["Computing",46,45,91,"A"],["Creative Arts",38,40,78,"B"],
] as const;
const tones=[
  {label:"Royal purple",color:"#8428b5",soft:"#f4eafa"},
  {label:"Deep blue",color:"#245b9b",soft:"#e8f0fa"},
  {label:"Forest green",color:"#217656",soft:"#e5f5ed"},
] as const;
type Tone=typeof tones[number];

function SampleReport({kind="student",tone=tones[0]}:{kind?:DocumentType;tone?:Tone}){
 const exam=kind==="exam",sheet=kind==="class";
 return <div className={`ps-paper ${exam?"ps-paper-exam":""} ${sheet?"ps-paper-sheet":""}`} style={{"--sample-color":tone.color,"--sample-soft":tone.soft} as CSSProperties}>
  <div className="ps-paper-header">
   <div className="ps-school-monogram" aria-hidden="true">E</div>
   <div className="ps-school-name"><strong>ELEEVEON EXAMPLE SCHOOL</strong><em>Arise and shine</em><span>Main Campus · Sample document</span></div>
   {!sheet&&<div className="ps-photo-placeholder" aria-hidden="true">AS</div>}
  </div>
  <div className="ps-paper-title">{sheet?"CLASS ASSESSMENT BROADSHEET":exam?"SCHOOL EXAMINATION RESULTS":"TERMINAL ACADEMIC REPORT"}</div>
  {sheet?<><div className="ps-paper-meta ps-meta-sheet"><div><small>Class</small>Basic 8</div><div><small>Academic period</small>Term 1</div><div><small>Students shown</small>4</div></div>
   <table className="ps-paper-table"><thead><tr><th>Student</th><th>Eng.</th><th>Math.</th><th>Sci.</th><th>Average</th></tr></thead><tbody>
    {[["Sample A",82,93,82,"85.7%"],["Sample B",78,80,84,"80.7%"],["Sample C",90,88,92,"90.0%"],["Sample D",74,81,79,"78.0%"]].map(r=><tr key={r[0]}>{r.map((v,i)=>i===0?<th key={i} scope="row">{v}</th>:<td key={i}>{v}</td>)}</tr>)}
   </tbody></table><div className="ps-paper-summary"><div><small>Highest average</small><strong>90.0%</strong></div><div><small>Class average</small><strong>83.6%</strong></div></div></>:
   <><div className="ps-paper-meta"><div><small>Student</small>Sample Student</div><div><small>Admission no.</small>DEMO-001</div><div><small>Class</small>Basic 8</div><div><small>Academic period</small>Term 1</div></div>
   <table className="ps-paper-table"><thead><tr><th scope="col">Subject</th>{!exam&&<><th scope="col">Class</th><th scope="col">Exam</th></>}<th scope="col">Score</th><th scope="col">Grade</th></tr></thead><tbody>{sampleSubjects.map(([subject,continuous,examination,score,grade])=><tr key={subject}><th scope="row">{subject}</th>{!exam&&<><td>{continuous}/50</td><td>{examination}/50</td></>}<td><strong>{score}%</strong></td><td>{grade}</td></tr>)}</tbody></table>
   <div className="ps-paper-summary"><div><small>Total score</small><strong>506</strong></div><div><small>Average</small><strong>84.3%</strong></div></div>
   {!exam&&<div className="ps-paper-remark"><small>Teacher’s remark</small>Consistent effort and encouraging progress.</div>}
   </>}
  <div className="ps-paper-foot">{exam?"Illustrative school-issued results · Not an external examination certificate":"Illustrative report · Fictional records"}</div>
 </div>;
}

function SampleIdentity({tone=tones[0]}:{tone?:Tone}){
 return <div className="ps-id" style={{"--sample-color":tone.color,"--sample-soft":tone.soft} as CSSProperties}>
  <div className="ps-id-header"><div className="ps-id-mark">E</div><div><strong>Eleeveon Example School</strong><span>Student identity · Main Campus</span></div></div>
  <div className="ps-id-content"><div className="ps-id-avatar" aria-hidden="true">AS</div><div><strong>Sample Student</strong><span>Student ID · DEMO-001</span><span>Basic 8</span><small>Illustrative card</small></div></div>
  <div className="ps-id-footer"><span>School identity credential</span><span>Sample only</span></div>
 </div>;
}
function SampleWorkspace(){
 const [appearance,setAppearance]=useState<"dark"|"light">("dark");
 return <div className={`ps-phone ${appearance==="light"?"ps-phone-light":""}`}>
  <div className="ps-phone-top"><SchoolsBrandMark size={32}/><div><strong>Eleeveon Schools</strong><small>Main Campus</small></div><span className="ps-online" aria-label="Online"/></div>
  <div className="ps-phone-toolbar"><strong>Enter Scores</strong><span aria-hidden="true">＋</span><span aria-hidden="true">☷</span></div>
  <div className="ps-phone-card"><div className="ps-class-icon" aria-hidden="true">B7</div><div><strong>Basic 7</strong><small>Class subjects</small><small>Ready for assessment</small></div><span aria-hidden="true">›</span></div>
  <div className="ps-phone-card"><div className="ps-class-icon" aria-hidden="true">B8</div><div><strong>Basic 8</strong><small>Class subjects</small><small>Ready for assessment</small></div><span aria-hidden="true">›</span></div>
  <div className="ps-phone-bottom"><span>Sample workspace</span><button type="button" onClick={()=>setAppearance(a=>a==="light"?"dark":"light")} aria-label={appearance==="dark"?"Preview light appearance":"Preview dark appearance"}>{appearance==="dark"?"Light mode":"Dark mode"}</button></div>
 </div>;
}
function SampleNotice(){
 return <div className="ps-notice">
  <div className="ps-notice-head"><div className="ps-school-monogram">E</div><div><strong>Eleeveon Example School</strong><small>Term fee notice · Sample</small></div></div>
  <div className="ps-notice-row"><span>Tuition</span><strong>GH₵ 400</strong></div>
  <div className="ps-notice-row"><span>Learning materials</span><strong>GH₵ 75</strong></div>
  <div className="ps-notice-row ps-notice-total"><span>Total amount</span><strong>GH₵ 475</strong></div>
  <div className="ps-notice-foot">Illustrative amounts · Not a payable notice</div>
 </div>;
}
export function PremiumHero(){
 return <section className="ps-hero ps-wrap" aria-labelledby="public-hero-title">
  <div className="ps-hero-copy">
   <p className="ps-product-label"><span aria-hidden="true"/> Eleeveon Schools Cloud</p>
   <h1 id="public-hero-title">Your school.<br/>Your standards.<br/><span>Your signature.</span></h1>
   <p>Run everyday school operations with clarity. Give families beautifully presented academic reports, professional school identity cards and a school experience that reflects your own brand.</p>
   <div className="ps-actions"><a className="ps-primary" href="#pricing">Explore Cloud plans <span aria-hidden="true">↗</span></a><a className="ps-secondary" href="#capabilities">See the experience <span aria-hidden="true">↓</span></a></div>
   <div className="ps-hero-proof"><span>School-branded documents</span><span>Desktop &amp; mobile</span><span>Offline-capable essentials</span></div>
  </div>
  <figure className="ps-hero-figure">
   <div className="ps-hero-art">
    <div className="ps-hero-paper"><SampleReport/></div>
    <div className="ps-hero-id"><SampleIdentity/></div>
    <div className="ps-art-caption"><SchoolsBrandMark size={26}/> <strong>Made for your school</strong></div>
   </div>
   <figcaption>Illustrative school-branded documents with fictional data.</figcaption>
  </figure>
 </section>;
}
export default function PremiumSchoolsShowcase(){
 const [kind,setKind]=useState<DocumentType>("student");
 const [tone,setTone]=useState<Tone>(tones[0]);
 return <div className="ps-showcase">
  <section className="ps-section ps-reports" id="capabilities" aria-labelledby="public-report-title">
   <div className="ps-wrap ps-report-layout">
    <div className="ps-section-copy">
     <h2 id="public-report-title">More than a report card.<br/>A lasting impression.</h2>
     <p>From everyday continuous assessment to school examinations, present each student's progress in a document that feels considered, consistent and unmistakably yours.</p>
     <ul className="ps-benefits"><li>Choose from distinctive academic document designs.</li><li>Match your school colours and identity.</li><li>Prepare individual reports and class or subject broadsheets.</li><li>Print and share professional documents.</li></ul>
     <div className="ps-preview-controls" aria-label="Report sample">
      <span className="ps-control-label">Explore sample designs</span>
      <div className="ps-segments">{([{id:"student",label:"Student report"},{id:"exam",label:"Exam results"},{id:"class",label:"Class broadsheet"}] as const).map(d=><button key={d.id} type="button" aria-pressed={kind===d.id} onClick={()=>setKind(d.id)}>{d.label}</button>)}</div>
      <span className="ps-control-label">Sample school brand colour</span>
      <div className="ps-colour-options">{tones.map(t=><button key={t.label} type="button" aria-label={t.label} title={t.label} aria-pressed={tone.label===t.label} style={{"--swatch":t.color} as CSSProperties} onClick={()=>setTone(t)}/>)}</div>
     </div>
    </div>
    <figure className="ps-report-figure"><div className="ps-preview-stage"><SampleReport kind={kind} tone={tone}/></div><figcaption>Illustrative document preview · Fictional data. School examination results are not external certificates.</figcaption></figure>
   </div>
  </section>
  <section className="ps-section ps-wrap ps-workspace" id="workspaces" aria-labelledby="public-workspace-title">
   <figure className="ps-phone-figure"><div className="ps-phone-stage"><SampleWorkspace/></div><figcaption>Illustrative mobile score-entry view.</figcaption></figure>
   <div className="ps-section-copy">
    <h2 id="public-workspace-title">Straight to the work that matters.</h2>
    <p>Open a focused workspace instead of navigating layers of dashboards. Administrators organise school operations; teachers find the classes and subjects they work with.</p>
    <ul className="ps-benefits"><li>Designed around real day-to-day school tasks.</li><li>Focused navigation on smaller and larger screens.</li><li>Light and dark appearance preferences.</li><li>Essential workflows can continue during interruptions in connectivity and synchronise when online.</li></ul>
   </div>
  </section>
  <section className="ps-section ps-essentials" id="essentials" aria-labelledby="public-essentials-title">
   <div className="ps-wrap">
    <div className="ps-section-intro"><h2 id="public-essentials-title">Professionally presented.<br/>Practically useful.</h2><p>Put the essentials in one connected school experience, from academic records to identity and financial administration.</p></div>
    <div className="ps-essential-grid">
     <article className="ps-essential-card"><div className="ps-essential-art ps-identity-art"><SampleIdentity tone={tones[1]}/></div><div className="ps-essential-copy"><h3>An identity that belongs to your school</h3><p>Create school-branded student identity cards, generate admission numbers automatically where configured and verify issued credentials.</p><p className="ps-quiet">Illustrative card. No active credential or verification code is shown.</p></div></article>
     <article className="ps-essential-card"><div className="ps-essential-art ps-notice-art"><SampleNotice/></div><div className="ps-essential-copy"><h3>Keep the financial essentials organised</h3><p>Prepare term fee notices, record payments and review school fee records without separating everyday administrative work.</p></div></article>
    </div>
   </div>
  </section>
  <section className="ps-section ps-cloud" aria-labelledby="public-cloud-title">
   <div className="ps-wrap ps-cloud-grid"><div><h2 id="public-cloud-title">Connected where you need it. Ready when the connection is not.</h2><p>Start with Eleeveon Schools Cloud. Keep school records connected across authorised devices and make essential work less dependent on uninterrupted connectivity.</p><a className="ps-primary ps-light-action" href="#pricing">Choose a Cloud plan <span aria-hidden="true">↗</span></a></div>
    <div className="ps-cloud-points"><div><strong>One school identity</strong><p>School and branch branding carries through key documents and workspaces.</p></div><div><strong>Focused access</strong><p>Authorised users work with the information relevant to their responsibilities.</p></div><div><strong>Flexible access</strong><p>Use supported desktop and mobile browsers. Offline availability varies by workflow and requires initial setup.</p></div></div>
   </div>
  </section>
 </div>;
}
