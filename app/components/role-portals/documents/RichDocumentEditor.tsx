"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import WakDocumentEditor from "./WakDocumentEditor";
import {ALIGNMENTS,MAX_RICH_BLOCKS,MAX_RICH_IMAGES,MAX_RICH_TEXT,MAX_TABLE_COLS,MAX_TABLE_ROWS,TEXT_STYLES,formatRichSelection,marksAt,moveRichBlock,normalizeMarks,replaceRichRunText,richFromPlain,richRunText,validateRichDocument,type RichAlign,type RichBlock,type RichDocument,type RichMark,type TextStyle} from "../../../lib/documents/rich-document";
import {importRichIllustration} from "../../../lib/documents/rich-image";

type Props={title:string;body:string;content?:RichDocument;bodyLabel:string;onTitleChange:(value:string)=>void;onContentChange:(value:RichDocument)=>void;wakEnabled?:boolean;onWakToggle?:(value:boolean)=>void};
type Target={id:string;field?:string;row?:number;col?:number};
const labels:Record<TextStyle,string>={paragraph:"Normal text",heading1:"Heading 1",heading2:"Heading 2",heading3:"Heading 3",bullet:"Bulleted list",numbered:"Numbered list"};
const markButtons:{mark:RichMark;label:string;title:string}[]=[{mark:"bold",label:"B",title:"Bold"},{mark:"italic",label:"I",title:"Italic"},{mark:"underline",label:"U",title:"Underline"},{mark:"strike",label:"S̶",title:"Strikethrough"},{mark:"sup",label:"x²",title:"Superscript"},{mark:"sub",label:"x₂",title:"Subscript"}];
const mathSymbols=["+","−","×","÷","±","=","≠","≤","≥","√","∛","π","θ","α","β","Δ","∑","∞","∠","°","²","³","½","⅓","¼","→"];
const newId=()=>crypto.randomUUID();
const makeText=():RichBlock=>({id:newId(),type:"text",style:"paragraph",align:"left",runs:[{text:"",marks:[]}]});
const initialTarget=(b:RichBlock):Target=>b.type==="table"?{id:b.id,row:0,col:0}:b.type==="equation"?{id:b.id,field:b.mode==="fraction"?"numerator":"expression"}:{id:b.id};
const targetKey=(t:Target)=>[t.id,t.field??"",t.row??"",t.col??""].join(":");
const targetValue=(b:RichBlock,t:Target)=>b.type==="text"?richRunText(b.runs):b.type==="image"?b.caption:b.type==="table"?b.rows[t.row??0]?.[t.col??0]??"":t.field==="numerator"?b.numerator:t.field==="denominator"?b.denominator:b.expression;
function StyledRun({text,marks}:{text:string;marks:RichMark[]}){
 const style:React.CSSProperties={fontWeight:marks.includes("bold")?700:undefined,fontStyle:marks.includes("italic")?"italic":undefined,textDecoration:[marks.includes("underline")?"underline":"",marks.includes("strike")?"line-through":""].filter(Boolean).join(" ")||undefined,verticalAlign:marks.includes("sup")?"super":marks.includes("sub")?"sub":undefined,fontSize:marks.includes("sup")||marks.includes("sub")?"0.75em":undefined};
 return <span style={style}>{text}</span>;
}
export default function RichDocumentEditor({title,body,content,bodyLabel,onTitleChange,onContentChange,wakEnabled,onWakToggle}:Props){
 const initial=useMemo(()=>content??richFromPlain(body),[content,body]);
 const [target,setTarget]=useState<Target>(()=>initialTarget(initial.blocks[0]));
 const [message,setMessage]=useState(""),[typing,setTyping]=useState<RichMark[]|undefined>(undefined),[selection,setSelection]=useState({start:0,end:0});
 const [imageBusy,setImageBusy]=useState(false),[insert,setInsert]=useState<{serial:number;text:string}|undefined>();
 const [revision,setRevision]=useState(0);
 const history=useRef<{undo:RichDocument[];redo:RichDocument[]}>({undo:[],redo:[]});
 const serial=useRef(0),fileRef=useRef<HTMLInputElement>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
 const documentRef=useRef(initial);documentRef.current=initial;
 const block=initial.blocks.find(b=>b.id===target.id)??initial.blocks[0];
 const effective:Target=block.id!==target.id?initialTarget(block):block.type==="table"?{id:block.id,row:Math.min(target.row??0,block.rows.length-1),col:Math.min(target.col??0,block.rows[0].length-1)}:block.type==="equation"?{id:block.id,field:block.mode==="linear"?"expression":target.field==="denominator"?"denominator":"numerator"}:target;
 const value=targetValue(block,effective);
 const currentMarks=block.type==="text"?(typing??marksAt(block.runs,selection.start)):[];
 function choose(t:Target){setTarget(t);setTyping(undefined);setSelection({start:0,end:0});setMessage("");}
 function commit(next:RichDocument,remember=true){
  try{
   const normalized=validateRichDocument(next);
   if(JSON.stringify(normalized)===JSON.stringify(documentRef.current))return;
   if(remember){history.current.undo.push(documentRef.current);if(history.current.undo.length>50)history.current.undo.shift();history.current.redo=[];}
   documentRef.current=normalized;onContentChange(normalized);setRevision(v=>v+1);setMessage("");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not change document.");}
 }
 function updateBlock(id:string,fn:(b:RichBlock)=>RichBlock){const doc=documentRef.current;commit({...doc,blocks:doc.blocks.map(b=>b.id===id?fn(b):b)});}
 function addBlock(b:RichBlock){
  const doc=documentRef.current,index=doc.blocks.findIndex(x=>x.id===effective.id),next={...doc,blocks:[...doc.blocks.slice(0,index+1),b,...doc.blocks.slice(index+1)]};
  try{validateRichDocument(next);commit(next);choose(initialTarget(b));}catch(e){setMessage(e instanceof Error?e.message:"Could not add block.");}
 }
 function removeBlock(){
  const doc=documentRef.current;if(doc.blocks.length===1){const next=makeText();commit({...doc,blocks:[next]});choose(initialTarget(next));return;}
  const index=doc.blocks.findIndex(b=>b.id===effective.id),blocks=doc.blocks.filter(b=>b.id!==effective.id);commit({...doc,blocks});choose(initialTarget(blocks[Math.max(0,index-1)]));
 }
 function changeOrder(step:-1|1){commit(moveRichBlock(documentRef.current,effective.id,step));}
 function undo(redo=false){
  const h=history.current,from=redo?h.redo:h.undo,to=redo?h.undo:h.redo,next=from.pop();if(!next)return;
  to.push(documentRef.current);commit(next,false);setTyping(undefined);setRevision(v=>v+1);
 }
 function editText(next:string,previousSelection?:{start:number;end:number}){
  updateBlock(effective.id,b=>{
   if(b.type==="text")return {...b,runs:replaceRichRunText(b.runs,next,typing,previousSelection)};
   if(b.type==="image")return {...b,caption:next};
   if(b.type==="table")return {...b,rows:b.rows.map((row,i)=>i===(effective.row??0)?row.map((c,j)=>j===(effective.col??0)?next:c):row)};
   const field=effective.field==="numerator"?"numerator":effective.field==="denominator"?"denominator":"expression";
   return {...b,[field]:next};
  });
 }
 function format(mark:RichMark){
  if(block.type!=="text")return;
  if(selection.start===selection.end){
   const marks=currentMarks.includes(mark)?currentMarks.filter(m=>m!==mark):[...currentMarks.filter(m=>!(mark==="sup"&&m==="sub")&&!(mark==="sub"&&m==="sup")),mark];
   setTyping(normalizeMarks(marks));return;
  }
  setTyping(undefined);
  updateBlock(block.id,b=>b.type==="text"?{...b,runs:formatRichSelection(b.runs,selection.start,selection.end,mark)}:b);
 }
 function tableResize(axis:"row"|"column",remove=false){
  if(block.type!=="table")return;
  const row=effective.row??0,col=effective.col??0;
  if(axis==="row"&&remove&&block.rows.length===1||axis==="column"&&remove&&block.rows[0].length===1)return;
  updateBlock(block.id,b=>{
   if(b.type!=="table")return b;
   if(axis==="row")return {...b,rows:remove?b.rows.filter((_,i)=>i!==row):[...b.rows,Array.from({length:b.rows[0].length},()=>"")]};
   return {...b,rows:b.rows.map(r=>remove?r.filter((_,i)=>i!==col):[...r,""])};
  });
  if(remove)choose({id:block.id,row:axis==="row"?Math.max(0,row-1):row,col:axis==="column"?Math.max(0,col-1):col});
 }
 async function importImage(file:File){
  if(imageBusy)return;setImageBusy(true);setMessage("");
  try{
   const image=await importRichIllustration(file);if(!alive.current)return;addBlock({id:newId(),type:"image",...image,caption:""});
  }catch(e){if(alive.current)setMessage(e instanceof Error?e.message:"Could not add image.");}
  finally{if(alive.current)setImageBusy(false);}
 }
 function mathInsert(text:string){setInsert({serial:++serial.current,text});}
 const activeIndex=initial.blocks.findIndex(b=>b.id===effective.id);
 const selectedLabel=block.type==="table"?"Cell "+((effective.row??0)+1)+", "+((effective.col??0)+1):block.type==="equation"?(effective.field==="numerator"?"Numerator":effective.field==="denominator"?"Denominator":"Equation"):block.type==="image"?"Image caption":bodyLabel+" · "+labels[block.style];
 const maxLength=block.type==="image"?500:block.type==="equation"?1000:block.type==="table"?2000:MAX_RICH_TEXT;
 let numbering=0;
 return <div className="rich-editor" data-revision={revision}>
  <style>{css}</style>
  <div className="rich-toolbar" role="group" aria-label="Document tools">
   <button type="button" onClick={()=>addBlock(makeText())} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>+ Text</button>
   <button type="button" onClick={()=>addBlock({id:newId(),type:"table",header:true,rows:[["",""],["",""]]})} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>+ Table</button>
   <button type="button" onClick={()=>addBlock({id:newId(),type:"equation",mode:"linear",expression:"",numerator:"",denominator:""})} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>+ Equation</button>
   <button type="button" onClick={()=>fileRef.current?.click()} disabled={imageBusy||initial.blocks.length>=MAX_RICH_BLOCKS||initial.blocks.filter(b=>b.type==="image").length>=MAX_RICH_IMAGES}>{imageBusy?"Preparing…":"+ Image"}</button>
   <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{display:"none"}} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void importImage(file);}}/>
   <button type="button" aria-label="Undo document change" disabled={!history.current.undo.length} onClick={()=>undo()}>↶</button>
   <button type="button" aria-label="Redo document change" disabled={!history.current.redo.length} onClick={()=>undo(true)}>↷</button>
  </div>
  {message&&<div className="rich-status" role="status">{message}</div>}
  <div className="rich-layout">
   <div className="rich-controls">
    <div className="rich-section-head"><strong>Editing {activeIndex+1} of {initial.blocks.length}</strong><div className="rich-order"><button type="button" aria-label="Move block up" disabled={activeIndex===0} onClick={()=>changeOrder(-1)}>↑</button><button type="button" aria-label="Move block down" disabled={activeIndex===initial.blocks.length-1} onClick={()=>changeOrder(1)}>↓</button><button type="button" onClick={removeBlock}>Remove</button></div></div>
    {block.type==="text"&&<div className="rich-format" role="group" aria-label="Text formatting">
     <select aria-label="Paragraph style" value={block.style} onChange={e=>updateBlock(block.id,b=>b.type==="text"?{...b,style:e.target.value as TextStyle}:b)}>{TEXT_STYLES.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select>
     <select aria-label="Text alignment" value={block.align} onChange={e=>updateBlock(block.id,b=>b.type==="text"?{...b,align:e.target.value as RichAlign}:b)}>{ALIGNMENTS.map(a=><option key={a} value={a}>{a[0].toUpperCase()+a.slice(1)}</option>)}</select>
     {markButtons.map(m=><button key={m.mark} type="button" title={m.title} aria-label={m.title} aria-pressed={currentMarks.includes(m.mark)} className={currentMarks.includes(m.mark)?"rich-active":""} onPointerDown={e=>e.preventDefault()} onClick={()=>format(m.mark)}>{m.label}</button>)}
    </div>}
    {block.type==="table"&&<div className="rich-format"><button type="button" disabled={block.rows.length>=MAX_TABLE_ROWS} onClick={()=>tableResize("row")}>+ Row</button><button type="button" disabled={block.rows[0].length>=MAX_TABLE_COLS} onClick={()=>tableResize("column")}>+ Column</button><button type="button" disabled={block.rows.length===1} onClick={()=>tableResize("row",true)}>− Row</button><button type="button" disabled={block.rows[0].length===1} onClick={()=>tableResize("column",true)}>− Column</button><button type="button" aria-pressed={block.header} className={block.header?"rich-active":""} onClick={()=>updateBlock(block.id,b=>b.type==="table"?{...b,header:!b.header}:b)}>Header row</button></div>}
    {block.type==="equation"&&<div className="rich-format"><button type="button" className={block.mode==="linear"?"rich-active":""} onClick={()=>{updateBlock(block.id,b=>b.type==="equation"?{...b,mode:"linear"}:b);choose({id:block.id,field:"expression"});}}>Linear</button><button type="button" className={block.mode==="fraction"?"rich-active":""} onClick={()=>{updateBlock(block.id,b=>b.type==="equation"?{...b,mode:"fraction"}:b);choose({id:block.id,field:"numerator"});}}>Fraction</button>{block.mode==="fraction"&&<><button type="button" className={effective.field==="numerator"?"rich-active":""} onClick={()=>choose({id:block.id,field:"numerator"})}>Numerator</button><button type="button" className={effective.field==="denominator"?"rich-active":""} onClick={()=>choose({id:block.id,field:"denominator"})}>Denominator</button></>}{mathSymbols.map(s=><button type="button" key={s} onPointerDown={e=>e.preventDefault()} onClick={()=>mathInsert(s)}>{s}</button>)}</div>}
    <WakDocumentEditor wakEnabled={wakEnabled} onWakToggle={onWakToggle} title={title} body={value} bodyLabel={selectedLabel} bodyIdentity={targetKey(effective)} bodyRows={block.type==="text"?9:4} bodyMaxLength={maxLength} onTitleChange={onTitleChange} onBodyChange={editText} onBodySelection={setSelection} onBodyUndo={()=>undo()} onBodyRedo={()=>undo(true)} bodyInsert={insert}/>
   </div>
   <div className="rich-preview" aria-label="Document content preview">
    <div className="rich-preview-title">{title||"Untitled document"}</div>
    {initial.blocks.map(b=>{
     const selected=b.id===effective.id;
     if(b.type==="text"){
      if(b.style==="numbered")numbering++;else numbering=0;
      return <div key={b.id} className={"rich-preview-block rich-style-"+b.style+(selected?" rich-preview-active":"")} role="button" tabIndex={0} onClick={()=>choose({id:b.id})} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose({id:b.id});}}} style={{textAlign:b.align}}>
       {b.style==="bullet"?"• ":b.style==="numbered"?numbering+". ":""}{b.runs.map((r,i)=><StyledRun key={i} text={r.text} marks={r.marks}/>)}{!richRunText(b.runs)&&<span className="rich-placeholder">Type text…</span>}
      </div>;
     }
     numbering=0;
     if(b.type==="table")return <div key={b.id} className={"rich-preview-block rich-table-wrap"+(selected?" rich-preview-active":"")}><table><tbody>{b.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=>{const Cell=b.header&&i===0?"th":"td";return <Cell key={j}><button type="button" aria-label={`Edit row ${i+1}, column ${j+1}`} className={selected&&effective.row===i&&effective.col===j?"rich-cell-active":""} onClick={()=>choose({id:b.id,row:i,col:j})}>{cell||" "}</button></Cell>;})}</tr>)}</tbody></table></div>;
     if(b.type==="equation")return <button type="button" key={b.id} className={"rich-preview-block rich-equation"+(selected?" rich-preview-active":"")} onClick={()=>choose(initialTarget(b))}>{b.mode==="fraction"?<span className="rich-fraction"><span>{b.numerator||"□"}</span><span>{b.denominator||"□"}</span></span>:b.expression||"Equation"}</button>;
     return <button type="button" key={b.id} className={"rich-preview-block rich-image"+(selected?" rich-preview-active":"")} onClick={()=>choose({id:b.id})}><img src={b.data} alt={b.caption||"Document illustration"}/>{b.caption&&<span>{b.caption}</span>}</button>;
    })}
   </div>
  </div>
 </div>;
}
const css=`
.rich-editor{min-width:0}
.rich-toolbar,.rich-format,.rich-order{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.rich-toolbar{position:sticky;top:0;z-index:4;background:var(--surface,#fff);padding:5px 0;border-bottom:1px solid var(--border,#d4dae3);margin-bottom:8px}
.rich-toolbar button,.rich-format button,.rich-order button{padding:6px 8px!important;min-height:32px}
.rich-format{margin:8px 0}.rich-format select{width:auto;min-height:32px;padding:5px!important;font-size:12px!important}
.rich-format .rich-active{border-color:var(--primary-color,#8a38cb)!important;background:color-mix(in srgb,var(--primary-color,#8a38cb) 15%,var(--surface,#fff))!important}
.rich-layout{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:10px;align-items:start}
.rich-controls,.rich-preview{min-width:0}.rich-section-head{display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:12px}
.rich-preview{border:1px solid #cdd2db;background:#fff;color:#141c26;border-radius:9px;padding:10px;min-height:250px;font-family:Arial,"Noto Sans",sans-serif;line-height:1.5;overflow:hidden}
.rich-preview-title{font-size:18px;font-weight:700;text-align:center;padding:5px 0 10px;border-bottom:1px solid #d4d9df;overflow-wrap:anywhere}
.rich-preview-block{display:block;padding:7px 5px;border:1px solid transparent;border-radius:4px;min-height:28px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.45;cursor:pointer;width:100%;text-align:left;background:#fff!important;color:#18212d!important;font-weight:400!important}
.rich-preview-active{border-color:var(--primary-color,#8a38cb)!important;background:#faf8ff!important}
.rich-style-heading1{font-size:20px;font-weight:700!important}.rich-style-heading2{font-size:17px;font-weight:700!important}.rich-style-heading3{font-size:15px;font-weight:700!important}
.rich-placeholder{color:#8993a0;font-style:italic}.rich-table-wrap{overflow:auto}
.rich-table-wrap table{border-collapse:collapse;table-layout:fixed;width:100%}
.rich-table-wrap th,.rich-table-wrap td{border:1px solid #aeb5be;min-width:40px}
.rich-table-wrap th{background:#eceff3}
.rich-table-wrap button{width:100%;min-height:34px;background:transparent!important;border:0!important;border-radius:0!important;white-space:pre-wrap;overflow-wrap:anywhere;color:#18212d!important;text-align:left;font-weight:inherit!important}
.rich-table-wrap .rich-cell-active{outline:2px solid var(--primary-color,#8a38cb);outline-offset:-2px}
.rich-equation{text-align:center;font-family:"Cambria Math","Noto Sans",serif;font-size:16px}
.rich-fraction{display:inline-flex;flex-direction:column;text-align:center;align-items:stretch;min-width:30px;max-width:100%}.rich-fraction span{padding:2px 5px;overflow-wrap:anywhere}.rich-fraction span:first-child{border-bottom:1px solid currentColor}
.rich-image{text-align:center}.rich-image img{display:block;width:auto;max-width:100%;max-height:240px;object-fit:contain;margin:auto}.rich-image span{font-size:11px}
.rich-status{font-size:12px;padding:6px;color:var(--text,#172033);background:var(--surface-2,#eee);border-radius:6px;margin:5px 0}
@media(max-width:720px){.rich-layout{grid-template-columns:1fr}.rich-preview{min-height:140px}.rich-toolbar{position:static}}
`;
