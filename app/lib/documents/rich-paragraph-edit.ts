/**
 * Paragraph commands for the local rich authoring surface. These operate on
 * the existing validated blocks, not on browser-generated HTML. No new
 * document format, database migration, or network request is necessary.
 */
import {compactRuns,marksAt,runFormatAt,richRunText,sliceRuns,validateRichDocument,MAX_RICH_BLOCKS,normalizeParagraphFormat,type RichDocument,type RichTextBlock,type RichRun,type RichMark,type RichRunFormat,type RichParagraphFormat} from "./rich-document";

export type ParagraphRange={start:number;end:number};
export type ParagraphCommand="enter"|"soft-break"|"space"|"backspace"|"delete"|"left"|"right"|"indent"|"outdent"|"list-indent"|"list-outdent"|"bullet"|"numbered";
export type ParagraphCaret=ParagraphRange&{id:string};
export type ParagraphTyping={marks?:readonly RichMark[];format?:RichRunFormat};
export type ParagraphResult={document:RichDocument;caret:ParagraphCaret;typing?:ParagraphTyping};
export const PARAGRAPH_INDENT_STEP=18;
export const isListParagraph=(block:RichTextBlock)=>block.style==="bullet"||block.style==="numbered";
const bounds=(n:number,len:number)=>Math.max(0,Math.min(len,Number.isFinite(n)?Math.trunc(n):0));
const noIndent=(p:RichParagraphFormat|undefined)=>normalizeParagraphFormat({...p,indent:undefined,firstLine:undefined});
const withStyle=(block:RichTextBlock,style:RichTextBlock["style"],paragraph=block.paragraph):RichTextBlock=>({...block,style,paragraph});
/** Only an unambiguous marker, typed alone at the start of a normal
 * paragraph, is promoted. '2.' (and every other literal number) stays text:
 * the current schema supports decimal sequences starting at one. */
export function automaticListStyle(text:string):"bullet"|"numbered"|undefined{
 if(text==="-"||text==="*"||text==="•")return "bullet";
 if(text==="1."||text==="1)")return "numbered";
 return undefined;
}
/** Compute one atomic, model-valid edit. null means the caller should let
 * the normal text-input path handle the key. Any invalid/oversize structural
 * edit throws before the caller writes a draft or undo entry. */
export function editRichParagraph(document:RichDocument,id:string,range:ParagraphRange,command:ParagraphCommand,newId:()=>string,options:{automaticLists?:boolean;typing?:ParagraphTyping}={}):ParagraphResult|null{
 const index=document.blocks.findIndex(b=>b.id===id),block=document.blocks[index];
 if(block?.type!=="text")return null;
 const text=richRunText(block.runs),len=text.length;
 // Native browser selections are UTF-16; never split a surrogate pair even
 // if a programmatic caret supplied an intermediate code-unit offset.
 const safe=(n:number)=>{let offset=bounds(n,len);if(offset>0&&offset<len&&/^[\uDC00-\uDFFF]$/.test(text[offset])&&/^[\uD800-\uDBFF]$/.test(text[offset-1]))offset--;return offset;};
 const start=safe(Math.min(range.start,range.end)),end=safe(Math.max(range.start,range.end)),collapsed=start===end;
 const typing=options.typing,carry={marks:typing?.marks??marksAt(block.runs,start),format:typing?.format??runFormatAt(block.runs,start)};
 const caret=(target:string,s:number,e=s):ParagraphCaret=>({id:target,start:s,end:e});
 const result=(blocks:RichDocument["blocks"],at:ParagraphCaret,nextTyping?:ParagraphTyping):ParagraphResult=>({document:validateRichDocument({...document,blocks}),caret:at,typing:nextTyping});
 const replace=(replacement:RichTextBlock,at=caret(id,start,end),nextTyping?:ParagraphTyping)=>result(document.blocks.map((b,i)=>i===index?replacement:b),at,nextTyping);
 const leftRuns=()=>sliceRuns(block.runs,0,start),rightRuns=()=>sliceRuns(block.runs,end,len);
 const list=isListParagraph(block);
 if(command==="space"){
  if(options.automaticLists===false||block.style!=="paragraph"||!collapsed||end!==len)return null;
  const style=automaticListStyle(text);if(!style)return null;
  return replace({...block,style,runs:[{text:"",marks:[]}],paragraph:normalizeParagraphFormat({...block.paragraph,firstLine:undefined})},caret(id,0),carry);
 }
 if(command==="bullet"||command==="numbered"){
  const style=block.style===command?"paragraph":command;
  return replace(withStyle(block,style,style==="paragraph"?noIndent(block.paragraph):normalizeParagraphFormat({...block.paragraph,firstLine:undefined})),caret(id,start,end),carry);
 }
 if(command==="indent"||command==="outdent"||command==="list-indent"||command==="list-outdent"){
  if(command.startsWith("list-")&&!list)return null;
  const current=block.paragraph?.indent??0,increase=command==="indent"||command==="list-indent",next=Math.max(0,Math.min(144,current+(increase?PARAGRAPH_INDENT_STEP:-PARAGRAPH_INDENT_STEP)));
  if(current===next)return null;
  return replace({...block,paragraph:normalizeParagraphFormat({...block.paragraph,indent:next||undefined})},caret(id,start,end),carry);
 }
 if(command==="soft-break"){
  const run:RichRun={text:"\n",marks:[...carry.marks],format:carry.format};
  return replace({...block,runs:compactRuns([...leftRuns(),run,...rightRuns()])},caret(id,start+1),carry);
 }
 if(command==="enter"){
  // Enter on an empty list item returns to normal writing without adding
  // another empty list item. Whitespace-only content is not discarded.
  if(list&&len===0)return replace(withStyle(block,"paragraph",noIndent(block.paragraph)),caret(id,0),carry);
  if(document.blocks.length>=MAX_RICH_BLOCKS)throw Error("This section has reached its paragraph limit. Add a new section or question.");
  const nextId=newId();
  const nextStyle=block.style.startsWith("heading")?"paragraph":block.style;
  const nextParagraph=block.style.startsWith("heading")?undefined:block.paragraph;
  const first:RichTextBlock={...block,runs:compactRuns(leftRuns())};
  const second:RichTextBlock={...block,id:nextId,style:nextStyle,paragraph:nextParagraph,runs:compactRuns(rightRuns())};
  const nextTyping=end===len?carry:undefined;
  return result([...document.blocks.slice(0,index),first,second,...document.blocks.slice(index+1)],caret(nextId,0),nextTyping);
 }
 if(!collapsed)return null;
 const before=document.blocks[index-1],after=document.blocks[index+1];
 if(command==="left"&&start===0&&before?.type==="text"){
  const offset=richRunText(before.runs).length;return {document,caret:caret(before.id,offset)};
 }
 if(command==="right"&&end===len&&after?.type==="text")return {document,caret:caret(after.id,0)};
 if(command==="backspace"&&start===0){
  // Unformat a list at its start first; don't accidentally erase its marker
  // together with the end of another paragraph.
  if(list)return replace(withStyle(block,"paragraph",noIndent(block.paragraph)),caret(id,0),carry);
  if((block.paragraph?.indent??0)>0)return editRichParagraph(document,id,range,"outdent",newId,options);
  if(before?.type!=="text")return null;
  const offset=richRunText(before.runs).length;
  const merged:RichTextBlock={...before,runs:compactRuns([...before.runs,...block.runs])};
  return result([...document.blocks.slice(0,index-1),merged,...document.blocks.slice(index+1)],caret(before.id,offset));
 }
 if(command==="delete"&&end===len&&after?.type==="text"){
  const merged:RichTextBlock={...block,runs:compactRuns([...block.runs,...after.runs])};
  return result([...document.blocks.slice(0,index),merged,...document.blocks.slice(index+2)],caret(id,len));
 }
 return null;
}
