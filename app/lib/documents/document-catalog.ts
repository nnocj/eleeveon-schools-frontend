import {canCreateDocument,live,sameTenant,str,uid,type DocumentScope,type Relations} from "./document-model";

/** The browser is a view of current branch setup, not the historical document
 * registry. Keep old records and backend recovery capabilities intact. */
export type DocumentClassPair={classId:string;subjectId:string;className:string;subjectName:string};
export type DocumentClassRow=[id:string,name:string];
export type DocumentCatalogue={classes:DocumentClassRow[];pairs:DocumentClassPair[]};
const sortName=(a:string,b:string)=>a.localeCompare(b,undefined,{numeric:true});
export function activeDocumentCatalogue(scope:DocumentScope,relations:Relations):DocumentCatalogue{
 const currentClasses=new Map<string,DocumentClassRow>(),currentSubjects=new Map<string,string>();
 for(const c of relations.classes){
  if(!sameTenant(c,scope)||!live(c)||!uid(c.id))continue;
  currentClasses.set(c.id,[c.id,str(c.name)||c.id]);
 }
 for(const s of relations.subjects){
  if(!sameTenant(s,scope)||!live(s)||!uid(s.id))continue;
  currentSubjects.set(s.id,str(s.name)||s.id);
 }
 const pairs=new Map<string,DocumentClassPair>();
 for(const row of relations.classSubjects){
  if(!sameTenant(row,scope)||!live(row)||!uid(row.classId)||!uid(row.subjectId))continue;
  const c=currentClasses.get(row.classId),subjectName=currentSubjects.get(row.subjectId);
  if(!c||!subjectName)continue;
  // Same assignment policy as document writes; admin can browse all active
  // branch subjects and teachers only their currently authorized subjects.
  const group={classId:row.classId,subjectId:row.subjectId,kind:"test" as const};
  if(!canCreateDocument(scope,group,relations))continue;
  pairs.set(JSON.stringify([group.classId,group.subjectId]),{classId:group.classId,subjectId:group.subjectId,className:c[1],subjectName});
 }
 const activePairs=[...pairs.values()].sort((a,b)=>sortName(a.className,b.className)||sortName(a.subjectName,b.subjectName));
 // As in Enter Scores, a live branch class can be shown to an admin even
 // before a subject has been configured. No historical or synthetic classes.
 const allowed=new Set(activePairs.map(p=>p.classId));
 const classes=[...currentClasses.values()].filter(([id])=>scope.role==="branch_admin"||(scope.role==="teacher"&&allowed.has(id))).sort((a,b)=>sortName(a[1],b[1]));
 return {classes,pairs:activePairs};
}
export function activeDocumentSelection(catalogue:DocumentCatalogue,requestedClass:string,requestedSubject:string){
 const classId=catalogue.classes.some(([id])=>id===requestedClass)?requestedClass:"";
 const subjectId=classId&&catalogue.pairs.some(p=>p.classId===classId&&p.subjectId===requestedSubject)?requestedSubject:"";
 return {classId,subjectId};
}
