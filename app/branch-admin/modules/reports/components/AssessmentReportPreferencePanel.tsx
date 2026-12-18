"use client";
import React,{useEffect,useState,useRef} from "react";
import {readFinanceAssessmentPreview,readCachedAssessmentEntry,prefetchAssessmentEntry} from "../../../../lib/sync/financeAssessmentPreview";
import {readFinancePortalMembership} from "../../../../lib/sync/financePortalMembership";
import {getSessionGeneration,isSessionGenerationCurrent,subscribeToSessionGeneration} from "../../../../lib/auth/sessionGeneration";
import {IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute} from "../../../../lib/independent/runtimeMode";
import {useAssessmentPreferenceRows,saveAssessmentPreference} from "../../../../lib/assessments/contextReportPreferenceStore";
import {cachedPreferenceContexts,preferenceContextList,findPreference,readPreferenceRow,emptyPreference,displayControls,labelControls,hierarchyModes,densityModes,templateCodes,setOverride, type PreferenceContext,type PreferenceScope,type PreferenceKind,type PreferenceRow,type DocumentPreference} from "../../../../lib/assessments/contextReportPreferences";
import {getStudentReportTemplateDefinitionByCode,mergeStudentReportTemplateSettings} from "../shared/ReportTemplateTypes";
import {getBroadsheetTemplateDefinition,resolveBroadsheetTemplateSettings} from "../broadsheet-templates";
import {assessmentStudentTemplateSettings} from "../engine/context-student-report";
import StudentReportCard from "./StudentReportCard";
import BroadsheetCard from "./BroadsheetCard";
import {db} from "../../../../lib/db/db";
import {exactPreferenceScope} from "../../../../lib/assessments/contextReportPreferences";

const kinds: {value:PreferenceKind;label:string}[]=[{value:"student",label:"Student report"},{value:"class",label:"Class broadsheet"},{value:"subject",label:"Subject broadsheet"}];
const captions:Record<string,string>={item_rules:"Use item rules",parents_only:"Parent totals only",children_only:"Child items only",parents_and_children:"Parents and children",compact:"Compact",comfortable:"Comfortable",spacious:"Spacious"};
const typeFor=(kind:PreferenceKind)=>kind==="student"?"student_report":kind+"_broadsheet";
const templateName=(kind:PreferenceKind,code:string)=>kind==="student"?getStudentReportTemplateDefinitionByCode(code).name:getBroadsheetTemplateDefinition(code).name;
type Sample={student:any;subject:any;class:any;header:any};
type Props={scope:PreferenceScope;periods:readonly {id?:string|number;name?:string}[];sample:Sample;children:React.ReactNode;onClose:()=>void};
type Base={template:any;settings:any};
function entryScope(scope:PreferenceScope){
 try{
  const m=readFinancePortalMembership(scope.accountId);
  if(m.role!=="branch_admin"||m.schoolId!==scope.schoolId||m.branchId!==scope.branchId)return;
  return {...scope,membershipId:m.membershipId,role:m.role};
 }catch{return;}
}
function cachedCatalogue(scope:PreferenceScope){
 const selected=entryScope(scope);
 const cached=selected&&readCachedAssessmentEntry(selected);
 return cached?preferenceContextList(cached.records,scope):null;
}

/** One scope selector within the existing Academic Document & Broadsheet Templates sheet. */
export default function AssessmentReportPreferencePanel({scope,periods,sample,children,onClose}:Props){
 const enabled=!!scope.accountId&&!!scope.schoolId&&!!scope.branchId&&!IS_INDEPENDENT_RUNTIME&&!isIndependentPwaRoute();
 const {rows,ready,error}=useAssessmentPreferenceRows(scope,enabled);
 const [selection,setSelection]=useState("");
 const [catalog,setCatalog]=useState<PreferenceContext[]|null>(()=>cachedCatalogue(scope));
 const [loading,setLoading]=useState(false),[notice,setNotice]=useState("");
 const [kind,setKind]=useState<PreferenceKind>("student");
 const [editing,setEditing]=useState(false);
 const [saving,setSaving]=useState(false);
 const request=useRef(0);
 const workspace=JSON.stringify([scope.accountId,scope.schoolId,scope.branchId]);
 useEffect(()=>{request.current++;setSelection("");setCatalog(cachedCatalogue(scope));setNotice("");setKind("student");setEditing(false);
  return ()=>{request.current++;};},[workspace]);
 async function loadCatalog(force=false){
  if(!enabled)return;
  const id=++request.current,generation=getSessionGeneration();setLoading(true);setNotice("");
  try{
   const selected=entryScope(scope);
   const cached=selected&&await prefetchAssessmentEntry(selected,force);
   if(id!==request.current||!isSessionGenerationCurrent(generation))return;
   if(cached){setCatalog(preferenceContextList(cached.records,scope));return;}
   if(typeof navigator!=="undefined"&&!navigator.onLine)return;
   const result=await readFinanceAssessmentPreview();
   if(id!==request.current||!isSessionGenerationCurrent(generation))return;
   if(result.role!=="branch_admin"||result.accountId!==scope.accountId||result.schoolId!==scope.schoolId||result.branchId!==scope.branchId||!selected||result.membershipId!==selected.membershipId)throw Error("Session changed.");
   setCatalog(preferenceContextList(result.records,scope));
  }catch(e){if(id===request.current&&isSessionGenerationCurrent(generation)){
   if([401,403].includes(Number((e as {status?:number})?.status))){setCatalog([]);setNotice("Assessment settings are unavailable.");}
   else if(cachedCatalogue(scope)===null)setNotice("Assessments are unavailable online. You can edit previously saved settings.");
  }}
  finally{if(id===request.current)setLoading(false);}
 }
 // Fetch once upon opening this existing sheet; do not block Continuous settings.
 useEffect(()=>{
  if(!enabled)return;
  void loadCatalog();
  const online=()=>void loadCatalog();
  const unsubscribe=subscribeToSessionGeneration(()=>{request.current++;setCatalog([]);setSelection("");setLoading(false);});
  window.addEventListener("online",online);
  return()=>{unsubscribe();window.removeEventListener("online",online);};
 },[workspace,enabled]);
 const contexts=catalog??cachedPreferenceContexts(rows,scope);
 const context=contexts.find(c=>c.id===selection);
 const periodName=(id:string)=>periods.find(p=>String(p.id)===id)?.name||"";
 if(!enabled)return <>{children}</>;
 const change=(value:string)=>{setSelection(value);setKind("student");setEditing(false);};
 return <>
  <div className="ba-form compact" style={{padding:"8px 0"}}>
   <label><span>Assessment</span>
    <select aria-label="Assessment report configuration" value={selection} disabled={saving}
     onChange={e=>{if(!editing||window.confirm("Discard unsaved assessment changes?"))change(e.target.value);}}>
     <option value="">Continuous Assessment</option>
     {contexts.map(c=><option key={c.id} value={c.id}>{c.name}{periodName(c.periodId)?" · "+periodName(c.periodId):""}</option>)}
     {selection&&!context&&<option value={selection} disabled>Assessment unavailable</option>}
    </select>
   </label>
   {loading&&catalog===null&&!contexts.length&&<small role="status">Preparing assessments…</small>}
   {notice&&<small role="status">{notice} <button type="button" onClick={()=>void loadCatalog(true)}>Refresh</button></small>}
  </div>
  {!selection?children:!context?<p role="status">Choose an available assessment.</p>:
   <>
    <div className="report-template-tabs" role="tablist" aria-label="Assessment documents">
     {kinds.map(k=><button key={k.value} type="button" role="tab" aria-selected={kind===k.value} disabled={saving} className={kind===k.value?"active":""}
      onClick={()=>{if(kind!==k.value&&(!editing||window.confirm("Discard unsaved assessment changes?"))){setKind(k.value);setEditing(false);}}}><strong>{k.label}</strong></button>)}
    </div>
    {ready?<PreferenceEditor key={workspace+"|"+context.id+"|"+context.periodId+"|"+kind} scope={scope} context={context} kind={kind}
       rows={rows} sample={sample} onEditing={setEditing} onSaving={setSaving} onClose={onClose}/>:<p role="status">{error?"Report settings could not be loaded. Close and reopen settings to retry.":"Loading saved report settings…"}</p>}
   </>}
 </>;
}

function PreferenceEditor({scope,context,kind,rows,sample,onEditing,onSaving,onClose}:{
 scope:PreferenceScope;context:PreferenceContext;kind:PreferenceKind;rows:readonly PreferenceRow[];sample:Sample;
 onEditing:(v:boolean)=>void;onSaving:(v:boolean)=>void;onClose:()=>void;
}){
 const initial=()=>findPreference(rows,scope,context,kind);
 const version=()=>{const match=rows.filter(r=>readPreferenceRow(r,scope,context,kind)!==undefined).sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0))[0];return match?Number(match.version||0):undefined;};
 const [draft,setDraft]=useState<DocumentPreference>(initial);
 const [expected,setExpected]=useState<number|undefined>(version);
 const [dirty,setDirty]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
 const [base,setBase]=useState<Base>();
 const [baseError,setBaseError]=useState(false);
 useEffect(()=>{
  let alive=true;
  Promise.all([db.reportCardTemplates.toArray(),db.reportCardTemplateSettings.toArray(),db.reportCardTemplateAssignments.toArray()]).then(([templates,settings,assignments])=>{
   if(!alive)return;
   const type=typeFor(kind);
   const match=(r:any)=>!r.isDeleted&&r.active!==false&&exactPreferenceScope(r,scope)&&String(r.reportType||"student_report")===type;
   const a=assignments.filter(match).find(r=>r.isDefault===true&&(!r.scopeType||r.scopeType==="branch")&&(!r.scopeId||r.scopeId===scope.branchId))||
      assignments.filter(match).find(r=>(!r.scopeType||r.scopeType==="branch")&&(!r.scopeId||r.scopeId===scope.branchId));
   const t=templates.filter(match).find(r=>r.id===a?.templateId)||templates.filter(match).find(r=>r.isDefault)||templates.filter(match)[0];
   const s=settings.filter(match).find(r=>r.id===a?.templateSettingsId)||settings.filter(match).find(r=>r.templateId===t?.id)||settings.filter(match)[0];
   setBase({template:t||(kind==="student"?getStudentReportTemplateDefinitionByCode():getBroadsheetTemplateDefinition()),settings:s||{}});
  }).catch(()=>{if(alive)setBaseError(true);});
  return()=>{alive=false;};
 },[scope.accountId,scope.schoolId,scope.branchId,kind]);
 const change=(next:DocumentPreference)=>{setDraft(next);setDirty(true);onEditing(true);setMessage("");};
 async function save(next:DocumentPreference){
  if(saving)return;
  setSaving(true);onSaving(true);setMessage("");
  try{
   const committedVersion=await saveAssessmentPreference(scope,context,kind,next,expected);
   setExpected(committedVersion);setDraft(next);setDirty(false);onEditing(false);setMessage("Saved. Changes synchronize with your school when connected.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not save settings.");}
  finally{setSaving(false);onSaving(false);}
 }
 const template=draft.templateCode?(kind==="student"?getStudentReportTemplateDefinitionByCode(draft.templateCode):getBroadsheetTemplateDefinition(draft.templateCode)):base?.template;
 const previewStudent={...sample.student,assessmentDocument:{contextId:context.id,title:context.name+" — sample",statusLabel:"Assessment preview",aggregates:[]},
  report:{...sample.student.report,subjectResults:(sample.student.report?.subjectResults||[]).map((s:any,i:number)=>({...s,subjectId:String(s.subjectId||i),assessmentOutcomeStatus:"complete"}))}};
 const previewSheet=kind==="class"?sample.class:sample.subject;
 const studentSettings=template&&kind==="student"?{...assessmentStudentTemplateSettings(mergeStudentReportTemplateSettings({...base?.settings,...draft.overrides},template),false,true),...(typeof draft.overrides.numberOnRollLabel==="string"?{numberOnRollLabel:draft.overrides.numberOnRollLabel}:{})}:undefined;
 const sheetSettings=template&&kind!=="student"?resolveBroadsheetTemplateSettings({kind,template,settings:{...base?.settings,...draft.overrides,templateCode:template.code,layoutKey:template.layoutKey,templateName:template.name}}):undefined;
 const modeKey=kind==="student"?"assessmentHierarchyDisplay":"broadsheetAssessmentHierarchyDisplay";
 const depthKey=kind==="student"?"assessmentMaximumVisibleDepth":"broadsheetMaximumAssessmentDepth";
 return <>
  <div className="ba-form compact">
   <label><span>Default template</span><select aria-label="Default template" value={draft.templateCode} disabled={saving} onChange={e=>change({...draft,templateCode:e.target.value})}>
    <option value="">Use branch default</option>
    {templateCodes(kind).map(code=><option key={code} value={code}>{templateName(kind,code)}</option>)}
   </select></label>
   <label><span>Density</span><select value={String(draft.overrides.density||"")} disabled={saving} onChange={e=>change(setOverride(draft,"density",e.target.value||undefined))}>
    <option value="">Use branch default</option>{densityModes.map(m=><option key={m} value={m}>{captions[m]}</option>)}
   </select></label>
  </div>
  {baseError?<p>Sample preview unavailable.</p>:template&&<section className="template-preview-focus" style={{overflowX:"auto"}}>
   <div className="template-preview-focus-head"><strong>{template.name}</strong><span>Sample report</span></div>
   {kind==="student"&&studentSettings?<StudentReportCard dataset={previewStudent} template={template} settings={studentSettings} compact={false} mobilePreview pageBreakAfter={false}/>:
    kind!=="student"&&sheetSettings?<BroadsheetCard kind={kind} template={template} settings={sheetSettings} header={sample.header}
      dataset={{...previewSheet,assessmentDocumentTitle:context.name+" — sample",assessmentStatusLabel:"Assessment preview"}} compact={false} mobilePreview pageBreakAfter={false}/>:null}
  </section>}
  <section className="branch-settings-subsection">
   <h3>Display controls</h3>
   <div className="branch-report-toggle-grid">
    {Object.entries(displayControls[kind]).map(([key,label])=><label key={key} className="branch-report-toggle">
     <span><strong>{label}</strong></span><select aria-label={label} value={draft.overrides[key]===true?"show":draft.overrides[key]===false?"hide":""} disabled={saving}
      onChange={e=>change(setOverride(draft,key,e.target.value===""?undefined:e.target.value==="show"))}>
      <option value="">Branch default</option><option value="show">Show</option><option value="hide">Hide</option></select></label>)}
   </div>
  </section>
  {kind!=="class"&&<section className="branch-settings-subsection"><h3>Assessment hierarchy</h3><div className="ba-form compact">
   <label><span>Hierarchy display</span><select value={String(draft.overrides[modeKey]||"")} disabled={saving} onChange={e=>change(setOverride(draft,modeKey,e.target.value||undefined))}>
    <option value="">Branch default</option>{hierarchyModes.map(m=><option key={m} value={m}>{captions[m]}</option>)}</select></label>
   <label><span>Maximum visible depth</span><select value={draft.overrides[depthKey]===null?"all":String(draft.overrides[depthKey]??"")} disabled={saving}
    onChange={e=>change(setOverride(draft,depthKey,e.target.value===""?undefined:e.target.value==="all"?null:Number(e.target.value)))}>
    <option value="">Branch default</option><option value="all">All levels</option>{Array.from({length:13},(_,i)=><option key={i} value={i}>{i}</option>)}</select></label>
  </div></section>}
  <details className="branch-settings-subsection"><summary>Custom labels</summary><div className="ba-form compact">
   {Object.entries(labelControls[kind]).map(([key,label])=><label key={key}><span>{label}</span><input maxLength={100} disabled={saving} value={typeof draft.overrides[key]==="string"?String(draft.overrides[key]):""} placeholder="Branch default" onChange={e=>change(setOverride(draft,key,e.target.value||undefined))}/></label>)}
  </div></details>
  {message&&<p role="status">{message}</p>}
  <div className="ba-sheet-actions">
   <button type="button" disabled={saving} onClick={()=>{if(!dirty||window.confirm("Discard unsaved assessment changes?"))onClose();}}>Close</button>
   <button type="button" disabled={saving} onClick={()=>{change(emptyPreference());}}>Use branch defaults</button>
   <button type="button" className="primary" disabled={saving||!dirty} onClick={()=>void save(draft)}>{saving?"Saving…":"Save "+kinds.find(k=>k.value===kind)?.label}</button>
  </div>
 </>;
}
