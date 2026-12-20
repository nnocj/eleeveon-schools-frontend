"use client";
import React,{useMemo,useState} from "react";
import {MAX_TABLE_ROWS,MAX_TABLE_COLS,type RichTableBlock} from "../../../lib/documents/rich-document";
import {changeTableAxis,documentTableTsv,parseDocumentTableText,pasteDocumentTable,resizeDocumentTable,transposeDocumentTable,type TableAxis,type TableCell} from "../../../lib/documents/table-tools";
import type {Delimiter} from "../../../lib/documents/question-import-table";
type Props={initial:RichTableBlock;initialCell:TableCell;creating:boolean;initialPaste?:string;onApply:(table:RichTableBlock,cell:TableCell)=>boolean};
export default function TableDesigner({initial,initialCell,creating,initialPaste,onApply}:Props){
 const [table,setTable]=useState(initial),[cell,setCell]=useState(initialCell),[nRows,setNRows]=useState(String(initial.rows.length)),[nCols,setNCols]=useState(String(initial.rows[0].length)),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [pasteOpen,setPasteOpen]=useState(!!initialPaste),[raw,setRaw]=useState(initialPaste??""),[delimiter,setDelimiter]=useState<Delimiter>("\t"),[replace,setReplace]=useState(false),[approve,setApprove]=useState(false),[axis,setAxis]=useState<TableAxis>("row");
 const [copyText,setCopyText]=useState<string|null>(null);
 function change(next:RichTableBlock,at:TableCell=cell){setTable(next);setCell({row:Math.min(at.row,next.rows.length-1),col:Math.min(at.col,next.rows[0].length-1)});setNRows(String(next.rows.length));setNCols(String(next.rows[0].length));setApprove(false);setError("");setNotice("");setCopyText(null);}
 function act(work:()=>void){try{work();setError("");}catch(e){setError(e instanceof Error?e.message:"Could not edit the table.");}}
 const preview=useMemo(()=>{if(!pasteOpen||!raw)return null;try{
  const rows=parseDocumentTableText(raw,delimiter);
  if(replace){const overwritten=table.rows.flat().filter(v=>v!=="").length;return {table:{...table,rows},overwritten,dimensions:[rows.length,rows[0].length],error:""};}
  const result=pasteDocumentTable(table,cell,rows);return {...result,dimensions:[rows.length,rows[0].length],error:""};
 }catch(e){return {table:null,overwritten:0,dimensions:[0,0],error:e instanceof Error?e.message:"Invalid table data."};}},[pasteOpen,raw,delimiter,replace,table,cell]);
 const index=axis==="row"?cell.row:cell.col,count=axis==="row"?table.rows.length:table.rows[0].length,max=axis==="row"?MAX_TABLE_ROWS:MAX_TABLE_COLS;
 function axisAction(action:Parameters<typeof changeTableAxis>[3]){act(()=>{const result=changeTableAxis(table,cell,axis,action);change(result.table,result.cell);});}
 function edit(row:number,col:number,value:string){setCell({row,col});setTable(t=>({...t,rows:t.rows.map((r,i)=>i===row?r.map((v,j)=>j===col?value:v):r)}));setApprove(false);setError("");setCopyText(null);}
 async function copy(){const text=documentTableTsv(table);try{await navigator.clipboard.writeText(text);setNotice("Table copied.");}catch{setCopyText(text);setNotice("Select and copy the text below.");}}
 return <section className="doc-table-designer" aria-label="Document table tools">
 <style>{`
 .doc-table-designer{display:grid;gap:9px;min-width:0}.doc-table-designer .dt-line{display:flex;gap:6px;flex-wrap:wrap;align-items:end}.doc-table-designer label{display:grid;gap:4px;font-size:12px;min-width:0}.doc-table-designer .dt-line label{flex:1 1 85px}.doc-table-designer .dt-check{display:flex;align-items:center;gap:6px}.doc-table-designer .dt-check input{width:auto!important}.doc-table-designer :is(input,textarea,select){box-sizing:border-box;min-width:0;width:100%}.doc-table-designer .dt-grid{overflow:auto;max-height:35vh;border:1px solid var(--card-border,var(--border,#aeb5be));border-radius:6px}.doc-table-designer table{border-collapse:collapse;table-layout:fixed;min-width:100%;width:max-content}.doc-table-designer :is(td,th){border:1px solid var(--card-border,var(--border,#aeb5be));padding:2px;vertical-align:top}.doc-table-designer th{font-size:11px;background:var(--surface-muted,var(--surface,#e9edf3));font-weight:600}.doc-table-designer td{width:115px;min-width:115px}.doc-table-designer td textarea{display:block;width:115px!important;min-height:46px;resize:vertical;border:0!important;border-radius:0!important;padding:5px!important;font-size:13px}.doc-table-designer td[data-header=true] textarea{font-weight:700!important}.doc-table-designer td[data-selected=true]{outline:2px solid var(--primary-color,#8a38cb);outline-offset:-2px}.doc-table-designer .dt-actions{display:flex;gap:5px;flex-wrap:wrap}.doc-table-designer .dt-paste{display:grid;gap:6px;border:1px solid var(--card-border,var(--border,#aeb5be));border-radius:6px;padding:8px}.doc-table-designer .dt-error{color:var(--danger,#bf3030)}.doc-table-designer .dt-preview{overflow:auto;max-height:140px}.doc-table-designer .dt-preview td{padding:4px;white-space:pre-wrap;overflow-wrap:anywhere}.doc-table-designer .dt-foot{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}@media(max-width:640px){.doc-table-designer td textarea{font-size:16px}.doc-table-designer .dt-grid{max-height:29vh}.doc-table-designer .dt-line label{flex:1 1 75px}}
 `}</style>
 <div className="dt-line">
 <label>Rows<input type="number" min={1} max={MAX_TABLE_ROWS} step={1} value={nRows} onChange={e=>setNRows(e.target.value)}/></label>
 <label>Columns<input type="number" min={1} max={MAX_TABLE_COLS} step={1} value={nCols} onChange={e=>setNCols(e.target.value)}/></label>
 <button type="button" onClick={()=>act(()=>change(resizeDocumentTable(table,Number(nRows),Number(nCols))))}>Resize</button>
 <label className="dt-check"><input type="checkbox" checked={table.header} onChange={e=>change({...table,header:e.target.checked})}/> Header row</label>
 </div>
 <div className="dt-grid" aria-label="Editable cell grid">
 <table><thead><tr><th scope="col">#</th>{table.rows[0].map((_,i)=><th scope="col" key={i}>{String.fromCharCode(65+i)}</th>)}</tr></thead><tbody>{table.rows.map((r,i)=><tr key={i}><th scope="row">{i+1}</th>{r.map((v,j)=><td key={j} data-header={table.header&&i===0} data-selected={cell.row===i&&cell.col===j}>
 <textarea rows={2} maxLength={2000} aria-label={"Row "+(i+1)+", column "+(j+1)} value={v} onFocus={()=>{setCell({row:i,col:j});setApprove(false);}} onChange={e=>edit(i,j,e.target.value)}/>
 </td>)}</tr>)}</tbody></table></div>
 <div className="dt-line"><label>Selected cell<input readOnly value={String.fromCharCode(65+cell.col)+(cell.row+1)}/></label><label>Arrange<select value={axis} onChange={e=>setAxis(e.target.value as TableAxis)}><option value="row">Row {cell.row+1}</option><option value="column">Column {String.fromCharCode(65+cell.col)}</option></select></label></div>
 <div className="dt-actions">
 <button type="button" disabled={count>=max} onClick={()=>axisAction("before")}>Insert before</button><button type="button" disabled={count>=max} onClick={()=>axisAction("after")}>Insert after</button>
 <button type="button" disabled={index===0} onClick={()=>axisAction("previous")}>{axis==="row"?"Move up":"Move left"}</button><button type="button" disabled={index===count-1} onClick={()=>axisAction("next")}>{axis==="row"?"Move down":"Move right"}</button>
 <button type="button" onClick={()=>axisAction("clear")}>Clear {axis}</button><button type="button" disabled={count<=1} onClick={()=>axisAction("delete")}>Delete {axis}</button>
 <button type="button" disabled={table.rows.length>MAX_TABLE_COLS} onClick={()=>act(()=>{change(transposeDocumentTable(table),{row:cell.col,col:cell.row});setNotice("Rows and columns swapped. Header styling is off.");})}>Transpose</button>
 </div>
 <div className="dt-actions"><button type="button" aria-expanded={pasteOpen} onClick={()=>{setPasteOpen(v=>!v);setApprove(false);}}>Paste data…</button><button type="button" onClick={()=>void copy()}>Copy table</button><button type="button" onClick={()=>{change(initial,initialCell);setRaw("");setPasteOpen(false);}}>Restore original</button></div>
 {pasteOpen&&<div className="dt-paste">
 <div className="dt-line"><label>Separator<select value={delimiter} onChange={e=>{setDelimiter(e.target.value as Delimiter);setApprove(false);}}><option value={"\t"}>Tabs (Excel)</option><option value=",">Comma (CSV)</option><option value=";">Semicolon</option></select></label><label>Paste into<select value={replace?"replace":"selected"} onChange={e=>{setReplace(e.target.value==="replace");setApprove(false);}}><option value="selected">Selected cell {String.fromCharCode(65+cell.col)}{cell.row+1}</option><option value="replace">Replace entire table</option></select></label></div>
 <label>Paste spreadsheet cells<textarea rows={3} maxLength={33000} value={raw} placeholder={"Name\tScore\nAma\t10"} onChange={e=>{setRaw(e.target.value);setApprove(false);}}/></label>
 {preview?.error?<small className="dt-error" role="alert">{preview.error}</small>:preview?.table&&<>
 <small>{preview.dimensions[0]} × {preview.dimensions[1]} pasted · result {preview.table.rows.length} × {preview.table.rows[0].length}</small>
 <div className="dt-preview" aria-label="Result of paste"><table><tbody>{preview.table.rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v||" "}</td>)}</tr>)}</tbody></table></div>
 {preview.overwritten>0&&<label className="dt-check"><input type="checkbox" checked={approve} onChange={e=>setApprove(e.target.checked)}/> Replace {preview.overwritten} filled cell{preview.overwritten===1?"":"s"}</label>}
 <button type="button" disabled={preview.overwritten>0&&!approve} onClick={()=>{if(preview.table){change(preview.table,replace?{row:0,col:0}:cell);setPasteOpen(false);setRaw("");setNotice("Data pasted into the draft.");}}}>Use pasted data</button></>}<button type="button" onClick={()=>{setRaw("");setPasteOpen(false);setApprove(false);}}>Cancel paste</button>
 </div>}
 {copyText!==null&&<textarea aria-label="Table text to copy" readOnly value={copyText} rows={3} onFocus={e=>e.currentTarget.select()}/>}
 {notice&&<small role="status">{notice}</small>}{error&&<small className="dt-error" role="alert">{error}</small>}
 <div className="dt-foot"><button type="button" disabled={pasteOpen&&!!raw} onClick={()=>act(()=>{if(!onApply(table,cell))throw Error("The table could not be saved. It may have changed elsewhere or exceeded the document limits.");})}>{creating?"Insert table":"Apply table changes"}</button></div>
 </section>;
}
