import {compactRuns,richRunText,sliceRuns,validateRichDocument,type RichDocument,type RichLayoutBreak,type RichTextBlock} from "./rich-document";
import {columnsFit,type PageLayout} from "./page-layout";
export function checkSectionBreak(layout:PageLayout,b:RichLayoutBreak){
 if(b.kind==="section"&&!columnsFit(layout,b.columns))throw Error("These columns are too narrow for the current paper. Choose fewer columns or change Page layout.");
}
/** Insert at a real paragraph caret, preserving all styled text on both
 * sides. A non-text object is never split; the break follows it. */
export function insertDocumentBreak(document:RichDocument,blockId:string,offset:number,marker:RichLayoutBreak,newId:()=>string){
 const index=document.blocks.findIndex(b=>b.id===blockId);if(index<0)throw Error("Choose a text location first.");
 const block=document.blocks[index],next=document.blocks[index+1];
 const before=document.blocks.slice(0,index),after=document.blocks.slice(index+1);
 const blank=():RichTextBlock=>({id:newId(),type:"text",style:"paragraph",align:"left",runs:[{text:"",marks:[]}]});
 let following:RichTextBlock;
 if(block.type==="text"){
  const text=richRunText(block.runs);
  let p=Math.max(0,Math.min(text.length,Number.isFinite(offset)?Math.trunc(offset):0));
  // Do not split a marked Ga/Twi vowel, emoji, or another grapheme.
  if(typeof Intl.Segmenter==="function"){
   const segmenter=new Intl.Segmenter(undefined,{granularity:"grapheme"});
   const at=segmenter.segment(text).containing(p);if(at&&at.index<p)p=at.index;
  }else if(p>0&&/[\uDC00-\uDFFF\p{M}]/u.test(text[p]??""))p--;
  if(p===0&&text.length>0){before.push(marker);following=block;after.unshift(block);}
  else{
   before.push({...block,runs:compactRuns(sliceRuns(block.runs,0,p))},marker);
   if(p<text.length){following={...block,id:newId(),runs:compactRuns(sliceRuns(block.runs,p,text.length))};after.unshift(following);}
   else if(next?.type==="text")following=next;
   else{following=blank();after.unshift(following);}
  }
 }else{
  before.push(block,marker);
  if(next?.type==="text")following=next;else{following=blank();after.unshift(following);}
 }
 return {document:validateRichDocument({...document,blocks:[...before,...after]}),caret:{id:following.id,start:0,end:0}};
}
