"use client";
import React,{useEffect,useRef,useState} from "react";
import {QUESTION_FILE_ACCEPT,readQuestionFile,withQuestionDelimiter,type QuestionFileSource} from "../../../lib/documents/question-file-import";
import {IMPORT_FIELDS,IMPORT_FIELD_LABELS,columnName,tableWidth,suggestQuestionColumns,mapQuestionTable,QUESTION_IMPORT_TEMPLATE,type QuestionColumnMap,type ImportField,type ImportTable,type Delimiter} from "../../../lib/documents/question-import-table";
import {MAX_PASTE_CHARACTERS,recognizeQuestionPaste,type PasteResult} from "../../../lib/documents/question-paste";

type Props={onChanged:()=>void;onReview:(result:PasteResult)=>void};
const err=(e:unknown)=>e instanceof Error?e.message:"Could not read this file.";
function saveTemplate(){
 const url=URL.createObjectURL(new Blob(["\uFEFF",QUESTION_IMPORT_TEMPLATE],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a");a.href=url;a.download="Eleeveon-question-import-template.csv";a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function QuestionFileImportPanel({onChanged,onReview}:Props){
 const [source,setSource]=useState<QuestionFileSource|null>(null),[dataset,setDataset]=useState("text"),[header,setHeader]=useState(0),[mapping,setMapping]=useState<QuestionColumnMap>({}),[start,setStart]=useState("2"),[end,setEnd]=useState("2"),[text,setText]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[allRows,setAllRows]=useState(false);
 const alive=useRef(true),generation=useRef(0);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;generation.current++;};},[]);
 const table=source?.tables.find(t=>t.id===dataset),width=table?tableWidth(table):0,headers=table&&header>=0?table.rows[header]?.cells??[]:[];
 const from=Number(start)-1,to=Number(end)-1,validRange=!!table&&start.trim()!==""&&end.trim()!==""&&Number.isInteger(from)&&Number.isInteger(to)&&from>header&&from>=0&&to>=from&&to<table.rows.length;
 const mappedIndices=Object.values(mapping),duplicate=new Set(mappedIndices).size!==mappedIndices.length;
 const displayRows=table?table.rows.slice(0,allRows?table.rows.length:8):[];
 function resetTable(t:ImportTable|undefined){
  const h=t?.rows.length?0:-1;setHeader(h);setMapping(h>=0?suggestQuestionColumns(t!.rows[h].cells):{});setStart(String(h+2));setEnd(String(t?.rows.length??0));setAllRows(false);
 }
 function activate(next:QuestionFileSource){
  setSource(next);setText(next.text);
  const id=next.kind==="text"||(next.kind==="word"&&next.text.trim())?"text":next.tables[0]?.id??"";
  setDataset(id);resetTable(next.tables.find(t=>t.id===id));
  if(next.kind==="delimited"&&!next.tables.length)setError("Could not read the detected delimiter. Choose the correct delimiter or fix the original file.");
 }
 async function choose(file:File){
  const token=++generation.current;setBusy(true);setError("");onChanged();
  setSource(null);setText("");setDataset("");resetTable(undefined);
  try{const next=await readQuestionFile(file);if(alive.current&&generation.current===token)activate(next);}
  catch(e){if(alive.current&&generation.current===token)setError(err(e));}
  finally{if(alive.current&&generation.current===token)setBusy(false);}
 }
 function switchDataset(value:string){setDataset(value);resetTable(source?.tables.find(t=>t.id===value));setError("");onChanged();}
 function switchDelimiter(value:Delimiter){
  if(!source)return;onChanged();setError("");
  try{const next=withQuestionDelimiter(source,value);setSource(next);setDataset(next.tables[0]?.id??"");resetTable(next.tables[0]);}
  catch(e){setSource({...source,delimiter:value,tables:[]});setDataset("");resetTable(undefined);setError(err(e));}
 }
 function setHeaderRow(h:number){setHeader(h);setMapping(h>=0?suggestQuestionColumns(table?.rows[h]?.cells??[]):{});setStart(String(h+2));setEnd(String(table?.rows.length??0));setError("");onChanged();}
 function mapField(field:ImportField,value:string){setMapping(previous=>{const next={...previous};if(value==="")delete next[field];else next[field]=Number(value);return next;});setError("");onChanged();}
 function review(){
  if(!source||busy)return;
  try{
   const result=dataset==="text"?recognizeQuestionPaste(text):table&&validRange?mapQuestionTable(table,mapping,from,to):null;
   if(!result)throw Error("Choose a worksheet/table and a valid data row range.");
   // The warnings go into the persisted review screen, not just the file
   // chooser. They are explicitly excluded from student prompt generation.
   const issues=source.warnings.map(reason=>({line:0,text:"",reason}));
   onReview({...result,unassigned:[...issues,...result.unassigned]});setError("");
  }catch(e){setError(err(e));}
 }
 return <div className="question-file-import" aria-label="Import question file">
  <style>{css}</style>
  <div className="question-toolbar"><label className="question-file-picker">Choose file<input type="file" accept={QUESTION_FILE_ACCEPT} disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void choose(file);}}/></label><button type="button" onClick={saveTemplate}>Download CSV template</button></div>
  <small className="question-muted">DOCX, XLSX, CSV, TSV or TXT · up to 5 MB. Files stay on this device. Word layout and images are not imported; basic formatting is kept for unchanged mapped table question prompts.</small>
  {busy&&<div role="status" className="question-status">Reading local file…</div>}
  {error&&<div className="question-status" role="alert">{error}</div>}
  {source&&!busy&&<>
   <div className="question-toolbar"><strong className="question-file-name">{source.name}</strong>{source.kind==="delimited"&&<label>Delimiter<select value={source.delimiter??","} onChange={e=>switchDelimiter(e.target.value as Delimiter)}><option value=",">Comma</option><option value=";">Semicolon</option><option value={"\t"}>Tab</option></select></label>}</div>
   {!!source.warnings.length&&<details open><summary>Source notes ({source.warnings.length})</summary><ul>{source.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
   {source.kind==="delimited"&&<details><summary>Original delimited text</summary><pre className="question-file-original">{source.text}</pre></details>}
   {(source.kind==="word"||source.tables.length>0)&&<label>Source<select value={dataset} onChange={e=>switchDataset(e.target.value)}>{source.kind==="word"&&source.text.trim()&&<option value="text">Word paragraphs</option>}{source.tables.map(t=><option key={t.id} value={t.id}>{t.name} · {t.rows.length} rows</option>)}{!source.tables.length&&!source.text.trim()&&<option value="">No usable source</option>}</select></label>}
   {dataset==="text"&&(source.kind==="word"||source.kind==="text")&&<>
    <label>Extracted text<textarea rows={7} value={text} onChange={e=>{setText(e.target.value);onChanged();setError("");}}/></label>
    {text.length>MAX_PASTE_CHARACTERS&&<p className="question-muted">Recognition accepts up to 64,000 characters. Edit a smaller batch here or split the original file. No text has been truncated.</p>}
    <button type="button" className="docs-primary" disabled={!text.trim()||text.length>MAX_PASTE_CHARACTERS} onClick={review}>Review imported questions</button>
   </>}
   {table&&<>
    <div className="question-import-meta"><label>Header row<select value={header} onChange={e=>setHeaderRow(Number(e.target.value))}><option value={-1}>No header row</option>{table.rows.map((r,i)=><option value={i} key={i}>Source row {r.line}{r.cells[0]?" — "+r.cells[0].slice(0,50):""}</option>)}</select></label><label>From row position<input type="number" min={header+2} max={table.rows.length} value={start} onChange={e=>{setStart(e.target.value);onChanged();}}/></label><label>To row position<input type="number" min={header+2} max={table.rows.length} value={end} onChange={e=>{setEnd(e.target.value);onChanged();}}/></label></div>
    <small className="question-muted">{validRange?"Selected source rows "+table.rows[from].line+"–"+table.rows[to].line+" ("+(to-from+1)+" positions).":"Choose data positions after the header row."} At most 100 questions per review. Rows outside this range stay in the original file.</small>
    <div className="question-toolbar"><strong>Map columns</strong><button type="button" onClick={()=>{setMapping(header>=0?suggestQuestionColumns(headers):{});setError("");onChanged();}}>Suggest from headers</button><button type="button" onClick={()=>{setMapping({});onChanged();}}>Clear mapping</button></div>
    <div className="question-import-map">{IMPORT_FIELDS.map(f=><label key={f}>{IMPORT_FIELD_LABELS[f]}{f==="prompt"?" *":""}<select value={mapping[f]??""} onChange={e=>mapField(f,e.target.value)}><option value="">Not mapped</option>{Array.from({length:width},(_,i)=><option key={i} value={i} disabled={Object.entries(mapping).some(([field,col])=>field!==f&&col===i)}>{columnName(i)}{headers[i]?" — "+headers[i]:""}</option>)}</select></label>)}</div>
    {duplicate&&<p role="alert">Map each source column only once.</p>}
    <details open><summary>Source table preview · {table.rows.length} rows</summary>
     <div className="question-import-table" tabIndex={0} aria-label="Scrollable imported data table"><table><thead><tr><th>Source row</th>{Array.from({length:width},(_,i)=><th key={i}>{columnName(i)}{headers[i]?" · "+headers[i]:""}</th>)}</tr></thead><tbody>{displayRows.map((r,i)=><tr key={i} className={i===header?"import-header-row":validRange&&i>=from&&i<=to?"import-selected-row":""}><th>{r.line}</th>{Array.from({length:width},(_,j)=><td key={j}>{r.cells[j]??""}</td>)}</tr>)}</tbody></table></div>
     {table.rows.length>8&&<button type="button" onClick={()=>setAllRows(v=>!v)}>{allRows?"Show first eight rows":"Show all source rows"}</button>}
    </details>
    {!!table.warnings.length&&<details><summary>Worksheet / table notes ({table.warnings.length})</summary><ul>{table.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
    <button type="button" className="docs-primary" disabled={!validRange||mapping.prompt===undefined||duplicate} onClick={review}>Review imported questions</button>
   </>}
   {!table&&dataset!=="text"&&<p className="question-muted">No importable table is selected. Choose a different source or delimiter.</p>}
  </>}
 </div>;
}
const css=`
.question-file-import{min-width:0}.question-file-picker{flex:1;min-width:0;margin:0!important}.question-file-picker input{width:100%!important}.question-file-name{overflow-wrap:anywhere;min-width:0}.question-file-original{max-height:180px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}.question-import-meta,.question-import-map{display:grid;gap:7px;grid-template-columns:repeat(3,minmax(0,1fr))}.question-import-map label{min-width:0;margin:0!important;font-size:12px}.question-import-map select{width:100%;min-width:0}.question-import-table{max-height:270px;max-width:100%;overflow:auto;margin:8px 0;border:1px solid var(--border,#d4dae3);border-radius:6px}.question-import-table table{border-collapse:collapse;width:max-content;min-width:100%;font-size:12px;text-align:left}.question-import-table th,.question-import-table td{border:1px solid var(--border,#d4dae3);padding:6px;min-width:75px;max-width:220px;white-space:pre-wrap;overflow-wrap:anywhere;vertical-align:top}.question-import-table thead th{position:sticky;top:0;background:var(--surface,#fff);z-index:1}.import-header-row{font-weight:600}.import-selected-row{background:color-mix(in srgb,var(--primary-color,#8a38cb) 8%,var(--surface,#fff))}@media(max-width:820px){.question-import-meta,.question-import-map{grid-template-columns:repeat(2,minmax(0,1fr))}.question-import-meta label:first-child{grid-column:1/-1}}
`;
