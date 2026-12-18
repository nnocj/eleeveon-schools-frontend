import {documentFields,fieldsFor,sameGroup,type DocumentCommand,type DocumentFields,type DocumentGroup,type SchoolDocument} from "./document-model";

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

export type DraftSnapshot={group:DocumentGroup;fields:DocumentFields;sourceVersion:number;updatedAt:number};
export function draftContentSignature(value:Pick<DraftSnapshot,"group"|"fields"|"sourceVersion">){
 return JSON.stringify([value.group,value.fields,value.sourceVersion]);
}
/** If another tab or an older draft owns this slot, preserve it and fork.
 * Matching content is reusable, not another duplicate. */
export function draftWriteDecision(existing:DraftSnapshot|undefined,next:Pick<DraftSnapshot,"group"|"fields"|"sourceVersion">,expectedUpdatedAt:number|undefined):"same"|"replace"|"fork"{
 if(!existing)return "replace";
 if(draftContentSignature(existing)===draftContentSignature(next))return "same";
 return existing.updatedAt===expectedUpdatedAt?"replace":"fork";
}
export const DOCUMENT_VISIT_REFRESH_MS=60_000;
export function shouldRefreshDocumentVisit(lastSuccessfulRefresh:number|undefined,now:number,online:boolean,visible:boolean,force=false):boolean{
 return online&&visible&&(force||lastSuccessfulRefresh===undefined||now-lastSuccessfulRefresh>=DOCUMENT_VISIT_REFRESH_MS);
}
