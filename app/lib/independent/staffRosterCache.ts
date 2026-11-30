export type StaffRosterRow={id:string;fullName:string;currentClassId:string};
export type StaffRosterSnapshot={roster:StaffRosterRow[];expiresAt:number};
const DB='eleeveon-staff-roster-v1';
export function staffCacheScope(g:{accountId:string;membershipId:string;userId:string;role:string;schoolId?:string|null;branchId?:string|null;teacherId?:string|null;edition:string}){return JSON.stringify([g.accountId,g.membershipId,g.userId,g.role,g.schoolId,g.branchId,g.teacherId,g.edition]);}
export function validateStaffRoster(value:unknown,now=Date.now()):StaffRosterSnapshot{
 const v=value as Partial<StaffRosterSnapshot>|null;
 if(!v||typeof v.expiresAt!=='number'||!Number.isFinite(v.expiresAt)||v.expiresAt<=now||v.expiresAt>now+3600000||!Array.isArray(v.roster)||v.roster.length>1000)throw new Error('Invalid or expired roster');
 const seen=new Set<string>();const roster=v.roster.map(r=>{if(!r||typeof r.id!=='string'||!r.id||r.id.length>128||seen.has(r.id)||typeof r.fullName!=='string'||r.fullName.length>300||typeof r.currentClassId!=='string'||!r.currentClassId||r.currentClassId.length>128)throw new Error('Invalid roster row');seen.add(r.id);return {id:r.id,fullName:r.fullName,currentClassId:r.currentClassId};});return {roster,expiresAt:v.expiresAt};
}
async function operation<T>(mode:IDBTransactionMode,action:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('rosters');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise<T>((resolve,reject)=>{const tx=db.transaction('rosters',mode);const req=action(tx.objectStore('rosters'));tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close();}
}
export async function readStaffRosterCache(scope:string){const value=await operation('readonly',s=>s.get(scope));if(!value)return null;try{return validateStaffRoster(value);}catch{return null;}}
export async function writeStaffRosterCache(scope:string,value:unknown){const snapshot=validateStaffRoster(value);await operation('readwrite',s=>s.put(snapshot,scope));return snapshot;}
export async function clearStaffRosterCache(scope:string){await operation('readwrite',s=>s.delete(scope));}
