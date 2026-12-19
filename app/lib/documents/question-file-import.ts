import {validateRichDocument,richPlainText,type RichDocument,type RichRun,type RichMark,type RichTextBlock} from "./rich-document";
import {MAX_IMPORT_FILE_BYTES,openOfficeArchive,type OfficeArchive} from "./question-office-zip";
import {MAX_IMPORT_ROWS,MAX_IMPORT_COLUMNS,MAX_IMPORT_TEXT,parseDelimited,detectDelimiter,csvImportTable,columnName,type Delimiter,type ImportRow,type ImportTable} from "./question-import-table";

export const QUESTION_FILE_ACCEPT=".docx,.xlsx,.csv,.tsv,.txt";
export {MAX_IMPORT_FILE_BYTES};
export type QuestionFileSource={kind:"word"|"excel"|"delimited"|"text";name:string;text:string;tables:ImportTable[];warnings:string[];delimiter?:Delimiter};
const children=(e:Element,name:string)=>Array.from(e.children).filter(c=>c.localName===name);
const child=(e:Element|undefined,name:string)=>e?children(e,name)[0]:undefined;
const desc=(e:Element,name:string)=>Array.from(e.getElementsByTagNameNS("*",name));
const attr=(e:Element|undefined,name:string)=>e?Array.from(e.attributes).find(a=>a.localName===name)?.value??"":"";
const value=(e:Element|undefined)=>e?.textContent??"";
function xml(text:string,root:string){
 // No DTD, entity declarations, XInclude or external resource resolution.
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error("Office files with XML entity declarations are not supported.");
 if(typeof DOMParser==="undefined")throw Error("Office file reading requires a browser.");
 const doc=new DOMParser().parseFromString(text,"application/xml");
 if(doc.documentElement.localName!==root||doc.getElementsByTagName("parsererror").length)throw Error("Malformed Office document component: "+root+".");
 return doc.documentElement;
}
function boundedText(s:string){if(s.length>MAX_IMPORT_TEXT)throw Error("Extracted source text exceeds 200,000 characters. Split the file into smaller parts.");return s;}
function validateTables(tables:ImportTable[]){
 let characters=0;
 for(const table of tables){
  if(table.rows.length>MAX_IMPORT_ROWS)throw Error(table.name+" exceeds "+MAX_IMPORT_ROWS+" rows. Split the source file.");
  for(const row of table.rows){if(row.cells.length>MAX_IMPORT_COLUMNS)throw Error(table.name+" exceeds "+MAX_IMPORT_COLUMNS+" columns.");for(const cell of row.cells){characters+=cell.length;if(characters>MAX_IMPORT_TEXT)throw Error("Extracted table text exceeds 200,000 characters. Split the source file.");}}
 }
 return tables;
}
function decodeText(buffer:ArrayBuffer){
 const b=new Uint8Array(buffer);let encoding="utf-8";
 if(b[0]===0xff&&b[1]===0xfe)encoding="utf-16le";else if(b[0]===0xfe&&b[1]===0xff)encoding="utf-16be";
 try{const text=new TextDecoder(encoding,{fatal:true}).decode(b);if(text.includes("\0"))throw Error("binary");return boundedText(text);}
 catch{throw Error("Choose a UTF-8 or Unicode BOM-encoded TXT/CSV file within the text limit.");}
}
function safePart(base:string,target:string){
 if(!target||target.includes("\\")||target.includes("%")||target.includes(":")||target.includes("?")||target.includes("#"))throw Error("Unsupported Office relationship target.");
 const parts=target.startsWith("/")?[]:base.split("/").slice(0,-1);
 for(const part of target.replace(/^\//,"").split("/")){if(part===".."){if(!parts.length)throw Error("Unsafe Office relationship path.");parts.pop();}else if(part&&part!==".")parts.push(part);}
 return parts.join("/");
}
type Relationship={type:string;part:string;external:boolean};
async function relationships(zip:OfficeArchive,path:string,base:string){
 const root=xml(await zip.text(path),"Relationships"),out=new Map<string,Relationship>();
 for(const r of children(root,"Relationship")){
  const id=attr(r,"Id"),type=attr(r,"Type"),external=attr(r,"TargetMode").toLowerCase()==="external";
  if(!id||out.has(id))throw Error("Duplicate or missing Office relationship identifier.");
  out.set(id,{type,part:external?"":safePart(base,attr(r,"Target")),external});
 }
 return out;
}
type NumberLevel={format:string;start:number;text:string};
type NumberDefinition={levels:Map<number,NumberLevel>;overrides:Map<number,NumberLevel>};
function wordLevel(e:Element):NumberLevel{
 const fmt=attr(child(e,"numFmt"),"val")||"decimal",start=Number(attr(child(e,"start"),"val")||"1"),text=attr(child(e,"lvlText"),"val")||"%1.";
 return {format:fmt,start:Number.isInteger(start)&&start>=0&&start<=100000?start:1,text};
}
function wordDefinition(root:Element|undefined){
 const defs=new Map<string,NumberDefinition>();if(!root)return defs;
 const abstract=new Map<string,Map<number,NumberLevel>>();
 for(const a of children(root,"abstractNum")){const levels=new Map<number,NumberLevel>();for(const l of children(a,"lvl")){const i=Number(attr(l,"ilvl"));if(Number.isInteger(i)&&i>=0&&i<9)levels.set(i,wordLevel(l));}abstract.set(attr(a,"abstractNumId"),levels);}
 for(const num of children(root,"num")){
  const levels=abstract.get(attr(child(num,"abstractNumId"),"val"));if(!levels)continue;
  const overrides=new Map<number,NumberLevel>();
  for(const o of children(num,"lvlOverride")){const i=Number(attr(o,"ilvl")),base=child(o,"lvl"),original=base?wordLevel(base):levels.get(i);if(!original||!Number.isInteger(i)||i<0||i>=9)continue;const start=attr(child(o,"startOverride"),"val"),n=start===""?original.start:Number(start);overrides.set(i,{...original,start:Number.isInteger(n)&&n>=0&&n<=100000?n:original.start});}
  defs.set(attr(num,"numId"),{levels,overrides});
 }
 return defs;
}
function formatNumber(n:number,format:string):string|null{
 if(format==="decimal")return String(n);
 if(format==="decimalZero")return String(n).padStart(2,"0");
 if(format==="upperLetter"||format==="lowerLetter"){if(n<1||n>26)return null;const letter=String.fromCharCode(64+n);return format==="lowerLetter"?letter.toLowerCase():letter;}
 return null;
}
/** Read visible Word text; deleted revisions, hidden runs, field codes,
 * comments/headers, drawings and external linked content are not imported. */
function paragraphRuns(p:Element,warn:()=>void):RichRun[]{
 const runs:RichRun[]=[];
 const enabled=(e:Element|undefined)=>!!e&&!["false","0","off","none"].includes(attr(e,"val").toLowerCase());
 function push(text:string,marks:RichMark[]){
  if(!text)return;const last=runs[runs.length-1];if(last&&last.marks.join(",")===marks.join(","))last.text+=text;else runs.push({text,marks:[...marks]});
 }
 function walk(e:Element,marks:RichMark[]){
  const tag=e.localName;
  if(["del","moveFrom","instrText","delText","drawing","pict","object","footnoteReference","endnoteReference"].includes(tag)){warn();return;}
  if(tag==="r"){
   const prop=child(e,"rPr"),hidden=child(prop,"vanish")??child(prop,"webHidden");if(enabled(hidden)){warn();return;}
   marks=[];
   if(enabled(child(prop,"b")))marks.push("bold");if(enabled(child(prop,"i")))marks.push("italic");if(enabled(child(prop,"u")))marks.push("underline");if(enabled(child(prop,"strike")))marks.push("strike");
   const script=attr(child(prop,"vertAlign"),"val");if(script==="superscript")marks.push("sup");else if(script==="subscript")marks.push("sub");
  }
  if(tag==="rPr")return;
  if(tag==="t"){push(value(e),marks);return;}
  if(tag==="tab"){push("\t",marks);return;}
  if(tag==="br"||tag==="cr"){push("\n",marks);return;}
  if(tag==="noBreakHyphen"){push("‑",marks);return;}
  if(tag==="softHyphen"){push("\u00ad",marks);return;}
  for(const c of Array.from(e.children))walk(c,marks);
 }
 walk(p,[]);return runs.length?runs:[{text:"",marks:[]}];
}
function paragraphText(p:Element,warn:()=>void):string{return paragraphRuns(p,warn).map(r=>r.text).join("");}
async function readWord(zip:OfficeArchive,name:string):Promise<QuestionFileSource>{
 const root=xml(await zip.text("word/document.xml"),"document"),body=child(root,"body");if(!body)throw Error("Word document has no body.");
 const numbering=zip.has("word/numbering.xml")?xml(await zip.text("word/numbering.xml"),"numbering"):undefined,defs=wordDefinition(numbering),counters=new Map<string,Map<number,number>>();
 const styles=zip.has("word/styles.xml")?xml(await zip.text("word/styles.xml"),"styles"):undefined,styleMap=new Map<string,Element>();
 if(styles)for(const s of children(styles,"style"))styleMap.set(attr(s,"styleId"),s);
 let unsupported=false,listWarning=false,tableWarning=false,formatWarning=false;const warn=()=>{unsupported=true;};
 function numberingOf(p:Element){
  const pp=child(p,"pPr"),direct=child(pp,"numPr");if(direct&&child(direct,"numId"))return direct;
  let style=attr(child(pp,"pStyle"),"val");const visited=new Set<string>();
  while(style&&!visited.has(style)&&visited.size<12){visited.add(style);const definition=styleMap.get(style);const np=child(child(definition,"pPr"),"numPr");if(np&&child(np,"numId"))return np;style=attr(child(definition,"basedOn"),"val");}
  return undefined;
 }
 function numbered(p:Element){
  const text=paragraphText(p,warn),np=numberingOf(p);
  if(!np)return text;
  const id=attr(child(np,"numId"),"val"),level=Number(attr(child(np,"ilvl"),"val")||"0");if(!id||id==="0")return text;
  const def=defs.get(id),rule=def?.overrides.get(level)??def?.levels.get(level);
  if(!def||!rule||!Number.isInteger(level)||level<0||level>8){listWarning=true;return text;}
  if(rule.format==="bullet")return "  ".repeat(level)+"• "+text;
  if(rule.format==="none")return text;
  const c=counters.get(id)??new Map<number,number>();counters.set(id,c);
  c.set(level,(c.get(level)??rule.start-1)+1);for(const l of [...c.keys()])if(l>level)c.delete(l);
  let valid=true;
  const label=rule.text.replace(/%([1-9])/g,(_,v:string)=>{const l=Number(v)-1,r=def.overrides.get(l)??def.levels.get(l),n=c.get(l)??r?.start??1,f=r?formatNumber(n,r.format):null;if(f===null){valid=false;return "";}return f;});
  if(!valid||!label.trim()||label===rule.text){listWarning=true;return text;}
  return "  ".repeat(level)+label+" "+text;
 }
 const paragraphs:string[]=[],tables:ImportTable[]=[];
 for(const node of Array.from(body.children)){
  if(node.localName==="p"){paragraphs.push(numbered(node));continue;}
  if(node.localName==="tbl"){
   if(tables.length>=12)throw Error("Use up to 12 Word tables per file.");
   const rows:ImportRow[]=[];let n=0;
   for(const tr of children(node,"tr")){
    const cells:string[]=[],richCells:Record<number,RichDocument>={};n++;
    const before=Number(attr(child(child(tr,"trPr"),"gridBefore"),"val")||"0");if(!Number.isInteger(before)||before<0||before>MAX_IMPORT_COLUMNS)throw Error("Unsupported Word table grid.");if(before){tableWarning=true;for(let i=0;i<before;i++)cells.push("");}
    for(const tc of children(tr,"tc")){
     const prop=child(tc,"tcPr"),span=Number(attr(child(prop,"gridSpan"),"val")||"1"),merged=!!child(prop,"vMerge");
     if(merged||span!==1||children(tc,"tbl").length)tableWarning=true;
     if(!Number.isInteger(span)||span<1||span>MAX_IMPORT_COLUMNS)throw Error("Unsupported Word table span.");
     const blocks:RichTextBlock[]=children(tc,"p").map((p,i)=>({id:"word-p-"+i,type:"text",style:"paragraph",align:"left",runs:paragraphRuns(p,warn)}));
     const text=blocks.map(b=>b.runs.map(r=>r.text).join("")).join("\n");
     if(blocks.some(b=>b.runs.some(r=>r.marks.length))){
      try{const rich=validateRichDocument({version:1,blocks});if(richPlainText(rich)===text)richCells[cells.length]=rich;}
      catch{formatWarning=true;}
     }
     cells.push(text);for(let i=1;i<span;i++)cells.push("");
    }
    rows.push({line:n,cells,...(Object.keys(richCells).length?{richCells}:{})});
   }
   tables.push({id:"word-table-"+(tables.length+1),name:"Table "+(tables.length+1),rows,warnings:[]});
   continue;
  }
  if(node.localName!=="sectPr")unsupported=true;
 }
 const warnings:string[]=["Word import extracts editable paragraph text and tables. Basic inline formatting is retained for unchanged mapped table question prompts. Page layout, fonts, drawings and embedded images are not reconstructed."];
 if(unsupported)warnings.push("Some non-text, hidden, tracked-deletion or unsupported Word elements were not imported.");
 if(listWarning)warnings.push("Some automatic Word numbering could not be reconstructed. Check the extracted text and add missing question numbers.");
 if(formatWarning)warnings.push("Some rich table-cell formatting exceeded document limits and was reduced to plain text.");
 if(tableWarning)warnings.push("Merged or nested table cells are not expanded. Review table alignment and original Word content.");
 if(tables.length&&paragraphs.some(p=>p.trim()))warnings.push("The Word file contains paragraphs and tables. Import these sources separately; table cells are not included in the paragraph text.");
 return {kind:"word",name,text:boundedText(paragraphs.join("\n")),tables:validateTables(tables),warnings};
}
function stringContent(e:Element){return desc(e,"t").filter(t=>{let p=t.parentElement;while(p&&p!==e){if(p.localName==="rPh")return false;p=p.parentElement;}return true;}).map(value).join("");}
function colIndex(label:string){let n=0;for(const c of label)n=n*26+c.charCodeAt(0)-64;return n-1;}
function visibleFlag(v:string){return v==="1"||v==="true";}
async function readExcel(zip:OfficeArchive,name:string):Promise<QuestionFileSource>{
 const workbook=xml(await zip.text("xl/workbook.xml"),"workbook"),rels=await relationships(zip,"xl/_rels/workbook.xml.rels","xl/workbook.xml"),sheets=child(workbook,"sheets");
 if(!sheets)throw Error("Excel workbook has no worksheets.");
 const ss=[...rels.values()].find(r=>!r.external&&r.type.endsWith("/sharedStrings"));
 const shared=ss?children(xml(await zip.text(ss.part),"sst"),"si").map(stringContent):[];
 if(shared.length>20000||shared.reduce((n,s)=>n+s.length,0)>MAX_IMPORT_TEXT)throw Error("Workbook shared text exceeds the source limit.");
 const tables:ImportTable[]=[],warnings:string[]=["Excel import uses stored scalar values and text. It does not calculate formulas, restore formatting or convert spreadsheet date serials."];
 const all=children(sheets,"sheet");if(all.length>24)throw Error("Use a workbook with at most 24 sheets.");
 for(const sheet of all){
  const label=attr(sheet,"name")||"Worksheet",state=attr(sheet,"state");
  if(state&&state!=="visible"){warnings.push("Hidden worksheet omitted: "+label+".");continue;}
  const link=rels.get(attr(sheet,"id"));
  if(!link||link.external||!link.type.endsWith("/worksheet")){warnings.push("Unsupported sheet omitted: "+label+".");continue;}
  const root=xml(await zip.text(link.part),"worksheet"),data=child(root,"sheetData"),rows:ImportRow[]=[],issues:string[]=[];
  if(!data)continue;
  const hiddenCols=new Set<number>();
  for(const def of children(child(root,"cols")??root,"col"))if(visibleFlag(attr(def,"hidden"))){const min=Number(attr(def,"min")),max=Number(attr(def,"max"));if(Number.isInteger(min)&&Number.isInteger(max))for(let i=Math.max(1,min);i<=Math.min(MAX_IMPORT_COLUMNS,max);i++)hiddenCols.add(i-1);}
  if(hiddenCols.size)issues.push("Hidden columns were omitted. Unhide them in Excel before importing if needed.");
  if(children(child(root,"mergeCells")??root,"mergeCell").length)issues.push("Merged cells were not expanded; review the data alignment.");
  let last=0;
  const sourceRows=children(data,"row");if(sourceRows.length>MAX_IMPORT_ROWS)throw Error(label+" exceeds "+MAX_IMPORT_ROWS+" source rows. Split the workbook.");
  for(const row of sourceRows){
   const line=Number(attr(row,"r")||String(last+1));if(!Number.isInteger(line)||line<=last||line>1048576)throw Error("Invalid Excel row index.");last=line;
   if(visibleFlag(attr(row,"hidden"))){issues.push("Hidden row "+line+" was omitted.");continue;}
   const cells:string[]=[],seen=new Set<number>();let next=0;
   for(const cell of children(row,"c")){
    const ref=attr(cell,"r"),match=/^([A-Z]{1,3})([1-9]\d*)$/.exec(ref);
    if(ref&&(!match||Number(match[2])!==line))throw Error("Invalid Excel cell reference.");
    const i=match?colIndex(match[1]):next;next=i+1;
    if(i<0||i>=MAX_IMPORT_COLUMNS)throw Error(label+" exceeds "+MAX_IMPORT_COLUMNS+" source columns.");
    if(seen.has(i))throw Error("Duplicate Excel cell.");seen.add(i);
    if(hiddenCols.has(i))continue;
    while(cells.length<=i)cells.push("");
    const addr=columnName(i)+line;
    if(child(cell,"f")){issues.push("Formula cell "+addr+" was not imported, including its cached value.");continue;}
    const t=attr(cell,"t"),v=value(child(cell,"v"));
    if(t==="inlineStr"){const inline=child(cell,"is");cells[i]=inline?stringContent(inline):"";}
    else if(t==="s"){const idx=Number(v);if(!/^\d+$/.test(v)||!Number.isInteger(idx)||idx<0||idx>=shared.length)throw Error("Invalid shared string in "+addr+".");cells[i]=shared[idx];}
    else if(t==="b"){if(v!=="1"&&v!=="0"){issues.push("Invalid boolean at "+addr+" omitted.");continue;}cells[i]=v==="1"?"True":"False";}
    else if(t==="e"){issues.push("Excel error cell "+addr+" was omitted.");}
    else if(!t||["n","str","d"].includes(t))cells[i]=v;
    else issues.push("Unsupported cell type at "+addr+" omitted.");
   }
   if(cells.some(v=>v.trim()))rows.push({line,cells});
   if(rows.length>MAX_IMPORT_ROWS||issues.length>2500)throw Error(label+" exceeds source row or warning limits.");
  }
  if(rows.length)tables.push({id:"excel-sheet-"+tables.length,name:label,rows,warnings:issues});
  else warnings.push("No importable values in "+label+". "+issues.join(" "));
 }
 return {kind:"excel",name,text:"",tables:validateTables(tables),warnings};
}
export async function readQuestionFile(file:Pick<File,"name"|"size"|"arrayBuffer">):Promise<QuestionFileSource>{
 const ext=/\.([^.]+)$/.exec(file.name)?.[1].toLowerCase();
 if(!ext||!["docx","xlsx","csv","tsv","txt"].includes(ext))throw Error("Choose a DOCX, XLSX, CSV, TSV or TXT file. Older DOC/XLS and scanned PDFs are not supported here.");
 if(file.size<=0||file.size>MAX_IMPORT_FILE_BYTES)throw Error("Choose a nonempty file up to 5 MB.");
 const buffer=await file.arrayBuffer();if(buffer.byteLength!==file.size||buffer.byteLength>MAX_IMPORT_FILE_BYTES)throw Error("File size changed or exceeds the import limit.");
 if(ext==="docx"||ext==="xlsx"){const zip=openOfficeArchive(buffer);return ext==="docx"?readWord(zip,file.name):readExcel(zip,file.name);}
 const text=decodeText(buffer);
 if(ext==="txt")return {kind:"text",name:file.name,text,tables:[],warnings:[]};
 const delimiter=ext==="tsv"?"\t":detectDelimiter(text);
 // Retain the original when auto detection is ambiguous or malformed so
 // changing the delimiter can recover a valid file in the UI.
 let tables:ImportTable[]=[];
 try{tables=[csvImportTable(text,delimiter)];}catch{/* the mapping view reports the selected delimiter error */}
 return {kind:"delimited",name:file.name,text,tables,warnings:[],delimiter};
}
export function withQuestionDelimiter(source:QuestionFileSource,delimiter:Delimiter):QuestionFileSource{
 if(source.kind!=="delimited")throw Error("Delimiter applies only to delimited files.");
 return {...source,delimiter,tables:[{id:"csv",name:"Delimited text",rows:parseDelimited(source.text,delimiter),warnings:[]}]};
}
