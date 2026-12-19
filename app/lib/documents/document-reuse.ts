import {canCreateDocument,groupKey,sameGroup,sameTenant,scopeKey,type DocumentGroup,type DocumentKind,type DocumentScope,type Relations,type SchoolDocument} from "./document-model";
import {lessonSectionHasContent} from "./lesson-plan";
import {richFromPlain,richPlainText,richImageCount,richRunText,validateRichDocument,type RichBlock,type RichDocument} from "./rich-document";

/** A projected, editable content fragment, not a link to another document.
 * Never project the question answer, marked choice, rubric, topic, URL,
 * material attachment, account membership or other private metadata. */
export type ReusablePart={recordId:string;recordVersion:number;recordUpdatedAt:number;partId:string;documentTitle:string;label:string;archived:boolean;content:RichDocument};
export type ReuseContext={scope:DocumentScope;group:DocumentGroup;relations:Relations;currentDocumentId?:string};
export type ReuseEntry={scope:string;group:string;record:SchoolDocument;issue?:string};
export const REUSE_KIND_LABELS:Record<DocumentKind,string>={test:"Test prompts",question_bank:"Question bank prompts",lesson_note:"Lesson notes",material:"Material descriptions"};
export function reusableKinds(destination:DocumentKind):DocumentKind[]{
 // Avoid accidentally disclosing planned tests or a private question bank in
 // learning materials/lesson notes. Full-question reuse remains teacher-only.
 return destination==="test"||destination==="question_bank"?["lesson_note","material","question_bank","test"]:["lesson_note","material"];
}
export function canReuseFrom(ctx:ReuseContext,source:DocumentGroup){
 return reusableKinds(ctx.group.kind).includes(source.kind)&&canCreateDocument(ctx.scope,ctx.group,ctx.relations)&&canCreateDocument(ctx.scope,source,ctx.relations);
}
function meaningful(b:RichBlock){
 return lessonSectionHasContent({id:"fragment",title:"",minutes:null,content:{version:1,blocks:[b]}});
}
/** Page breaks/column changes belong to the source page, not the inserted
 * text. Strip only layout-break blocks; keep editable fonts, math and diagrams. */
export function reusableContent(raw:unknown):RichDocument|undefined{
 const doc=validateRichDocument(raw),blocks=doc.blocks.filter(b=>b.type!=="layout_break");
 if(!blocks.some(meaningful))return undefined;
 return validateRichDocument({...doc,blocks});
}
export function reusableParts(ctx:ReuseContext,source:DocumentGroup,entries:readonly ReuseEntry[],includeArchived=false):ReusablePart[]{
 if(!canReuseFrom(ctx,source))return [];
 const parts:ReusablePart[]=[];
 for(const entry of entries){
  const r=entry.record;
  if(entry.scope!==scopeKey(ctx.scope)||entry.group!==groupKey(source)||!sameTenant(r,ctx.scope)||!sameGroup(r,source)||r.id===ctx.currentDocumentId||r.isDeleted||(!includeArchived&&r.archived)||entry.issue)continue;
  const recordParts:ReusablePart[]=[];
  function add(partId:string,label:string,raw:unknown){
   const content=reusableContent(raw);if(!content)return;
   recordParts.push({recordId:r.id,recordVersion:r.version,recordUpdatedAt:r.updatedAt,partId,documentTitle:r.title,label,archived:r.archived,content});
  }
  try{
   if(r.kind==="test"||r.kind==="question_bank"){
    // A freeform legacy test can contain mixed answer notes. Do not expose it
    // as reusable prompt content; its explicit whole-document copy still works.
    let n=0;for(const section of r.questionSet?.sections??[])for(const q of section.questions)add(q.id,"Question "+(++n)+(section.title?" · "+section.title:""),q.prompt);
   }else if(r.kind==="lesson_note"&&r.lessonPlan){
    for(const section of r.lessonPlan.sections)add(section.id,section.title||"Lesson section",section.content);
   }else if(r.kind==="lesson_note"||r.kind==="material"){
    add("body",r.kind==="lesson_note"?"Lesson notes":"Description",r.richContent??richFromPlain(r.body));
   }
   parts.push(...recordParts);
  }catch{/* Skip malformed cached records rather than expose partially parsed content. */}
 }
 return parts.sort((a,b)=>b.recordUpdatedAt-a.recordUpdatedAt);
}
export function partKey(p:ReusablePart){return JSON.stringify([p.recordId,p.partId]);}
export function sameReusablePart(a:ReusablePart,b:ReusablePart){
 return partKey(a)===partKey(b)&&a.recordVersion===b.recordVersion&&a.recordUpdatedAt===b.recordUpdatedAt&&a.documentTitle===b.documentTitle&&a.label===b.label&&a.archived===b.archived&&JSON.stringify(a.content)===JSON.stringify(b.content);
}
const normalize=(v:string)=>v.normalize("NFC").toLocaleLowerCase().replace(/\s+/g," ").trim();
export function matchesReusablePart(p:ReusablePart,query:string){
 return normalize([p.documentTitle,p.label,richPlainText(p.content)].join(" ")).includes(normalize(query));
}
/** A fresh validated copy. Drawing IDs/group identities are local to a scene;
 * recreate them too so future block tools cannot alias copied objects. */
export function copyRichBlocks(blocks:readonly RichBlock[],makeId:()=>string):RichBlock[]{
 return blocks.map(b=>{
  if(b.type==="drawing"){
   const groups=new Map<string,string>();
   return {...b,id:makeId(),objects:b.objects.map(o=>{
    if(o.group&&!groups.has(o.group))groups.set(o.group,makeId());
    return {...o,id:makeId(),...(o.group?{group:groups.get(o.group)}:{})};
   })};
  }
  return {...b,id:makeId()};
 });
}
export function insertRichContent(destination:RichDocument,source:RichDocument,anchorId:string,makeId:()=>string,stripLayout=true){
 const target=validateRichDocument(destination),fragment=stripLayout?reusableContent(source):validateRichDocument(source);
 if(!fragment)throw Error("There is no reusable content in this selection.");
 const anchor=target.blocks.findIndex(b=>b.id===anchorId);if(anchor<0)throw Error("Select an insertion point first.");
 const blocks=copyRichBlocks(fragment.blocks,makeId);
 const only=target.blocks[0],placeholder=target.blocks.length===1&&only.type==="text"&&only.style==="paragraph"&&!richRunText(only.runs)&&!only.paragraph;
 const replace=stripLayout&&placeholder;
 const next=validateRichDocument({version:Math.max(target.version,fragment.version),blocks:replace?blocks:[...target.blocks.slice(0,anchor+1),...blocks,...target.blocks.slice(anchor+1)]});
 return {document:next,firstId:blocks[0].id,blockCount:blocks.length,imageCount:richImageCount(fragment)};
}
