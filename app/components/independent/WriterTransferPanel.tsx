"use client";
import { useState, useRef } from 'react';
import type Dexie from 'dexie';
import { readWriterRecoveryStatus } from '../../lib/independent/writerRecoveryEvidence';
import { loadJournalKey } from '../../lib/independent/journalKeyVault';
import { prepareReceivingTransfer, executeCooperativeTransfer, completeReceivingTransfer, type ReceivingEvidence } from '../../lib/independent/cooperativeWriterTransfer';
import { recoverAbandonedWriter, LOSS_ACKNOWLEDGEMENT } from '../../lib/independent/abandonedWriterRecovery';

type Status = Awaited<ReturnType<typeof readWriterRecoveryStatus>>;
export default function WriterTransferPanel({db,accountId}:{db:Dexie;accountId:string}) {
 const [status,setStatus]=useState<Status|null>(null);
 const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [error,setError]=useState('');
 const [evidence,setEvidence]=useState(''), [incoming,setIncoming]=useState('');
 const [verified,setVerified]=useState(false), [loss,setLoss]=useState(false), [password,setPassword]=useState('');
 const running=useRef(false);
 async function key(){const k=await loadJournalKey(accountId);if(!k)throw Error('Provision the existing school journal key on this device first.');return k;}
 async function run(action:()=>Promise<void>){
  if(running.current)return;running.current=true;setBusy(true);setError('');setMessage('');
  try{await action();}catch(e){setError(e instanceof Error?e.message:'Operation failed');}
  finally{try{setStatus(await readWriterRecoveryStatus(accountId));}catch{setStatus(null);}setPassword('');setVerified(false);setLoss(false);setBusy(false);running.current=false;}
 }
 const btn='rounded-lg border px-3 py-2 text-sm disabled:opacity-50';
 return <section className="mt-4 rounded-xl border p-4 space-y-3" aria-label="Writer transfer and recovery">
 <h3 className="font-semibold">Writer transfer and recovery</h3>
 <p className="text-sm">Experimental independent-device coordination. Close other tabs, stop school operations and verify backups before starting. An interrupted operation may leave this device suspended.</p>
 <button type="button" className={btn} disabled={busy} onClick={()=>void run(async()=>{setStatus(await readWriterRecoveryStatus(accountId));})}>Check writer status</button>
 {status&&<div className="space-y-1 text-sm"><p>Authority: {status.registered?(status.credentialMatches?'This device':'Another device'):'Not registered'}</p><p>Generation: {status.generation??'—'}</p><p>Lease expires: {status.leaseExpiresAt?new Date(status.leaseExpiresAt).toLocaleString():'—'}</p><p>Unresolved reservations: {status.pendingReservations}</p><p>{status.transferEnabled?'Test operations enabled':'Transfer and recovery disabled for this account'}</p></div>}
 {status?.transferEnabled&&status.registered&&<div className="space-y-3">
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={verified} disabled={busy} onChange={e=>setVerified(e.target.checked)}/>I independently verified the latest available backup, restored the receiving device where necessary, and closed other application tabs.</label>
 {!status.credentialMatches&&<>
 <button type="button" className={btn} disabled={busy||!verified||!!status.pendingReservations} onClick={()=>void run(async()=>{setEvidence(JSON.stringify(await prepareReceivingTransfer(db,accountId,await key())));setMessage('Receiving device suspended. Send the evidence below to the current writer.');})}>Prepare receiving device</button>
 {evidence&&<label className="block text-sm">Receiving evidence (copy to current writer)<textarea readOnly value={evidence} className="block w-full rounded border bg-transparent p-2" rows={4}/></label>}
 <details className="rounded border p-3 space-y-2"><summary className="cursor-pointer font-medium">Recover lost or damaged writer</summary>
 <p className="text-sm text-red-600">Local-only records on the old device may be permanently lost. Recovery cannot retrieve them. Do not recover a temporarily disconnected device.</p>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={loss} disabled={busy} onChange={e=>setLoss(e.target.checked)}/>I accept possible loss of unsynchronized records.</label>
 <label className="block text-sm">Owner password<input type="password" autoComplete="current-password" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)} className="block w-full rounded border bg-transparent p-2"/></label>
 <button type="button" className={btn} disabled={busy||!verified||!loss||!password||!!status.pendingReservations||!status.leaseExpiresAt||Date.parse(status.leaseExpiresAt)>Date.now()} onClick={()=>void run(async()=>{await recoverAbandonedWriter(db,accountId,await key(),password,LOSS_ACKNOWLEDGEMENT);setMessage('Recovery confirmed; receiving authority verified.');})}>Recover abandoned writer</button></details></>}
 {status.credentialMatches&&<>
 <label className="block text-sm">Receiving-device evidence<textarea value={incoming} disabled={busy} onChange={e=>setIncoming(e.target.value)} className="block w-full rounded border bg-transparent p-2" rows={4}/></label>
 <button type="button" className={btn} disabled={busy||!verified||!incoming.trim()||!!status.pendingReservations} onClick={()=>void run(async()=>{const target=JSON.parse(incoming) as ReceivingEvidence;if(!target||target.accountId!==accountId)throw Error('Evidence belongs to a different account');await executeCooperativeTransfer(db,accountId,target);setIncoming('');setMessage('Transfer accepted. This device remains suspended. Complete on the receiving device.');})}>Transfer writer authority</button>
 <button type="button" className={btn} disabled={busy||!verified} onClick={()=>void run(async()=>{await completeReceivingTransfer(db,accountId,await key());setMessage('Receiving authority and journal evidence verified; suspension released.');})}>Complete receiving or interrupted recovery</button></>}
 </div>}
 {busy&&<p role="status">Checking or processing. Do not close this page.</p>}{message&&<p role="status">{message}</p>}{error&&<p role="alert" className="text-red-600">{error}. Check writer status before retrying. Do not manually remove suspension.</p>}
 </section>;
}
