"use client";
import React from "react";
import type {RichDocument,RichBlock} from "../../../lib/documents/rich-document";
import {richRunText} from "../../../lib/documents/rich-document";
import {inlineRunStyle,inlineOffsetAtPoint} from "../../../lib/documents/rich-inline-dom";
import {drawingSvgDataUrl,imageLayoutDataUrl} from "../../../lib/documents/drawing-render";
import {MathPreview} from "./MathEditor";

export type PromptFocus={blockId:string;offset?:number;row?:number;col?:number};
/** Read-only blocks for inactive questions. Only the selected prompt mounts
 * the full editable RichDocumentEditor (and its single set of ribbon tools). */
export default function QuestionPromptPreview({value,onActivate}:{value:RichDocument;onActivate:(focus:PromptFocus)=>void}){
 let n=0;
 function select(b:RichBlock,e:React.MouseEvent<HTMLElement>){
  const text=e.currentTarget.querySelector<HTMLElement>(".question-prompt-runs");
  const cell=(e.target as HTMLElement).closest<HTMLElement>("[data-question-cell]");
  const coords=cell?.dataset.questionCell?.split(":").map(Number);
  onActivate({blockId:b.id,offset:text?inlineOffsetAtPoint(text,e.clientX,e.clientY)??undefined:undefined,...(coords?{row:coords[0],col:coords[1]}:{})});
 }
 return <div className="question-prompt-preview">{value.blocks.map(b=>{
  n=b.type==="text"&&b.style==="numbered"?n+1:0;
  const marker=b.type==="text"?(b.style==="bullet"?"•":b.style==="numbered"?n+".":undefined):undefined;
  const style:React.CSSProperties=b.type==="text"?{textAlign:b.align,lineHeight:b.paragraph?.line,marginTop:b.paragraph?.before!==undefined?b.paragraph.before+"pt":undefined,marginBottom:b.paragraph?.after!==undefined?b.paragraph.after+"pt":undefined,paddingLeft:b.paragraph?.indent!==undefined?b.paragraph.indent+"pt":undefined,textIndent:!marker&&b.paragraph?.firstLine!==undefined?b.paragraph.firstLine+"pt":undefined,...(marker?{display:"grid",gridTemplateColumns:"minmax(18px,max-content) minmax(0,1fr)",gap:"4px",alignItems:"start"}:{})}: {};
  return <div key={b.id} role="button" tabIndex={0} className={"question-prompt-block"+(b.type==="text"?" question-prompt-"+b.style:"")} style={style} aria-label={b.type==="text"?richRunText(b.runs)||"Edit question text":"Edit "+b.type.replace("_"," ")} onClick={e=>select(b,e)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onActivate({blockId:b.id});}}}>
   {b.type==="text"?<>{marker&&<span aria-hidden="true" style={{textAlign:"right",whiteSpace:"nowrap"}}>{marker}</span>}<span className="question-prompt-runs" style={{minWidth:0}}>{b.runs.map((r,i)=><span key={i} style={inlineRunStyle(r) as React.CSSProperties}>{r.text}</span>)}{!richRunText(b.runs)&&<span className="question-placeholder">Type question…</span>}</span></>:b.type==="table"?<table>{b.header&&<thead><tr>{b.rows[0].map((cell,j)=><th scope="col" key={j} data-question-cell={"0:"+j}>{cell||" "}</th>)}</tr></thead>}<tbody>{b.rows.map((row,i)=>b.header&&i===0?null:<tr key={i}>{row.map((cell,j)=><td key={j} data-question-cell={i+":"+j}>{cell||" "}</td>)}</tr>)}</tbody></table>:b.type==="math"?<MathPreview formula={b.formula}/>:b.type==="equation"?(b.mode==="fraction"?<span className="question-fraction"><span>{b.numerator||"□"}</span><span>{b.denominator||"□"}</span></span>:b.expression):b.type==="layout_break"?<span className="question-placeholder">{b.kind==="section"?"Section":b.kind==="column"?"Column":"Page"} break</span>:<figure><img alt={b.caption||"Illustration"} src={b.type==="drawing"?drawingSvgDataUrl(b):imageLayoutDataUrl(b)} style={b.type==="image"&&b.layout?{width:b.layout.widthPercent+"%",marginLeft:b.layout.align==="left"?0:"auto",marginRight:b.layout.align==="right"?0:"auto"}:undefined}/>{b.caption&&<figcaption>{b.caption}</figcaption>}</figure>}
  </div>;
 })}</div>;
}
