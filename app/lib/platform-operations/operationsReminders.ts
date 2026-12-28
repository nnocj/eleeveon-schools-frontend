import {roleCanReadKind,validDate,type OpsRecord,type Scope} from "./operationsCore";

export type ReminderBucket="overdue"|"today"|"upcoming"|"later";
export type ReminderOwnership="mine"|"all"|"unassigned";
export type Reminder={record:OpsRecord;dueDate:string;days:number;bucket:ReminderBucket};
const terminal=new Set(["completed","cancelled","resolved","closed"]);
const priorityOrder:Record<string,number>={urgent:0,high:1,normal:2,low:3};
const dueKinds=new Set(["task","support","onboarding","training","technical"]);
export function reminderDate(r:OpsRecord):string|null{
 if(r.isDeleted)return null;
 if(r.kind==="encounter"){
  return terminal.has(String(r.data.followUpStatus))||!validDate(r.data.followUp)?null:r.data.followUp;
 }
 if(!dueKinds.has(r.kind)||terminal.has(String(r.data.status)))return null;
 const date=r.data.dueDate||(r.kind==="training"?r.data.date:null);
 return validDate(date)?date:null;
}
export function isMyReminder(r:OpsRecord,scope:Scope){
 // Assigned work belongs to the assignee, not also to the person who created it.
 return r.assigneeId?r.assigneeId===scope.userId:r.ownerUserId===scope.userId;
}
export function reminderOwnership(r:OpsRecord,scope:Scope,ownership:ReminderOwnership){
 return ownership==="all"||ownership==="unassigned"&&!r.assigneeId||ownership==="mine"&&isMyReminder(r,scope);
}
export function buildReminders(records:OpsRecord[],scope:Scope,date:string):Reminder[]{
 if(!validDate(date))return [];
 return records.flatMap((record):Reminder[]=>{
  if(!roleCanReadKind(scope.role,record.kind))return [];
  const dueDate=reminderDate(record);if(!dueDate)return [];
  const days=Math.round((Date.parse(dueDate)-Date.parse(date))/86400000);
  return [{record,dueDate,days,bucket:days<0?"overdue":days===0?"today":days<=7?"upcoming":"later"}];
 }).sort((a,b)=>a.days-b.days||(priorityOrder[String(a.record.data.priority)]??2)-(priorityOrder[String(b.record.data.priority)]??2)||a.record.id.localeCompare(b.record.id));
}
export function reminderLabel(r:Reminder){return r.days<0?Math.abs(r.days)+" day"+(r.days===-1?"":"s")+" overdue":r.days===0?"Due today":r.days===1?"Tomorrow":"In "+r.days+" days";}
