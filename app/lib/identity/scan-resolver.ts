"use client";
import {db} from "../db/db";
import {apiRequest} from "../platformApi";
import {documentsDb,readRelations,documentGroupDenied} from "../documents/documentStore";
import {canAccessGroup,scopeKey,type DocumentScope} from "../documents/document-model";
import {findCachedCertificate} from "../certificates/certificate-history-cache";
import {scanInput} from "./record-barcode";
import {scopeGuard,rememberScan,readScan,type ScanScope,type ScanResult} from "./scan-cache";
const live=(row:any,s:ScanScope)=>!!row&&!row.isDeleted&&row.accountId===s.accountId&&row.schoolId===s.schoolId&&row.branchId===s.branchId;
const now=()=>Date.now();
export async function resolveSchoolScan(scope:ScanScope,raw:string):Promise<ScanResult>{
 const guard=scopeGuard(scope);guard();const parsed=scanInput(raw);if(!parsed||parsed.kind==="preview")throw Error(parsed?.kind==="preview"?"This is a design sample, not an issued record.":"Unrecognized school code. Enter a valid Eleeveon reference or admission/staff number.");
 const {kind,id}=parsed,token="token" in parsed?parsed.token:undefined;
 if(scope.role==="accountant"&&!["invoice","payment"].includes(kind))throw Error("This code is not a finance record.");
 const result=(status:string,extra:Partial<ScanResult>={}):ScanResult=>({kind,id,status,source:"local",cachedAt:now(),...extra});
 const localPerson=async(type:string,personId:string)=>{
  const p=type==="teacher"?await db.teachers.get(personId):await db.students.get(personId);guard();
  return live(p,scope)?p:undefined;
 };
 if(kind==="identity"||kind==="certificate"){
  if(navigator.onLine){const params=new URLSearchParams({schoolId:scope.schoolId,branchId:scope.branchId,id,...(token?{token}:{})});const url=kind==="identity"?"/identity/lookup?":"/certificates/lookup?";
   // Online authoritative lookup. Do not silently substitute stale data after a denial.
   const row=await apiRequest<Omit<ScanResult,"source"|"cachedAt">>(url+params);guard();const verified={...row,source:"registry" as const,cachedAt:now()};if(kind==="identity")await rememberScan(scope,verified);guard();return verified;
  }
  if(token&&kind==="identity")throw Error("A signed QR requires an online registry check. Use the record barcode for cached lookup.");
  if(kind==="identity"){const cached=await readScan(scope,id);if(!cached?.subjectId||!cached.subjectType)throw Error("This credential is not available on this device. Connect to check the registry.");const p=await localPerson(cached.subjectType,cached.subjectId);guard();if(!p)throw Error("The person's record is not available on this device.");return {...cached,name:p.fullName,reference:String((p as any).admissionNumber||(p as any).staffNumber||""),status:cached.expiresAt&&Date.parse(cached.expiresAt)<=now()?"expired":cached.status,source:"local"};}
  const found=await findCachedCertificate(JSON.stringify([scope.accountId,scope.schoolId,scope.branchId,"branch_admin"]),id,token);guard();if(!found)throw Error("This certificate is not available on this device. Connect to check the registry.");return result(found.record.status,{id:found.record.id,name:found.record.recipientName,reference:found.record.certificateNumber,detail:found.record.batch.award,cachedAt:found.cachedAt});
 }
 if(kind==="independent"){const row=await db.identityCredentials.get(id);guard();if(!live(row,scope)||row?.provider!=="eleeveon_independent"||!row)throw Error("This device-issued credential is not available on this device.");const p=await localPerson(row.subjectType,row.subjectId);if(!p)throw Error("Person is not available on this device.");return result(row.expiresAt&&row.expiresAt<=now()?"expired":row.status,{name:p.fullName,reference:row.credentialReference??undefined,subjectType:row.subjectType,subjectId:row.subjectId});}
 if(kind==="student"||kind==="teacher"){const row=await localPerson(kind,id);if(!row)throw Error("Record not available on this device.");return result(String((row as {status?:string}).status||("active" in row&&row.active===false?"inactive":"record found")),{name:row.fullName,reference:String((row as any).admissionNumber||(row as any).staffNumber||(row as any).employeeNumber||""),subjectType:kind,subjectId:id});}
 if(kind==="invoice"||kind==="payment"){const row=kind==="invoice"?await db.studentFeeInvoices.get(id):await db.studentFeePayments.get(id);guard();if(!row||!live(row,scope))throw Error("Finance record not available on this device.");const p=await localPerson("student",row.studentId);return result(String(row.status),{name:p?.fullName,reference:String("invoiceNumber" in row?row.invoiceNumber:row.receiptNumber||row.referenceNumber||""),detail:kind==="invoice"?"Invoice record":"Payment record"});}
 if(kind==="document"){
  const s:DocumentScope={...scope,role:"branch_admin",teacherId:""};const entry=await documentsDb.entries.get(JSON.stringify([scopeKey(s),id]));guard();
  if(!entry||entry.record.isDeleted||!live(entry.record,scope)||entry.issue||documentGroupDenied(s,entry.record)||!canAccessGroup(s,entry.record,await readRelations(s)))throw Error("This document is not available in your local workspace.");guard();return result(entry.pending.length?"Local changes pending":"Record found",{name:entry.record.title,detail:entry.record.kind,reference:id});
 }
 throw Error("Code not supported.");
}
/** Exact manual references, restricted to the role and selected branch. Never scan all
 * accounts or identify arbitrary personal information from a QR. */
export async function findManualReference(scope:ScanScope,raw:string):Promise<ScanResult>{
 const guard=scopeGuard(scope);guard();const value=raw.trim().toUpperCase();if(!value||value.length>100)throw Error("Enter a reference.");
 const kinds=scope.role==="accountant"?["invoice","payment"] as const:["student","teacher","invoice","payment"] as const;
 const matches:ScanResult[]=[];
 for(const k of kinds){const table=k==="student"?db.students:k==="teacher"?db.teachers:k==="invoice"?db.studentFeeInvoices:db.studentFeePayments;
  const rows=await table.where("accountId").equals(scope.accountId).toArray() as any[];guard();for(const r of rows){if(!live(r,scope))continue;const ref=k==="student"?r.admissionNumber:k==="teacher"?r.staffNumber||r.employeeNumber||r.employeeId:k==="invoice"?r.invoiceNumber:r.receiptNumber||r.referenceNumber;
   if(String(ref||"").trim().toUpperCase()===value)matches.push({kind:k,id:r.id,name:r.fullName,reference:ref,status:String(r.status||"Record found"),source:"local",cachedAt:now()});}}
 if(matches.length!==1)throw Error(matches.length?"More than one record has this reference. Scan its full barcode.":"No matching record on this device.");
 return matches[0];
}
