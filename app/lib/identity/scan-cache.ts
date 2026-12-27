"use client";
import Dexie,{type Table} from "dexie";
import {getSessionGeneration,isSessionGenerationCurrent} from "../auth/sessionGeneration";
import {assertAccountId} from "../sync/syncConfig";
import {readFinancePortalMembership} from "../sync/financePortalMembership";
import {verificationIdentityId,parseRecordBarcode} from "./record-barcode";
export type ScanScope={accountId:string;schoolId:string;branchId:string;membershipId:string;role:"branch_admin"|"accountant"};
export type ScanResult={kind:string;id:string;name?:string;reference?:string;detail?:string;status:string;subjectId?:string;subjectType?:string;expiresAt?:string|null;source:"local"|"registry";cachedAt:number};
type Cached={key:string;scope:string;subject:string;result:ScanResult;cachedAt:number};
class ScanCache extends Dexie{records!:Table<Cached,string>;constructor(){super("eleeveon-record-scanner-v1");this.version(1).stores({records:"key,scope,[scope+subject],cachedAt"});}}
let instance:ScanCache|undefined;
const cache=()=>instance??=new ScanCache();
export const scanScopeKey=(s:ScanScope)=>JSON.stringify([s.accountId,s.schoolId,s.branchId,s.membershipId,s.role]);
export function currentScanScope():ScanScope|null{try{const accountId=assertAccountId(),m=readFinancePortalMembership(accountId);if((m.role!=="branch_admin"&&m.role!=="accountant")||!m.schoolId||!m.branchId||!m.membershipId)return null;return {accountId,schoolId:m.schoolId,branchId:m.branchId,membershipId:m.membershipId,role:m.role};}catch{return null;}}
export function scopeGuard(scope:ScanScope){const generation=getSessionGeneration(),key=scanScopeKey(scope);return ()=>{const active=currentScanScope();if(!isSessionGenerationCurrent(generation)||!active||scanScopeKey(active)!==key)throw Error("Workspace changed. Reopen the scanner.");};}
export async function rememberScan(s:ScanScope,result:ScanResult){
 const guard=scopeGuard(s);try{guard();const scope=scanScopeKey(s),subject=result.subjectId&&result.subjectType?result.subjectType+":"+result.subjectId:"",key=JSON.stringify([scope,result.kind,result.id]),cachedAt=Date.now();
 // Never retain personal display data in the scanner cache; resolve from the
 // authorized local directory. For certificates, use its existing history.
 if(result.kind!=="identity"||!subject)return;
 const minimal:ScanResult={kind:result.kind,id:result.id,status:result.status,subjectId:result.subjectId,subjectType:result.subjectType,expiresAt:result.expiresAt,source:"local",cachedAt};
 await cache().transaction("rw",cache().records,async()=>{guard();await cache().records.where("[scope+subject]").equals([scope,subject]).delete();await cache().records.put({key,scope,subject,result:minimal,cachedAt});const count=await cache().records.where("scope").equals(scope).count();if(count>5000){const rows=await cache().records.where("scope").equals(scope).sortBy("cachedAt");await cache().records.bulkDelete(rows.slice(0,count-5000).map(r=>r.key));}});guard();
 }catch{/* no effect on official issuance */}}
export async function readScan(s:ScanScope,id:string){const guard=scopeGuard(s);guard();const row=await cache().records.get(JSON.stringify([scanScopeKey(s),"identity",id]));guard();return row?.result;}
export async function forgetCard(s:ScanScope,subjectType:string,subjectId:string){try{const guard=scopeGuard(s);guard();await cache().records.where("[scope+subject]").equals([scanScopeKey(s),subjectType+":"+subjectId]).delete();}catch{}}
export async function rememberIdentityResponse(s:ScanScope|null,target:{schoolId:string;branchId:string;subjectType:string;subjectId:string},card:{verificationUrl?:string;status:string;expiresAt?:string|null;barcodeValue?:string}){
 if(!s||s.role!=="branch_admin"||s.schoolId!==target.schoolId||s.branchId!==target.branchId)return;
 const parsed=parseRecordBarcode(card.barcodeValue??"");const id=parsed?.kind==="identity"?parsed.id:verificationIdentityId(card.verificationUrl??"");if(!id)return;
 await rememberScan(s,{kind:"identity",id,status:card.status,subjectId:target.subjectId,subjectType:target.subjectType,expiresAt:card.expiresAt,source:"registry",cachedAt:Date.now()});
}
