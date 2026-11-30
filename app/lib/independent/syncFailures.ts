import type Dexie from 'dexie';
type Kind = 'incoming' | 'upload' | 'proposal';
type Failure = {id:string;accountId:string;kind:Kind;reference:string;digest:string;createdAt:string;lastSeenAt:string;attempts:number;category:'conflict'|'authorization'|'unclassified'};
const store='independentAppliedJournals';
const id=(accountId:string,kind:Kind,reference:string)=>JSON.stringify([accountId,'sync-failure',kind,reference]);
function check(db:Dexie,accountId:string,reference?:string){if(!db.name.startsWith('EleeveonIndependentDB')||!accountId||(reference!==undefined&&!/^[a-f0-9]{64}$/.test(reference)))throw Error('Invalid failure scope');}
export async function rememberSyncFailure(db:Dexie,accountId:string,kind:Kind,reference:string,error:unknown){
 check(db,accountId,reference);const table=db.table<Failure,string>(store);const key=id(accountId,kind,reference);
 const message=error instanceof Error?error.message:'';
 const category:Failure['category']=/conflict|revision|mismatch|ambiguous/i.test(message)?'conflict':/permission|forbidden|unauthorized|revoked/i.test(message)?'authorization':'unclassified';
 await db.transaction('rw',table,async()=>{const old=await table.get(key);const now=new Date().toISOString();await table.put({id:key,accountId,kind,reference,digest:reference,createdAt:old?.createdAt??now,lastSeenAt:now,attempts:(old?.attempts??0)+1,category});});
}
export async function clearSyncFailure(db:Dexie,accountId:string,kind:Kind,reference:string){check(db,accountId,reference);await db.table(store).delete(id(accountId,kind,reference));}
export async function listSyncFailures(db:Dexie,accountId:string):Promise<Failure[]>{check(db,accountId);return db.table<Failure,string>(store).filter(row=>row.accountId===accountId&&['incoming','upload','proposal'].includes(row.kind)&&row.id===id(accountId,row.kind,row.reference)).toArray();}
