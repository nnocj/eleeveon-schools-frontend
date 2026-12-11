'use client';
import {useEffect,useRef,useState} from 'react';
import {apiClient} from '../../lib/api/apiClient';
import {getSessionGeneration,isSessionGenerationCurrent,registerSessionAbortController,subscribeToSessionGeneration} from '../../lib/auth/sessionGeneration';
import {verifyManagedBackupOwner} from '../../lib/independent/managedRecovery';
type Inventory={accountId:string;complete:boolean;published:number;unpublished:number;review:number;publishedBytes:number;pendingBytes:number;reviewAfterDays:number;candidates:{name:string;createdTime:string;modifiedTime:string;bytes:number}[]};
const size=(bytes:number)=>`${(bytes/1048576).toLocaleString(undefined,{maximumFractionDigits:2})} MiB`;
export default function ManagedBackupInventory({accountId}:{accountId:string}){
 const [result,setResult]=useState<Inventory|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const request=useRef<AbortController|null>(null);
 useEffect(()=>{const unsubscribe=subscribeToSessionGeneration(()=>{request.current?.abort();request.current=null;setBusy(false);setResult(null);setMessage('');});return()=>{unsubscribe();request.current?.abort();request.current=null;};},[accountId]);
 async function inspect(){
  if(request.current)return;
  const c=new AbortController(),generation=getSessionGeneration(),unregister=registerSessionAbortController(c);request.current=c;setBusy(true);setResult(null);setMessage('Checking Drive metadata…');
  const valid=()=>!c.signal.aborted&&isSessionGenerationCurrent(generation)&&request.current===c;
  try{
   await verifyManagedBackupOwner(accountId,c.signal,generation);if(!valid())return;
   const data=await apiClient<Inventory>('/drive-connection/managed-recovery/inventory',{signal:c.signal});if(!valid())return;
   if(data.accountId!==accountId)throw Error('Inventory account mismatch');
   setResult(data);setMessage(data.complete?'Inventory checked.':'Partial inventory — only observed files are counted.');
  }catch{if(valid())setMessage('Backup inventory unavailable. No backup files were changed.');}
  finally{unregister();if(request.current===c){request.current=null;if(!c.signal.aborted)setBusy(false);}}
 }
 return <section aria-label="Managed backup inventory" className="space-y-2 border-t pt-2"><h3 className="font-semibold">Backup history and storage</h3><button type="button" disabled={busy} className="underline disabled:opacity-50" onClick={()=>void inspect()}>{busy?'Checking…':'Check Google Drive storage'}</button><p role="status">{message}</p>{result&&<><p>Published managed files: {result.published} ({size(result.publishedBytes)}). These counts are based on filenames, not a fresh archive verification.</p><p>Unpublished candidates: {result.unpublished} ({size(result.pendingBytes)}).</p><p>Candidates unchanged for at least {result.reviewAfterDays} days: {result.review}. Age alone does not prove abandonment.</p>{result.candidates.length>0&&<details><summary>Older candidates for review (up to 20)</summary><ul className="space-y-1 break-all">{result.candidates.map((x,i)=><li key={`${x.name}:${i}`}>{x.name} · {size(x.bytes)} · {new Date(x.modifiedTime).toLocaleString()}</li>)}</ul></details>}<p>Keep all recovery files and journals until recovery has been verified and any interrupted attempts reconciled. This check never deletes or changes Drive files.</p></>}</section>;
}
