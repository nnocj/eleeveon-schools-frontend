/** A continuous text surface over consecutive rich text blocks. Structural
 * separators are virtual UTF-16 characters; objects remain hard boundaries. */
import {compactRuns,marksAt,normalizeMarks,patchRichSelection,richRunText,runFormatAt,sliceRuns,validateRichDocument,type RichDocument,type RichTextBlock,type RichMark,type RichRunFormat} from "./rich-document";
import {editRichParagraph, type ParagraphCommand,type ParagraphRange,type ParagraphTyping,type ParagraphResult} from "./rich-paragraph-edit";
export type FlowEntry={block:RichTextBlock;start:number;end:number};
export type ParagraphFlow={entries:FlowEntry[];text:string;firstIndex:number;lastIndex:number;id:string};
export function paragraphFlow(doc:RichDocument,id:string):ParagraphFlow|undefined{
 let first=doc.blocks.findIndex(b=>b.id===id),last=first;
 if(doc.blocks[first]?.type!=="text")return;
 while(doc.blocks[first-1]?.type==="text")first--;
 while(doc.blocks[last+1]?.type==="text")last++;
 let offset=0;const entries:FlowEntry[]=[];
 for(let i=first;i<=last;i++){const block=doc.blocks[i] as RichTextBlock;const end=offset+richRunText(block.runs).length;entries.push({block,start:offset,end});offset=end+1;}
 return {entries,text:entries.map(e=>richRunText(e.block.runs)).join("\n"),firstIndex:first,lastIndex:last,id:entries[0].block.id};
}
function safe(text:string,n:number){
 let p=Math.max(0,Math.min(text.length,Number.isFinite(n)?Math.trunc(n):0));
 if(p>0&&p<text.length&&/[\uDC00-\uDFFF]/.test(text[p])&&/[\uD800-\uDBFF]/.test(text[p-1]))p--;
 return p;
}
export function flowRange(flow:ParagraphFlow,r:ParagraphRange):ParagraphRange{
 return {start:safe(flow.text,Math.min(r.start,r.end)),end:safe(flow.text,Math.max(r.start,r.end))};
}
export function flowPoint(flow:ParagraphFlow,pos:number){
 const offset=safe(flow.text,pos),entry=flow.entries.find(e=>offset<=e.end)??flow.entries[flow.entries.length-1];
 return {entry,offset:Math.max(0,offset-entry.start)};
}
export function flowLocalRange(flow:ParagraphFlow,id:string,range:ParagraphRange):ParagraphRange{
 const e=flow.entries.find(e=>e.block.id===id)??flow.entries[0],len=e.end-e.start;
 return {start:e.start+Math.max(0,Math.min(len,range.start)),end:e.start+Math.max(0,Math.min(len,range.end))};
}
/** Prefer exact native selection and caret-relative deletion for repeated
 * text. Fall back to a Unicode-safe minimal diff for IME/autocorrect. */
export function flowTextDiff(before:string,after:string,selection:ParagraphRange,nextSelection?:ParagraphRange){
 let a=safe(before,Math.min(selection.start,selection.end)),b=safe(before,Math.max(selection.start,selection.end));
 if(after.length>=a+before.length-b&&after.startsWith(before.slice(0,a))&&after.endsWith(before.slice(b)))return {range:{start:a,end:b},text:after.slice(a,after.length-(before.length-b))};
 const deleted=before.length-after.length;
 if(a===b&&deleted>0){
  if(nextSelection?.start===a&&after===before.slice(0,a)+before.slice(a+deleted))return {range:{start:a,end:a+deleted},text:""};
  if(a>=deleted&&after===before.slice(0,a-deleted)+before.slice(a))return {range:{start:a-deleted,end:a},text:""};
  if(after===before.slice(0,a)+before.slice(a+deleted))return {range:{start:a,end:a+deleted},text:""};
 }
 a=0;b=before.length;let c=after.length;
 while(a<b&&a<c&&before[a]===after[a])a++;
 while(b>a&&c>a&&before[b-1]===after[c-1]){b--;c--;}
 a=Math.min(safe(before,a),safe(after,a));
 if(safe(before,b)!==b||safe(after,c)!==c){b=Math.min(before.length,b+1);c=Math.min(after.length,c+1);}
 return {range:{start:a,end:b},text:after.slice(a,c)};
}
export function replaceFlowText(doc:RichDocument,flow:ParagraphFlow,range:ParagraphRange,text:string,newId:()=>string,typing?:ParagraphTyping,soft=false):ParagraphResult{
 const r=flowRange(flow,range),a=flowPoint(flow,r.start),b=flowPoint(flow,r.end),first=a.entry.block,last=b.entry.block;
 const left=sliceRuns(first.runs,0,a.offset),right=sliceRuns(last.runs,b.offset,b.entry.end-b.entry.start);
 const replaced=r.start!==r.end?sliceRuns(first.runs,a.offset,a.entry.end-a.entry.start)[0]:undefined;
 const marks=typing?.marks??replaced?.marks??marksAt(first.runs,a.offset),format=typing?.format??(replaced?replaced.format:runFormatAt(first.runs,a.offset));
 const parts=soft?[text]:text.replace(/\r\n?/g,"\n").split("\n");
 const replacement:RichTextBlock[]=parts.map((part,i)=>{
  const isFirst=i===0,isLast=i===parts.length-1;
  const basis=isFirst?first:isLast&&first.id!==last.id?last:first.style.startsWith("heading")?{...first,style:"paragraph" as const,paragraph:undefined}:first;
  return {...basis,id:isFirst?first.id:isLast&&first.id!==last.id?last.id:newId(),runs:compactRuns([...(isFirst?left:[]),...(part?[{text:part,marks:[...marks],format}]:[]),...(isLast?right:[])])};
 });
 const i=doc.blocks.findIndex(x=>x.id===first.id),j=doc.blocks.findIndex(x=>x.id===last.id),target=replacement[replacement.length-1],offset=parts.length===1?a.offset+parts[0].length:parts[parts.length-1].length;
 return {document:validateRichDocument({...doc,blocks:[...doc.blocks.slice(0,i),...replacement,...doc.blocks.slice(j+1)]}),caret:{id:target.id,start:offset,end:offset},typing:{marks,format}};
}
export function selectedFlowEntries(flow:ParagraphFlow,range:ParagraphRange){
 const r=flowRange(flow,range);
 if(r.start===r.end)return [flowPoint(flow,r.start).entry];
 return flow.entries.filter(e=>e.end>=r.start&&e.start<r.end);
}
export function mapFlowParagraphs(doc:RichDocument,flow:ParagraphFlow,range:ParagraphRange,fn:(b:RichTextBlock)=>RichTextBlock){
 const ids=new Set(selectedFlowEntries(flow,range).map(e=>e.block.id));
 return validateRichDocument({...doc,blocks:doc.blocks.map(b=>b.type==="text"&&ids.has(b.id)?fn(b):b)});
}
function localSlices(flow:ParagraphFlow,range:ParagraphRange){
 const r=flowRange(flow,range);
 return flow.entries.map(e=>({e,a:Math.max(0,r.start-e.start),b:Math.min(e.end-e.start,r.end-e.start)})).filter(x=>x.a<x.b);
}
export function markFlowRange(doc:RichDocument,flow:ParagraphFlow,range:ParagraphRange,mark:RichMark){
 const slices=localSlices(flow,range),remove=slices.every(({e,a,b})=>sliceRuns(e.block.runs,a,b).every(r=>r.marks.includes(mark)));
 const patches=new Map(slices.map(({e,a,b})=>[e.block.id,compactRuns([...sliceRuns(e.block.runs,0,a),...sliceRuns(e.block.runs,a,b).map(r=>({...r,marks:normalizeMarks(remove?r.marks.filter(m=>m!==mark):[...r.marks.filter(m=>!(mark==="sup"&&m==="sub")&&!(mark==="sub"&&m==="sup")),mark])})),...sliceRuns(e.block.runs,b,e.end-e.start)])]));
 return validateRichDocument({...doc,blocks:doc.blocks.map(b=>b.type==="text"&&patches.has(b.id)?{...b,runs:patches.get(b.id)!}:b)});
}
export function typographyFlowRange(doc:RichDocument,flow:ParagraphFlow,range:ParagraphRange,patch:Partial<RichRunFormat>|null){
 const patches=new Map(localSlices(flow,range).map(({e,a,b})=>[e.block.id,patchRichSelection(e.block.runs,a,b,patch)]));
 return validateRichDocument({...doc,blocks:doc.blocks.map(b=>b.type==="text"&&patches.has(b.id)?{...b,runs:patches.get(b.id)!}:b)});
}
export function commandFlow(doc:RichDocument,flow:ParagraphFlow,range:ParagraphRange,command:ParagraphCommand,newId:()=>string,options:{automaticLists?:boolean;typing?:ParagraphTyping}):ParagraphResult|null{
 const r=flowRange(flow,range),a=flowPoint(flow,r.start),b=flowPoint(flow,r.end);
 if(a.entry.block.id===b.entry.block.id)return editRichParagraph(doc,a.entry.block.id,{start:a.offset,end:b.offset},command,newId,options);
 if(command==="enter"||command==="soft-break")return replaceFlowText(doc,flow,r,"\n",newId,options.typing,command==="soft-break");
 if(command==="delete"||command==="backspace")return replaceFlowText(doc,flow,r,"",newId,options.typing);
 if(["indent","outdent","list-indent","list-outdent","bullet","numbered"].includes(command)){
  let next=doc;const entries=selectedFlowEntries(flow,r),list=command==="bullet"||command==="numbered",all=list&&entries.every(e=>e.block.style===command);
  for(const e of entries){
   if(list&&!all&&e.block.style===command)continue;
   const change=editRichParagraph(next,e.block.id,{start:0,end:0},command,newId,options);
   if(change)next=change.document;
  }
  // Caller retains global selection for a non-text-changing command.
  return {document:next,caret:{id:a.entry.block.id,start:a.offset,end:a.offset},typing:options.typing};
 }
 return null;
}
