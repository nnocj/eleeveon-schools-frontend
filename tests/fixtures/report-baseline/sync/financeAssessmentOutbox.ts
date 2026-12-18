/** Development-only outbox for independent assessment scores in Cloud mode.
 * A locally saved draft is not an accepted server score. Never use generic sync.
 * Atomic store operations must serialize read/modify/write across tabs. */
export type Scope = {accountId:string;membershipId:string;schoolId:string;branchId:string;role:'branch_admin'|'teacher'};
export type ScorePayload = {academicPeriodId:string;contextId:string;contextSubjectId:string;classId:string;classSubjectId:string;subjectId:string;studentId:string;assessmentStructureItemId:string;status:'scored'|'absent'|'exempt'|'pending';score?:number};
export type ScoreCommand = {tableName:'contextScores';localId:string;expectedVersion:number;payload:ScorePayload};
export type Draft = {command:ScoreCommand;state:'pending'|'sending'|'review';queuedAt:number;attemptId?:string;reason?:string};
export type Outbox = {scope:Scope;drafts:Draft[]};
export type PreviewResponse = Scope & {records:{tableName:string;row:Record<string,unknown>}[]};
export interface OutboxStore { mutate<T>(key:string,update:(previous:Outbox|undefined)=>{next:Outbox;result:T}):Promise<T> }
const ids=['academicPeriodId','contextId','contextSubjectId','classId','classSubjectId','subjectId','studentId','assessmentStructureItemId'] as const;
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const scopeFields=['accountId','membershipId','schoolId','branchId','role'] as const;
export function scopeKey(s:Scope){if(!scopeFields.every(k=>typeof s[k]==='string'&&s[k].trim()&&s[k].length<=160)||!['branch_admin','teacher'].includes(s.role))throw Error('Invalid outbox scope');return JSON.stringify(scopeFields.map(k=>s[k]));}
export function validateScoreCommand(c:ScoreCommand):ScoreCommand{
 if(!c||c.tableName!=='contextScores'||!uuid(c.localId)||!Number.isSafeInteger(c.expectedVersion)||c.expectedVersion<0||!c.payload||typeof c.payload!=='object'||Array.isArray(c.payload)||!ids.every(k=>uuid(c.payload[k])))throw Error('Invalid score draft identity');
 const p=c.payload;
 if(Object.keys(p).some(k=>![...ids,'status','score'].includes(k as typeof ids[number]|'status'|'score'))||!['scored','absent','exempt','pending'].includes(p.status)||p.status==='scored'&&(typeof p.score!=='number'||!Number.isFinite(p.score)||p.score<0)||p.status!=='scored'&&p.score!==undefined)throw Error('Invalid score draft value');
 return {tableName:'contextScores',localId:c.localId,expectedVersion:c.expectedVersion,payload:{...p}};
}
const identity=(c:ScoreCommand)=>JSON.stringify([c.payload.contextSubjectId,c.payload.studentId,c.payload.assessmentStructureItemId]);
function responseRows(s:Scope,r:PreviewResponse){if(!r||scopeFields.some(k=>r[k]!==s[k])||!Array.isArray(r.records))throw Error('Preview response scope mismatch');return r.records;}
function authoritativeRow(s:Scope,r:PreviewResponse,c:ScoreCommand){const all=responseRows(s,r).filter(x=>x.tableName==='contextScores'&&x.row?.id===c.localId);if(all.length>1)throw Error('Ambiguous server score');const row=all[0]?.row;if(row&&(row.accountId!==s.accountId||row.schoolId!==s.schoolId||row.branchId!==s.branchId||row.isDeleted===true||!ids.every(k=>row[k]===c.payload[k])||!Number.isSafeInteger(row.version)||Number(row.version)<1))throw Error('Server score identity mismatch');return row;}
function matches(row:Record<string,unknown>|undefined,c:ScoreCommand){return !!row&&row.version===c.expectedVersion+1&&row.status===c.payload.status&&row.score===c.payload.score;}
export function createScoreOutbox(args:{scope:Scope;guard:()=>void;store:OutboxStore;read:()=>Promise<PreviewResponse>;write:(command:ScoreCommand)=>Promise<PreviewResponse>;now:()=>number;newAttemptId:()=>string}){
 const scope={...args.scope},key=scopeKey(scope);
 async function change<T>(fn:(drafts:Draft[])=>T):Promise<T>{args.guard();const result=await args.store.mutate(key,old=>{args.guard();if(old&&scopeKey(old.scope)!==key)throw Error('Stored outbox scope mismatch');const drafts=structuredClone(old?.drafts??[]);const result=fn(drafts);return {next:{scope:{...scope},drafts},result};});args.guard();return result;}
 const list=()=>change(d=>structuredClone(d));
 async function enqueue(command:ScoreCommand){const c=validateScoreCommand(command);return change(d=>{const index=d.findIndex(x=>x.command.localId===c.localId||identity(x.command)===identity(c));if(index>=0){const old=d[index];if(old.state!=='pending'||old.command.localId!==c.localId||old.command.expectedVersion!==c.expectedVersion||!ids.every(k=>old.command.payload[k]===c.payload[k]))throw Error('Existing draft requires review');d[index]={...old,command:c};}else{if(d.length>=2000)throw Error('Outbox limit reached');d.push({command:c,state:'pending',queuedAt:args.now()});}});}
 // A fresh authenticated read precedes every submission. Missing or stale score
 // versions are not retried. Server still validates all current permissions.
 async function flushOne(localId?:string){args.guard();const snapshot=await args.read();args.guard();responseRows(scope,snapshot);const attemptId=args.newAttemptId();if(!attemptId)throw Error('Missing attempt identifier');let alreadySaved=false;const claimed=await change(d=>{if(d.some(x=>x.state==='sending'))return undefined;const x=d.find(x=>x.state==='pending'&&(!localId||x.command.localId===localId));if(!x)return undefined;const c=x.command;try{const row=authoritativeRow(scope,snapshot,c);if(matches(row,c)){d.splice(d.indexOf(x),1);alreadySaved=true;return undefined;}if(c.expectedVersion===0?!!row:row?.version!==c.expectedVersion)throw Error('Server version changed');}catch{x.state='review';x.reason='Server score changed or is no longer visible';return undefined;}x.state='sending';x.attemptId=attemptId;return structuredClone(x);});if(!claimed)return alreadySaved;
  try{args.guard();const response=await args.write(claimed.command);args.guard();if(!matches(authoritativeRow(scope,response,claimed.command),claimed.command))throw Error('Server acknowledgement could not be verified');await change(d=>{const i=d.findIndex(x=>x.attemptId===attemptId&&x.state==='sending');if(i<0)throw Error('Outbox claim lost');d.splice(i,1);});return true;}
  catch(error){
   const e=error as {status?:number;statusCode?:number;isNetworkError?:boolean}|null;
   const transient=Boolean(e?.isNetworkError)||[408,429,500,502,503,504].includes(Number(e?.status??e?.statusCode))||/Concurrent write|Network synchronization is unavailable offline/i.test(String(error));
   try{
    let confirmed=false;
    if(transient){
     try{confirmed=matches(authoritativeRow(scope,await args.read(),claimed.command),claimed.command);}catch{/* A stable ID/version makes the next attempt safe. */}
    }
    await change(d=>{const i=d.findIndex(x=>x.attemptId===attemptId&&x.state==='sending');if(i<0)return;if(confirmed){d.splice(i,1);return;}const x=d[i];x.state=transient?'pending':'review';x.reason=transient?undefined:'Score could not be saved; it may have changed on another device';delete x.attemptId;});
    if(confirmed)return true;
   }catch{/* session changed: sending remains durable; no automatic retry */}
   throw error;
  }
 }
 // Explicit review only. An interrupted sending state is not reset or retried.
 // Accepting a matching value acknowledges the current server value, not proof
 // that this particular request authored it. Never discard an unmatched write.
 async function acceptMatchingServerValue(localId:string){args.guard();const response=await args.read();args.guard();return change(d=>{const i=d.findIndex(x=>x.command.localId===localId&&x.state!=='pending');if(i<0)throw Error('No draft awaiting review');if(!matches(authoritativeRow(scope,response,d[i].command),d[i].command))throw Error('Server value does not match draft; manual reconciliation required');d.splice(i,1);});}
 async function discardPending(localId:string){return change(d=>{const i=d.findIndex(x=>x.command.localId===localId&&x.state==='pending');if(i<0)throw Error('Only unsent drafts can be discarded');d.splice(i,1);});}
 return {list,enqueue,flushOne,acceptMatchingServerValue,discardPending};
}
