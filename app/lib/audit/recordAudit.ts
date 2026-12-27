import type { AuditRow } from "../finance/financeAuditCore";
import { FINANCE_TABLE_LABELS } from "../finance/financeAuditCore";
export type AuditArea = "finance"|"students"|"teachers";
export const AUDIT_TABLE_LABELS: Record<AuditArea,Record<string,string>> = {
  finance: FINANCE_TABLE_LABELS,
  students: {students:"Students",studentEnrollments:"Enrolments"},
  teachers: {teachers:"Teachers",classTeachers:"Class teacher assignments",classSubjects:"Subject teacher assignments"},
};
export const AUDIT_AREA_LABEL: Record<AuditArea,string>={finance:"Finance",students:"Students",teachers:"Teachers"};
export type EventRow = {id:string;createdAt?:string|null;actorUserId?:string;actorEmail?:string;actorRole?:string;action:string;entityType:string;entityId:string;before?:AuditRow;after?:AuditRow;metadata?:AuditRow;deviceId?:string};
const iso=(value:unknown): string|null=>{
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<=0||value>8640000000000000)return null;
  return new Date(value).toISOString();
};
export function auditEventTimes(e:EventRow) {
  const source=e.metadata?.source;
  const deviceTime=(source==="sync"||source==="device-pending")?iso(e.metadata?.clientUpdatedAt):null;
  const accepted=source!=="device-pending"&&typeof e.createdAt==="string"&&Number.isFinite(Date.parse(e.createdAt));
  const serverTime=accepted?new Date(e.createdAt!).toISOString():null;
  const outcome=serverTime?(e.action==="conflict"?"Rejected":"Accepted"):"Not confirmed";
  return {deviceTime,serverTime,outcome,clockAhead:Boolean(deviceTime&&serverTime&&Date.parse(deviceTime)>Date.parse(serverTime))};
}
export const auditRecordName=(e:EventRow)=>String(e.after?.fullName||e.before?.fullName||e.after?.invoiceNumber||e.after?.receiptNumber||e.after?.referenceNumber||e.after?.title||e.after?.admissionNumber||e.after?.studentId||e.after?.teacherId||e.entityId);
export function devicePendingEvent(table:string,row:AuditRow): EventRow|null {
  const rawStatus=String(row.synced??"").toLowerCase();
  const syncStatus=({"0":"pending","1":"synced","2":"failed","3":"conflict"} as Record<string,string>)[rawStatus]||rawStatus;
  if(!["pending","failed","error","conflict"].includes(syncStatus)||!row.id)return null;
  const candidate=row.auditClient&&typeof row.auditClient==="object"?row.auditClient as AuditRow:{};
  const local=candidate.version===row.version&&candidate.updatedAt===row.updatedAt?candidate:{};
  if(table==="classSubjects" && (local.teacherAssignmentChanged===false || local.teacherAssignmentChanged!==true&&!row.teacherId))return null;
  const action=row.isDeleted===true?"delete":["create","update","restore"].includes(String(local.action))?String(local.action):row.financeBaseVersion===0||row.version===1&&!row.cloudId?"create":row.cloudId||Number(row.financeBaseVersion)>0?"update":"change";
  // No copies of personal contact data, pictures, payment information, or arbitrary payload.
  const after=Object.fromEntries(["fullName","admissionNumber","invoiceNumber","receiptNumber","referenceNumber","title","studentId","teacherId","classId","subjectId","status","active","isDeleted"].filter(k=>["string","number","boolean"].includes(typeof row[k])).map(k=>[k,row[k]]));
  return {id:"local:"+table+":"+String(row.id),action,entityType:table,entityId:String(row.id),after,deviceId:String(row.updatedByDeviceId||row.deviceId||""),metadata:{source:"device-pending",clientUpdatedAt:row.updatedAt,afterVersion:row.version,syncStatus,reportedLocalUserId:local.userId,reportedLocalMembershipId:local.membershipId,reportedLocalAction:local.action}};
}
