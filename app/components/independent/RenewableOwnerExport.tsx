'use client';
import {useEffect,useRef,useState} from 'react';
import {browserRenewableSession} from '../../lib/auth/renewableSessionBrowser';
import {registerSessionAbortController,subscribeToSessionGeneration} from '../../lib/auth/sessionGeneration';
import type {planRenewablePortal} from '../../lib/auth/renewablePortalPreflight';
import {sameSummaryScope} from '../../lib/independent/renewableReadOnlySummary';
import {prepareRenewableOwnerExport} from '../../lib/independent/renewableOwnerExport';
import {APP_DB_NAME} from '../../lib/db/db-version';
type Plan=ReturnType<typeof planRenewablePortal>;
export default function RenewableOwnerExport({plan}:{plan:Plan}){
 const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const active=useRef<AbortController|null>(null),latest=useRef(plan);latest.current=plan;
 useEffect(()=>{const clear=()=>{active.current?.abort();active.current=null;setPassword('');setConfirm('');setBusy(false);setMessage('');};const hide=()=>{if(document.visibilityState!=='visible')clear();};const stop=subscribeToSessionGeneration(clear);window.addEventListener('storage',clear);window.addEventListener('popstate',clear);document.addEventListener('visibilitychange',hide);return()=>{active.current?.abort();stop();window.removeEventListener('storage',clear);window.removeEventListener('popstate',clear);document.removeEventListener('visibilitychange',hide);};},[]);
 const run=async()=>{if(active.current||password!==confirm||password.length<12||password.length>256)return;const ctrl=new AbortController();active.current=ctrl;const unregister=registerSessionAbortController(ctrl),timer=setTimeout(()=>ctrl.abort(),60000);setBusy(true);setMessage('Preparing encrypted archive…');const passphrase=password;setPassword('');setConfirm('');try{
  const pilot=await browserRenewableSession(),before=await pilot.runtime.preflight(),selector=new URLSearchParams(location.search).get('license');
  const current=()=>!ctrl.signal.aborted&&active.current===ctrl&&pilot.current()&&document.visibilityState==='visible'&&selector===new URLSearchParams(location.search).get('license')&&sameSummaryScope(before,latest.current)&&Date.now()<latest.current.expiresAt*1000;
  const verify=async()=>{const fresh=await pilot.runtime.preflight();if(!current()||!sameSummaryScope(before,fresh))throw Error('Export authorization changed');};
  if(!current()||!sameSummaryScope(before,plan))throw Error('Export authorization changed');
  const result=await prepareRenewableOwnerExport(before,selector,APP_DB_NAME,passphrase,ctrl.signal,current,verify);if(!current())throw Error('Export authorization changed');
  const url=URL.createObjectURL(new Blob([result.content],{type:'application/octet-stream'}));try{const a=document.createElement('a');a.href=url;a.download=result.filename;document.body.appendChild(a);try{a.click();}finally{a.remove();}}finally{setTimeout(()=>URL.revokeObjectURL(url),60000);}
  setMessage(`Encrypted archive verified (${result.records.toLocaleString()} records). Download requested; confirm the file was saved and retain the passphrase separately.`);
 }catch{if(active.current===ctrl)setMessage('Export unavailable. Verify the active Owner session, database, pending journals and pilot size limit. No records were modified.');}finally{clearTimeout(timer);unregister();if(active.current===ctrl){active.current=null;setBusy(false);}}};
 return <section className="space-y-3 rounded-xl border p-4"><h2 className="font-semibold">Encrypted school-data export</h2><p className="text-sm">Save an encrypted copy of the existing Owner database, including committed journal receipts. Reconcile pending journals first. Keep the passphrase separately. This does not upload to Google Drive or include external files. Available only under a valid signed Owner session; 8 MiB pilot limit.</p><label className="block text-sm">Backup passphrase<input type="password" autoComplete="new-password" maxLength={256} className="block w-full rounded border p-2" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><label className="block text-sm">Confirm passphrase<input type="password" autoComplete="new-password" maxLength={256} className="block w-full rounded border p-2" value={confirm} onChange={e=>setConfirm(e.target.value)} disabled={busy}/></label><button className="rounded border px-3 py-2" disabled={busy||password.length<12||password!==confirm} onClick={()=>void run()}>Prepare encrypted download</button><p role="status" className="text-sm">{message}</p></section>;
}
