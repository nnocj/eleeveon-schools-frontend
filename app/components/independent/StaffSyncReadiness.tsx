'use client';
import {useEffect,useState} from 'react';
import type {VerifiedIndependentIdentity} from '../../lib/auth/independentVerifiedIdentity';
import {apiClient} from '../../lib/api/apiClient';
import {flushStaffProposals} from '../../lib/independent/staffProposalQueue';
import {startJournalScheduler} from '../../lib/independent/journalScheduler';
import {staffCacheScope,readStaffRosterCache,writeStaffRosterCache,clearStaffRosterCache,validateStaffRoster,type StaffRosterSnapshot} from '../../lib/independent/staffRosterCache';
type Status={accountId:string;membershipId:string;role:string;schoolId:string;branchId:string;teacherId:string|null;edition:string;connected:boolean};
export default function StaffSyncReadiness({identity}:{identity:VerifiedIndependentIdentity}){return <StaffRoster key={staffCacheScope(identity.grant)} identity={identity}/>;}
function StaffRoster({identity}:{identity:VerifiedIndependentIdentity}){
 const g=identity.grant;const scope=staffCacheScope(g);
 const [enabled,setEnabled]=useState(false);const [snapshot,setSnapshot]=useState<StaffRosterSnapshot|null>(null);const [message,setMessage]=useState('Experimental staff roster cache disabled.');
 useEffect(()=>{if(!enabled||g.role==='owner')return;let active=true;
 const stop=startJournalScheduler(async signal=>{
 const verify=async()=>{
 const s=await apiClient<Status>('/drive-connection/staff-sync/status',{signal});signal.throwIfAborted();
 if(s.accountId!==g.accountId||s.membershipId!==g.membershipId||s.role!==g.role||s.schoolId!==g.schoolId||s.branchId!==g.branchId||s.teacherId!==g.teacherId||s.edition!==g.edition)throw new Error('Staff scope changed');
 return s;};
 const s=await verify();
 if(!s.connected){await clearStaffRosterCache(scope);if(active){setSnapshot(null);setMessage('Drive disconnected.');}return;}
 const r=await apiClient<{published:boolean;roster:unknown;expiresAt?:number}>('/drive-connection/staff-sync/roster',{signal});signal.throwIfAborted();
 if(!r.published){await clearStaffRosterCache(scope);if(active){setSnapshot(null);setMessage('No current roster.');}return;}
 const valid=validateStaffRoster(r);await writeStaffRosterCache(scope,valid);
 const uploaded=await flushStaffProposals(scope,async()=>{const current=await verify();if(!current.connected)throw Error('Drive disconnected');},signal);if(active){setSnapshot(valid);setMessage(`Roster cached; ${uploaded} proposals uploaded (not yet applied).`);}
 },state=>{if(!active)return;if(state.phase==='offline'){void readStaffRosterCache(scope).then(v=>{if(active&&!navigator.onLine){setSnapshot(v);setMessage(v?'Offline — cached roster.':'Offline — no valid cached roster.');}}).catch(()=>{if(active)setSnapshot(null);});}if(state.phase==='blocked'){setSnapshot(null);setMessage('Authorization or synchronization failed.');void clearStaffRosterCache(scope).catch(()=>{});}},60000);
 const timer=setInterval(()=>setSnapshot(v=>v&&v.expiresAt>Date.now()?v:null),1000);return()=>{active=false;stop();clearInterval(timer);};
 },[enabled,scope,g.accountId,g.membershipId,g.role,g.schoolId,g.branchId,g.teacherId,g.edition]);
 if(g.role==='owner')return null;
 return <section className="px-4 py-2 text-xs"><p role="status">{message}</p><button type="button" onClick={()=>{if(enabled){setEnabled(false);setSnapshot(null);void clearStaffRosterCache(scope).catch(()=>setMessage('Cache removal failed; clear site data on this test device.'));setMessage('Experimental cache disabled.');}else setEnabled(true);}}>{enabled?'Disable experimental cache':'Enable experimental cache (test device only)'}</button>{snapshot&&snapshot.expiresAt>Date.now()&&<details><summary>Cached roster ({snapshot.roster.length})</summary>Diagnostic only; not imported into portal records.</details>}</section>;
}
