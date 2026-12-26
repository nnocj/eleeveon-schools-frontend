/** Document-wide selections use the existing rich model, not mutable HTML.
 * Text coordinates are UTF-16; an object occupies one selectable unit. */
import {compactRuns,richPlainText,richRunText,sliceRuns,validateRichDocument,
 type RichBlock,type RichDocument,type RichTextBlock} from "./rich-document";

export type DocumentPoint={id:string;offset:number};
export type DocumentSelection={start:DocumentPoint;end:DocumentPoint};
export const blockLength=(b:RichBlock)=>b.type==="text"?richRunText(b.runs).length:1;
export const wholeDocumentSelection=(doc:RichDocument):DocumentSelection=>({
 start:{id:doc.blocks[0].id,offset:0},
 end:{id:doc.blocks.at(-1)!.id,offset:blockLength(doc.blocks.at(-1)!)},
});
export const objectSelection=(id:string):DocumentSelection=>({start:{id,offset:0},end:{id,offset:1}});
function safeOffset(b:RichBlock,value:number){
 const n=Math.max(0,Math.min(blockLength(b),Math.trunc(Number.isFinite(value)?value:0)));
 if(b.type!=="text")return n;
 const t=richRunText(b.runs);
 return n>0&&n<t.length&&/[\uDC00-\uDFFF]/.test(t[n])&&/[\uD800-\uDBFF]/.test(t[n-1])?n-1:n;
}
function ordered(doc:RichDocument,range:DocumentSelection){
 let a=doc.blocks.findIndex(b=>b.id===range.start.id),b=doc.blocks.findIndex(x=>x.id===range.end.id);
 if(a<0||b<0)throw Error("The selected content is no longer available.");
 let start=safeOffset(doc.blocks[a],range.start.offset),end=safeOffset(doc.blocks[b],range.end.offset);
 if(a>b||a===b&&start>end){[a,b]=[b,a];[start,end]=[end,start];}
 return {a,b,start,end};
}
export function selectedDocumentText(doc:RichDocument,range:DocumentSelection){
 const {a,b,start,end}=ordered(doc,range);
 return doc.blocks.slice(a,b+1).map((block,i)=>{
  const from=i===0?start:0,to=i===b-a?end:blockLength(block);
  if(from===to)return "";
  return block.type==="text"?richRunText(block.runs).slice(from,to):richPlainText({version:doc.version,blocks:[block]});
 }).join("\n");
}
/** Delete/replace a range spanning paragraphs, tables and other objects.
 * Preserve unselected formatting and nearby content. A blank document always
 * retains one editable paragraph so the caret can be restored. */
export function replaceDocumentSelection(doc:RichDocument,range:DocumentSelection,text:string,newId:()=>string){
 const {a,b,start,end}=ordered(doc,range),first=doc.blocks[a],last=doc.blocks[b];
 const before=doc.blocks.slice(0,a),after=doc.blocks.slice(b+1);
 if(a===b&&start===end&&!text)return {document:doc,caret:{id:first.id,offset:start}};
 const source=first.type==="text"?first:last.type==="text"?last:undefined;
 const left=first.type==="text"?sliceRuns(first.runs,0,start):[];
 const right=last.type==="text"?sliceRuns(last.runs,end,blockLength(last)):[];
 if(first.type!=="text"&&start===1)before.push(first);
 if(last.type!=="text"&&end===0&&!(a===b&&start===1))after.unshift(last);
 let caret:DocumentPoint|undefined;
 const replacement:RichBlock[]=[];
 // Text boundaries join in the same paragraph, like a word processor. An
 // object-only deletion leaves adjacent paragraphs intact.
 if(source||text){
  const basis:RichTextBlock=source??{id:newId(),type:"text",style:"paragraph",align:"left",runs:[]};
  const parts=text.replace(/\r\n?/g,"\n").split("\n");
  for(let i=0;i<parts.length;i++){
   const id=i===0?basis.id:newId();
   const runs=compactRuns([...(i===0?left:[]),...(parts[i]?[{text:parts[i],marks:[]}]:[]),...(i===parts.length-1?right:[])]);
   replacement.push({...basis,id,runs});
   if(i===parts.length-1)caret={id,offset:(i===0?richRunText(left).length:0)+parts[i].length};
  }
 }
 if(!caret){
  const previous=before.at(-1),next=after[0];
  if(previous?.type==="text")caret={id:previous.id,offset:blockLength(previous)};
  else if(next?.type==="text")caret={id:next.id,offset:0};
  else{const id=newId();replacement.push({id,type:"text",style:"paragraph",align:"left",runs:[{text:"",marks:[]}]});caret={id,offset:0};}
 }
 return {document:validateRichDocument({...doc,blocks:[...before,...replacement,...after]}),caret};
}

/** Project a browser highlight outside a single editable text flow back to
 * model coordinates. Ignore native selection wholly inside the WAK editor. */
export function nativeDocumentSelection(surface:HTMLElement,doc:RichDocument):DocumentSelection|null{
 const selection=surface.ownerDocument.getSelection();
 if(!selection||selection.isCollapsed||!selection.rangeCount||!selection.anchorNode||!selection.focusNode||
  !surface.contains(selection.anchorNode)||!surface.contains(selection.focusNode))return null;
 const range=selection.getRangeAt(0);
 const parent=(node:Node)=>node.nodeType===1?node as Element:node.parentElement;
 const active=parent(range.startContainer)?.closest(".wak-rich-body");
 if(active&&active===parent(range.endContainer)?.closest(".wak-rich-body"))return null;
 const markers=Array.from(surface.querySelectorAll<HTMLElement>("[data-rich-model-id],[data-inline-paragraph]"));
 const units=doc.blocks.flatMap(block=>{
  const element=markers.find(el=>(el.dataset.richModelId||el.dataset.inlineParagraph)===block.id);
  if(!element||!range.intersectsNode(element))return [];
  const content=block.type==="text"?(element.querySelector<HTMLElement>(".rich-run-content")??element):element;
  return [{block,content,element}];
 });
 if(!units.length)return null;
 const boundary=(unit:typeof units[number],node:Node,offset:number,from:boolean)=>{
  if(unit.block.type!=="text")return from?0:1;
  if(!unit.content.contains(node))return from?0:blockLength(unit.block);
  const prefix=surface.ownerDocument.createRange();prefix.selectNodeContents(unit.content);prefix.setEnd(node,offset);
  return safeOffset(unit.block,prefix.toString().length);
 };
 const first=units[0],last=units.at(-1)!;
 return {start:{id:first.block.id,offset:boundary(first,range.startContainer,range.startOffset,true)},
  end:{id:last.block.id,offset:boundary(last,range.endContainer,range.endOffset,false)}};
}
