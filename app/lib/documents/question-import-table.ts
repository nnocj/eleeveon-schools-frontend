import {MAX_QUESTIONS,MAX_SECTIONS,QUESTION_TYPES,optionLabel,type QuestionType} from "./question-set";
import {richPlainText,type RichDocument} from "./rich-document";
import {validPasteMark,type PasteResult,type PasteSection,type PasteQuestion,type PasteIssue} from "./question-paste";

export const MAX_IMPORT_ROWS=500,MAX_IMPORT_COLUMNS=48,MAX_IMPORT_TEXT=200000;
export type ImportRow={line:number;cells:string[];richCells?:Record<number,RichDocument>};
export type ImportTable={id:string;name:string;rows:ImportRow[];warnings:string[]};
export const IMPORT_FIELDS=["prompt","number","section","instructions","type","marks","optionA","optionB","optionC","optionD","optionE","optionF","correct","answer","topic"] as const;
export type ImportField=typeof IMPORT_FIELDS[number];
export type QuestionColumnMap=Partial<Record<ImportField,number>>;
export const IMPORT_FIELD_LABELS:Record<ImportField,string>={prompt:"Question",number:"Question number",section:"Section",instructions:"Section instructions",type:"Question type",marks:"Marks",optionA:"Option A",optionB:"Option B",optionC:"Option C",optionD:"Option D",optionE:"Option E",optionF:"Option F",correct:"Correct answer (teacher only)",answer:"Answer / marking notes (teacher only)",topic:"Topic"};
const optionFields=IMPORT_FIELDS.filter(f=>f.startsWith("option"));
const norm=(v:string)=>v.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const aliases:Record<ImportField,string[]>={prompt:["question","questions","question text","question prompt","prompt","stem","item","question statement"],number:["number","question number","question no","no","q no","serial number","id"],section:["section","section title","part","group"],instructions:["section instructions","instructions"],type:["type","question type","item type"],marks:["marks","mark","points","points possible","score","weight"],optionA:["a","option a","choice a","answer a","option 1","choice 1"],optionB:["b","option b","choice b","answer b","option 2","choice 2"],optionC:["c","option c","choice c","answer c","option 3","choice 3"],optionD:["d","option d","choice d","answer d","option 4","choice 4"],optionE:["e","option e","choice e","answer e","option 5","choice 5"],optionF:["f","option f","choice f","answer f","option 6","choice 6"],correct:["correct answer","correct option","answer key","key","correct choice","correct","answer","answers"],answer:["model answer","marking notes","marking scheme","explanation","solution","answer notes","rationale"],topic:["topic","learning topic","theme","learning objective"]};
export const columnName=(i:number)=>{let n=i+1,s="";while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;};
export function tableWidth(t:ImportTable){return t.rows.reduce((n,r)=>Math.max(n,r.cells.length),0);}
export function suggestQuestionColumns(headers:readonly string[]):QuestionColumnMap{
 const found:QuestionColumnMap={};
 for(const field of IMPORT_FIELDS){
  const hits=headers.map((h,i)=>aliases[field].includes(norm(h))?i:-1).filter(i=>i>=0);
  if(hits.length===1)found[field]=hits[0];
 }
 return found;
}
const typeAliases:Record<QuestionType,string[]>={multiple_choice:["multiple choice","mcq","mcqs","objective","objectives"],true_false:["true false","true or false","t f","boolean"],short_answer:["short answer","short","short response"],fill_blank:["fill blank","fill in the blank","fill in the blanks","completion"],theory:["theory","essay","theory essay","long answer","long response"],practical:["practical","calculation","practical calculation","problem solving"],matching:["matching","match"]};
function typeFromText(v:string):QuestionType|undefined{return QUESTION_TYPES.find(t=>norm(t)===norm(v)||typeAliases[t].includes(norm(v)));}
function choiceIndex(value:string,choices:{label:string;text:string}[]){
 const v=value.trim(),exact=(s:string)=>s.normalize("NFC").toLocaleLowerCase().replace(/\s+/g," ").trim(),letter=/^(?:option\s+|choice\s+)?\(?([A-F])\)?[.)]?$/i.exec(v)?.[1]?.toUpperCase();
 const hits=choices.map((o,i)=>exact(o.text)===exact(v)&&!!exact(v)?i:-1).filter(i=>i>=0);
 if(letter){const hit=choices.findIndex(o=>o.label===letter);return hit>=0&&(!hits.length||hits.length===1&&hits[0]===hit)?hit:null;}
 return hits.length===1?hits[0]:null;
}
const parseBoolean=(v:string)=>/^(true|t)$/i.test(v.trim())?0:/^(false|f)$/i.test(v.trim())?1:null;
function parseMappedMarks(v:string){if(!/^\d+(?:\.\d+)?$/.test(v.trim()))return null;const n=Number(v);return validPasteMark(n)?n:null;}
/** Turn explicitly mapped cells into the same editable review rows as pasted
 * questions. Values are never evaluated as formulas or interpreted as HTML.
 * Unmapped values and invalid answers stay visible instead of being dropped. */
export function mapQuestionTable(table:ImportTable,map:QuestionColumnMap,start:number,end:number):PasteResult{
 const width=tableWidth(table),mapped=new Set<number>();
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>=table.rows.length)throw Error("Choose a valid data row range.");
 if(map.prompt===undefined)throw Error("Map a column to Question first.");
 for(const f of IMPORT_FIELDS){const i=map[f];if(i===undefined)continue;if(!Number.isInteger(i)||i<0||i>=width)throw Error("Invalid column for "+IMPORT_FIELD_LABELS[f]+".");if(mapped.has(i))throw Error("Each source column can be mapped to only one field.");mapped.add(i);}
 const sections:PasteSection[]=[],unassigned:PasteIssue[]=[];
 let active:PasteSection|undefined,activeTitle="",count=0;
 const report=(line:number,text:string,reason:string)=>unassigned.push({line,text,reason});
 for(const warning of table.warnings)report(0,"",warning);
 for(const source of table.rows.slice(start,end+1)){
  const get=(f:ImportField)=>map[f]===undefined?"":(source.cells[map[f]!]??"").trim();
  if(!source.cells.some(v=>v.trim()))continue;
  const prompt=get("prompt"),title=get("section"),instructions=get("instructions");
  if(!prompt){report(source.line,source.cells.map((v,i)=>v.trim()?columnName(i)+": "+v:"").filter(Boolean).join("\n"),"Nonempty row has no mapped question. Nothing in this row will be inserted.");continue;}
  if(++count>MAX_QUESTIONS)throw Error("Select a range containing at most "+MAX_QUESTIONS+" questions.");
  if(!active||title!==activeTitle){
   if(sections.length>=MAX_SECTIONS)throw Error("Select up to "+MAX_SECTIONS+" consecutive sections per import.");
   activeTitle=title;active={id:"file-section-"+(sections.length+1),title,instructions,questions:[]};sections.push(active);
  }else if(instructions&&active.instructions!==instructions){
   if(!active.instructions)active.instructions=instructions;
   else report(source.line,instructions,"Conflicting section instructions. Edit the section title/instructions in review.");
  }
  const warnings:string[]=[],choiceCells=optionFields.map((f,i)=>({label:optionLabel(i),text:get(f)})).filter(o=>o.text);
  const typeValue=get("type"),explicit=typeFromText(typeValue),type:QuestionType=explicit??(choiceCells.length?"multiple_choice":"short_answer");
  if(typeValue&&!explicit)warnings.push("Unknown question type: "+typeValue+". Confirm the suggested type.");
  if(!typeValue)warnings.push("Question type suggested from the mapped choices. Confirm it.");
  const marksValue=get("marks"),marks=parseMappedMarks(marksValue);
  if(marks===null)warnings.push(marksValue?"Invalid marks: "+marksValue+". Enter a valid value.":"No marks supplied. Enter marks or explicitly apply a default.");
  const options=type==="multiple_choice"?choiceCells.map(o=>o.text):[],sourceLabels=type==="multiple_choice"?choiceCells.map(o=>o.label):[];
  if(type==="multiple_choice"&&sourceLabels.some((v,i)=>v!==optionLabel(i)))warnings.push("Option columns were nonconsecutive. Review the relettered choices.");
  let correctIndex:number|null=null,answer=get("answer");
  const correct=get("correct");
  const addAnswer=(v:string)=>{if(v)answer=answer?answer+"\n"+v:v;};
  if(type==="multiple_choice"){
   if(correct)correctIndex=choiceIndex(correct,choiceCells);
   if(correct&&correctIndex===null){addAnswer("Original correct answer: "+correct);warnings.push("The answer did not uniquely match a choice. Select it manually.");}
   if(!correct&&answer)warnings.push("No explicit correct choice was mapped. Review the teacher notes and select an answer if needed.");
   if(options.length<2)warnings.push("Complete at least two choices.");
  }else if(type==="true_false"){
   const key=correct;
   if(key){
    const literal=parseBoolean(key);
    if(literal!==null)correctIndex=literal;
    else if(!choiceCells.length)correctIndex=choiceIndex(key,[{label:"A",text:"True"},{label:"B",text:"False"}]);
    else{const sourceIndex=choiceIndex(key,choiceCells);if(sourceIndex!==null)correctIndex=parseBoolean(choiceCells[sourceIndex].text);}
    if(correctIndex===null){if(correct)addAnswer("Original correct answer: "+correct);warnings.push("Confirm the true/false answer manually.");}
   }
  }else if(correct)addAnswer(correct);
  if(type!=="multiple_choice"&&choiceCells.length){
   report(source.line,choiceCells.map(o=>o.label+". "+o.text).join("\n"),"Mapped choice cells are not used by this "+IMPORT_FIELD_LABELS.type.toLowerCase()+". Confirm the type and copy any needed source choices.");
   warnings.push("Check the unassigned choice cells.");
  }
  for(let i=0;i<source.cells.length;i++)if(!mapped.has(i)&&source.cells[i].trim())report(source.line,columnName(i)+": "+source.cells[i],"Unmapped column. This value will not be imported.");
  const rich=source.richCells?.[map.prompt!];
  const q:PasteQuestion={id:"file-question-"+count,line:source.line,sourceNumber:get("number")||null,prompt,type,marks,options,sourceLabels,correctIndex,answer,topic:get("topic"),...(rich&&richPlainText(rich).trim()===prompt?{promptRich:rich}:{}),warnings};
  active.questions.push(q);
 }
 return {sections,unassigned};
}
/** RFC 4180-style CSV including CRLF, escaped quotes and quoted newlines.
 * A bounded parser rejects malformed quoting instead of shifting columns. */
export type Delimiter=","|";"|"\t";
export function parseDelimited(text:string,delimiter:Delimiter):ImportRow[]{
 if(text.length>MAX_IMPORT_TEXT)throw Error("Text file exceeds the 200,000-character limit.");
 if(![",",";","\t"].includes(delimiter))throw Error("Choose a valid delimiter.");
 const rows:ImportRow[]=[];let cells:string[]=[],field="",quoted=false,closed=false,line=1,startLine=1,started=false;
 const emitCell=()=>{cells.push(field);field="";closed=false;if(cells.length>MAX_IMPORT_COLUMNS)throw Error("Use at most "+MAX_IMPORT_COLUMNS+" columns.");};
 const emitRow=()=>{emitCell();rows.push({line:startLine,cells});cells=[];started=false;if(rows.length>MAX_IMPORT_ROWS)throw Error("Use at most "+MAX_IMPORT_ROWS+" source rows.");};
 for(let i=0;i<text.length;i++){
  const c=text[i];started=true;
  if(quoted){
   if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}
   else if(c==="\r"||c==="\n"){if(c==="\r"&&text[i+1]==="\n")i++;field+="\n";line++;}
   else field+=c;
   continue;
  }
  if(c===delimiter){emitCell();continue;}
  if(c==="\r"||c==="\n"){emitRow();if(c==="\r"&&text[i+1]==="\n")i++;line++;startLine=line;continue;}
  if(closed){if(c===" ")continue;throw Error("Unexpected text after a closing quote on line "+line+".");}
  if(c==='"'){if(field!=="")throw Error("Unexpected quote on line "+line+". Quote the entire cell.");quoted=true;continue;}
  field+=c;
 }
 if(quoted)throw Error("Unclosed quoted field on line "+startLine+".");
 if(started||field||cells.length)emitRow();
 return rows;
}
export function detectDelimiter(text:string):Delimiter{
 const candidates=( [",",";","\t"] as const).map(d=>{try{const rows=parseDelimited(text,d).filter(r=>r.cells.some(v=>v.trim())).slice(0,12),first=rows[0]?.cells.length??0;return {d,score:first>1?rows.filter(r=>r.cells.length===first).length*100+first:0};}catch{return {d,score:-1};}});
 return candidates.sort((a,b)=>b.score-a.score)[0]?.d??",";
}
export function csvImportTable(text:string,delimiter:Delimiter):ImportTable{return {id:"csv",name:"Delimited text",rows:parseDelimited(text,delimiter),warnings:[]};}
export const QUESTION_IMPORT_TEMPLATE="Question,Question type,Marks,Section,Option A,Option B,Option C,Option D,Option E,Option F,Correct answer,Answer notes,Topic\r\nWhich is a storage device?,Multiple choice,2,Section A,Monitor,Flash drive,,,,,B,,Computing\r\nMention one use of a computer.,Short answer,3,Section B,,,,,,,,Accept any appropriate use.,Computing\r\n";
