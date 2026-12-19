import {canReuseFrom,copyRichBlocks,type ReuseContext,type ReuseEntry} from "./document-reuse";
import {groupKey,sameGroup,sameTenant,scopeKey,type DocumentGroup} from "./document-model";
import {copyQuestion,MAX_QUESTIONS,optionalSectionIssue,questionCount,questionSetMarks,validateQuestionSet,questionReadiness,paperReadiness,markingSchemeReadiness,type Question,type QuestionSet} from "./question-set";
import {richPlainText} from "./rich-document";

export type BankQuestion={recordId:string;version:number;updatedAt:number;title:string;periodId:string;sectionTitle:string;number:number;question:Question};
export const bankQuestionKey=(q:BankQuestion)=>JSON.stringify([q.recordId,q.question.id]);
const encode=(v:unknown)=>JSON.stringify(v);
const fold=(v:string)=>v.normalize("NFC").toLowerCase().replace(/\s+/gu," ").trim();

/** The full teacher copy is only projected into another authorized question
 * document. Historical periods are allowed, but retired subjects, archived
 * records, other memberships, unresolved conflicts and the current record aren't. */
export function bankQuestions(ctx:ReuseContext,source:DocumentGroup,entries:readonly ReuseEntry[]):BankQuestion[]{
 if(!["test","question_bank"].includes(source.kind)||!["test","question_bank"].includes(ctx.group.kind)||!canReuseFrom(ctx,source))return [];
 const rows:BankQuestion[]=[];
 for(const entry of entries){
  const r=entry.record;
  if(entry.scope!==scopeKey(ctx.scope)||entry.group!==groupKey(source)||entry.issue||!sameTenant(r,ctx.scope)||!sameGroup(r,source)||r.id===ctx.currentDocumentId||r.archived||r.isDeleted||!r.questionSet)continue;
  try{
   const set=validateQuestionSet(r.questionSet);let number=0;
   for(const s of set.sections)for(const question of s.questions)rows.push({recordId:r.id,version:r.version,updatedAt:r.updatedAt,title:r.title,periodId:r.academicPeriodId,sectionTitle:s.title,number:++number,question});
  }catch{/* Ignore malformed records rather than exposing a partial source. */}
 }
 return rows.sort((a,b)=>b.updatedAt-a.updatedAt||a.recordId.localeCompare(b.recordId)||a.number-b.number);
}
export function resolveBankSelection(ctx:ReuseContext,source:DocumentGroup,entries:readonly ReuseEntry[],selected:readonly BankQuestion[]){
 if(!selected.length||selected.length>MAX_QUESTIONS||new Set(selected.map(bankQuestionKey)).size!==selected.length)throw Error("Choose a valid set of source questions.");
 const current=new Map(bankQuestions(ctx,source,entries).map(q=>[bankQuestionKey(q),q]));
 return selected.map(q=>{
  const latest=current.get(bankQuestionKey(q));
  if(!latest||encode(latest)!==encode(q))throw Error("A selected source changed or is unavailable. Select it again.");
  return latest;
 });
}
export function matchesBankQuestion(q:BankQuestion,search:string,period:string,type:string){
 return (!period||q.periodId===period)&&(!type||q.question.type===type)&&fold([q.title,q.sectionTitle,q.question.topic,richPlainText(q.question.prompt)].join(" ")).includes(fold(search));
}
function copyWithIds(q:Question,makeId:()=>string):Question{
 const copy=copyQuestion(q,makeId());
 return {...copy,prompt:{...copy.prompt,blocks:copyRichBlocks(copy.prompt.blocks,makeId)},...(copy.rubric?{rubric:copy.rubric.map(r=>({...r,id:makeId()}))}:{})};
}
function appendCopies(set:QuestionSet,sectionId:string,rows:readonly BankQuestion[],makeId:()=>string){
 if(!rows.length||new Set(rows.map(bankQuestionKey)).size!==rows.length)throw Error("Choose unique source questions.");
 if(!set.sections.some(s=>s.id===sectionId))throw Error("Choose a destination section.");
 const copies=rows.map(r=>copyWithIds(r.question,makeId));
 const next=validateQuestionSet({...set,sections:set.sections.map(s=>s.id===sectionId?{...s,questions:[...s.questions,...copies]}:s)});
 const issue=optionalSectionIssue(next.sections.find(s=>s.id===sectionId)!);
 if(issue)throw Error("Destination section: "+issue);
 return {set:next,firstId:copies[0].id,count:copies.length};
}
export function previewQuestionCopies(set:QuestionSet,sectionId:string,rows:readonly BankQuestion[]){
 const existing=new Set(set.sections.flatMap(s=>s.questions.map(q=>fold(richPlainText(q.prompt)))).filter(Boolean)),duplicates:string[]=[];
 for(const r of rows){const text=fold(richPlainText(r.question.prompt));if(text&&existing.has(text))duplicates.push(bankQuestionKey(r));if(text)existing.add(text);}
 const token=encode([set,sectionId,rows]);
 let preview:{questions:number;marks:number}|null=null,error="";
 try{
  const used=new Set(set.sections.flatMap(s=>[s.id,...s.questions.map(q=>q.id)]));let i=0;
  const next=appendCopies(set,sectionId,rows,()=>{let id:string;do{id="bank-preview-"+String(++i).padStart(23,"0");}while(used.has(id));used.add(id);return id;}).set;
  preview={questions:questionCount(next),marks:questionSetMarks(next)};
 }catch(e){error=e instanceof Error?e.message:"Unable to copy this selection.";}
 return {token,duplicates,preview,error,drafts:rows.filter(r=>questionReadiness(r.question)).length};
}
/** Commit against latest draft after cache/permission revalidation. Exact token
 * binds source snapshots, destination, current paper and explicit approval. */
export function appendReviewedBankQuestions(set:QuestionSet,sectionId:string,rows:readonly BankQuestion[],approval:string,makeId:()=>string){
 const review=previewQuestionCopies(set,sectionId,rows);
 if(review.error)throw Error(review.error);
 if(approval!==review.token)throw Error("The destination or selection changed. Review and confirm again.");
 return appendCopies(set,sectionId,rows,makeId);
}
export function reorderSection(set:QuestionSet,sectionId:string,direction:-1|1){
 const sections=[...set.sections],i=sections.findIndex(s=>s.id===sectionId),to=i+direction;
 if(i<0||to<0||to>=sections.length)return set;
 [sections[i],sections[to]]=[sections[to],sections[i]];return validateQuestionSet({...set,sections});
}
/** Move selected questions one position as stable adjacent blocks, within
 * each section. Unselected questions retain their relative order. */
export function reorderSelectedQuestions(set:QuestionSet,selected:ReadonlySet<string>,direction:-1|1){
 const sections=set.sections.map(s=>{
  const questions=[...s.questions];
  if(direction===-1){for(let i=1;i<questions.length;i++)if(selected.has(questions[i].id)&&!selected.has(questions[i-1].id))[questions[i-1],questions[i]]=[questions[i],questions[i-1]];}
  else{for(let i=questions.length-2;i>=0;i--)if(selected.has(questions[i].id)&&!selected.has(questions[i+1].id))[questions[i+1],questions[i]]=[questions[i],questions[i+1]];}
  return {...s,questions};
 });
 return validateQuestionSet({...set,sections});
}
export function moveSelectedQuestions(set:QuestionSet,selected:ReadonlySet<string>,sectionId:string){
 const target=set.sections.find(s=>s.id===sectionId);if(!target)throw Error("Choose a destination section.");
 const moving=set.sections.filter(s=>s.id!==sectionId).flatMap(s=>s.questions.filter(q=>selected.has(q.id)));
 if(!moving.length)return set;
 const affected=new Set([sectionId,...set.sections.filter(s=>s.questions.some(q=>moving.some(m=>m.id===q.id))).map(s=>s.id)]);
 const sections=set.sections.map(s=>s.id===sectionId?{...s,questions:[...s.questions,...moving]}:{...s,questions:s.questions.filter(q=>!selected.has(q.id))});
 for(const s of sections)if(affected.has(s.id)){const issue=optionalSectionIssue(s);if(issue)throw Error((s.title||"Section")+": "+issue+" Change its answer rule before moving questions.");}
 return validateQuestionSet({...set,sections});
}

export type PaperVersion={label:string;set:QuestionSet};
export type PaperVersionBatch={code:string;versions:PaperVersion[];skippedChoices:number;requested:number};
export type PaperVersionOptions={count:number;shuffleQuestions:boolean;shuffleChoices:boolean};
function randomFor(seed:number){let state=seed>>>0;return ()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
function shuffled<T>(items:readonly T[],random:()=>number){const a=[...items];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
/** Conservative exclusion of position-dependent choices. Free-text marking
 * notes and rubrics can contain literal choice letters, so leave those alone. */
export function canShuffleChoices(q:Question){
 if(q.type!=="multiple_choice"||q.correctIndex===null||questionReadiness(q)||q.answer.trim()||q.rubric?.length)return false;
 const positional=/\b(?:all|none|both|either|neither)\s+(?:of\s+)?(?:the\s+)?(?:above|below|preceding|following|these|options?|choices?)\b|\b(?:option|choice|answer)\s+[A-F]\b|\b[A-F]\s+(?:and|or|&)\s+[A-F]\b|\b(?:first|last|previous|next)\s+(?:option|choice|answer)\b|(?:ci-dessus|ci-dessous|toutes les réponses|aucune des réponses|réponse [A-F]\b)/i;
 return ![richPlainText(q.prompt),...q.options].some(v=>positional.test(v));
}
function shuffleQuestionChoices(q:Question,random:()=>number):Question{
 if(!canShuffleChoices(q))return q;
 const order=shuffled(q.options.map((_,i)=>i),random);
 return {...q,options:order.map(i=>q.options[i]),correctIndex:order.indexOf(q.correctIndex!)};
}
function visibleOrder(set:QuestionSet){
 return encode(set.sections.map(s=>s.questions.map(q=>[richPlainText(q.prompt),q.options,q.type,q.marks])));
}
export function generatePaperVersions(raw:QuestionSet,options:PaperVersionOptions,seed:number):PaperVersionBatch{
 if(!Number.isInteger(options.count)||options.count<2||options.count>4||!Number.isInteger(seed)||seed<0||seed>0xffffffff||!options.shuffleQuestions&&!options.shuffleChoices)throw Error("Choose 2 to 4 versions and at least one shuffle option.");
 const set=validateQuestionSet(raw),issue=paperReadiness(set)||markingSchemeReadiness(set);
 if(issue)throw Error(issue);
 if(set.sections.some(s=>s.questions.some(q=>(q.type==="multiple_choice"||q.type==="true_false")&&q.correctIndex===null)))throw Error("Set the correct choice for every choice question before generating versions.");
 const random=randomFor(seed),seen=new Set([visibleOrder(set)]),versions:PaperVersion[]=[{label:"A",set}];
 for(let attempt=0;attempt<160&&versions.length<options.count;attempt++){
  const sections=set.sections.map(s=>{
   const questions=options.shuffleQuestions?shuffled(s.questions,random):s.questions;
   return {...s,questions:questions.map(q=>options.shuffleChoices?shuffleQuestionChoices(q,random):q)};
  });
  const next=validateQuestionSet({...set,sections}),key=visibleOrder(next);
  if(seen.has(key))continue;
  seen.add(key);versions.push({label:String.fromCharCode(65+versions.length),set:next});
 }
 const skippedChoices=options.shuffleChoices?set.sections.flatMap(s=>s.questions).filter(q=>q.type==="multiple_choice"&&!canShuffleChoices(q)).length:0;
 return {code:seed.toString(16).padStart(8,"0").toUpperCase(),versions,skippedChoices,requested:options.count};
}
export function paperVersionTitle(title:string,label:string,code:string){
 return Array.from(title.trim()).slice(0,50).join("")+" — Version "+label+" · "+code;
}
