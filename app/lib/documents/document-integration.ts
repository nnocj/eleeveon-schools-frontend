import {documentFields,fieldsFor,sameGroup,sameTenant,type DocumentCommand,type DocumentFields,type DocumentGroup,type SchoolDocument} from "./document-model";

/** Frontend reconciliation helpers; the school's server is still authoritative. */
export function matchesDocumentAcknowledgement(command:DocumentCommand,record:SchoolDocument):boolean {
 if(record.id!==command.id||!sameGroup(record,command.group)||record.version!==command.expectedVersion+1||record.isDeleted!==(command.operation==="delete"))return false;
 if(command.operation==="delete")return true;
 try{return JSON.stringify(fieldsFor(command.group.kind,documentFields(record)))===JSON.stringify(fieldsFor(command.group.kind,command.fields));}catch{return false;}
}
type QueueState={confirmed?:SchoolDocument;record:SchoolDocument;pending:DocumentCommand[];fileUploads?:string[];issue?:string};
export function isDocumentQueueHead(entry:QueueState|undefined,command:DocumentCommand):boolean{
 const head=entry?.pending[0];
 return !!head&&head.mutationId===command.mutationId&&head.expectedVersion===command.expectedVersion;
}
/** Do not let an earlier server response overwrite newer confirmed or local work. */
export function acknowledgeDocument<T extends QueueState>(entry:T,command:DocumentCommand,record:SchoolDocument):T|undefined{
 if(!isDocumentQueueHead(entry,command)||!matchesDocumentAcknowledgement(command,record))return;
 const pending=entry.pending.slice(1),confirmed=entry.confirmed&&entry.confirmed.version>record.version?entry.confirmed:record;
 return {...entry,confirmed,record:pending.length?entry.record:confirmed,pending,fileUploads:(entry.fileUploads??[]).filter(id=>id!==command.mutationId),issue:undefined};
}
/** An issue against an old response must not poison a newer head. */
export function issueForCurrentHead<T extends QueueState>(entry:T|undefined,command:DocumentCommand,issue:string):T|undefined{
 return entry&&isDocumentQueueHead(entry,command)?{...entry,issue}:undefined;
}

/** Acknowledgement may change timestamps/attribution without changing the
 * content. A different document at the same numeric version is not equivalent. */
export function sameDocumentRevision(a:SchoolDocument,b:SchoolDocument):boolean{
 if(a.id!==b.id||!sameTenant(a,b)||!sameGroup(a,b)||a.version!==b.version||a.isDeleted!==b.isDeleted)return false;
 try{return JSON.stringify(fieldsFor(a.kind,documentFields(a)))===JSON.stringify(fieldsFor(b.kind,documentFields(b)));}catch{return false;}
}
export type DraftSnapshot={group:DocumentGroup;fields:DocumentFields;sourceVersion:number;sourceUpdatedAt?:number;updatedAt:number};
/** Older drafts have no source timestamp. Retain them, but never silently
 * apply an uncertain editing base over a saved record. */
export function draftMatchesSource(draft:DraftSnapshot,record?:SchoolDocument):boolean{
 return record?draft.sourceVersion===record.version&&draft.sourceUpdatedAt===record.updatedAt&&sameGroup(draft.group,record)&&!record.isDeleted:draft.sourceVersion===0;
}
export function draftNeedsWrite(current:string,base:string,lastSaved?:string,force=false):boolean{
 return force||current!==(lastSaved??base);
}
export function draftContentSignature(value:Pick<DraftSnapshot,"group"|"fields"|"sourceVersion"|"sourceUpdatedAt">){
 return JSON.stringify([value.group,value.fields,value.sourceVersion,value.sourceUpdatedAt]);
}
/** If another tab or an older draft owns this slot, preserve it and fork.
 * Matching content is reusable, not another duplicate. */
export function draftWriteDecision(existing:DraftSnapshot|undefined,next:Pick<DraftSnapshot,"group"|"fields"|"sourceVersion"|"sourceUpdatedAt">,expectedUpdatedAt:number|undefined):"same"|"replace"|"fork"{
 if(!existing)return "replace";
 if(draftContentSignature(existing)===draftContentSignature(next))return "same";
 return existing.updatedAt===expectedUpdatedAt?"replace":"fork";
}
export const DOCUMENT_VISIT_REFRESH_MS=60_000;
export function shouldRefreshDocumentVisit(lastSuccessfulRefresh:number|undefined,now:number,online:boolean,visible:boolean,force=false):boolean{
 return online&&visible&&(force||lastSuccessfulRefresh===undefined||now-lastSuccessfulRefresh>=DOCUMENT_VISIT_REFRESH_MS);
}

export type EditingSnapshot={group:DocumentGroup;fields:DocumentFields};
export function documentEditSignature(value:EditingSnapshot){return JSON.stringify([value.group,value.fields]);}
/** Rebase the editor on the exact committed record, not a later store read.
 * A newer local field edit remains dirty; never adopt a changed destination. */
export function rebaseSavedDocument(submitted:EditingSnapshot,current:EditingSnapshot,saved:SchoolDocument){
 const group={classId:saved.classId,subjectId:saved.subjectId,kind:saved.kind};
 if(!sameGroup(submitted.group,group)||!sameGroup(current.group,group))return undefined;
 const baseline={group,fields:documentFields(saved)};
 const changed=documentEditSignature(current)!==documentEditSignature(submitted);
 // Preserve only newer field edits. Unchanged fields inherit canonical saved
 // values (including copy title, trim normalization and archived state).
 const fields={...baseline.fields};
 if(changed)for(const key of Object.keys({...submitted.fields,...current.fields}) as (keyof DocumentFields)[]){
  if(JSON.stringify(current.fields[key])!==JSON.stringify(submitted.fields[key]))Object.assign(fields,{[key]:current.fields[key]});
 }
 const next={group,fields};
 const base=documentEditSignature(baseline);
 return {...next,base,dirty:documentEditSignature(next)!==base};
}
