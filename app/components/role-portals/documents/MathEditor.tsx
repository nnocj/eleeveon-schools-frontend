"use client";
import React,{useRef,useState} from "react";
import {createPortal} from "react-dom";
import WakDocumentEditor from "./WakDocumentEditor";
import {MAX_MATH_MATRIX,MAX_MATH_TEXT,mathAt,mathPartLabel,mathPlainText,mathText,replaceMathAt,resizeMathMatrix,wrapMath,mathIsComplete,type MathNode,type MathStructure,type RichMathBlock} from "../../../lib/documents/rich-document";
import {mathElement,type MathElement} from "../../../lib/documents/math-render";

const formats:Record<MathStructure,string>={row:"Expression sequence",fraction:"Fraction",root:"Root / radical",power:"Power / index",subscript:"Subscript",subsup:"Subscript and power",scientific:"Scientific notation",matrix:"Matrix",sum:"Summation",integral:"Integral",brackets:"Parentheses"};
const symbols=["+","−","×","÷","±","=","≠","<",">","≤","≥","≈","π","θ","α","β","γ","Δ","λ","μ","Ω","∞","°","∠","∈","∪","∩","→","⇌","·","%"];
function render(e:MathElement,key?:number):React.ReactElement{return React.createElement(e.tag,{...e.attrs,key},e.text??e.children?.map((c,i)=>render(c,i)));}
export function MathPreview({formula}:{formula:MathNode}){return <span className="math-preview" style={{display:"block",overflowX:"auto",padding:"6px 3px",fontSize:"1.1em"}}>{render(mathElement(formula))}</span>;}
type Props={value:RichMathBlock;title:string;onTitleChange:(s:string)=>void;onChange:(b:RichMathBlock)=>void;wakEnabled?:boolean;onWakToggle?:(v:boolean)=>void;onUndo:()=>void;onRedo:()=>void;paperTitleHost?:HTMLElement|null;hideTitle?:boolean};
type Part={path:number[];label:string;node:MathNode};
function parts(root:MathNode):Part[]{
 const result:Part[]=[];
 function walk(n:MathNode,path:number[],label:string){result.push({path,label,node:n});if(n.kind!=="text")n.children.forEach((c,i)=>walk(c,[...path,i],mathPartLabel(n,i)));}
 walk(root,[],"Whole equation");return result;
}
export default function MathEditor({value,title,onTitleChange,onChange,wakEnabled,onWakToggle,onUndo,onRedo,paperTitleHost,hideTitle=false}:Props){
 const [path,setPath]=useState<number[]>([]),[format,setFormat]=useState<MathStructure>("fraction"),[error,setError]=useState(""),[insert,setInsert]=useState<{serial:number;text:string}>(),serial=useRef(0);
 const current=mathAt(value.formula,path),activePath=current?path:[],node=current??value.formula,all=parts(value.formula);
 const id=activePath.join(".");
 function change(next:MathNode,nextPath=activePath){
  try{const formula=replaceMathAt(value.formula,activePath,next);onChange({...value,formula});setPath(nextPath);setError("");}
  catch(e){setError(e instanceof Error?e.message:"Could not edit equation.");}
 }
 function wrap(){try{change(wrapMath(node,format),[...activePath,0]);}catch(e){setError(e instanceof Error?e.message:"Could not insert structure.");}}
 function matrix(rows:number,cols:number){try{change(resizeMathMatrix(node,rows,cols));}catch(e){setError(e instanceof Error?e.message:"Could not resize matrix.");}}
 return <div className="math-editor">
  <style>{'.math-editor{min-width:0;display:grid;gap:8px}.math-editor .math-live{padding:12px 4px;background:var(--paper-bg,#fff);color:#18212d;border:1px solid var(--border,#d4dae3);border-radius:9px;overflow:auto}.math-actions{display:flex;gap:5px;flex-wrap:wrap;align-items:center}.math-actions button,.math-actions select{font:inherit;padding:6px 8px;border:1px solid var(--border,#c7ced8);border-radius:6px;background:transparent;color:inherit}.math-editor label{display:block;font-size:12px}.math-editor .math-select{width:100%;min-width:0;max-width:100%;padding:7px;border:1px solid var(--border,#c7ced8);border-radius:6px;background:var(--surface,#fff);color:inherit}.math-editor .math-part{min-width:0;display:grid;gap:5px}.math-editor .math-error{color:var(--danger,#b42318);font-size:12px}'}</style>
  <div className="math-live"><MathPreview formula={value.formula}/></div>
  <label>Equation part<select className="math-select" value={id} onChange={e=>{setPath(e.target.value?e.target.value.split(".").map(Number):[]);setError("");}}>{all.map(p=><option key={p.path.join(".")} value={p.path.join(".")}>{"　".repeat(p.path.length)}{p.label} — {p.node.kind==="text"?p.node.value.slice(0,45)||"empty":formats[p.node.kind]}</option>)}</select></label>
  <div className="math-actions">
   <select aria-label="Math structure" value={format} onChange={e=>setFormat(e.target.value as MathStructure)}>{Object.entries(formats).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
   <button type="button" onClick={wrap}>Wrap selection</button>
   <button type="button" onClick={()=>{try{change(wrapMath(node,"row"),[...activePath,1]);}catch(e){setError(e instanceof Error?e.message:"Could not append.");}}}>Add part after</button>
   {activePath.length>0&&<button type="button" onClick={()=>setPath(activePath.slice(0,-1))}>Parent part</button>}
  </div>
  {node.kind==="matrix"&&<div className="math-actions">
   <label>Rows <select value={node.children.length/(node.columns??1)} onChange={e=>matrix(Number(e.target.value),node.columns??1)}>{Array.from({length:MAX_MATH_MATRIX},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
   <label>Columns <select value={node.columns} onChange={e=>matrix(node.children.length/(node.columns??1),Number(e.target.value))}>{Array.from({length:MAX_MATH_MATRIX},(_,i)=><option key={i+1}>{i+1}</option>)}</select></label>
  </div>}
  {node.kind!=="text"&&<div className="math-actions">
   {node.children.map((_,i)=><button type="button" key={i} onClick={()=>setPath([...activePath,i])}>{mathPartLabel(node,i)}</button>)}
   {node.kind==="row"&&node.children.length<12&&<button type="button" onClick={()=>change({...node,children:[...node.children,mathText()]},[...activePath,node.children.length])}>Append part</button>}
   <button type="button" onClick={()=>change(mathText(mathPlainText(node)))}>Convert part to text</button>
  </div>}
  {node.kind==="text"?<>
   <div className="math-actions" aria-label="Mathematical and scientific symbols">{symbols.map(s=><button key={s} type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>setInsert({serial:++serial.current,text:s})}>{s}</button>)}</div>
   <WakDocumentEditor hideTitle={hideTitle} paperTitleHost={paperTitleHost} title={title} onTitleChange={onTitleChange} body={node.value} bodyLabel={all.find(p=>p.path.join(".")===id)?.label??"Equation text"} bodyIdentity={value.id+":"+id} bodyRows={3} bodyMaxLength={MAX_MATH_TEXT} onBodyChange={v=>change(mathText(v))} wakEnabled={wakEnabled} onWakToggle={onWakToggle} onBodyUndo={onUndo} onBodyRedo={onRedo} bodyInsert={insert}/>
  </>:hideTitle?null:(paperTitleHost?createPortal(<label className="wak-paper-title-field"><span className="wak-sr-only">Title</span><input aria-label="Document title" required maxLength={160} value={title} onChange={e=>onTitleChange(e.target.value)}/></label>,paperTitleHost):<label>Document title<input className="math-select" value={title} onChange={e=>onTitleChange(e.target.value)}/></label>)}
  {error&&<div role="alert" className="math-error">{error}</div>}
  {!mathIsComplete(value.formula)&&<small>Complete the empty equation parts (□). Root indices and both integral limits may be left blank.</small>}
 </div>;
}
