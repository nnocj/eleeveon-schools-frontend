"use client";
import React,{useEffect,useRef,useState} from 'react';
import {openFinanceRequirementsPreview,type FinanceScope,type FinanceCommand,type FinancePreviewRow} from '../../../lib/sync/financeRequirementsPreview';
import {readFinancePortalMembership} from '../../../lib/sync/financePortalMembership';
import {financeActionMessage,temporaryFinanceError} from '../../../lib/sync/financePortalRequests';
import {createProspectusTemplate} from '../../../lib/finance/prospectusTemplates';
import {requirementBalance} from '../../../lib/finance/requirementPlanning';
import type {FeeStructureItem,Student} from '../../../lib/db/db';
type Props={scope:FinanceScope;classId:string;className:string;periodId:string;periodName:string;students:Student[];requirements:FeeStructureItem[];onClose:()=>void;onPreviewNotice?:(studentId:string,records:FinancePreviewRow[],guard:()=>void)=>void};
const errorText=financeActionMessage;
/** Explicit preview only. No ledger writes or migration. */
export default function DedicatedRequirementsPreview(p:Props){
 const [records,setRecords]=useState<FinancePreviewRow[]>([]),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[message,setMessage]=useState(''),[templateId,setTemplateId]=useState(''),[name,setName]=useState(''),[selected,setSelected]=useState<string[]>([]),[mode,setMode]=useState<'class'|'selected'>('class'),[studentId,setStudentId]=useState(''),[receiptQty,setReceiptQty]=useState('1');
 const active=useRef(false),locked=useRef(false),api=useRef<ReturnType<typeof openFinanceRequirementsPreview>|null>(null),pending=useRef<FinanceCommand|null>(null);
 const [uncertain,setUncertain]=useState(false);
 const pendingKey=useRef('');
 function remember(command:FinanceCommand|null){
  pending.current=command;
  try{if(pendingKey.current){if(command)sessionStorage.setItem(pendingKey.current,JSON.stringify(command));else sessionStorage.removeItem(pendingKey.current);}}catch{/* In-memory request remains available. */}
 }
 async function read(){if(locked.current)return;locked.current=true;setBusy(true);try{if(!api.current)api.current=openFinanceRequirementsPreview(p.scope);const response=await api.current.read();if(active.current){setRecords(response.records);setLoaded(true);setMessage('');}}catch(e){if(active.current)setMessage(errorText(e));}finally{locked.current=false;if(active.current)setBusy(false);}}
 useEffect(()=>{active.current=true;
  void (async()=>{try{const m=readFinancePortalMembership(p.scope.accountId);pendingKey.current=JSON.stringify(['eleeveon-finance-pending',p.scope,m.membershipId,p.classId,p.periodId]);const stored=sessionStorage.getItem(pendingKey.current);if(stored)pending.current=JSON.parse(stored) as FinanceCommand;}catch{/* No recoverable request. */}
   await read();if(active.current&&pending.current){setUncertain(true);await send(pending.current);}
  })();
  return()=>{active.current=false;};},[]);
 function close(){if(!locked.current)p.onClose();}
 async function send(command:FinanceCommand){if(locked.current||!api.current)return;if(pending.current&&pending.current.requestId!==command.requestId)return;locked.current=true;remember(command);setBusy(true);try{const response=await api.current.write(command);remember(null);if(active.current){setRecords(response.records);if(command.action==='delete'&&command.payload.tableName==='requirementTemplates')setTemplateId('');setUncertain(false);setMessage(command.action==='delete'?'Deleted.':'Saved.');}}catch(e){if(active.current){const retry=temporaryFinanceError(e);if(!retry)remember(null);setUncertain(retry);setMessage(errorText(e));}}finally{locked.current=false;if(active.current)setBusy(false);}}
 useEffect(()=>{const online=()=>{if(pending.current&&!locked.current)void send(pending.current);};window.addEventListener('online',online);return()=>window.removeEventListener('online',online);},[]);
 function assign(){try{const target=mode==='class'?{mode:'class' as const,classIds:[p.classId]}:{mode:'selected' as const,studentIds:selected};const payload={academicPeriodId:p.periodId,target,...(templateId?{templateId}:{template:createProspectusTemplate(name,p.requirements)})};void send({requestId:crypto.randomUUID(),action:'assign',payload});}catch(e){setMessage(errorText(e));}}
 async function previewNotice(){if(locked.current||!api.current||!p.onPreviewNotice||!studentId||pending.current)return;locked.current=true;setBusy(true);try{const client=api.current;const response=await client.read();client.guard();if(active.current)p.onPreviewNotice(studentId,response.records,client.guard);}catch(e){if(active.current)setMessage(errorText(e));}finally{locked.current=false;if(active.current)setBusy(false);}}
 const templates=records.flatMap(r=>r.tableName==='requirementTemplates'&&r.row.active?[r.row]:[]);
 const requirements=records.flatMap(r=>r.tableName==='studentRequirements'&&r.row.classId===p.classId&&r.row.academicPeriodId===p.periodId&&r.row.studentId===studentId?[r.row]:[]);
 const receipts=records.flatMap(r=>r.tableName==='studentRequirementReceipts'?[r.row]:[]);
 const disabled=busy||uncertain||!loaded;
 function remove(tableName:'requirementTemplates'|'studentRequirements',id:string,version:number,name:string){if(!disabled&&window.confirm(`Delete ${name}? Existing invoices and receipts will not be changed.`))void send({requestId:crypto.randomUUID(),action:'delete',payload:{tableName,id,expectedVersion:version}});}
 const chosenTemplate=templates.find(t=>t.id===templateId);
 return <div className="ef-overlay"><section className="ef-sheet" role="dialog" aria-modal="true" aria-label="Requirements"><header><strong>Requirements</strong><button type="button" onClick={close} disabled={busy}>×</button></header>
 <small className="ef-help">{p.className} · {p.periodName}. Dedicated records do not modify issued notices or fees.</small>{message&&<div className="ef-message" role="status">{message}</div>}
 <div className="ef-actions"><button type="button" onClick={()=>void read()} disabled={busy}>Refresh</button>{uncertain&&<><button type="button" disabled={busy} onClick={()=>{if(pending.current)void send(pending.current);}}>Try again</button></>}</div>
 <fieldset className="ef-target-scope" disabled={disabled}><legend>Assign template</legend><label className="ef-field"><span>Template</span><select value={templateId} onChange={e=>setTemplateId(e.target.value)}><option value="">Copy current class requirements</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 {chosenTemplate&&<button type="button" disabled={disabled} onClick={()=>remove('requirementTemplates',chosenTemplate.id,chosenTemplate.version,chosenTemplate.name)}>Delete template</button>}{!templateId&&<label className="ef-field"><span>Template name</span><input maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>}
 <label className="ef-field"><span>Apply to</span><select value={mode} onChange={e=>setMode(e.target.value==='selected'?'selected':'class')}><option value="class">Entire class</option><option value="selected">Selected students</option></select></label>
 {mode==='selected'&&<div className="ef-batch-class-grid">{p.students.map(s=><label key={s.id}><input type="checkbox" checked={selected.includes(s.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,s.id]:old.filter(x=>x!==s.id))}/>{s.fullName}</label>)}</div>}
 <button type="button" onClick={assign} disabled={disabled||(!templateId&&(!name.trim()||!p.requirements.length))||(mode==='selected'&&!selected.length)}>Assign</button></fieldset>
 <fieldset className="ef-target-scope" disabled={disabled}><legend>Materials received</legend><label className="ef-field"><span>Student</span><select value={studentId} onChange={e=>setStudentId(e.target.value)}><option value="">Select student</option>{p.students.map(s=><option key={s.id} value={s.id}>{s.fullName}</option>)}</select></label>
 {studentId&&<label className="ef-field"><span>Quantity received</span><input type="number" min="1" step="1" value={receiptQty} onChange={e=>setReceiptQty(e.target.value)}/></label>}
 {requirements.map(r=>{const history=receipts.filter(x=>x.studentRequirementId===r.id);try{const balance=requirementBalance(r.quantity,history,r.status);return <React.Fragment key={r.id}><div className="ef-line"><span>{r.name}<small>{balance.received} / {r.quantity} {r.unit}</small></span><button type="button" disabled={disabled||!Number.isSafeInteger(Number(receiptQty))||Number(receiptQty)<1||Number(receiptQty)>balance.outstanding} onClick={()=>void send({requestId:crypto.randomUUID(),action:'receipt',payload:{requirementId:r.id,quantity:Number(receiptQty)}})}>+ Receive</button>{!history.length&&<button type="button" disabled={disabled} onClick={()=>remove('studentRequirements',r.id,r.version,r.name)}>Delete</button>}</div>{history.length>0&&<details><summary>History</summary>{history.map(h=><div className="ef-line" key={h.id}><small>{new Date(h.receivedAt).toLocaleDateString()} · {h.reversalOfId?'Reversal':'Received'} {h.quantity}</small>{!h.reversalOfId&&!history.some(x=>x.reversalOfId===h.id)&&<button type="button" disabled={disabled} onClick={()=>{if(window.confirm('Reverse this receipt?'))void send({requestId:crypto.randomUUID(),action:'reverse',payload:{requirementId:r.id,reversalOfId:h.id}});}}>Reverse</button>}</div>)}</details>}</React.Fragment>;}catch{return <div key={r.id} role="alert">Receipt history needs review.</div>;}})}
 {studentId&&!requirements.length&&<small>No dedicated requirements assigned.</small>}{p.onPreviewNotice&&<button type="button" disabled={disabled||!studentId} onClick={()=>void previewNotice()}>Preview next-term notice</button>}</fieldset>
 </section></div>;
}
