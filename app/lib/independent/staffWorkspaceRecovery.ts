import {staffImageSize} from './staffRecoveryImages';
import {apiClient} from '../api/apiClient';
import {getSessionGeneration,isSessionGenerationCurrent} from '../auth/sessionGeneration';
import {getStoredActiveMembership} from '../auth/activeMembership';
import {restoreVerifiedIndependentIdentity,type VerifiedIndependentIdentity} from '../auth/independentVerifiedIdentity';
import {revalidateIndependentIdentity} from '../auth/revalidateIndependentIdentity';
import {SNAPSHOT_SCHOOL_STORES} from './accountScopedSnapshot';
import {isEmptyRecoveryTarget,type ManagedRecoveryResult} from './managedRecovery';
import {staffRecoveryEnabled,staffDatabaseMatches,staffRecoveryScope} from './staffRecoveryScope';
import {validateMutationRevisions,staffProposalEnabled,type MutationRevision} from './managedStaffRevision';
const legacyPermitted=new Set('schools branches teachers students classes subjects academicStructures academicPeriods organizations classSubjects classTeachers assignments studentEnrollments assessmentApplicabilities assessmentComponents assessmentEntries computedResults assessmentStructures assessmentStructureItems gradingStructures gradeRules attendance'.split(' '));
const expanded=['programs','curriculums','curriculumPathways','curriculumSubjects','schoolBranchSettings'];
const permitted=new Set([...legacyPermitted,...expanded]);
function request<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Recovery request failed'));});}
function finished(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Recovery aborted'));tx.onerror=()=>reject(tx.error??Error('Recovery failed'));});}
export function validateStaffWorkspace(response:unknown,identity:Pick<VerifiedIndependentIdentity,'accountId'|'membership'>,database:IDBDatabase){
 const r=response as any,m=identity.membership;if(!r||r.accountId!==identity.accountId||r.scope!==staffRecoveryScope(m)||typeof r.connected!=='boolean')throw Error('Staff recovery binding mismatch');
 if(!r.connected||r.snapshot===null)return {state:!r.connected?'drive-disconnected':'no-managed-backup'} as const;
 const s=r.snapshot;if(!s||s.indexedDBVersion!==database.version||!Number.isFinite(Date.parse(s.createdAt))||!Array.isArray(s.tables)||s.tables.length>permitted.size)throw Error('Incompatible staff snapshot');
 let count=0,imageBytes=0;const names=new Set<string>();
 for(const t of s.tables){if(!t||!permitted.has(t.name)||names.has(t.name)||!database.objectStoreNames.contains(t.name)||t.keyPath!=='id'||t.autoIncrement!==false||!Array.isArray(t.rows))throw Error('Unexpected staff recovery store');names.add(t.name);const ids=new Set<string>();
  for(const x of t.rows){const v=x?.value;if(++count>100000||!v||typeof v!=='object'||Array.isArray(v)||typeof v.id!=='string'||x.key!==v.id||ids.has(v.id)||v.accountId!==identity.accountId||!(t.name==='schools'?v.id===m.schoolId:t.name==='branches'?v.id===m.branchId&&v.schoolId===m.schoolId:v.schoolId===m.schoolId&&v.branchId===m.branchId)||t.name==='teachers'&&m.role==='teacher'&&v.id!==m.teacherId)throw Error('Unexpected staff recovery record');for(const field of ['photo','logo'])if(v[field]!==undefined){const allowed=field==='photo'?['students','teachers'].includes(t.name):['schools','branches','schoolBranchSettings'].includes(t.name);if(!allowed)throw Error('Unexpected staff image');if((imageBytes+=staffImageSize(v[field]))>2*1024*1024)throw Error('Staff image budget exceeded');}ids.add(v.id);}
 }
 if(!count||!s.tables.some((t:any)=>t.name==='schools'&&t.rows.length===1)||!s.tables.some((t:any)=>t.name==='branches'&&t.rows.length===1))throw Error('Staff institution records missing');
 return {state:'ready',tables:s.tables as {name:string;rows:{key:string;value:Record<string,unknown>}[]}[],count,createdAt:s.createdAt as string} as const;
}
const RECEIPTS='independentAppliedJournals',QUEUE='independentJournalQueue';
const refreshEnabled=(accountId:string)=>process.env.NEXT_PUBLIC_ELEEVEON_STAFF_REFRESH_TEST_ACCOUNT===accountId;
const markerId=(scope:string)=>JSON.stringify(['staff-refresh-baseline-v1',scope]);
type Evidence={version:1;journalDigests:string[]};
function evidence(raw:unknown):Evidence|undefined{
 if(raw===undefined)return undefined;
 const e=raw as Evidence;if(!e||e.version!==1||!Array.isArray(e.journalDigests)||e.journalDigests.length>32000||e.journalDigests.some(d=>typeof d!=='string'||!/^[a-f0-9]{64}$/.test(d))||new Set(e.journalDigests).size!==e.journalDigests.length)throw Error('Invalid staff refresh history');
 return {version:1,journalDigests:[...e.journalDigests].sort()};
}
// Full exact row evidence rather than trusting mutable sync flags or timestamps.
// Only plain JSON records are supported; unusual locally edited records fail closed.
export function canonical(v:unknown,depth=0):string{
 if(depth>40)throw Error('Unsupported local record nesting');
 if(v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return JSON.stringify(v);
 if(Array.isArray(v))return '['+v.map(x=>canonical(x,depth+1)).join(',')+']';
 if(!v||typeof v!=='object'||Object.getPrototypeOf(v)!==Object.prototype)throw Error('Unsupported local record; preserve and reconcile');
 const r=v as Record<string,unknown>;return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k],depth+1)).join(',')+'}';
}
function rowEvidence(rows:unknown[]):string{
 const entries=rows.map(v=>canonical(v)).sort();return JSON.stringify(entries);
}
type Marker={id:string;accountId:string;kind:'staff-refresh-baseline-v1';scope:string;createdAt:string;history:Evidence;tables:Record<string,string>;mutationRevisions?:MutationRevision[]};
/** Conservative refresh: replace a complete academic projection only if every
 * locally stored row is unchanged since its last verified projection. */
export async function recoverStaffWorkspace(database:IDBDatabase,identity:VerifiedIndependentIdentity,signal:AbortSignal,forceRefresh=false):Promise<ManagedRecoveryResult>{
 const generation=getSessionGeneration(),scope=staffRecoveryScope(identity.membership);
 const guard=()=>{signal.throwIfAborted();const current=getStoredActiveMembership();if(!staffRecoveryEnabled(identity.accountId)||!isSessionGenerationCurrent(generation)||!current||staffRecoveryScope(current)!==scope||!staffDatabaseMatches(database.name,identity.membership))throw Error('Staff recovery session or database changed');};
 const verify=async()=>{guard();const verified=await restoreVerifiedIndependentIdentity();if(!verified||verified.userId!==identity.userId||staffRecoveryScope(verified.membership)!==scope||verified.grant.licenseId!==identity.grant.licenseId||verified.grant.installationId!==identity.grant.installationId)throw Error('Online verified staff authorization required');const validation=await revalidateIndependentIdentity(verified);guard();if(validation==='offline')throw Error('Online verification temporarily unavailable');if(validation!=='verified')throw Error('Online verified staff authorization required');};
 guard();const empty=await isEmptyRecoveryTarget(database),refresh=refreshEnabled(identity.accountId);
 if(!empty&&(!forceRefresh||!refresh||typeof navigator!=='undefined'&&navigator.onLine===false))return {state:'existing'};
 await verify();
 let acknowledgements:typeof import('./managedStaffAcknowledgements')|undefined;let proposalIds:string[]=[];
 if(process.env.NEXT_PUBLIC_ELEEVEON_STAFF_MANAGED_PROPOSAL_SYNC_TEST_ACCOUNT===identity.accountId&&staffProposalEnabled(identity.accountId)){
  acknowledgements=await import('./managedStaffAcknowledgements');proposalIds=await acknowledgements.pendingAcknowledgements(identity);guard();
 }
 const raw=await apiClient<unknown>('/drive-connection/staff-sync/workspace',{method:'POST',body:{licenseId:identity.grant.licenseId,installationId:identity.grant.installationId,...(proposalIds.length?{proposalIds}:{})},signal});guard();
 const result=validateStaffWorkspace(raw,identity,database);if(result.state!=='ready')return {state:result.state};
 const history=refresh?evidence((raw as {refreshEvidence?:unknown}).refreshEvidence):undefined;
 const mutationRevisions=history&&staffProposalEnabled(identity.accountId)?validateMutationRevisions((raw as any).snapshot.mutationRevisions,identity.membership.role,result.tables,process.env.NEXT_PUBLIC_ELEEVEON_STAFF_ATTENDANCE_TEST_ACCOUNT===identity.accountId):undefined;
 if(!empty&&!history)throw Error('Verified refresh history unavailable; existing work preserved');
 await verify();const stores=Array.from(database.objectStoreNames).filter(n=>SNAPSHOT_SCHOOL_STORES.has(n)||['independentJournalQueue','independentAppliedJournals'].includes(n));
 const tx=database.transaction(stores,'readwrite'),done=finished(tx);void done.catch(()=>{});const abort=()=>{try{tx.abort();}catch{}};signal.addEventListener('abort',abort,{once:true});
 try{
  const tableEvidence:Record<string,string>={};let replace=empty;
  if(history){
   if(!stores.includes(RECEIPTS)||!stores.includes(QUEUE))throw Error('Staff refresh metadata stores missing');
   const expected=stores.filter(n=>permitted.has(n));
   if(expected.length!==permitted.size||result.tables.length!==expected.length||expected.some(n=>!result.tables.some(t=>t.name===n)))throw Error('Incomplete staff projection; existing records preserved');
   let bytes=0;for(const t of result.tables){const text=rowEvidence(t.rows.map(r=>r.value));bytes+=text.length;if(bytes>16_000_000)throw Error('Staff refresh baseline exceeds limit');tableEvidence[t.name]=text;}
  }
  if(empty){for(const n of stores){guard();if(await request(tx.objectStore(n).count())!==0)throw Error('Local records appeared; no overwrite');}}
  else{
   if(!history)throw Error('Missing verified refresh history');
   const receipts=await request(tx.objectStore(RECEIPTS).getAll()) as Marker[];
   if(await request(tx.objectStore(QUEUE).count())!==0)throw Error('Pending local journals; reconcile before refresh');
   const prior=receipts.length===1?receipts[0]:undefined;
   if(receipts.length&&(!prior||prior.id!==markerId(scope)||prior.accountId!==identity.accountId||prior.scope!==scope||prior.kind!=='staff-refresh-baseline-v1'))throw Error('Unresolved local journal evidence; reconcile before refresh');
   if(prior){const old=evidence(prior.history);const next=new Set(history.journalDigests);if(!old||!Number.isFinite(Date.parse(prior.createdAt))||Date.parse(result.createdAt)<Date.parse(prior.createdAt)||old.journalDigests.some(d=>!next.has(d)))throw Error('Remote staff history regressed; existing work preserved');}
   const priorNames=Object.keys(prior?.tables??{});const legacy=!!prior&&priorNames.length===legacyPermitted.size&&[...legacyPermitted].every(n=>Object.hasOwn(prior.tables,n));
   for(const n of stores){guard();if(n===RECEIPTS||n===QUEUE)continue;
    const store=tx.objectStore(n);
    if(!permitted.has(n)){if(await request(store.count())!==0)throw Error('Untracked local school records; reconcile before refresh');continue;}
    const current=rowEvidence(await request(store.getAll()));
    if(current!==(prior?(legacy&&expanded.includes(n)?'[]':prior.tables?.[n]):tableEvidence[n]))throw Error('Local staff records changed or baseline missing; reconcile before refresh');
   }
   // Without an older baseline only adopt an identical server projection.
   if(prior){replace=result.tables.some(t=>prior.tables[t.name]!==tableEvidence[t.name]);if(replace)for(const t of result.tables){guard();await request(tx.objectStore(t.name).clear());}}
  }
  if(replace){
   for(const t of result.tables){const store=tx.objectStore(t.name);if(store.keyPath!=='id'||store.autoIncrement)throw Error('Staff recovery store schema mismatch');for(const row of t.rows){guard();await request(store.add(row.value));}}
  }
  if(history){guard();const marker:Marker={id:markerId(scope),accountId:identity.accountId,kind:'staff-refresh-baseline-v1',scope,createdAt:result.createdAt,history,tables:tableEvidence,...(mutationRevisions?{mutationRevisions}:{})};await request(tx.objectStore(RECEIPTS).put(marker));}
  guard();await done;
 }catch(e){abort();await done.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',abort);}
 // Only mark publication after the verified projection is committed. Failure
 // leaves the proposal durable; a subsequent refresh can retry acknowledgement.
 if(acknowledgements&&proposalIds.length){guard();await acknowledgements.applyStaffAcknowledgements(identity,proposalIds,(raw as {proposalAcknowledgements?:unknown}).proposalAcknowledgements,guard);}
 return empty?{state:'restored',inserted:result.count}:{state:'existing'};
}
