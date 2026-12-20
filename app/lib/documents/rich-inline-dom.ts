import type {RichRun,RichTextBlock} from "./rich-document";
import type {WakSelection} from "./wak1";

/** Use UTF-16 offsets throughout: the rich model, native inputs and WAK
 * already share that representation. Never read or write user HTML. */
export function inlineRunStyle(run:Pick<RichRun,"marks"|"format">) {
 const {marks,format}=run,sup=marks.includes("sup"),sub=marks.includes("sub");
 return {
  fontWeight:marks.includes("bold")?"700":undefined,
  fontStyle:marks.includes("italic")?"italic":undefined,
  textDecoration:[marks.includes("underline")?"underline":"",marks.includes("strike")?"line-through":""].filter(Boolean).join(" ")||undefined,
  verticalAlign:sup?"super":sub?"sub":undefined,
  fontFamily:format?.font?'"'+format.font+'","Noto Sans","DejaVu Sans",sans-serif':undefined,
  color:format?.color,backgroundColor:format?.highlight,
  fontSize:format?.size!==undefined?(format.size*(sup||sub ? .75 : 1))+"pt":sup||sub?"0.75em":undefined
 };
}
export function inlineText(root:HTMLElement){return root.textContent??"";}
function pointOffset(root:HTMLElement,node:Node,offset:number){
 const range=root.ownerDocument.createRange();
 range.selectNodeContents(root);range.setEnd(node,offset);
 return range.toString().length;
}
export function inlineSelection(root:HTMLElement):WakSelection|null{
 const s=root.ownerDocument.getSelection();
 if(!s?.anchorNode||!s.focusNode||!root.contains(s.anchorNode)||!root.contains(s.focusNode))return null;
 const a=pointOffset(root,s.anchorNode,s.anchorOffset),b=pointOffset(root,s.focusNode,s.focusOffset);
 return {start:Math.min(a,b),end:Math.max(a,b)};
}
function pointAt(root:HTMLElement,requested:number):[Node,number]{
 if(root.dataset.inlineFlow==="true"){
  let offset=Math.max(0,Math.min(inlineText(root).length,requested));
  const paragraphs=Array.from(root.children).filter((el):el is HTMLElement=>el.hasAttribute("data-inline-paragraph"));
  for(let i=0;i<paragraphs.length;i++){
   const el=paragraphs[i],len=inlineText(el).length;
   if(offset<=len||i===paragraphs.length-1)return pointAt(el,offset);
   offset-=len+1;
  }
 }
 const walker=root.ownerDocument.createTreeWalker(root,4); // SHOW_TEXT
 let left=Math.max(0,Math.min(inlineText(root).length,requested)),node:Node|null,last:Node|null=null;
 while((node=walker.nextNode())){
  last=node;const len=node.textContent?.length??0;
  if(left<=len)return [node,left];
  left-=len;
 }
 return last?[last,last.textContent?.length??0]:[root,0];
}
export function setInlineSelection(root:HTMLElement,range:WakSelection){
 const s=root.ownerDocument.getSelection();if(!s)return;
 const start=pointAt(root,range.start),end=pointAt(root,range.end),r=root.ownerDocument.createRange();
 r.setStart(...start);r.setEnd(...end);s.removeAllRanges();s.addRange(r);
}
/** Presentation is derived exclusively from validated rich runs. Preserve a
 * focused caret/selection across formatting, controlled updates and undo. */
export function paintInlineRuns(root:HTMLElement,runs:readonly RichRun[],force=false){
 const signature="runs:"+JSON.stringify(runs),expected=runs.map(r=>r.text).join("");
 if(!force&&root.dataset.inlineSignature===signature&&inlineText(root)===expected)return false;
 const saved=inlineSelection(root);
 const fragment=root.ownerDocument.createDocumentFragment();
 for(const run of runs){
  const span=root.ownerDocument.createElement("span");
  span.textContent=run.text;
  for(const [key,value] of Object.entries(inlineRunStyle(run)))if(value!==undefined)(span.style as unknown as Record<string,string>)[key]=value;
  fragment.append(span);
 }
 // A presentational trailing <br> keeps the caret on the final soft line.
 // It contributes no textContent and never enters the rich document model.
 if(expected.endsWith("\n")){const tail=root.ownerDocument.createElement("br");tail.setAttribute("aria-hidden","true");tail.dataset.inlineTail="true";fragment.append(tail);}
 delete root.dataset.inlineFlow;root.replaceChildren(fragment);root.dataset.inlineSignature=signature;root.dataset.inlineEmpty=String(expected.length===0);
 if(saved&&root.ownerDocument.activeElement===root)setInlineSelection(root,saved);
 return true;
}

/** Locate the user's click in an inactive formatted paragraph before
 * activating it; a browser without a caret hit-test can use end-of-block. */
export function inlineOffsetAtPoint(root:HTMLElement,x:number,y:number):number|null{
 const doc=root.ownerDocument as Document&{caretPositionFromPoint?:(x:number,y:number)=>{offsetNode:Node;offset:number}|null;caretRangeFromPoint?:(x:number,y:number)=>Range|null};
 const p=doc.caretPositionFromPoint?.(x,y);
 if(p&&root.contains(p.offsetNode))return pointOffset(root,p.offsetNode,p.offset);
 const r=doc.caretRangeFromPoint?.(x,y);
 return r&&root.contains(r.startContainer)?pointOffset(root,r.startContainer,r.startOffset):null;
}


/** Render paragraph boundaries without putting list markers in the editable
 * text. Hidden separators participate in UTF-16 offset mapping and clipboard
 * text, but never in the visual layout or caret placement. */
export function paintInlineParagraphs(root:HTMLElement,blocks:readonly RichTextBlock[]){
 const signature="flow:"+JSON.stringify(blocks),expected=blocks.map(b=>b.runs.map(r=>r.text).join("")).join("\n");
 if(root.dataset.inlineSignature===signature&&inlineText(root)===expected)return false;
 const saved=inlineSelection(root),doc=root.ownerDocument,fragment=doc.createDocumentFragment();
 let number=0;
 blocks.forEach((b,i)=>{
  if(i){const separator=doc.createElement("span");separator.dataset.inlineSeparator="true";separator.hidden=true;separator.contentEditable="false";separator.setAttribute("aria-hidden","true");separator.textContent="\n";fragment.append(separator);}
  const p=doc.createElement("div");p.dataset.inlineParagraph=b.id;p.className="wak-flow-paragraph";
  const marker=b.style==="numbered"?String(++number)+".":b.style==="bullet"?"•":"";
  if(b.style!=="numbered")number=0;
  if(marker)p.dataset.inlineMarker=marker;
  p.style.textAlign=b.align;p.style.lineHeight=String(b.paragraph?.line??1.45);
  p.style.fontSize=b.style==="heading1"?"20px":b.style==="heading2"?"17px":b.style==="heading3"?"15px":"13px";
  p.style.setProperty("--wak-flow-size",p.style.fontSize);
  p.style.fontWeight=b.style.startsWith("heading")?"700":"400";
  p.style.paddingInlineStart=(b.paragraph?.indent??0)+"pt";p.style.setProperty("--wak-flow-indent",(b.paragraph?.indent??0)+"pt");
  if(!marker)p.style.textIndent=(b.paragraph?.firstLine??0)+"pt";
  p.style.marginTop=(b.paragraph?.before??0)+"pt";p.style.marginBottom=(b.paragraph?.after??0)+"pt";
  paintInlineRuns(p,b.runs);
  if(!inlineText(p))p.append(doc.createElement("br"));
  fragment.append(p);
 });
 root.replaceChildren(fragment);root.dataset.inlineFlow="true";root.dataset.inlineSignature=signature;root.dataset.inlineEmpty="false";
 if(saved&&doc.activeElement===root)setInlineSelection(root,saved);
 return true;
}
