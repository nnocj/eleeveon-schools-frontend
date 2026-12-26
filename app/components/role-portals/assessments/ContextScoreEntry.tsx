"use client";
import {WorkspacePickerGrid,WorkspacePickerCard,WorkspacePickerTrail,WorkspacePickerEmpty} from "./WorkspacePickerCards";
import React,{useEffect,useImperativeHandle,useRef,useState,forwardRef} from 'react';
import type {Student,AssessmentStructureItem} from '../../../lib/db/db';
import type {Scope,Draft} from '../../../lib/sync/financeAssessmentOutbox';
import {financeActionMessage} from '../../../lib/sync/financePortalRequests';
import {readFinanceAssessmentPreview,readCachedAssessmentEntry,prefetchAssessmentEntry} from '../../../lib/sync/financeAssessmentPreview';
import {drainAssessmentDrafts} from '../../../lib/sync/financeAssessmentAutoDrain';
import {openFinanceAssessmentScoreOutbox} from '../../../lib/sync/financeAssessmentOutboxPreview';
import {assessmentChoices,canEnter,eligibleRoster,directItems,scoreRows,draftRows,displayValue,makeScoreCommand,cellKey,text,savedContextProgress,type RecordRow,type SubjectScope} from '../../../lib/assessments/contextScoreEntry';
import ExcelExportSheet from '../../excel/ExcelExportSheet';
import {buildScoreWorkbook,planScoreWorkbook,type WorkbookContext} from '../../../lib/assessments/contextScoreWorkbook';
import {downloadContextScoreExcel,readContextScoreExcel} from '../../../lib/assessments/contextScoreExcel';
import {printBranchTable} from '../shell/BranchTablePrint';
import {IS_INDEPENDENT_RUNTIME,isIndependentPwaRoute} from '../../../lib/independent/runtimeMode';
import {readFinancePortalMembership} from '../../../lib/sync/financePortalMembership';
import {assertAccountId} from '../../../lib/sync/syncConfig';
import {getSessionGeneration,isSessionGenerationCurrent,subscribeToSessionGeneration} from '../../../lib/auth/sessionGeneration';
export const contextScorePreviewEnabled=!IS_INDEPENDENT_RUNTIME;
export type ContextScoreActions={save:()=>void;refresh:()=>void;print:()=>void;canLeave:()=>boolean;editing:()=>boolean;excel:()=>void};
type Props={scope:Scope;subject:SubjectScope;className:string;subjectName:string;legacyName:string;students:Student[];items:AssessmentStructureItem[];allowed:boolean;search:string;genderMatches:(student:Student)=>boolean;completionFilter:'all'|'empty'|'partial'|'complete';viewMode:'cards'|'table'|'summary';photoFor:(student:Student)=>string|undefined;onLegacy:()=>void;onBack:()=>void};
type Box=Awaited<ReturnType<typeof openFinanceAssessmentScoreOutbox>>;
const errorText=financeActionMessage;
const accessDenied=(e:unknown)=>[401,403].includes(Number((e as {status?:number})?.status));
export default forwardRef<ContextScoreActions,Props>(function ContextScoreEntry(p,ref){
 const [initialCache]=useState(()=>readCachedAssessmentEntry(p.scope));
 const [records,setRecords]=useState<RecordRow[]>(()=>initialCache?.records??[]),[drafts,setDrafts]=useState<Draft[]>([]),[choiceId,setChoiceId]=useState(''),[edits,setEdits]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[ready,setReady]=useState(initialCache?.complete??false),[catalogReady,setCatalogReady]=useState(!!initialCache),[outboxReady,setOutboxReady]=useState(false),[message,setMessage]=useState(''),[started,setStarted]=useState(false);
 const [excelOpen,setExcelOpen]=useState(false),[excelBusy,setExcelBusy]=useState<string|null>(null);const fileInput=useRef<HTMLInputElement>(null);
 const box=useRef<Box|null>(null),active=useRef(false),working=useRef(false),generation=useRef(getSessionGeneration());
 const viewLocked=useRef(false);viewLocked.current=started||Object.keys(edits).length>0;
 const guard=()=>{const s=p.scope;if(!active.current||!isSessionGenerationCurrent(generation.current)||isIndependentPwaRoute()||assertAccountId()!==s.accountId)throw Error('Workspace changed.');const m=readFinancePortalMembership(s.accountId);if(m.membershipId!==s.membershipId||m.role!==s.role||m.schoolId!==s.schoolId||m.branchId!==s.branchId)throw Error('Workspace changed.');};
 async function snapshot(){guard();const response=await readFinanceAssessmentPreview();guard();if(['accountId','membershipId','schoolId','branchId','role'].some(k=>response[k as keyof Scope]!==p.scope[k as keyof Scope]))throw Error('Unexpected workspace.');setRecords(response.records);setReady(true);setCatalogReady(true);}
 async function refresh(){if(working.current)return;if(Object.keys(edits).length){setMessage('Save or discard edits before refreshing.');return;}working.current=true;setBusy(true);setMessage('');try{guard();if(!box.current)box.current=await openFinanceAssessmentScoreOutbox();guard();await snapshot();for(const d of await box.current.list())if(d.state!=='pending'&&d.command.payload.classSubjectId===p.subject.classSubjectId&&d.command.payload.academicPeriodId===p.subject.academicPeriodId){try{await box.current.acceptMatchingServerValue(d.command.localId);}catch{/* Only exact acknowledged matches are removed. */}}setDrafts(await box.current.list());guard();setOutboxReady(true);}catch(e){if(active.current){if(accessDenied(e)){setRecords([]);setReady(false);setCatalogReady(false);}setMessage(errorText(e));}}finally{working.current=false;if(active.current)setBusy(false);}}
 // Card selection is synchronous from the scoped cache. The already-started
 // workspace prefetch and local draft queue finish independently in the background.
 useEffect(()=>{
  active.current=true;let disposed=false;
  const current=()=>!disposed&&active.current&&isSessionGenerationCurrent(generation.current);
  const invalidate=()=>{setRecords([]);setReady(false);setCatalogReady(false);setOutboxReady(false);box.current=null;setDrafts([]);};
  const restoreDrafts=async()=>{try{guard();const outbox=await openFinanceAssessmentScoreOutbox();guard();const stored=await outbox.list();guard();if(current()){box.current=outbox;setDrafts(stored);setOutboxReady(true);}}catch(e){if(current())setMessage(errorText(e));}};
  const warm=async()=>{try{const cached=await prefetchAssessmentEntry(p.scope);if(!current())return;guard();
   if(cached&&!working.current&&!viewLocked.current){setRecords(cached.records);setReady(cached.complete);setCatalogReady(true);setMessage(old=>old==="Connect once to load assessments."?"":old);}
   else if(!cached&&typeof navigator!=="undefined"&&!navigator.onLine){setMessage("Connect once to load assessments.");}
   else if(!cached&&typeof navigator!=="undefined"&&navigator.onLine&&!working.current&&!viewLocked.current){const response=await readFinanceAssessmentPreview();if(!current())return;guard();if(['accountId','membershipId','schoolId','branchId','role'].some(k=>response[k as keyof Scope]!==p.scope[k as keyof Scope]))throw Error('Unexpected workspace.');if(!working.current&&!viewLocked.current){setRecords(response.records);setReady(true);setCatalogReady(true);}}
  }catch(e){if(!current())return;const safe=readCachedAssessmentEntry(p.scope);
   if(!safe){setRecords([]);setReady(false);setCatalogReady(false);setMessage(errorText(e));}
  }};
  const sessionChanged=()=>{if(!isSessionGenerationCurrent(generation.current))invalidate();};
  const unsubscribe=subscribeToSessionGeneration(sessionChanged);
  const onStorage=(e:StorageEvent)=>{if(e.key==='eleeveon_session_generation'||e.key==='eleeveon_logout_in_progress')sessionChanged();};
  const onOnline=()=>{void warm();};
  void restoreDrafts();void warm();
  window.addEventListener('online',onOnline);window.addEventListener('storage',onStorage);
  return()=>{disposed=true;active.current=false;unsubscribe();window.removeEventListener('online',onOnline);window.removeEventListener('storage',onStorage);};
 },[]); // parent keys by membership, class subject, period and session scope
 useEffect(()=>{const workspace=document.querySelector<HTMLElement>('.role-shell.workspace-locked-scroll .app-content')||document.querySelector<HTMLElement>('.role-shell.branch-workspace-layout .app-content');if(workspace)workspace.scrollTop=0;else window.scrollTo(0,0);},[choiceId]);
 const dirty=Object.keys(edits).length>0;
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const choices=assessmentChoices(records,p.scope,p.subject),choice=choices.find(c=>c.assignment.id===choiceId);
 const roster=choice?eligibleRoster(p.students,records,p.scope,choice):[],items=choice?directItems(p.items,p.scope,choice):[];
 let scores=new Map<string,Record<string,unknown>>(),invalid=false;try{if(choice)scores=scoreRows(records,p.scope,choice);}catch{invalid=true;}
 const pending=choice?draftRows(drafts,choice):new Map<string,Draft>();
 const allowed=!!choice&&ready&&!invalid&&canEnter(choice,p.allowed,Date.now())&&outboxReady&&!!box.current;
 // Only already-saved drafts in the visible assignment are eligible. No unsaved edits,
 // automatic review retry, background session persistence or Independent activation.
 const hasQueuedDrafts=drafts.some(d=>d.state==='pending'&&d.command.payload.contextSubjectId===choiceId);
 useEffect(()=>{if(!choiceId||!allowed||dirty||!ready||!hasQueuedDrafts)return;let stopped=false;
  const tick=async()=>{if(stopped||working.current||!box.current||!navigator.onLine||document.visibilityState!=='visible')return;
   const outbox=box.current;working.current=true;setBusy(true);
   try{guard();const sent=await drainAssessmentDrafts({assignmentId:choiceId,list:outbox.list,flushOne:id=>outbox.flushOne(id),guard,canRun:()=>!stopped&&navigator.onLine&&document.visibilityState==='visible',limit:10});guard();if(!stopped){setDrafts(await outbox.list());if(sent)await snapshot();}}
   catch(e){if(active.current&&!stopped){try{setDrafts(await outbox.list());}catch{}setMessage(errorText(e));}}
   finally{working.current=false;if(active.current)setBusy(false);}
  };
  const interval=window.setInterval(()=>void tick(),30000);const online=()=>void tick();window.addEventListener('online',online);return()=>{stopped=true;window.clearInterval(interval);window.removeEventListener('online',online);};
 },[choiceId,allowed,dirty,ready,hasQueuedDrafts]);
 const query=p.search.trim().toLowerCase();
 const value=(s:Student,i:AssessmentStructureItem)=>{const k=cellKey(String(s.id),String(i.id));return edits[k]??displayValue(pending.get(k)?.command.payload??scores.get(k));};
 const completed=(s:Student)=>items.filter(i=>value(s,i).trim()!=='').length;
 const visible=roster.filter(s=>{const n=completed(s);return p.genderMatches(s)&&`${s.fullName||''} ${s.admissionNumber||''}`.toLowerCase().includes(query)&&(p.completionFilter==='all'||p.completionFilter==='empty'&&n===0||p.completionFilter==='partial'&&n>0&&n<items.length||p.completionFilter==='complete'&&items.length>0&&n===items.length);});
 const canLeave=()=>!working.current&&(!dirty||window.confirm('Discard unsaved score edits? Saved drafts are retained.'));
 const back=()=>{if(!canLeave())return;setEdits({});setStarted(false);setMessage('');if(choiceId)setChoiceId('');else p.onBack();};
 async function save(){if(!choice||!allowed||working.current||!box.current)return;const outbox=box.current;working.current=true;setBusy(true);setMessage('');try{
  guard();const commands=Object.entries(edits).map(([key,v])=>{const s=roster.find(s=>items.some(i=>cellKey(String(s.id),String(i.id))===key));const i=s&&items.find(i=>cellKey(String(s.id),String(i.id))===key);if(!s||!i)throw Error('Candidate or item changed. Refresh before saving.');return {key,command:makeScoreCommand(choice,String(s.id),String(i.id),i.maxScore,v,scores.get(key),pending.get(key),()=>crypto.randomUUID())};});
  for(const {key,command} of commands){guard();await outbox.enqueue(command);if(active.current){setEdits(old=>{const next={...old};delete next[key];return next;});setDrafts(await outbox.list());}}
  guard();const queued=(await outbox.list()).filter(d=>d.command.payload.contextSubjectId===choice.assignment.id&&d.state==='pending');
  for(const d of queued){guard();if(!await outbox.flushOne(d.command.localId))break;guard();const c=d.command;setRecords(old=>[...old.filter(r=>!(r.tableName==='contextScores'&&r.row.id===c.localId)),{tableName:'contextScores',row:{...c.payload,id:c.localId,accountId:p.scope.accountId,schoolId:p.scope.schoolId,branchId:p.scope.branchId,version:c.expectedVersion+1}}]);setDrafts(await outbox.list());}
  guard();const remaining=await outbox.list();setDrafts(remaining);const outstanding=remaining.filter(d=>d.command.payload.contextSubjectId===choice.assignment.id);setMessage(outstanding.some(d=>d.state!=='pending')?'Some scores changed on another device. Your edits are retained.':outstanding.length?'Scores saved on this device; not uploaded yet.':'Scores saved.');
 }catch(e){if(active.current){try{setDrafts(await outbox.list());}catch{/* workspace changed */}setMessage(errorText(e));}}finally{working.current=false;if(active.current)setBusy(false);}}
 async function review(d:Draft){if(!box.current||working.current)return;working.current=true;setBusy(true);setMessage('');try{guard();await box.current.acceptMatchingServerValue(d.command.localId);setDrafts(await box.current.list());await snapshot();setMessage('Matching server score confirmed.');}catch(e){if(active.current)setMessage(errorText(e));}finally{working.current=false;if(active.current)setBusy(false);}}
 function print(){if(!choice||invalid||!ready)return;try{guard();printBranchTable({title:text(choice.context.name),subtitle:`${p.className} · ${p.subjectName} · Saved server scores`,columns:[{key:'student',label:'Students'},...items.map(i=>({key:String(i.id),label:`${i.name} /${i.maxScore}`}))],rows:visible.map(s=>({student:{text:s.fullName,detail:s.admissionNumber,image:p.photoFor(s)},...Object.fromEntries(items.map(i=>[String(i.id),displayValue(scores.get(cellKey(String(s.id),String(i.id))))||'—']))}))});}catch(e){setMessage(errorText(e));}}
 function workbookContext():WorkbookContext{guard();if(!choice||!ready||invalid||!items.length)throw Error('Select an available assessment first.');return {scope:p.scope,choice,roster,items,scores,pending};}
 async function exportExcel(blank:boolean){if(working.current)return;working.current=true;setExcelBusy(blank?'template':'export');try{const c=workbookContext();if(dirty||pending.size)throw Error('Save or resolve drafts before exporting acknowledged scores.');await downloadContextScoreExcel(buildScoreWorkbook(c,blank),guard);guard();}catch(e){if(active.current)setMessage(errorText(e));}finally{working.current=false;if(active.current){setExcelBusy(null);setExcelOpen(false);}}}
 async function importExcel(file:File){if(working.current)return;working.current=true;setExcelBusy('import');setBusy(true);try{if(!allowed||dirty||pending.size)throw Error('Resolve existing drafts and edits before importing.');const c=workbookContext();const matrix=await readContextScoreExcel(file);guard();if(!canEnter(c.choice,p.allowed,Date.now()))throw Error('Score entry is closed.');const edits=planScoreWorkbook(c,matrix);const count=Object.keys(edits).length;if(count&&!window.confirm(`Review ${count} imported score edit(s)? Nothing is saved until you choose Save.`))return;setEdits(edits);setStarted(true);setMessage(count?`${count} imported edit(s). Review and Save.`:'No changed scores.');}catch(e){if(active.current)setMessage(errorText(e));}finally{working.current=false;if(active.current){setExcelBusy(null);setBusy(false);setExcelOpen(false);}}}
 useImperativeHandle(ref,()=>({save:()=>{if(!choice){setMessage('Select an assessment.');return;}if(!started&&allowed)setStarted(true);else void save();},refresh:()=>{void refresh();},print,canLeave,editing:()=>!!choiceId,excel:()=>{if(!choice||!ready){setMessage('Select an assessment first.');return;}setExcelOpen(true);}}));
 function input(s:Student,i:AssessmentStructureItem){const k=cellKey(String(s.id),String(i.id)),d=pending.get(k);return <React.Fragment key={String(i.id)}><input className="ae-score-input" type="text" aria-label={`${s.fullName} · ${i.name} (0–${i.maxScore}, Absent or Exempt)`} title="Score, Absent, Exempt or blank (pending)" value={value(s,i)} placeholder={`/${i.maxScore}`} disabled={!allowed||!started||busy||!!d&&d.state!=='pending'} onChange={e=>setEdits(old=>({...old,[k]:e.target.value}))}/>{d&&<small>{d.state==='pending'?'Saved locally':<button type="button" disabled={busy} onClick={()=>void review(d)}>Review</button>}</small>}</React.Fragment>;}
 if(!choiceId)return <>
  <WorkspacePickerTrail back={{label:"Class subjects",onClick:back}} context={`${p.className} · ${p.subjectName}`} onContext={()=>void refresh()}/>
  <WorkspacePickerGrid label="Assessments">
    <WorkspacePickerCard kind="subject" title={p.legacyName} onOpen={p.onLegacy}/>
    {choices.filter(c=>`${text(c.context.name)} ${text(c.context.shortName)}`.toLowerCase().includes(query)).map(c=>{
      const progress=ready?savedContextProgress(p.students,p.items,records,p.scope,c):undefined;
      return <WorkspacePickerCard key={text(c.assignment.id)} kind="subject" title={text(c.context.name)} detail={text(c.context.shortName)||text(c.context.status)}
        note={progress?progress.entered+"/"+progress.expected+" saved · "+progress.completion+"% done":undefined}
        status={progress?.expected&&progress.completion===100?"green":canEnter(c,p.allowed,Date.now())?"orange":"red"} onOpen={()=>{setChoiceId(text(c.assignment.id));setStarted(false);setMessage('');}}/>;})}
  </WorkspacePickerGrid>
  {!catalogReady&&!message&&<WorkspacePickerEmpty>Preparing assessments…</WorkspacePickerEmpty>}
  {message&&<div className="ae-entry-projection-warning" role="status">{message}</div>}
 </>;
 if(!choice)return <><WorkspacePickerTrail back={{label:"Assessments",onClick:back}}/><WorkspacePickerEmpty>Assessment unavailable. Refresh or return.</WorkspacePickerEmpty></>;
 if(!ready)return <><WorkspacePickerTrail back={{label:"Assessments",onClick:back}} context={text(choice.context.name)}><button type="button" className="workspace-picker-pill" disabled={busy} onClick={()=>void refresh()}>Refresh</button></WorkspacePickerTrail><WorkspacePickerEmpty>{message||(typeof navigator!=="undefined"&&!navigator.onLine?"Connect to load scores for this assessment.":"Preparing scores…")}</WorkspacePickerEmpty></>;
 return <><section className="ae-entry-topbar"><button type="button" className="ae-entry-back" onClick={back}>← <span>Assessments</span></button><span className="ae-entry-location" title={text(choice.context.name)}>{text(choice.context.name)}</span><span className="ae-entry-count">{roster.reduce((n,s)=>n+completed(s),0)}/{roster.length*items.length}</span><button type="button" className="ae-entry-start" disabled={!allowed||busy||started} onClick={()=>setStarted(true)}>{started?'Active':'Start'}</button><button type="button" className="ae-entry-save" disabled={!allowed||busy||(!started&&!pending.size)} onClick={()=>void save()}>{busy?'Saving':'Save'}</button></section>
 <ExcelExportSheet open={excelOpen} onClose={()=>{if(!excelBusy)setExcelOpen(false);}} title="Assessment Excel" subtitle={text(choice.context.name)} busyKey={excelBusy} actions={[{key:'import',title:'Import assessment scores',disabled:!allowed||dirty||!!pending.size,onClick:()=>fileInput.current?.click()},{key:'template',title:'Download blank score sheet',disabled:dirty||!!pending.size,onClick:()=>exportExcel(true)},{key:'export',title:'Export current scores',disabled:dirty||!!pending.size,onClick:()=>exportExcel(false)}]}/><input ref={fileInput} type="file" accept=".xlsx" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importExcel(f);}}/>
 {message&&<div className="ae-entry-projection-warning" role="status">{message}</div>}{invalid&&<div role="alert">Duplicate score records require review.</div>}{!allowed&&!invalid&&<div role="status">Read only</div>}{!items.length&&<div role="status">No configured direct-entry items.</div>}{!visible.length&&<div role="status">No matching candidates.</div>}
 {p.viewMode==='cards'?<section className="ae-list ae-entry-list">{visible.map(s=><article key={String(s.id)} className="ae-score-card"><div className="ae-score-head"><span className="ae-portrait" aria-hidden="true">{p.photoFor(s)?<img src={p.photoFor(s)} alt="" loading="lazy" decoding="async"/>:<span>{String(s.fullName||"S").trim().slice(0,1).toUpperCase()}</span>}</span><div className="ae-student-label"><strong>{s.fullName}</strong><span>{s.admissionNumber}</span></div><i className={completed(s)===items.length?'done':'partial'}>{completed(s)}/{items.length}</i></div><div className="ae-score-grid">{items.map(i=><label key={String(i.id)}><span>{i.name}</span><small>/{i.maxScore}</small>{input(s,i)}</label>)}</div></article>)}</section>:<section className="ae-table-card"><div className="ae-table-scroll"><table><thead><tr><th>Students ({visible.length})</th>{p.viewMode==='summary'?<th>Entered</th>:items.map(i=><th key={String(i.id)}>{i.name}<span>/{i.maxScore}</span></th>)}</tr></thead><tbody>{visible.map(s=><tr key={String(s.id)}><td><strong>{s.fullName}</strong><span>{s.admissionNumber}</span></td>{p.viewMode==='summary'?<td>{completed(s)}/{items.length}</td>:items.map(i=><td key={String(i.id)}>{input(s,i)}</td>)}</tr>)}</tbody></table></div></section>}</>;
});
