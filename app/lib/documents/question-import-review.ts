import {choicesFor,MAX_QUESTIONS,optionalSectionIssue,questionCount,questionSetMarks,QUESTION_TYPES,type Question,type QuestionSet,type QuestionType} from "./question-set";
import {appendReviewedPaste,pasteRowIssue,validPasteMark,type PasteMode,type PasteQuestion,type PasteResult,type PasteSection} from "./question-paste";
import {richPlainText,validateRichDocument,type RichDocument} from "./rich-document";

/** Review-only data. Never stored in the question model or sent to sync or
 * exporters. Matching is scoped to the current document and current import. */
export type ImportMatchKind="identical"|"conflict"|"similar";
export type QuestionComparison={
 id:string;label:string;section:string;origin:"existing"|"incoming";prompt:string;type:QuestionType;
 marks:number|null;topic:string;options:string[];correctIndex:number|null;answer:string;
 criteria:{description:string;marks:number}[];format:"plain"|"formatted"|"nontext";formatKey:string;
};
export type ImportMatch={key:string;kind:ImportMatchKind;other:QuestionComparison;differences:string[];required:boolean;otherSelected:boolean};
export type ImportReviewRow={question:QuestionComparison;issue:string|null;advisories:string[];matches:ImportMatch[];approvalToken:string|null};
export type ImportApproval={matches:ReadonlyMap<string,string>;confirmation:string};
export type ImportReview={rows:Map<string,ImportReviewRow>;selectedCount:number;invalidCount:number;missingMarks:number;missingAnswers:number;matchedCount:number;identicalExclusions:Set<string>;aggregateError:string|null;notices:string[];preview:{questions:number;sections:number;marks:number}|null;confirmationToken:string};
const normalized=(s:string)=>s.normalize("NFC").replace(/\r\n?/g,"\n").trim();
// Preserve case, accents, signs and internal whitespace for identical matches.
// Loose comparison is advisory and never permits bulk identical exclusion.
const loose=(s:string)=>normalized(s).toLowerCase().replace(/\s+/gu," ");
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const hasChoice=(type:QuestionType)=>type==="multiple_choice"||type==="true_false";
const markKey=(m:number|null)=>validPasteMark(m)?m:null;
const sourceLabel=(q:PasteQuestion)=>"Source "+(q.sourceNumber?"Q"+q.sourceNumber+" · ":"")+"row/line "+q.line;
function formatInfo(doc:RichDocument|undefined):Pick<QuestionComparison,"format"|"formatKey">{
 if(!doc)return {format:"plain",formatKey:""};
 if(doc.blocks.some(b=>b.type!=="text"))return {format:"nontext",formatKey:JSON.stringify(doc)};
 const formatted=doc.blocks.some(b=>b.type==="text"&&(b.style!=="paragraph"||b.align!=="left"||b.paragraph||b.runs.some(r=>r.marks.length||r.format)));
 // Block identities are editor-local and cannot make equivalent style runs differ.
 return formatted?{format:"formatted",formatKey:JSON.stringify(doc.blocks.map(({id:_,...b})=>b))}:{format:"plain",formatKey:""};
}
function importedComparison(q:PasteQuestion,section:string):QuestionComparison{
 let rich:RichDocument|undefined;
 if(q.promptRich){try{const candidate=validateRichDocument(q.promptRich);if(normalized(richPlainText(candidate))===normalized(q.prompt))rich=candidate;}catch{/* pasteRowIssue reports invalid source formatting */}}
 return {id:q.id,label:sourceLabel(q),section,origin:"incoming",prompt:q.prompt,type:q.type,marks:markKey(q.marks),topic:q.topic??"",options:q.type==="true_false"?["True","False"]:q.type==="multiple_choice"?q.options:[],correctIndex:hasChoice(q.type)?q.correctIndex:null,answer:q.answer,criteria:[],...formatInfo(rich)};
}
function existingComparison(q:Question,section:string,number:number):QuestionComparison{
 return {id:q.id,label:"Current document · Q"+number,section,origin:"existing",prompt:richPlainText(q.prompt),type:q.type,marks:q.marks,topic:q.topic,options:choicesFor(q),correctIndex:q.correctIndex,answer:q.answer,criteria:(q.rubric??[]).map(r=>({description:r.description,marks:r.marks})),...formatInfo(q.prompt)};
}
function keyedChoice(q:QuestionComparison){
 if(q.correctIndex===null)return null;
 return Number.isInteger(q.correctIndex)&&q.correctIndex>=0&&q.correctIndex<q.options.length?normalized(q.options[q.correctIndex]):{invalid:q.correctIndex};
}
const optionBag=(q:QuestionComparison)=>q.options.map(normalized).sort();
const criterionKey=(q:QuestionComparison)=>q.criteria.map(r=>[normalized(r.description),r.marks]);
function details(a:QuestionComparison,b:QuestionComparison):string[]{
 const differences:string[]=[];
 if(a.type!==b.type)differences.push("Question type differs");
 if(a.marks!==b.marks)differences.push("Marks differ");
 if(!same(optionBag(a),optionBag(b)))differences.push("Answer choices differ");
 if(!same(keyedChoice(a),keyedChoice(b)))differences.push("Correct answer differs");
 if(normalized(a.answer)!==normalized(b.answer))differences.push("Teacher-only answer notes differ");
 if(normalized(a.topic)!==normalized(b.topic))differences.push("Topic differs");
 if(!same(criterionKey(a),criterionKey(b)))differences.push("Marking criteria differ");
 if(a.format==="nontext"||b.format==="nontext")differences.push("Contains non-text content; check the original document");
 else if(a.format!==b.format||a.formatKey!==b.formatKey)differences.push("Question formatting differs");
 return differences;
}
type Prepared={question:QuestionComparison;exact:string;folded:string;grams:Set<string>|null};
function prepare(question:QuestionComparison):Prepared{
 const exact=normalized(question.prompt),folded=loose(question.prompt);
 // Bound fuzzy work for lengthy source prompts. Full exact comparison is
 // still available. Trigrams retain signs and diacritics; no semantic guess.
 let grams:Set<string>|null=null;
 if(folded.length>=18&&folded.length<=1600){grams=new Set();for(let i=0;i<folded.length-2;i++)grams.add(folded.slice(i,i+3));}
 return {question,exact,folded,grams};
}
function similar(a:Prepared,b:Prepared){
 if(!a.folded||!b.folded)return false;
 if(a.folded===b.folded)return true;
 if(!a.grams||!b.grams||Math.min(a.folded.length,b.folded.length)/Math.max(a.folded.length,b.folded.length)<.8)return false;
 let common=0;for(const gram of a.grams)if(b.grams.has(gram))common++;
 return 2*common/(a.grams.size+b.grams.size)>=.86;
}
function compare(a:Prepared,b:Prepared):{kind:ImportMatchKind;differences:string[]}|null{
 if(!a.exact||!b.exact)return null;
 if(a.exact===b.exact){
  const differences=details(a.question,b.question);
  if(a.question.format==="nontext"||b.question.format==="nontext")return {kind:"similar",differences};
  if(differences.length)return {kind:"conflict",differences};
  return {kind:"identical",differences:same(a.question.options.map(normalized),b.question.options.map(normalized))?[]:["Choice order differs; the correct choice text is the same"]};
 }
 if(similar(a,b))return {kind:"similar",differences:["Question wording differs",...details(a.question,b.question)]};
 return null;
}
function previewIds(set:QuestionSet){
 const used=new Set(set.sections.flatMap(s=>[s.id,...s.questions.map(q=>q.id)]));let n=0;
 return ()=>{let id:string;do{id="import-preview-"+String(++n).padStart(21,"0");}while(used.has(id));used.add(id);return id;};
}
function optionalImportIssue(next:QuestionSet,mode:PasteMode,sectionId:string){
 if(mode!=="current_section")return null;
 const target=next.sections.find(s=>s.id===sectionId);
 if(!target)return "Choose a valid destination section.";
 const problem=optionalSectionIssue(target);
 return problem?"Destination section: "+problem+" Adjust the selected marks or append new sections instead.":null;
}
/** Compare the current selected rows with existing content and the other
 * incoming rows. Earlier selected source rows are the reference for later
 * matching rows; deselecting one recomputes the decision requirement. */
export function analyseImportReview(set:QuestionSet,sections:readonly PasteSection[],selected:ReadonlySet<string>,mode:PasteMode,sectionId:string):ImportReview{
 const entries=sections.flatMap((s,i)=>s.questions.map(q=>({q,section:s.title||"Source section "+(i+1),sectionId:s.id})));
 const rows=new Map<string,ImportReviewRow>(),prepared=entries.map(e=>prepare(importedComparison(e.q,e.section)));
 let number=0;
 const existing=set.sections.flatMap((s,i)=>s.questions.map(q=>prepare(existingComparison(q,s.title||"Section "+(i+1),++number))));
 const identicalExclusions=new Set<string>();let invalidCount=0,missingMarks=0,missingAnswers=0,matchedCount=0;
 for(let i=0;i<entries.length;i++){
  const {q,sectionId:sourceSectionId}=entries[i],current=prepared[i],included=selected.has(q.id),matches:ImportMatch[]=[];
  const add=(other:Prepared,required:boolean,otherSelected:boolean)=>{
   const match=compare(current,other);
   if(match)matches.push({key:other.question.origin+":"+other.question.id,other:other.question,...match,required,otherSelected});
  };
  for(const other of existing)add(other,included,true);
  for(let j=0;j<prepared.length;j++)if(i!==j)add(prepared[j],included&&j<i&&selected.has(prepared[j].question.id),selected.has(prepared[j].question.id));
  const issue=pasteRowIssue(q),advisories:string[]=[];
  if(hasChoice(q.type)&&q.correctIndex===null)advisories.push("Correct choice not set. You can insert it as a draft question.");
  if(!hasChoice(q.type)&&!q.answer.trim())advisories.push("Teacher-only answer notes not set.");
  if(q.marks===0)advisories.push("This question carries zero marks.");
  if(q.sourceNumber&&entries.some((e,j)=>j!==i&&e.sectionId===sourceSectionId&&e.q.sourceNumber===q.sourceNumber))advisories.push("Source question number repeats in this section.");
  const required=matches.filter(m=>m.required);
  // Token contains both complete compared snapshots and the active destination.
  // It is intentionally not a lossy hash. A change invalidates confirmation.
  const approvalToken=required.length?JSON.stringify([mode,sectionId,current.question,required.map(m=>[m.kind,m.other,m.differences])]):null;
  rows.set(q.id,{question:current.question,issue,advisories,matches,approvalToken});
  if(included){
   if(issue)invalidCount++;
   if(!validPasteMark(q.marks))missingMarks++;
   if(hasChoice(q.type)?q.correctIndex===null:!q.answer.trim())missingAnswers++;
   if(required.length)matchedCount++;
   if(!issue&&required.length&&required.every(m=>m.kind==="identical"))identicalExclusions.add(q.id);
  }
 }
 let aggregateError:string|null=null,preview:ImportReview["preview"]=null;
 const notices:string[]=[];
 if(mode==="new_sections"){
  const selectedSections=sections.filter(s=>s.questions.some(q=>selected.has(q.id)));
  const titles=selectedSections.map(s=>normalized(s.title)).filter(Boolean);
  if(titles.some((t,i)=>titles.indexOf(t)!==i||set.sections.some(s=>normalized(s.title)===t)))notices.push("Some section titles repeat. New sections will be appended separately, not merged or overwritten.");
 }
 if(entries.length!==rows.size)aggregateError="The imported rows have duplicate identities. Recognise the source again.";
 else if(!selected.size)aggregateError="Select at least one question to insert.";
 else if([...selected].some(id=>!rows.has(id)))aggregateError="The selection no longer matches this import. Select the questions again.";
 else if(questionCount(set)+selected.size>MAX_QUESTIONS)aggregateError="The document can hold up to "+MAX_QUESTIONS+" questions. Reduce the selection.";
 else if(invalidCount)aggregateError="Correct or exclude the "+invalidCount+" selected "+(invalidCount===1?"question":"questions")+" with validation issues.";
 else{
  try{
   const next=appendReviewedPaste(set,sections,selected,mode,sectionId,previewIds(set)).set;
   aggregateError=optionalImportIssue(next,mode,sectionId);
   if(!aggregateError)preview={questions:questionCount(next),sections:next.sections.length,marks:questionSetMarks(next)};
  }catch(e){aggregateError=e instanceof Error?e.message:"The selected questions cannot be inserted.";}
 }
 // Includes selected and unselected source snapshots, the latest destination
 // including its rich data and options, plus the exact selection and mode.
 const confirmationToken=JSON.stringify([set,sections,[...selected].sort(),mode,sectionId]);
 return {rows,selectedCount:selected.size,invalidCount,missingMarks,missingAnswers,matchedCount,identicalExclusions,aggregateError,notices,preview,confirmationToken};
}
export function pendingMatchedRows(review:ImportReview,approved:ReadonlyMap<string,string>):string[]{
 return [...review.rows].filter(([id,r])=>r.approvalToken!==null&&approved.get(id)!==r.approvalToken).map(([id])=>id);
}
/** Recheck against the live draft before commit; a stale confirmation or a
 * newly introduced match cannot bypass the review just because UI was open. */
export function appendApprovedImport(set:QuestionSet,sections:readonly PasteSection[],selected:ReadonlySet<string>,mode:PasteMode,sectionId:string,approval:ImportApproval,makeId:()=>string){
 const review=analyseImportReview(set,sections,selected,mode,sectionId);
 if(review.aggregateError)throw Error(review.aggregateError);
 if(pendingMatchedRows(review,approval.matches).length)throw Error("Review or exclude the remaining matched questions before inserting.");
 if(approval.confirmation!==review.confirmationToken)throw Error("This review or destination changed. Confirm the current selection again.");
 const added=appendReviewedPaste(set,sections,selected,mode,sectionId,makeId);
 const problem=optionalImportIssue(added.set,mode,sectionId);if(problem)throw Error(problem);
 return added;
}
export type BulkImportEdit={kind:"marks";marks:number;missingOnly:boolean}|{kind:"topic";topic:string}|{kind:"open_type";type:QuestionType};
/** Bulk edits only affect selected incoming questions. No content, choice
 * identities, private notes or rich objects are lost by these operations. */
export function bulkEditImport(result:PasteResult,selected:ReadonlySet<string>,operation:BulkImportEdit){
 if(operation.kind==="marks"&&!validPasteMark(operation.marks))throw Error("Enter marks from 0 to 1000 in quarter-mark increments.");
 if(operation.kind==="topic"&&(typeof operation.topic!=="string"||operation.topic.trim().length>120))throw Error("Topic must be at most 120 characters.");
 if(operation.kind==="open_type"&&(!QUESTION_TYPES.includes(operation.type)||hasChoice(operation.type)))throw Error("Choose an open-response question type.");
 let changed=0,skipped=0;
 const sections=result.sections.map(s=>({...s,questions:s.questions.map(q=>{
  if(!selected.has(q.id))return q;
  if(operation.kind==="marks"){if(operation.missingOnly&&validPasteMark(q.marks)){skipped++;return q;}if(q.marks===operation.marks){skipped++;return q;}changed++;return {...q,marks:operation.marks};}
  if(operation.kind==="topic"){const topic=operation.topic.trim();if((q.topic??"")===topic){skipped++;return q;}changed++;return {...q,topic};}
  if(hasChoice(q.type)||q.options.length||q.correctIndex!==null||q.type===operation.type){skipped++;return q;}
  changed++;return {...q,type:operation.type};
 })}));
 return {result:{...result,sections},changed,skipped};
}
export function restoreImportRow(result:PasteResult,original:PasteResult,id:string):PasteResult{
 const source=original.sections.flatMap(s=>s.questions).find(q=>q.id===id);
 if(!source)throw Error("Original source question is unavailable. Recognise the source again.");
 return {...result,sections:result.sections.map(s=>({...s,questions:s.questions.map(q=>q.id===id?source:q)}))};
}
