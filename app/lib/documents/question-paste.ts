import {MAX_QUESTIONS,MAX_SECTIONS,QUESTION_TYPES,emptyQuestion,emptyQuestionSet,optionLabel,questionReadiness,validateQuestionSet,type Question,type QuestionSet,type QuestionSection,type QuestionType} from "./question-set";
import {richFromPlain,richPlainText,validateRichDocument,type RichDocument} from "./rich-document";

/** Deliberately local, deterministic plain-text recognition. The pasted
 * source and recognition issues remain separate until a teacher reviews it. */
export const MAX_PASTE_CHARACTERS=64000;
export const MAX_PASTE_LINES=2500;
export type PasteIssue={line:number;text:string;reason:string};
export type PasteQuestion={id:string;line:number;sourceNumber:string|null;prompt:string;type:QuestionType;marks:number|null;options:string[];sourceLabels:string[];correctIndex:number|null;answer:string;topic?:string;promptRich?:RichDocument;warnings:string[]};
export type PasteSection={id:string;title:string;instructions:string;questions:PasteQuestion[]};
export type PasteResult={sections:PasteSection[];unassigned:PasteIssue[]};
export type PasteMode="current_section"|"new_sections";
type AnswerSource={line:number;text:string;note:boolean};
type WorkQuestion={id:string;line:number;sourceNumber:string|null;indent:number;prompt:string;marks:number|null;markConflict:boolean;options:{label:string;text:string}[];answers:AnswerSource[];warnings:string[];field:"prompt"|"option"|"answer";answerList:boolean};
type WorkSection={id:string;title:string;instructions:string;tag:string|null;hint:QuestionType|null;questions:WorkQuestion[]};
type KeyEntry={line:number;sourceNumber:string;sectionTag:string|null;text:string;notes:string[]};
const normalize=(s:string)=>s.normalize("NFC").toLocaleLowerCase().replace(/\s+/g," ").trim();
const append=(a:string,b:string)=>a?a+"\n"+b:b;
export const validPasteMark=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1000&&Number.isInteger(n*4);
const canonicalNumber=(s:string)=>String(Number(s));
const answerWord=/^(?:(?:correct\s+)?answer|ans\.?|solution|explanation|marking\s+(?:notes?|criteria|scheme)|rationale)\s*[:=–—-]\s*(.*)$/i;
const noteWord=/^(?:explanation|rationale|marking\s+(?:notes?|criteria|scheme)|solution)\b/i;
/** Common Markdown decoration on pasted AI text, not Markdown/HTML rendering. */
function cleanLine(raw:string){
 return raw.trim().replace(/^#{1,6}\s+/,"").replace(/\*\*([^*\n]+)\*\*/g,"$1").replace(/^[-*•]\s+(?=(?:\(?[A-Fa-f]\)?[.):]|\d+[.)]|(?:Section|Part)\s))/i,"").trim();
}
function hintFor(title:string):QuestionType|null{
 if(/\b(?:true\s*(?:\/|or|and|[-–])\s*false|true\s+false|t\s*\/\s*f)\b/i.test(title))return "true_false";
 if(/\b(?:multiple[ -]choice|mcqs?|objectives?)\b/i.test(title))return "multiple_choice";
 if(/\b(?:fill[ -]in[ -](?:the[ -])?blanks?|completion)\b/i.test(title))return "fill_blank";
 if(/\b(?:theory|essays?|long[ -]answer)\b/i.test(title))return "theory";
 if(/\b(?:short[ -]answers?)\b/i.test(title))return "short_answer";
 if(/\b(?:practical|calculations?)\b/i.test(title))return "practical";
 if(/\bmatching\b/i.test(title))return "matching";
 return null;
}
function header(line:string):{title:string;tag:string;rest:string}|null{
 const m=/^(section|part)\s+([a-z]|[ivxlcdm]+|\d{1,3})(?=$|\s|[.:)–—-])\s*(?:[.:)–—-]\s*)?(.*)$/i.exec(line);
 if(!m)return null;
 return {title:line,tag:m[1].toLowerCase()+":"+m[2].toUpperCase(),rest:m[3]};
}
function specialHeading(line:string){
 return /^(?:multiple[ -]choice(?:\s+questions?)?|mcqs?|objective(?:\s+(?:test|questions?))?|true\s*(?:\/|or|and|[-–])\s*false(?:\s+questions?)?|short[ -]answers?(?:\s+questions?)?|theory(?:\s+questions?)?|essays?(?:\s+questions?)?|fill[ -]in[ -](?:the[ -])?blanks?(?:\s+questions?)?|matching(?:\s+questions?)?|practical(?:\s+questions?)?)\s*:?$/i.test(line);
}
function questionStart(line:string):{number:string|null;text:string;explicit:boolean}|null{
 let m=/^(?:question\s*|q\.?\s*)(\d{1,4})(?:\s*[.:)–—-]\s*|\s+|$)(.*)$/i.exec(line);
 if(m)return {number:canonicalNumber(m[1]),text:m[2],explicit:true};
 m=/^(?:question|q)\s*:\s*(.*)$/i.exec(line);
 if(m)return {number:null,text:m[1],explicit:true};
 m=/^(?:\((\d{1,4})\)|(\d{1,4})[.):])(?:\s+|$)(.*)$/.exec(line);
 return m?{number:canonicalNumber(m[1]??m[2]),text:m[3],explicit:false}:null;
}
function optionStart(line:string,lowercase:boolean):{label:string;text:string}|null{
 const m=/^(?:\(([A-Fa-f])\)|([A-Fa-f])[.):])(?:\s+|$)(.*)$/.exec(line);
 if(!m)return null;
 const label=m[1]??m[2];if(!lowercase&&label!==label.toUpperCase())return null;
 return {label:label.toUpperCase(),text:m[3]};
}
function canUseOptions(hint:QuestionType|null){return hint===null||hint==="multiple_choice"||hint==="true_false"||hint==="fill_blank";}
/** Inline choices must start at A and progress in order with at least two
 * markers. Otherwise retain the text for review rather than split arbitrarily. */
function inlineOptions(line:string,lowercase:boolean){
 const hits=[...line.matchAll(/(?:^|[ \t]+)(?:\(([A-Fa-f])\)|([A-Fa-f])[.):])(?=\s|$)\s*/g)];
 if(hits.length<2||hits.length>6)return null;
 if(hits.some((m,i)=>{const label=m[1]??m[2];return (!lowercase&&label!==label.toUpperCase())||label.toUpperCase()!==optionLabel(i);}))return null;
 const options=hits.map((m,i)=>({label:(m[1]??m[2]).toUpperCase(),text:line.slice(m.index!+m[0].length,hits[i+1]?.index??line.length).trim()}));
 if(options.some(o=>!o.text))return null;
 return {prefix:line.slice(0,hits[0].index).trim(),options};
}
/** Recognise explicit mark units, not ambiguous bare numbers in brackets. */
function markSuffix(text:string){
 const m=/(?:\s*\(\s*(-?\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\s*\)|\s*\[\s*(-?\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\s*\]|\s+[–—-]\s*(-?\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?))\s*$/i.exec(text);
 return m?{text:text.slice(0,m.index).trimEnd(),raw:m[1]??m[2]??m[3]}:null;
}
function inlineAnswer(text:string){
 // Reserved labels following visible content. The remainder is quarantined
 // in the teacher field, even when the label was a formatting ambiguity.
 const m=/\s+((?:(?:correct\s+)?answer|ans\.?|solution|explanation|marking\s+(?:notes?|criteria|scheme)|rationale))\s*[:=]\s*(.*)$/i.exec(text);
 return m?{text:text.slice(0,m.index).trimEnd(),answer:m[2],note:noteWord.test(m[1])}:null;
}
function keyHeader(line:string){
 const scoped=/^(?:answer\s*key|correct\s+answers|answers|marking\s+scheme|solutions)\s+(?:for|to)\s+((?:section|part)\s+.+)$/i.exec(line);if(scoped)return {rest:scoped[1]};
 const m=/^(?:answer\s*key|correct\s+answers|answers|marking\s+scheme|solutions)\s*(?:[:–—-]\s*(.*)|\(([^)]+)\)\s*|$)$/i.exec(line);
 return m?{rest:(m[1]??m[2]??"").trim()}:null;
}
function parseKeyLine(line:string){
 const compact=[...line.matchAll(/(?:^|[,; \t]+)(\d{1,4})\s*[.):–—-]\s*([A-F]|true|false|T|F)(?=$|[,; \t])/gi)];
 if(compact.length>=2&&line.replace(/(?:^|[,; \t]+)\d{1,4}\s*[.):–—-]\s*(?:[A-F]|true|false|T|F)(?=$|[,; \t])/gi,"").replace(/[,;\s]/g,"")==="")return compact.map(m=>({number:canonicalNumber(m[1]),text:m[2]}));
 const q=questionStart(line);if(q?.number&&q.text.trim())return [{number:q.number,text:q.text}];
 const m=/^(\d{1,4})\s*(?:[–—-]\s*|\s+)([A-F]|true|false|T|F)\s*$/i.exec(line);
 return m?[{number:canonicalNumber(m[1]),text:m[2]}]:null;
}
function copyType(section:WorkSection,q:WorkQuestion):QuestionType{
 const opts=q.options;
 if(opts.length){
  if(opts.length===2&&opts[0].label==="A"&&opts[1].label==="B"&&normalize(opts[0].text)==="true"&&normalize(opts[1].text)==="false")return "true_false";
  return "multiple_choice";
 }
 if(section.hint)return section.hint;
 if(/\[\s*true\s*\/\s*false\s*\]|\(\s*true\s*(?:\/|or)\s*false\s*\)|^true\s+or\s+false\s*:/i.test(q.prompt))return "true_false";
 if(/_{3,}/.test(q.prompt))return "fill_blank";
 return "short_answer";
}
function answerChoice(text:string,opts:readonly {label:string;text:string}[],type:QuestionType){
 const value=text.trim();
 if(type!=="multiple_choice"&&type!=="true_false")return null;
 const choices=type==="true_false"?[{label:"A",text:"True"},{label:"B",text:"False"}]:opts;
 if(type==="true_false"&&/^(true|false|t|f)[.!]?$/i.test(value))return {index:/^(true|t)[.!]?$/i.test(value)?0:1,note:""};
 const exact=/^(?:option\s+)?(?:\(([A-Z])\)|([A-Z]))[.)]?$/i.exec(value);
 const labelled=/^(?:option\s+)?(?:\(([A-Z])\)|([A-Z])\s*[.):–—-])\s+(.+)$/i.exec(value);
 const label=(exact?.[1]??exact?.[2]??labelled?.[1]??labelled?.[2])?.toUpperCase();
 if(label){
  const i=choices.findIndex(o=>o.label===label);
  if(i<0)return null;
  const detail=labelled?.[3]??"";
  // If the label explicitly names another available option, do not choose.
  const contrary=detail&&choices.some((o,j)=>j!==i&&normalize(o.text)===normalize(detail));
  if(contrary)return null;
  return {index:i,note:detail&&normalize(detail)!==normalize(choices[i].text)?value:""};
 }
 const hits=choices.map((o,i)=>normalize(o.text)&&normalize(o.text)===normalize(value)?i:-1).filter(i=>i>=0);
 return hits.length===1?{index:hits[0],note:""}:null;
}
function resolveQuestion(section:WorkSection,q:WorkQuestion):PasteQuestion{
 const type=copyType(section,q),warnings=[...q.warnings];
 const options=type==="multiple_choice"?q.options.map(o=>o.text.trim()):[];
 const sourceLabels=type==="multiple_choice"?q.options.map(o=>o.label):[];
 let correctIndex:number|null=null,answer="";
 const isChoice=type==="multiple_choice"||type==="true_false";
 if(isChoice){
  const explicit=q.answers.filter(a=>!a.note&&a.text.trim()),results=explicit.map(a=>answerChoice(a.text,q.options,type));
  const valid=results.filter((r):r is NonNullable<ReturnType<typeof answerChoice>>=>r!==null);
  if(explicit.length&&valid.length===explicit.length&&new Set(valid.map(v=>v.index)).size===1){
   correctIndex=valid[0].index;
   answer=[...valid.map(v=>v.note).filter(Boolean),...q.answers.filter(a=>a.note).map(a=>a.text)].join("\n").trim();
  }else{
   if(explicit.length)warnings.push("Answer labels are conflicting or unresolved. Select the correct option yourself; the pasted answer is in teacher notes.");
   answer=q.answers.map(a=>a.text).join("\n").trim();
  }
 }else answer=q.answers.map(a=>a.text).join("\n").trim();
 if(type==="multiple_choice"&&options.length<2)warnings.push("Fewer than two choices were recognised. Complete the options or change the question type.");
 if(type==="multiple_choice"&&sourceLabels.some((label,i)=>label!==optionLabel(i)))warnings.push("The original option letters were not sequential. Review the relettered choices and correct answer.");
 if(q.marks===null)warnings.push("No valid mark value was recognised. Enter marks or apply a missing-mark default.");
 if(!q.prompt.trim())warnings.push("No prompt text was recognised.");
 return {id:q.id,line:q.line,sourceNumber:q.sourceNumber,prompt:q.prompt.trim(),type,marks:q.marks,options,sourceLabels,correctIndex,answer,warnings};
}
export function recognizeQuestionPaste(raw:string):PasteResult{
 if(typeof raw!=="string"||raw.length>MAX_PASTE_CHARACTERS)throw Error("Paste up to 64,000 characters at a time.");
 const lines=raw.replace(/\r\n?/g,"\n").split("\n");
 if(lines.length>MAX_PASTE_LINES)throw Error("Paste up to 2,500 lines at a time.");
 const sections:WorkSection[]=[],unassigned:PasteIssue[]=[],keys:KeyEntry[]=[];
 let active:WorkSection|undefined,current:WorkQuestion|undefined,keyMode=false,keyTag:string|null=null,lastKey:KeyEntry|undefined,count=0;
 const quarantine=(line:number,text:string,reason:string)=>unassigned.push({line,text,reason});
 const beginSection=(title="",tag:string|null=null)=>{
  if(sections.length>=MAX_SECTIONS)throw Error("Recognise up to "+MAX_SECTIONS+" sections at a time.");
  const next:WorkSection={id:"paste-section-"+(sections.length+1),title,instructions:"",tag,hint:hintFor(title),questions:[]};
  sections.push(next);active=next;current=undefined;return next;
 };
 const ensureSection=()=>active??beginSection();
 function putMark(q:WorkQuestion,rawMark:string){
  const n=Number(rawMark);
  if(!validPasteMark(n)){q.marks=null;q.markConflict=true;q.warnings.push("Invalid mark value: "+rawMark+". Use 0–1000 in quarter-mark increments.");return;}
  if(q.markConflict||q.marks!==null&&q.marks!==n){q.marks=null;q.markConflict=true;q.warnings.push("Different mark values were found. Enter the intended marks.");return;}
  q.marks=n;
 }
 function putAnswer(q:WorkQuestion,text:string,line:number,note:boolean){q.answers.push({line,text,note});q.field="answer";q.answerList=false;}
 function putOption(q:WorkQuestion,o:{label:string;text:string},line:number,original:string){
  if(q.options.some(v=>v.label===o.label)){q.warnings.push("Repeated option "+o.label+" on line "+line+". Review unassigned text.");quarantine(line,original,"Repeated option label");return;}
  q.options.push(o);q.field="option";
 }
 function content(q:WorkQuestion,text:string,line:number,original:string,first=false){
  const hint=active?.hint??null;
  const separated=inlineAnswer(text);
  if(separated)text=separated.text;
  const mark=markSuffix(text)??(/^(.*[?!:])\s+(\d+(?:\.\d+)?)\s*(?:marks?|points?|pts?)$/i.exec(text)?{text:text.replace(/\s+\d+(?:\.\d+)?\s*(?:marks?|points?|pts?)$/i,""),raw:/\s+(\d+(?:\.\d+)?)\s*(?:marks?|points?|pts?)$/i.exec(text)![1]}:null);if(mark){putMark(q,mark.raw);text=mark.text;}
  const inline=canUseOptions(hint)?inlineOptions(text,hint==="multiple_choice"):null;
  if(inline&&(first||q.field==="prompt"||q.options.length===0)){
   if(inline.prefix)q.prompt=append(q.prompt,inline.prefix);
   for(const o of inline.options)putOption(q,o,line,original);
  }else if(text){
   if(q.field==="option"&&q.options.length)q.options[q.options.length-1].text=append(q.options[q.options.length-1].text,text);
   else q.prompt=append(q.prompt,text);
  }
  if(separated){putAnswer(q,separated.answer,line,separated.note);q.warnings.push("An inline answer label on line "+line+" was moved to teacher-only notes. Review the split.");}
 }
 function collectKey(text:string,line:number,original:string){
  const h=header(text);
  if(h){keyTag=h.tag;lastKey=undefined;if(!h.rest||!parseKeyLine(h.rest))return;text=h.rest;}
  const found=parseKeyLine(text);
  if(found){for(const item of found){lastKey={line,sectionTag:keyTag,sourceNumber:item.number,text:item.text,notes:[]};keys.push(lastKey);}return;}
  // Never route teacher-key text back into the student prompts.
  if(lastKey&&/^(?:explanation|solution|rationale|marking\s+notes?)\s*:/i.test(text)){lastKey.notes.push(text);return;}
  quarantine(line,original,"Unrecognised answer-key text. Keep or assign it manually.");
 }
 lines.forEach((rawLine,i)=>{
  const line=i+1,t=cleanLine(rawLine);if(!t)return;
  const heading=/^(?:marking\s+scheme|solutions)\s*[:–—-]\s*\D.+/i.test(t)&&current&&!keyMode?null:keyHeader(t);
  if(heading){keyMode=true;keyTag=null;lastKey=undefined;current=undefined;if(heading.rest)collectKey(heading.rest,line,rawLine);return;}
  if(keyMode){collectKey(t,line,rawLine);return;}
  const h=header(t);
  if(h){beginSection(h.title,h.tag);return;}
  if(specialHeading(t)){beginSection(t.replace(/:$/,""));return;}
  const start=questionStart(t),indent=rawLine.match(/^\s*/)?.[0].length??0;
  if(start){
   // Indented or restarted numbered answer lists most likely belong to
   // the answer. Once ambiguous, do not silently make a student question.
   if(current&&current.field==="answer"&&!start.explicit&&(indent>current.indent||current.answerList||start.number!==null&&current.sourceNumber!==null&&Number(start.number)<=Number(current.sourceNumber))){
    current.answerList=true;quarantine(line,rawLine,"Numbered text inside an answer block. Review as a question or teacher note.");current.warnings.push("Numbered answer continuation on line "+line+" was held for review.");return;
   }
   if(++count>MAX_QUESTIONS)throw Error("Recognise up to "+MAX_QUESTIONS+" questions at a time.");
   const s=ensureSection(),previous=current;
   current={id:"paste-question-"+count,line,indent,sourceNumber:start.number,prompt:"",marks:null,markConflict:false,options:[],answers:[],warnings:[],field:"prompt",answerList:false};
   if(previous?.field==="answer"&&!start.explicit&&previous.answers.some(a=>a.note||a.text.includes("\n")))current.warnings.push("This numbered item followed an explanation. Confirm it is a new question.");
   if(start.number!==null&&s.questions.some(q=>q.sourceNumber===start.number))current.warnings.push("The source repeats question number "+start.number+" in this section.");
   s.questions.push(current);content(current,start.text,line,rawLine,true);return;
  }
  const instructions=/^(?:general\s+)?instructions?\s*:\s*(.*)$/i.exec(t);
  if(instructions&&!current){const s=ensureSection();s.instructions=append(s.instructions,instructions[1]);return;}
  if(!current){quarantine(line,rawLine,"Text outside a numbered question or labelled instructions.");return;}
  const answer=answerWord.exec(t);
  if(answer){putAnswer(current,answer[1],line,noteWord.test(t));return;}
  const mark=/^(?:marks?|points?|pts?)\s*[:=]\s*(-?\d+(?:\.\d+)?)\s*$|^(-?\d+(?:\.\d+)?)\s*(?:marks?|points?|pts?)\s*$/i.exec(t);
  if(mark){putMark(current,mark[1]??mark[2]);return;}
  const standalone=markSuffix(t);if(standalone&&!standalone.text){putMark(current,standalone.raw);return;}
  if(current.field==="answer"){
   if(current.answers.length)current.answers[current.answers.length-1].text=append(current.answers[current.answers.length-1].text,t);
   return;
  }
  const hint=active?.hint??null,option=canUseOptions(hint)?optionStart(t,hint==="multiple_choice"):null;
  if(option){
   const separated=inlineAnswer(option.text);
   const whole=inlineAnswer(t);
   const combined=inlineOptions(whole?.text??t,hint==="multiple_choice");
   if(combined&&!combined.prefix&&current.field==="prompt"){for(const opt of combined.options)putOption(current,opt,line,rawLine);if(whole)putAnswer(current,whole.answer,line,whole.note);}
   else{putOption(current,{...option,text:separated?separated.text:option.text},line,rawLine);if(separated)putAnswer(current,separated.answer,line,separated.note);}
   return;
  }
  if(current.field==="option"&&/^(?:\([G-Zg-z]\)|[G-Zg-z][.):])\s+/.test(t)){quarantine(line,rawLine,"Unsupported option label; choices A–F are supported.");current.warnings.push("An unsupported option was held for review.");return;}
  content(current,t,line,rawLine);
 });
 for(const key of keys){
  const candidates=sections.filter(s=>!key.sectionTag||s.tag===key.sectionTag).flatMap(s=>s.questions).filter(q=>q.sourceNumber===key.sourceNumber);
  if(candidates.length!==1){quarantine(key.line,key.text,"Answer key for question "+key.sourceNumber+" is "+(candidates.length?"ambiguous across source sections":"unmatched")+".");continue;}
  candidates[0].answers.push({line:key.line,text:key.text,note:false},...key.notes.map(text=>({line:key.line,text,note:true})));
 }
 return {sections:sections.filter(s=>s.questions.length||s.instructions.trim()||s.title).map(s=>({id:s.id,title:s.title,instructions:s.instructions,questions:s.questions.map(q=>resolveQuestion(s,q))})),unassigned};
}
/** Convert a reviewed row to the existing canonical question model. No
 * automatic default marks and no inferred answer choice during insertion. */
export function questionFromPaste(row:PasteQuestion,id:string):Question{
 if(!QUESTION_TYPES.includes(row.type))throw Error("Choose a question type.");
 if(!validPasteMark(row.marks))throw Error("Enter valid marks for every selected question.");
 const base=emptyQuestion(id,row.type);
 const rich=row.promptRich?validateRichDocument(row.promptRich):undefined;
 const prompt=rich&&richPlainText(rich).trim()===row.prompt.trim()?rich:richFromPlain(row.prompt.trim());
 const q:Question={...base,prompt,marks:row.marks,topic:row.topic?.trim()??"",options:row.type==="multiple_choice"?row.options.map(v=>v.trim()):[],correctIndex:row.type==="multiple_choice"||row.type==="true_false"?row.correctIndex:null,answer:row.answer.trim()};
 const issue=questionReadiness(q);if(issue)throw Error(issue);
 return q;
}
export function pasteRowIssue(row:PasteQuestion):string|null{
 try{const q=questionFromPaste(row,"review-question"),set=emptyQuestionSet("review-section");validateQuestionSet({...set,sections:[{...set.sections[0],questions:[q]}]});return null;}
 catch(e){return e instanceof Error?e.message:"Invalid question.";}
}
/** Append in one validated operation. Existing questions, instructions,
 * optional counts, layout and ordering are never overwritten. Only a
 * truly empty default section may be replaced in new-sections mode. */
export function appendReviewedPaste(set:QuestionSet,sections:readonly PasteSection[],selected:ReadonlySet<string>,mode:PasteMode,sectionId:string,makeId:()=>string){
 const old=validateQuestionSet(set);
 if(mode!=="current_section"&&mode!=="new_sections")throw Error("Choose how to insert the questions.");
 if(!old.sections.some(s=>s.id===sectionId))throw Error("Choose a valid destination section.");
 const seen=new Set<string>(),imported:{title:string;instructions:string;questions:Question[]}[]=[];
 for(const s of sections){
  const rows=s.questions.filter(q=>selected.has(q.id));
  if(!rows.length)continue;
  const questions=rows.map(q=>{
   if(seen.has(q.id))throw Error("Duplicate selected question.");
   seen.add(q.id);
   try{return questionFromPaste(q,makeId());}catch(e){throw Error("Source question "+(q.sourceNumber??"on line "+q.line)+": "+(e instanceof Error?e.message:"Invalid question."));}
  });
  imported.push({title:s.title.trim(),instructions:s.instructions.trim(),questions});
 }
 if(!seen.size||seen.size!==selected.size)throw Error("Select the recognised questions you want to insert.");
 let firstSectionId=sectionId,firstQuestionId=imported[0].questions[0].id;
 let result:QuestionSection[];
 if(mode==="current_section")result=old.sections.map(s=>s.id===sectionId?{...s,questions:[...s.questions,...imported.flatMap(v=>v.questions)]}:s);
 else{
  const empty=old.sections.length===1&&old.sections[0].id===sectionId&&!old.sections[0].title.trim()&&!old.sections[0].instructions.trim()&&!old.sections[0].questions.length&&old.sections[0].answerCount==null;
  const added=imported.map((s,i):QuestionSection=>({id:empty&&i===0?sectionId:makeId(),title:s.title,instructions:s.instructions,questions:s.questions}));
  firstSectionId=added[0].id;result=[...(empty?[]:old.sections),...added];
 }
 return {set:validateQuestionSet({...old,sections:result}),firstSectionId,firstQuestionId,count:seen.size};
}
