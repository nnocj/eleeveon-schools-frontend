"use client";

import React, {useCallback,useEffect,useRef,useState} from 'react';
import {useBranchWorkspaceScope} from '../../../hooks/useBranchWorkspaceScope';
import {useSettings} from '../../../context/settings-context';
import {useRegisterBranchWorkspaceToolbar} from '../../../components/role-portals/shell/BranchWorkspaceToolbar';
import BranchViewportPortal from '../../../components/role-portals/shell/BranchViewportPortal';
import {IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute} from '../../../lib/independent/runtimeMode';
import {listActiveLocal} from '../../../lib/sync/syncUtils';
import {readFinancePortalMembership} from '../../../lib/sync/financePortalMembership';
import {readFinanceAssessmentPreview,writeFinanceAssessmentPreview,readCachedAssessmentEntry,prefetchAssessmentEntry} from '../../../lib/sync/financeAssessmentPreview';
import {scopedRows,availableClassSubjects,availableStructures,eligibleCandidates,createContextCommand,createSubjectCommand,createCandidateCommand,lifecycleCommand,type ConfigRow,type ConfigScope,type ConfigCatalog,type ConfigDraft,type SubjectDraft,type ConfigCommand} from '../../../lib/assessments/contextConfiguration';
import {getSessionGeneration,isSessionGenerationCurrent,subscribeToSessionGeneration} from '../../../lib/auth/sessionGeneration';
import {assertAccountId} from '../../../lib/sync/syncConfig';
import type {EntryRow} from '../../../lib/assessments/assessmentEntryCache';
import {financeActionMessage,temporaryFinanceError} from '../../../lib/sync/financePortalRequests';
import AggregateRuleFields,{emptyAggregate} from './AggregateRuleFields';
import {aggregateCommand,type Rule} from '../../../lib/assessments/aggregateConfiguration';
import {assessmentApplicabilityCss} from '../Assessmentapplicability';

export const assessmentContextsPreviewEnabled = !IS_INDEPENDENT_RUNTIME;
const text=(v:unknown)=>typeof v==='string'?v:'';
const label=(rows:ConfigRow[],id:unknown)=>{const r=rows.find(r=>r.id===id);return text(r?.name)||text(r?.fullName)||text(id);};
const emptyCatalog:ConfigCatalog={periods:[],classes:[],subjects:[],classSubjects:[],structures:[],gradings:[],students:[],enrollments:[]};
const freshDraft=():ConfigDraft=>({name:'',shortName:'',description:'',order:'0',academicPeriodId:''});
const freshSubject=():SubjectDraft=>({classSubjectId:'',assessmentStructureId:'',gradingStructureId:'',candidateMode:'all'});
type Modal='context'|'subject'|'candidate'|'filter'|'more'|'aggregate'|null;

export default function AssessmentContexts(){
 const scope=useBranchWorkspaceScope();
 if(!assessmentContextsPreviewEnabled||isIndependentPwaRoute())return null;
 if(scope.restoring||!scope.membershipRestored||scope.branchLoading)return <div role="status">Loading…</div>;
 if(!scope.ready||scope.role!=='branch_admin'||!scope.accountId||!scope.schoolId||!scope.branchId||!scope.membership?.id)return <div role="status">{scope.error||'Unable to load assessments.'}</div>;
 const ids={accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId};
 return <Editor key={JSON.stringify([ids,scope.membership.id])} scope={ids} membershipId={String(scope.membership.id)}/>;
}
function Editor({scope,membershipId}:{scope:ConfigScope;membershipId:string}){
 const {settings}=useSettings();
 const [catalog,setCatalog]=useState(emptyCatalog);
 const [gradeRules,setGradeRules]=useState<ConfigRow[]>([]),[aggregateDraft,setAggregateDraft]=useState<Rule>(emptyAggregate);
 const [initial]=useState(()=>readCachedAssessmentEntry({...scope,membershipId,role:'branch_admin'}));
 const [records,setRecords]=useState<EntryRow[]>(()=>initial?.records.filter(r=>r.tableName!=='contextScores')??[]);
 const [catalogReady,setCatalogReady]=useState(!!initial);
 const [projectionReady,setProjectionReady]=useState(initial?.complete??false),[localReady,setLocalReady]=useState(false);
 const ready=projectionReady&&localReady;
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const [search,setSearch]=useState(''),[periodFilter,setPeriodFilter]=useState(''),[statusFilter,setStatusFilter]=useState('');
 const [selected,setSelected]=useState(''),[modal,setModal]=useState<Modal>(null);
 const [editing,setEditing]=useState<ConfigRow|undefined>(),[draft,setDraft]=useState(freshDraft),[subjectDraft,setSubjectDraft]=useState(freshSubject);
 const [classId,setClassId]=useState(''),[studentId,setStudentId]=useState('');
 const active=useRef(false),inFlight=useRef(false),refreshRequest=useRef(0),generation=useRef(getSessionGeneration());
 const [message,setMessage]=useState('');
 const pending=useRef<ConfigCommand|null>(null);
 const uncertainCreates=useRef(new Map<string,ConfigCommand>());
 const {accountId,schoolId,branchId}=scope;
 const assertScope=useCallback(()=>{if(!isSessionGenerationCurrent(generation.current)||assertAccountId()!==accountId)throw Error('Session changed.');const m=readFinancePortalMembership(accountId);if(m.membershipId!==membershipId||m.role!=='branch_admin'||m.schoolId!==schoolId||m.branchId!==branchId)throw Error('Session changed.');},[accountId,membershipId,schoolId,branchId]);
 const refresh=useCallback(async(force=false)=>{
  assertScope();
  const request=++refreshRequest.current;
  const scope={accountId,schoolId,branchId},entryScope={...scope,membershipId,role:'branch_admin'};
  const current=()=>active.current&&request===refreshRequest.current&&isSessionGenerationCurrent(generation.current);
  const tables=['academicPeriods','classes','subjects','classSubjects','assessmentStructures','gradingStructures','students','studentEnrollments','gradeRules'] as const;
  // Load local class/period labels independently; never wait for a Cloud call to render cards.
  const local=Promise.all(tables.map(t=>listActiveLocal<ConfigRow>(t,scope))).then(rows=>{
   assertScope();if(!current())return;
   const values=rows.map(r=>scopedRows(r,scope));
   setCatalog({periods:values[0],classes:values[1],subjects:values[2],classSubjects:values[3],structures:values[4],gradings:values[5],students:values[6],enrollments:values[7]});
   setGradeRules(values[8]);setLocalReady(true);
  });
  const remote=(async()=>{
   let snapshot=await prefetchAssessmentEntry(entryScope,force);
   assertScope();if(!current())return;
   // If the optional cache is unavailable, retain the ordinary authorized read path.
   if(!snapshot?.complete&&typeof navigator!=='undefined'&&navigator.onLine){
    const response=await readFinanceAssessmentPreview();assertScope();if(!current())return;
    if(response.accountId!==accountId||response.schoolId!==schoolId||response.branchId!==branchId||response.membershipId!==membershipId||response.role!=='branch_admin')throw Error('Unexpected workspace response.');
    snapshot={records:response.records,complete:true,capturedAt:Date.now()};
   }
   if(!current())return;
   if(snapshot){
    setRecords(snapshot.records.filter(r=>scopedRows([r.row],scope).length>0&&['assessmentContexts','assessmentContextSubjects','assessmentContextCandidates','aggregateRuleSets'].includes(r.tableName)));
    setCatalogReady(true);setProjectionReady(snapshot.complete);
   }else if(typeof navigator!=='undefined'&&!navigator.onLine)setError('Connect once to load assessments.');
  })();
  await Promise.all([local,remote]);
 },[accountId,schoolId,branchId,membershipId,assertScope]);
 const run=useCallback(async(command?:ConfigCommand)=>{
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');setMessage('');
  let saved=false;
  try{
   assertScope();
   if(command){
    refreshRequest.current++; // An earlier background response cannot undo a saved configuration.
    const createKey=command.expectedVersion===0?JSON.stringify([command.tableName,command.payload]):undefined;
    if(createKey)command=uncertainCreates.current.get(createKey)??command;
    const old=pending.current;
    if(old&&old.tableName===command.tableName&&old.expectedVersion===command.expectedVersion&&JSON.stringify(old.payload)===JSON.stringify(command.payload)&&(old.expectedVersion===0||old.localId===command.localId))command=old;
    pending.current=command;
    if(createKey)uncertainCreates.current.set(createKey,command);
    const result=await writeFinanceAssessmentPreview(command);assertScope();saved=true;pending.current=null;if(createKey)uncertainCreates.current.delete(createKey);
    if(active.current){
     const c=command;
     setRecords(rows=>{
      const remaining=rows.filter(r=>!(r.tableName===c.tableName&&r.row.id===c.localId)&&!(c.payload.delete===true&&c.tableName==='assessmentContexts'&&r.row.contextId===c.localId));
      return c.payload.delete===true?remaining:[...remaining,...result.records.filter(r=>r.tableName===c.tableName&&r.row.id===c.localId)];
     });
     if(command.payload.delete===true&&command.tableName==='assessmentContexts')setSelected('');
     setProjectionReady(true);setCatalogReady(true);setModal(null);setMessage(command.payload.delete===true?'Deleted.':'Saved.');
    }
   }
   if(!command)await refresh(true);
  }catch(e){if(active.current){
   if([401,403].includes(Number((e as {status?:number})?.status))){setRecords([]);setCatalogReady(false);setProjectionReady(false);}
   if(saved){console.warn('Assessment list refresh deferred',e);return;}
   if(command&&!temporaryFinanceError(e)){pending.current=null;if(command.expectedVersion===0)uncertainCreates.current.delete(JSON.stringify([command.tableName,command.payload]));}
   setError(financeActionMessage(e));
   if(command&&!temporaryFinanceError(e))void refresh(true).catch(()=>{/* Keep the last successfully loaded list. */});
  }}
  finally{inFlight.current=false;if(active.current)setBusy(false);}
 },[assertScope,refresh]);
 useEffect(()=>{
  active.current=true;
  const reset=()=>{pending.current=null;uncertainCreates.current.clear();refreshRequest.current++;setRecords([]);setCatalogReady(false);setProjectionReady(false);setLocalReady(false);setCatalog(emptyCatalog);setGradeRules([]);setSelected('');setModal(null);};
  const sessionChanged=()=>{if(!isSessionGenerationCurrent(generation.current))reset();};
  const unsubscribe=subscribeToSessionGeneration(sessionChanged);
  const onStorage=(e:StorageEvent)=>{if(e.key==='eleeveon_session_generation'||e.key==='eleeveon_logout_in_progress')sessionChanged();};
  const warm=()=>{if(!isSessionGenerationCurrent(generation.current)||inFlight.current||pending.current)return;
   void refresh().catch(e=>{if(!active.current||!isSessionGenerationCurrent(generation.current))return;
    const denied=[401,403].includes(Number((e as {status?:number})?.status));
    if(denied){reset();setError(financeActionMessage(e));}
    else if(!readCachedAssessmentEntry({accountId,schoolId,branchId,membershipId,role:'branch_admin'}))setError(financeActionMessage(e));
   });
  };
  warm();
  const retry=()=>{if(!pending.current)warm();};
  window.addEventListener('online',retry);window.addEventListener('focus',warm);window.addEventListener('storage',onStorage);
  return()=>{active.current=false;refreshRequest.current++;unsubscribe();window.removeEventListener('online',retry);window.removeEventListener('focus',warm);window.removeEventListener('storage',onStorage);};
 },[run,refresh,accountId,schoolId,branchId,membershipId]);
 const contexts=records.filter(r=>r.tableName==='assessmentContexts').map(r=>r.row);
 const ctx=contexts.find(r=>r.id===selected);
 const assignments=records.filter(r=>r.tableName==='assessmentContextSubjects'&&r.row.contextId===selected).map(r=>r.row);
 const candidates=records.filter(r=>r.tableName==='assessmentContextCandidates'&&r.row.contextId===selected).map(r=>r.row);
 const aggregates=records.filter(r=>r.tableName==='aggregateRuleSets'&&r.row.contextId===selected).map(r=>r.row);
 const canEdit=ready&&!busy;
 const draftEditable=canEdit&&ctx?.status==='draft';
 const canChangeStatus=projectionReady&&!busy&&!!ctx;
 const openContext=(row?:ConfigRow)=>{if(!canEdit)return;setEditing(row);setDraft(row?{name:text(row.name),shortName:text(row.shortName),description:text(row.description),order:String(row.order),academicPeriodId:text(row.academicPeriodId)}:{...freshDraft(),academicPeriodId:periodFilter||''});setModal('context');};
 const openSubject=(row?:ConfigRow)=>{if(!draftEditable)return;setEditing(row);setClassId(text(row?.classId));setSubjectDraft(row?{classSubjectId:text(row.classSubjectId),assessmentStructureId:text(row.assessmentStructureId),gradingStructureId:text(row.gradingStructureId),candidateMode:row.candidateMode==='selected'?'selected':'all'}:freshSubject());setModal('subject');};
 const openCandidate=()=>{if(!draftEditable)return;setEditing(undefined);setClassId('');setStudentId('');setModal('candidate');};
 const openAggregate=(row?:ConfigRow)=>{if(!draftEditable)return;setEditing(row);setAggregateDraft(row?{name:text(row.name),classId:text(row.classId),metric:row.metric as Rule['metric'],direction:row.direction as Rule['direction'],operation:row.operation as Rule['operation'],groups:row.groups as Rule['groups'],gradeMappings:row.gradeMappings as Rule['gradeMappings']}:emptyAggregate());setModal('aggregate');};
 const add=()=>{if(ctx)openSubject();else openContext();};
 const handlers={add,search:setSearch,filter:()=>{if(!inFlight.current){setError('');setModal('filter');}},more:()=>{if(!inFlight.current){setError('');setModal('more');}}};
 useRegisterBranchWorkspaceToolbar('setupWorkspace',handlers);
 useRegisterBranchWorkspaceToolbar('assessmentContexts',handlers);
 const close=()=>{setModal(null);};
 function submit(event:React.FormEvent){event.preventDefault();if(!canEdit)return;try{
  const id=text(editing?.id)||crypto.randomUUID();
  if(modal==='context')void run(createContextCommand(id,draft,catalog,editing));
  if(modal==='subject'&&ctx)void run(createSubjectCommand(id,ctx,subjectDraft,catalog,editing));
  if(modal==='aggregate'&&ctx)void run(aggregateCommand(id,ctx,aggregateDraft,assignments,gradeRules,editing));
  if(modal==='candidate'&&ctx)void run(createCandidateCommand(id,ctx,classId,studentId,catalog,assignments));
 }catch(e){setError(financeActionMessage(e));}}
 function lifecycle(status:'open'|'closed'|'published'|'draft'){if(!ctx||!projectionReady||busy)return;try{const command=lifecycleCommand(ctx,status,assignments,candidates);setModal(null);void run(command);}catch(e){setError(financeActionMessage(e));}}
 const editSetup=()=>{if(ctx?.status==='draft'){openContext(ctx);return;}if(ctx&&['open','closed'].includes(String(ctx.status))&&window.confirm('Edit assessment setup? Score entry will pause until you open it again. Saved scores will be kept.'))lifecycle('draft');};
 function remove(tableName:ConfigCommand['tableName'],row:ConfigRow,label:string){
  if(!canEdit||!Number.isSafeInteger(row.version)||Number(row.version)<1)return;
  if(!window.confirm(tableName==='assessmentContexts'?`Delete ${label} and all its unpublished scores and configuration? Regular term scores will not change.`:`Delete ${label}?`))return;
  void run({tableName,localId:text(row.id),expectedVersion:Number(row.version),payload:{delete:true}});
 }
 const matches=(value:string)=>value.toLowerCase().includes(search.trim().toLowerCase());
 const filtered=contexts.filter(r=>(!periodFilter||r.academicPeriodId===periodFilter)&&(!statusFilter||r.status===statusFilter)&&matches(`${text(r.name)} ${text(r.shortName)}`)).sort((a,b)=>Number(a.order)-Number(b.order)||text(a.name).localeCompare(text(b.name)));
 const available=ctx&&catalog.periods.some(p=>p.id===ctx.academicPeriodId)?availableClassSubjects(ctx,catalog):[];
 const structures=ctx&&catalog.periods.some(p=>p.id===ctx.academicPeriodId)?availableStructures(ctx,catalog):[];
 const studentOptions=ctx&&classId?eligibleCandidates(ctx,classId,catalog).filter(s=>!candidates.some(c=>c.studentId===s.id&&c.classId===classId)):[];
 const classOptions=catalog.classes.filter(c=>modal==='candidate'?assignments.some(a=>a.classId===c.id&&a.candidateMode==='selected'):available.some(a=>a.classId===c.id));
 const option=(r:ConfigRow,name?:string)=><option key={text(r.id)} value={text(r.id)}>{name||text(r.name)||text(r.fullName)}</option>;
 return <main className="ba-page assessment-applicability-page" style={{'--ba-primary':settings?.primaryColor||'var(--primary-color)'} as React.CSSProperties}>
  <style>{assessmentApplicabilityCss}</style>
  {message&&<div role="status">{message}</div>}
  {error&&<section className="ba-warning" role="alert">{error}{pending.current&&<button type="button" disabled={busy} onClick={()=>{if(pending.current)void run(pending.current);}}>Try again</button>}</section>}
  {busy&&pending.current&&<div role="status">Saving…</div>}
  {!catalogReady&&!error&&<div role="status">Preparing assessments…</div>}
  {!catalogReady&&error&&!busy&&<section className="ba-state"><button type="button" className="ba-state-button" onClick={()=>void run()}>Refresh</button></section>}
  {catalogReady&&(!ctx?<section className="ba-list applicability-list">
   {filtered.map(r=><button key={text(r.id)} type="button" className="student-row applicability-row" onClick={()=>{setSelected(text(r.id));setSearch('');}}><span className="app-icon">📋</span><span className="student-main"><strong>{text(r.name)}</strong><small>{localReady?label(catalog.periods,r.academicPeriodId)+' · ':''}{text(r.status)}</small></span><span className="student-side">›</span></button>)}
   {!filtered.length&&<div className="ba-empty">No assessments.</div>}
  </section>:<>
   <section className="ba-applicability-class-nav"><button className="ba-applicability-class-back" type="button" onClick={()=>{setSelected('');setSearch('');}}><span className="ba-applicability-back-arrow">←</span><span className="ba-applicability-back-label">Assessments</span></button><strong className="ba-applicability-class-name">{text(ctx.name)}</strong><span className="ba-applicability-class-count">{text(ctx.status)}</span></section>
   {ctx.status==='draft'&&<div className="ba-modal-actions"><button type="button" disabled={!draftEditable} onClick={()=>openContext(ctx)}>Edit assessment</button><button type="button" disabled={!draftEditable} onClick={()=>openSubject()}>Add class / subject</button><button type="button" className="primary" disabled={!draftEditable||!assignments.length} onClick={()=>lifecycle('open')}>Open score entry</button></div>}
   {(ctx.status==='open'||ctx.status==='closed')&&<div className="ba-modal-actions"><button type="button" disabled={!canChangeStatus} onClick={editSetup}>Edit assessment setup</button><button type="button" disabled={!canChangeStatus} onClick={()=>lifecycle(ctx.status==='open'?'closed':'open')}>{ctx.status==='open'?'Close score entry':'Reopen score entry'}</button></div>}
   {!projectionReady&&<small role="status">{typeof navigator!=='undefined'&&!navigator.onLine?'Connect to edit assessment settings.':'Preparing assessment details…'}</small>}
   <section className="ba-list applicability-list">{assignments.filter(a=>matches(`${label(catalog.classes,a.classId)} ${label(catalog.subjects,a.subjectId)}`)).map(a=><button key={text(a.id)} type="button" className="student-row applicability-row" disabled={!draftEditable} onClick={()=>openSubject(a)}><span className="app-icon">🔗</span><span className="student-main"><strong>{label(catalog.classes,a.classId)} · {label(catalog.subjects,a.subjectId)}</strong><small>{label(catalog.structures,a.assessmentStructureId)}{a.gradingStructureId?' · '+label(catalog.gradings,a.gradingStructureId):''}</small></span><span className="student-side">{a.candidateMode==='selected'?(projectionReady?candidates.filter(c=>c.classId===a.classId).length:'Selected'):'All'}</span></button>)}</section>
   {projectionReady&&!assignments.length&&<div className="ba-empty">No subjects assigned.</div>}
   {projectionReady&&aggregates.length>0&&<section className="ba-list applicability-list">{aggregates.filter(r=>matches(`${text(r.name)} ${label(catalog.classes,r.classId)}`)).map(r=><button key={text(r.id)} type="button" className="student-row applicability-row" disabled={!draftEditable} onClick={()=>openAggregate(r)}><span className="app-icon">∑</span><span className="student-main"><strong>{text(r.name)}</strong><small>{label(catalog.classes,r.classId)} · {r.metric==='gradePoints'?'Grade points':'Percentage'}</small></span><span className="student-side">›</span></button>)}</section>}
  </>)}
  {modal&&<BranchViewportPortal themeSourceClass=".assessment-applicability-page" onEscape={close}><div className="ba-modal-backdrop"><form className="ba-modal" onSubmit={submit}>
   <div className="ba-modal-head"><h2>{modal==='context'?(editing?'Edit assessment':'New assessment'):modal==='subject'?'Subject':modal==='candidate'?'Candidate':modal==='filter'?'Filter':modal==='aggregate'?'Aggregate rule':'More'}</h2><button type="button" aria-label="Close dialog" onClick={close}>✕</button></div>
   {modal!=='more'&&error&&<section className="ba-warning" role="alert">{error}</section>}
   {modal==='context'&&<div className="ba-form">
    <label className="wide"><span>Name</span><input required maxLength={160} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
    <label><span>Academic period</span><select required disabled={!!editing} value={draft.academicPeriodId} onChange={e=>setDraft({...draft,academicPeriodId:e.target.value})}><option value="">Select</option>{catalog.periods.map(r=>option(r))}</select></label>
    <label><span>Short name</span><input maxLength={40} value={draft.shortName} onChange={e=>setDraft({...draft,shortName:e.target.value})}/></label>
    <label><span>Order</span><input required type="number" min={0} step={1} value={draft.order} onChange={e=>setDraft({...draft,order:e.target.value})}/></label>
    <label className="wide"><span>Description (optional)</span><textarea maxLength={1000} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
   </div>}
   {modal==='subject'&&<div className="ba-form">
    <label><span>Class</span><select required value={classId} onChange={e=>{setClassId(e.target.value);setSubjectDraft({...subjectDraft,classSubjectId:''});}}><option value="">Select</option>{classOptions.map(r=>option(r))}</select></label>
    <label><span>Subject</span><select required value={subjectDraft.classSubjectId} onChange={e=>setSubjectDraft({...subjectDraft,classSubjectId:e.target.value})}><option value="">Select</option>{available.filter(a=>a.classId===classId&&(!assignments.some(s=>s.classSubjectId===a.id)||editing?.classSubjectId===a.id)).map(a=>option(a,label(catalog.subjects,a.subjectId)))}</select></label>
    <label><span>Assessment structure</span><select required value={subjectDraft.assessmentStructureId} onChange={e=>setSubjectDraft({...subjectDraft,assessmentStructureId:e.target.value})}><option value="">Select</option>{structures.map(r=>option(r))}</select></label>
    <label><span>Grading structure</span><select value={subjectDraft.gradingStructureId} onChange={e=>setSubjectDraft({...subjectDraft,gradingStructureId:e.target.value})}><option value="">None</option>{catalog.gradings.map(r=>option(r))}</select></label>
    <label><span>Students</span><select value={subjectDraft.candidateMode} onChange={e=>setSubjectDraft({...subjectDraft,candidateMode:e.target.value==='selected'?'selected':'all'})}><option value="all">All</option><option value="selected">Selected</option></select></label>
   </div>}
   {modal==='candidate'&&<div className="ba-form"><label><span>Class</span><select required value={classId} onChange={e=>{setClassId(e.target.value);setStudentId('');}}><option value="">Select</option>{classOptions.map(r=>option(r))}</select></label><label><span>Student</span><select required value={studentId} onChange={e=>setStudentId(e.target.value)}><option value="">Select</option>{studentOptions.map(r=>option(r))}</select></label>{classId&&<div className="wide"><span>Selected candidates</span>{candidates.filter(c=>c.classId===classId).map(c=><div key={text(c.id)}>{label(catalog.students,c.studentId)} <button type="button" disabled={!draftEditable} onClick={()=>remove('assessmentContextCandidates',c,label(catalog.students,c.studentId))}>Delete</button></div>)}</div>}</div>}
   {modal==='aggregate'&&<AggregateRuleFields rule={aggregateDraft} onChange={setAggregateDraft} assignments={assignments} classes={catalog.classes} subjects={catalog.subjects} gradings={catalog.gradings} gradeRules={gradeRules} editing={!!editing}/>}
   {modal==='filter'&&<div className="ba-form"><label><span>Academic period</span><select value={periodFilter} onChange={e=>setPeriodFilter(e.target.value)}><option value="">All</option>{catalog.periods.map(r=>option(r))}</select></label><label><span>Status</span><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All</option>{['draft','open','closed','published'].map(v=><option key={v}>{v}</option>)}</select></label></div>}
   {modal==='more'&&<div className="ba-menu-list">
    <button type="button" disabled={busy} onClick={()=>{setModal(null);void run();}}><b>Refresh</b></button>
    {draftEditable&&<><button type="button" onClick={()=>openContext(ctx)}><b>Edit assessment</b></button><button type="button" disabled={!assignments.length} onClick={()=>openAggregate()}><b>Add aggregate rule</b></button><button type="button" disabled={!assignments.some(a=>a.candidateMode==='selected')} onClick={openCandidate}><b>Add candidate</b></button><button type="button" onClick={()=>{if(window.confirm('Open score entry?'))lifecycle('open');}}><b>Open score entry</b></button></>}
    {canEdit&&ctx&&['draft','open','closed'].includes(String(ctx.status))&&<button type="button" onClick={()=>remove('assessmentContexts',ctx,text(ctx.name))}><b>Delete assessment</b></button>}
    {canChangeStatus&&ctx&&['open','closed'].includes(String(ctx.status))&&<button type="button" onClick={editSetup}><b>Edit assessment setup</b></button>}
    {canChangeStatus&&ctx?.status==='open'&&<button type="button" onClick={()=>lifecycle('closed')}><b>Close score entry</b></button>}
    {canChangeStatus&&ctx?.status==='closed'&&<button type="button" onClick={()=>lifecycle('open')}><b>Reopen score entry</b></button>}
    {canEdit&&ctx?.status==='closed'&&<button type="button" onClick={()=>{if(window.confirm('Publish acknowledged results using the frozen grading configuration? This cannot be undone. Confirm that all teachers have synchronized their drafts.'))lifecycle('published');}}><b>Publish results</b></button>}
   </div>}
   <div className="ba-modal-actions">{draftEditable&&editing&&modal==='subject'&&<button type="button" onClick={()=>remove('assessmentContextSubjects',editing,label(catalog.subjects,editing.subjectId))}>Delete</button>}{draftEditable&&editing&&modal==='aggregate'&&<button type="button" onClick={()=>remove('aggregateRuleSets',editing,text(editing.name))}>Delete</button>}<button type="button" onClick={close}>{modal==='filter'?'Done':'Close'}</button>{['context','subject','candidate','aggregate'].includes(modal)&&<button className="primary" type="submit" disabled={!canEdit}>Save</button>}</div>
  </form></div></BranchViewportPortal>}
 </main>;
}
