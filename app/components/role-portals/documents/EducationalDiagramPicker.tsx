"use client";
import React,{useMemo,useState} from "react";
import {createEducationalDrawing,DEFAULT_CHART_DATA,EDUCATIONAL_LABELS,EDUCATIONAL_GROUPS,parseChartData,parseCoordinateData,type EducationalPreset,type EducationalOptions} from "../../../lib/documents/educational-diagrams";
import {drawingSvgDataUrl} from "../../../lib/documents/drawing-render";
import type {RichDrawingBlock} from "../../../lib/documents/rich-document";
export default function EducationalDiagramPicker({onInsert}:{onInsert:(b:RichDrawingBlock)=>boolean|void}){
 const [preset,setPreset]=useState<EducationalPreset>("coordinates"),[chart,setChart]=useState(DEFAULT_CHART_DATA),[points,setPoints]=useState(""),[showValues,setShowValues]=useState(false),[caption,setCaption]=useState("");
 const [hour,setHour]=useState("10"),[minute,setMinute]=useState("10"),[hands,setHands]=useState(true),[digital,setDigital]=useState(false);
 const [degrees,setDegrees]=useState("60"),[showDegrees,setShowDegrees]=useState(false);
 const [parts,setParts]=useState("8"),[shaded,setShaded]=useState("3"),[showFraction,setShowFraction]=useState(false);
 const [sets,setSets]=useState<2|3>(2),[labels,setLabels]=useState(["A","B","C"]);
 const [columns,setColumns]=useState("12"),[rows,setRows]=useState("8"),[insertError,setInsertError]=useState("");
 const number=(v:string)=>v.trim()?Number(v):NaN;
 const isChart=preset==="bar_chart"||preset==="line_chart";
 const result=useMemo(()=>{try{
  const options:EducationalOptions={};
  if(isChart){options.chart=parseChartData(chart);options.showValues=showValues;}
  if(preset==="coordinates")options.points=parseCoordinateData(points);
  if(preset==="clock")options.clock={hour:number(hour),minute:number(minute),hands,digital};
  if(preset==="angle")options.angle={degrees:number(degrees),showDegrees};
  if(preset==="fraction_strip")options.fraction={parts:number(parts),shaded:number(shaded),showFraction};
  if(preset==="venn")options.venn={sets,labels};
  if(preset==="grid")options.grid={columns:number(columns),rows:number(rows)};
  const drawing=createEducationalDrawing("diagram-preview",preset,options);
  return {drawing,error:""};
 }catch(e){return {drawing:undefined,error:e instanceof Error?e.message:"Could not generate diagram."};}},[preset,isChart,chart,points,showValues,hour,minute,hands,digital,degrees,showDegrees,parts,shaded,showFraction,sets,labels,columns,rows]);
 const numeric=(label:string,value:string,set:(v:string)=>void,min:number,max:number,disabled=false)=><label>{label}<input type="number" step={1} min={min} max={max} disabled={disabled} value={value} onChange={e=>set(e.target.value)}/></label>;
 return <section className="edu-diagram-picker" aria-label="Educational diagram templates">
 <style>{`
 .edu-diagram-picker{display:grid;gap:10px;min-width:0}.edu-diagram-picker .diagram-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.edu-diagram-picker label{display:grid;gap:4px;min-width:0;font-size:13px}.edu-diagram-picker :is(input,textarea,select){width:100%;box-sizing:border-box;min-width:0}.edu-diagram-picker .diagram-check{display:flex;align-items:center;gap:8px}.edu-diagram-picker .diagram-check input{width:auto}.edu-diagram-picker img{width:100%;max-width:560px;max-height:32vh;object-fit:contain;background:#fff;border:1px solid var(--card-border,var(--border,#d4dae3));border-radius:5px;justify-self:center}.edu-diagram-picker .diagram-error{color:var(--danger,#bf3030);font-size:12px}
 @media(max-width:480px){.edu-diagram-picker{gap:8px}.edu-diagram-picker :is(input,select,textarea){font-size:16px}.edu-diagram-picker img{max-height:28vh}}
 `}</style>
 <label>Diagram<select value={preset} onChange={e=>{setPreset(e.target.value as EducationalPreset);setInsertError("");}}>{EDUCATIONAL_GROUPS.map(g=><optgroup key={g.label} label={g.label}>{g.presets.map(k=><option key={k} value={k}>{EDUCATIONAL_LABELS[k]}</option>)}</optgroup>)}</select></label>
 {isChart&&<><label>Data (label, number per line)<textarea value={chart} onChange={e=>setChart(e.target.value)} rows={4} maxLength={500}/></label><label className="diagram-check"><input type="checkbox" checked={showValues} onChange={e=>setShowValues(e.target.checked)}/> Show values on chart</label></>}
 {preset==="coordinates"&&<label>Optional points (up to 4 x, y pairs)<textarea value={points} onChange={e=>setPoints(e.target.value)} rows={3} maxLength={150} placeholder={"-2, 1\n2, -1"}/></label>}
 {preset==="clock"&&<><div className="diagram-fields">{numeric("Hour",hour,setHour,1,12,!hands)}{numeric("Minute",minute,setMinute,0,59,!hands)}</div><label className="diagram-check"><input type="checkbox" checked={hands} onChange={e=>setHands(e.target.checked)}/> Show hands</label><label className="diagram-check"><input type="checkbox" checked={digital&&hands} disabled={!hands} onChange={e=>setDigital(e.target.checked)}/> Show digital time</label></>}
 {preset==="angle"&&<>{numeric("Angle in degrees",degrees,setDegrees,5,175)}<label className="diagram-check"><input type="checkbox" checked={showDegrees} onChange={e=>setShowDegrees(e.target.checked)}/> Show angle measurement</label></>}
 {preset==="fraction_strip"&&<><div className="diagram-fields">{numeric("Equal parts",parts,setParts,2,12)}{numeric("Shaded parts",shaded,setShaded,0,Math.max(0,Number(parts)))}</div><label className="diagram-check"><input type="checkbox" checked={showFraction} onChange={e=>setShowFraction(e.target.checked)}/> Show fraction</label></>}
 {preset==="venn"&&<><label>Sets<select value={sets} onChange={e=>setSets(Number(e.target.value) as 2|3)}><option value={2}>Two sets</option><option value={3}>Three sets</option></select></label><div className="diagram-fields">{labels.slice(0,sets).map((v,i)=><label key={i}>Set {i+1}<input value={v} maxLength={18} onChange={e=>setLabels(old=>old.map((s,j)=>i===j?e.target.value:s))}/></label>)}</div></>}
 {preset==="grid"&&<div className="diagram-fields">{numeric("Columns",columns,setColumns,2,20)}{numeric("Rows",rows,setRows,2,16)}</div>}
 <label>Caption (optional)<input value={caption} maxLength={500} onChange={e=>setCaption(e.target.value)}/></label>
 {(result.error||insertError)&&<small className="diagram-error" role="alert">{result.error||insertError}</small>}
 {result.drawing&&<img src={drawingSvgDataUrl(result.drawing)} alt={EDUCATIONAL_LABELS[preset]}/>}
 <button type="button" disabled={!result.drawing} onClick={()=>{if(result.drawing){const ok=onInsert({...result.drawing,id:crypto.randomUUID(),caption:caption.trim()});if(ok===false)setInsertError("The document cannot accept another illustration or is too large.");}}}>Insert editable diagram</button>
 </section>;
}
