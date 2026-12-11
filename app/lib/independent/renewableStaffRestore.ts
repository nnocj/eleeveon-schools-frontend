/** Pilot first installation and conservative projection refresh. No ordinary portal writes or proposal acknowledgements. */
import type {planRenewablePortal} from '../auth/renewablePortalPreflight';
import {staffRecoveryScope,staffRecoverySuffix} from './staffRecoveryScope';
import {canonical,validateStaffWorkspace} from './staffWorkspaceRecovery';
import {SNAPSHOT_SCHOOL_STORES} from './accountScopedSnapshot';
type Plan=ReturnType<typeof planRenewablePortal>;
const allowed='schools branches teachers students classes subjects academicStructures academicPeriods organizations classSubjects classTeachers assignments studentEnrollments assessmentApplicabilities assessmentComponents assessmentEntries computedResults assessmentStructures assessmentStructureItems gradingStructures gradeRules attendance programs curriculums curriculumPathways curriculumSubjects schoolBranchSettings'.split(' ');
function req<T>(r:IDBRequest<T>){return new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??Error('Staff restore request failed'));});}
function complete(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('Staff restore aborted'));tx.onerror=()=>reject(tx.error??Error('Staff restore failed'));});}
function assertTarget(plan:Plan,selector:string|null,actualName:string){
 if(!['teacher','branch_admin'].includes(plan.membership.role)||!plan.membership.accountId||selector!==plan.licenseId||actualName!==plan.databaseName||plan.databaseName!==`EleeveonIndependentDB_${plan.licenseId}_baseline_v1`+staffRecoverySuffix(plan.membership))throw Error('Staff restore database mismatch');
}
const RECEIPTS='independentAppliedJournals',QUEUE='independentJournalQueue';
type History={version:1;journalDigests:string[]};
function historyEvidence(raw:unknown):History|undefined{
 if(raw===undefined)return undefined;
 const e=raw as History;if(!e||e.version!==1||!Array.isArray(e.journalDigests)||e.journalDigests.length>32000||e.journalDigests.some(d=>typeof d!=='string'||!/^[a-f0-9]{64}$/.test(d))||new Set(e.journalDigests).size!==e.journalDigests.length)throw Error('Invalid renewable refresh history');
 return {version:1,journalDigests:[...e.journalDigests].sort()};
}
const rowEvidence=(rows:unknown[])=>JSON.stringify(rows.map(v=>canonical(v)).sort());
const markerKind='renewable-staff-refresh-v1';
function markerIdentity(plan:Plan){const scope=staffRecoveryScope(plan.membership);return {id:JSON.stringify([markerKind,plan.licenseId,plan.userId,scope]),kind:markerKind,accountId:plan.membership.accountId,scope,licenseId:plan.licenseId,userId:plan.userId,subscriptionId:plan.subscriptionId};}
export async function installRenewableStaffProjection(database:IDBDatabase,raw:unknown,plan:Plan,selector:string|null,signal:AbortSignal,current:()=>boolean,refresh=false){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Staff restore authorization changed');};
 guard();assertTarget(plan,selector,database.name);
 const r=raw as Record<string,unknown>;if(!r||r.licenseId!==plan.licenseId||r.installationId!==plan.installationId||r.subscriptionId!==plan.subscriptionId||r.periodId!==plan.periodId||r.membershipId!==plan.membership.id||r.userId!==plan.userId||r.scope!==staffRecoveryScope(plan.membership))throw Error('Staff restore response binding mismatch');
 const result=validateStaffWorkspace(raw,{accountId:plan.membership.accountId,membership:plan.membership},database);
 if(result.state!=='ready')return {state:result.state,inserted:0} as const;
 if(result.tables.length!==allowed.length||allowed.some(n=>!result.tables.some(t=>t.name===n)))throw Error('Incomplete staff restore projection');
 if(result.tables.some(t=>t.rows.length&&(!plan.features.attendance&&t.name==='attendance'||!plan.features.reports&&t.name==='computedResults')))throw Error('Unlicensed staff records');
 const history=historyEvidence(r.refreshEvidence);
 if(refresh&&!history)throw Error('Verified renewable refresh history required; existing records preserved');
 const identity=markerIdentity(plan);
 const rawRevisions=(r.snapshot as {mutationRevisions?:unknown}).mutationRevisions;
 const mutationRevisions=rawRevisions===undefined?undefined:validateRenewableMutationRevisions(rawRevisions,result.tables,plan,!!history);
 const tableEvidence:Record<string,string>={};
 if(history){let size=0;for(const t of result.tables){const text=rowEvidence(t.rows.map(x=>x.value));if((size+=text.length)>16_000_000)throw Error('Staff refresh baseline exceeds limit');tableEvidence[t.name]=text;}}
 const stores=Array.from(database.objectStoreNames).filter(n=>SNAPSHOT_SCHOOL_STORES.has(n)||n==='independentAppliedJournals'||n==='independentJournalQueue');
 if(!stores.includes('independentAppliedJournals')||!stores.includes('independentJournalQueue')||allowed.some(n=>!stores.includes(n)))throw Error('Incomplete staff restore schema');
 guard();const tx=database.transaction(stores,'readwrite'),done=complete(tx);void done.catch(()=>{});
 const abort=()=>{try{tx.abort();}catch{}};signal.addEventListener('abort',abort,{once:true});
 try{
  let replace=!refresh,adopt=false;
  if(!refresh){
   for(const n of stores){guard();if(await req(tx.objectStore(n).count())!==0)throw Error('Existing local school records or journals; no overwrite');}
  }else{
   if(await req(tx.objectStore(QUEUE).count())!==0)throw Error('Pending local journals; reconcile before refresh');
   const receipts=await req(tx.objectStore(RECEIPTS).getAll()) as Record<string,unknown>[];
   const prior=receipts.length===1?receipts[0]:undefined;
   if(receipts.length&&(!prior||Object.entries(identity).some(([k,v])=>prior[k]!==v)))throw Error('Unresolved local journal evidence; reconcile before refresh');
   const oldTables=prior?.tables as Record<string,string>|undefined;
   if(prior){const old=historyEvidence(prior.history);const next=new Set(history!.journalDigests);if(!old||typeof prior.createdAt!=='string'||!Number.isFinite(Date.parse(prior.createdAt))||Date.parse(result.createdAt)<Date.parse(prior.createdAt)||old.journalDigests.some(d=>!next.has(d)))throw Error('Remote staff history regressed; existing records preserved');
    if(!oldTables||Object.keys(oldTables).length!==allowed.length||allowed.some(n=>typeof oldTables[n]!=='string'))throw Error('Incomplete local refresh baseline');}
   for(const n of stores){guard();if(n===QUEUE||n===RECEIPTS)continue;const store=tx.objectStore(n);
    if(!allowed.includes(n)){if(await req(store.count())!==0)throw Error('Untracked local school records; reconcile before refresh');continue;}
    const rows=await req(store.getAll());if(rowEvidence(rows)!==(prior?oldTables![n]:tableEvidence[n]))throw Error('Local staff records changed or baseline missing; reconcile before refresh');
   }
   adopt=!prior;replace=!!prior&&result.tables.some(t=>oldTables![t.name]!==tableEvidence[t.name]);
   if(replace)for(const t of result.tables){guard();await req(tx.objectStore(t.name).clear());}
  }
  if(replace)for(const t of result.tables){const store=tx.objectStore(t.name);if(store.keyPath!=='id'||store.autoIncrement)throw Error('Staff restore schema mismatch');for(const row of t.rows){guard();await req(store.add(row.value));}}
  if(history){guard();await req(tx.objectStore(RECEIPTS).put({...identity,createdAt:result.createdAt,history,tables:tableEvidence,...(mutationRevisions?{mutationRevisions}:{})}));}
  guard();await done;return {state:refresh?(adopt?'baseline-adopted':replace?'refreshed':'unchanged'):'restored',inserted:replace?result.count:0} as const;
 }catch(e){abort();await done.catch(()=>{});throw e;}finally{signal.removeEventListener('abort',abort);}
}
export async function restoreExistingRenewableStaffDatabase(raw:unknown,plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Staff restore authorization changed');};
 guard();assertTarget(plan,selector,actualName);
 if(typeof factory.databases!=='function')throw Error('Safe database discovery unavailable');
 const known=await factory.databases();guard();if(!known.some(d=>d.name===plan.databaseName))return {state:'missing-database',inserted:0} as const;
 const database=await new Promise<IDBDatabase>((resolve,reject)=>{
  const open=factory.open(plan.databaseName);let stopped=false;
  const fail=(e:unknown)=>{stopped=true;signal.removeEventListener('abort',cancel);reject(e);};
  const cancel=()=>fail(Error('Staff restore cancelled'));
  signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();
  open.onupgradeneeded=()=>{open.transaction?.abort();fail(Error('Database creation or upgrade prohibited'));};open.onerror=()=>fail(Error('Staff database open failed'));open.onblocked=()=>fail(Error('Staff database blocked'));
  open.onsuccess=()=>{signal.removeEventListener('abort',cancel);if(stopped||signal.aborted){open.result.close();reject(Error('Staff restore cancelled'));return;}resolve(open.result);};
 });
 try{return await installRenewableStaffProjection(database,raw,plan,selector,signal,current);}finally{database.close();}
}

/** Explicit first recovery may initialize the exact baseline on a missing device. */
export async function restoreRenewableStaffDatabase(raw:unknown,plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB){
 const guard=()=>{signal.throwIfAborted();if(!current()||Date.now()>=plan.expiresAt*1000)throw Error('Staff restore authorization changed');};
 guard();assertTarget(plan,selector,actualName);
 const r=raw as Record<string,unknown>;
 if(!r||r.accountId!==plan.membership.accountId||r.licenseId!==plan.licenseId||r.installationId!==plan.installationId||r.subscriptionId!==plan.subscriptionId||r.periodId!==plan.periodId||r.membershipId!==plan.membership.id||r.userId!==plan.userId||r.scope!==staffRecoveryScope(plan.membership)||typeof r.connected!=='boolean')throw Error('Staff restore response binding mismatch');
 if(!r.connected||r.snapshot===null){if(r.snapshot!==null)throw Error('Unexpected staff recovery payload');return {state:r.connected?'no-managed-backup':'drive-disconnected',inserted:0} as const;}
 const {openRenewableRecoveryDatabase}=await import('./renewableDatabaseInitialization');guard();
 const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,factory);
 try{return await installRenewableStaffProjection(db,raw,plan,selector,signal,current);}finally{db.close();}
}

/** Only an existing exact schema is eligible for a projection refresh. The caller
 * serializes the network fetch and installation and checks the proposal queue. */
export async function refreshRenewableStaffDatabase(raw:unknown,plan:Plan,selector:string|null,actualName:string,signal:AbortSignal,current:()=>boolean,factory:IDBFactory=indexedDB){
 signal.throwIfAborted();assertTarget(plan,selector,actualName);
 const {openRenewableRecoveryDatabase}=await import('./renewableDatabaseInitialization');
 const db=await openRenewableRecoveryDatabase(plan,selector,actualName,signal,current,factory,true);
 try{return await installRenewableStaffProjection(db,raw,plan,selector,signal,current,true);}finally{db.close();}
}

/** Only exact revisions for rows present in the validated projection. Attendance
 * evidence is optional (its independent proposal flag may be disabled). */
export function validateRenewableMutationRevisions(raw:unknown,tables:{name:string;rows:{key:string}[]}[],plan:Plan,history:boolean){
 if(!history||!Array.isArray(raw)||raw.length>100000)throw Error('Verified mutation history required');
 const primary=plan.membership.role==='teacher'?'assessmentEntries':plan.membership.role==='branch_admin'?'students':null;
 if(!primary)throw Error('Staff mutation scope required');
 const names=[primary,...(primary==='assessmentEntries'&&plan.features.attendance&&raw.some(r=>r?.table==='attendance')?['attendance']:[])];
 const expected=new Set(names.flatMap(n=>(tables.find(t=>t.name===n)?.rows??[]).map(r=>JSON.stringify([n,r.key]))));
 if(expected.size!==raw.length)throw Error('Incomplete authoritative mutation revisions');
 return raw.map(r=>{if(!r||typeof r.id!=='string'||!expected.delete(JSON.stringify([r.table,r.id]))||typeof r.revision!=='string'||!/^[a-f0-9]{64}$/.test(r.revision))throw Error('Invalid authoritative mutation revision');return {table:r.table as string,id:r.id as string,revision:r.revision as string};});
}
