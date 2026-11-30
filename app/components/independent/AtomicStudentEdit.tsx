'use client';
import {useState} from 'react';
import {db, type Student} from '../../lib/db';
import {requireJournalOwner} from '../../lib/independent/journalAudit';
import {loadJournalKey} from '../../lib/independent/journalKeyVault';
import {recordRevision} from '../../lib/independent/recordRevision';
import {commitJournalChanges} from '../../lib/independent/atomicJournalQueue';
import {flushAtomicJournalQueue} from '../../lib/independent/flushAtomicJournalQueue';
import {SyncStatus} from '../../lib/constants/syncStatus';

// Explicit experimental workflow: no hooks on ordinary portal writes.
export default function AtomicStudentEdit({accountId}:{accountId:string}) {
 const [id,setId]=useState(''),[name,setName]=useState(''),[loaded,setLoaded]=useState<{row:Student;revision:string}|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function run(action:'load'|'save'|'flush') {
  if(busy)return;setBusy(true);setMessage('');
  try {
   await requireJournalOwner(accountId);
   if(!db.isOpen() || !db.name.startsWith('EleeveonIndependentDB') || db.verno!==5)throw new Error('Open the Independent version 5 workspace first');
   if(action==='load') {
    setLoaded(null);setName('');const row=await db.students.get(id.trim());
    if(!row||row.accountId!==accountId||row.isDeleted)throw new Error('Active student not found in this account');
    setLoaded({row,revision:await recordRevision(row)});setName(row.fullName);setMessage('Student loaded. Review before saving.');
   } else if(action==='save') {
    if(!loaded||loaded.row.accountId!==accountId||!name.trim()||name.trim().length>200)throw new Error('Load a student and enter a valid name');
    if(name.trim()===loaded.row.fullName)throw new Error('No change to save');
    const key=await loadJournalKey(accountId);if(!key)throw new Error('Enroll the synchronization key first');
    const storageKey='eleeveon-experimental-journal-device:'+accountId;
    let deviceId=localStorage.getItem(storageKey);if(!deviceId){deviceId=crypto.randomUUID();localStorage.setItem(storageKey,deviceId);}
    const row:Student={...loaded.row,fullName:name.trim(),updatedAt:Date.now(),version:loaded.row.version+1,updatedByDeviceId:deviceId,synced:SyncStatus.PENDING};
    await requireJournalOwner(accountId);
    const batch=await commitJournalChanges(db,accountId,deviceId,key,[{table:'students',key:row.id,operation:'put',value:row,baseRevision:loaded.revision}]);
    setLoaded(null);setName('');setMessage('Student saved with durable encrypted journal '+batch+'. Upload is manual.');
   } else {
    const count=await flushAtomicJournalQueue(db,accountId);setMessage(`${count} atomic journals uploaded and verified.`);
   }
  }catch(e){setMessage(e instanceof Error?e.message:'Operation failed');}finally{setBusy(false);}
 }
 return <details className="border rounded p-3 mt-3"><summary>Experimental atomic student name edit</summary><p>Test accounts only. This edits a real local record and queues an encrypted journal. Ordinary portal edits are not captured.</p><label>Student record ID<input className="block border rounded p-2" value={id} disabled={busy} onChange={e=>{setId(e.target.value);setLoaded(null);setName('');}}/></label><button type="button" disabled={busy||!id.trim()} onClick={()=>void run('load')}>Load student</button>{loaded&&<div><p>Original name: {loaded.row.fullName}</p><label>New full name<input className="block border rounded p-2" value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></label><button type="button" disabled={busy||!name.trim()||name.trim()===loaded.row.fullName} onClick={()=>void run('save')}>Save name and queue journal</button></div>}<button className="block mt-2" type="button" disabled={busy} onClick={()=>void run('flush')}>Upload atomic pending journals</button><p role="status">{message}</p></details>;
}
