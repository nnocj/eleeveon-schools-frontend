"use client";
import React,{useMemo,useState} from "react";
import {createEducationalDrawing,DEFAULT_CHART_DATA,EDUCATIONAL_LABELS,EDUCATIONAL_PRESETS,parseChartData,parseCoordinateData,type EducationalPreset} from "../../../lib/documents/educational-diagrams";
import {drawingSvgDataUrl} from "../../../lib/documents/drawing-render";
import type {RichDrawingBlock} from "../../../lib/documents/rich-document";
export default function EducationalDiagramPicker({onInsert,onClose}:{onInsert:(b:RichDrawingBlock)=>void;onClose:()=>void}){
 const [preset,setPreset]=useState<EducationalPreset>("coordinates"),[chart,setChart]=useState(DEFAULT_CHART_DATA),[points,setPoints]=useState("");
 const result=useMemo(()=>{try{
  const drawing=createEducationalDrawing("diagram-preview",preset,{...(preset==="bar_chart"||preset==="line_chart"?{chart:parseChartData(chart)}:{}),...(preset==="coordinates"?{points:parseCoordinateData(points)}:{})});
  return {drawing,error:""};
 }catch(e){return {drawing:undefined,error:e instanceof Error?e.message:"Could not generate diagram."};}},[preset,chart,points]);
 const isChart=preset==="bar_chart"||preset==="line_chart";
 return <section aria-label="Educational diagram templates" style={{border:"1px solid var(--border,#d4dae3)",borderRadius:8,padding:10,display:"grid",gap:8,marginBottom:8}}>
  <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
   <strong style={{flex:1}}>Educational diagrams</strong>
   <button type="button" onClick={onClose}>Close</button>
  </div>
  <label>Diagram<select value={preset} onChange={e=>setPreset(e.target.value as EducationalPreset)} style={{display:"block",width:"100%",minWidth:0,marginTop:4}}>{EDUCATIONAL_PRESETS.map(k=><option key={k} value={k}>{EDUCATIONAL_LABELS[k]}</option>)}</select></label>
  {isChart&&<label>Data — one label, value per line (2–6 rows)<textarea value={chart} onChange={e=>setChart(e.target.value)} rows={6} maxLength={500} style={{display:"block",width:"100%",boxSizing:"border-box",marginTop:4}}/></label>}
  {preset==="coordinates"&&<label>Optional points — x, y per line (up to 4 pairs)<textarea value={points} onChange={e=>setPoints(e.target.value)} rows={3} maxLength={150} placeholder={"-2, 1\n2, -1"} style={{display:"block",width:"100%",boxSizing:"border-box",marginTop:4}}/></label>}
  {result.error&&<small role="alert">{result.error}</small>}
  {result.drawing&&<img src={drawingSvgDataUrl(result.drawing)} alt={EDUCATIONAL_LABELS[preset]} style={{display:"block",width:"100%",maxWidth:520,background:"white",border:"1px solid var(--border,#d4dae3)",borderRadius:5}}/>}
  <button type="button" disabled={!result.drawing} onClick={()=>{if(result.drawing)onInsert({...result.drawing,id:crypto.randomUUID()});}}>Insert editable diagram</button>
 </section>;
}
