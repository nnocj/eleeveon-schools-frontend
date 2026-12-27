"use client";
import React,{useState,useEffect,useRef} from "react";
import {PAPER_SIZES,DEFAULT_NUMBERING,pageNumberText,pageDimensions,validatePageLayout,columnsFit,type PageLayout,type ColumnCount} from "../../../lib/documents/page-layout";

export default function PageLayoutEditor({value,defaults,sectionColumns,onChange,onClose,structured=false,focusSection="all"}:{focusSection?:string;value?:PageLayout;structured?:boolean;defaults:PageLayout;sectionColumns:ColumnCount[];onChange:(value:PageLayout|undefined)=>void;onClose:()=>void}){
 const [draft,setDraft]=useState<PageLayout>(()=>({...(value??defaults)}));
 const [message,setMessage]=useState("");
 const settingsRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{const control=settingsRef.current?.querySelector<HTMLElement>('[data-layout-field="'+focusSection+'"]');if(control){control.scrollIntoView({block:"nearest"});control.querySelector<HTMLElement>("input,select")?.focus({preventScroll:true});}},[focusSection]);
 const hasCover=draft.publication?.format!=="original"&&(draft.publication?.design?.placement==="cover"||(!draft.publication?.design&&["school_cover","bece","bece_combined","bece_objective","wassce","wassce_combined","wassce_objective","international","international_edexcel"].includes(draft.publication?.format??"")));
 const patch=(v:Partial<PageLayout>)=>{setDraft(d=>({...d,...v}));setMessage("");};
 const geometry=pageDimensions(draft);const numbering=draft.numbering??DEFAULT_NUMBERING;const numberPatch=(value:Partial<typeof numbering>)=>patch({numbering:{...numbering,...value}});
 let validation="";
 try{
  const next=validatePageLayout(draft);
  if(sectionColumns.some(n=>!columnsFit(next,n)))throw Error("An inserted section has too many columns for this paper.");
 }catch(e){validation=e instanceof Error?e.message:"Invalid page layout.";}
 function apply(reset=false){
  try{
   const next=validatePageLayout(reset?{...defaults,...(draft.publication?{publication:draft.publication}:{}),...(draft.footerPublication?{footerPublication:draft.footerPublication,bottom:Math.max(defaults.bottom,24)}:{}),...(draft.numbering?{numbering:DEFAULT_NUMBERING}:{})}:draft);
   if(sectionColumns.some(n=>!columnsFit(next,n)))throw Error("An inserted section has too many columns for this page. Reduce its columns or change the paper size and margins.");
   onChange(next);onClose();
  }catch(e){setMessage(e instanceof Error?e.message:"Invalid page layout.");}
 }
 return <section className="docs-page-layout" aria-label="Page layout">
  <style>{css}</style>

  <div className="docs-page-layout-grid">
   <div className="docs-page-settings" ref={settingsRef}>
    <div className="docs-layout-fields">
     <label data-layout-field="size">Paper size<select value={draft.paperSize} onChange={e=>patch({paperSize:e.target.value as PageLayout["paperSize"]})}>{PAPER_SIZES.map(p=><option key={p}>{p}</option>)}</select></label>
     <label data-layout-field="orientation">Orientation<select value={draft.orientation} onChange={e=>patch({orientation:e.target.value as PageLayout["orientation"]})}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
     <label data-layout-field="margins">Margins <select aria-label="Margin preset" value={draft.top===draft.right&&draft.top===draft.bottom&&draft.top===draft.left&&[12,18,25].includes(draft.top)?draft.top:"custom"} onChange={e=>{const n=Number(e.target.value);if(n)patch({top:n,right:n,bottom:n,left:n});}}><option value="12">Narrow (12 mm)</option><option value="18">Standard (18 mm)</option><option value="25">Wide (25 mm)</option><option value="custom" disabled>Custom</option></select></label>
    </div>
    <div className="docs-layout-fields four">{(["top","right","bottom","left"] as const).map(side=><label key={side}>{side[0].toUpperCase()+side.slice(1)} (mm)<input type="number" min={10} max={40} value={draft[side]} onChange={e=>patch({[side]:Number(e.target.value)})}/></label>)}</div>
    <div className="docs-layout-fields"><label data-layout-field="columns">Body columns<select value={draft.columns} onChange={e=>patch({columns:Number(e.target.value) as ColumnCount})}>{[1,2,3].map(n=><option key={n} value={n} disabled={!columnsFit(draft,n as ColumnCount)}>{n}</option>)}</select></label><label>Column gap (mm)<input type="number" min={6} max={15} value={draft.gapMm} onChange={e=>patch({gapMm:Number(e.target.value)})}/></label></div>
    <div className="docs-layout-fields"><label data-layout-field="header">Running header<select value={draft.header} onChange={e=>patch({header:e.target.value as PageLayout["header"]})}><option value="none">None</option><option value="school">School and branch</option><option value="school_title">School, branch and title</option></select></label><label data-layout-field="numbers">Page numbers<select value={draft.pageNumbers} onChange={e=>patch({pageNumbers:e.target.value as PageLayout["pageNumbers"]})}><option value="none">None</option><option value="number">Page 1</option><option value="number_total">Page X of Y</option></select></label></div>
    {draft.pageNumbers!=="none"&&<><div className="docs-layout-fields"><label>Number format<select value={numbering.style} onChange={e=>numberPatch({style:e.target.value as typeof numbering.style})}><option value="decimal">1, 2, 3</option><option value="roman_lower">i, ii, iii</option><option value="roman_upper">I, II, III</option></select></label><label>Start at<input type="number" min={1} max={999} value={numbering.start} onChange={e=>numberPatch({start:Number(e.target.value)})}/></label><label>Alignment<select value={numbering.align} onChange={e=>numberPatch({align:e.target.value as typeof numbering.align})}><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select></label></div><label style={{display:"flex",flexDirection:"row",alignItems:"center"}}><input style={{width:"auto"}} type="checkbox" checked={numbering.hideFirst} disabled={hasCover&&numbering.excludeCover} onChange={e=>numberPatch({hideFirst:e.target.checked})}/> Hide first page number (first page still counted)</label>{hasCover&&<label style={{flexDirection:"row",alignItems:"center"}}><input style={{width:"auto"}} type="checkbox" checked={!!numbering.excludeCover} onChange={e=>numberPatch({excludeCover:e.target.checked})}/> Exclude cover from numbering (start numbering on the body)</label>}</>}
    {!structured&&<label>First-page heading<select value={draft.firstPageHeading===false?"off":"on"} onChange={e=>patch({firstPageHeading:e.target.value==="on"})}><option value="off">None — plain paper</option><option value="on">School and document title</option></select></label>}
    <div className="docs-layout-fields"><label data-layout-field="colour">Paper colour<input type="color" value={draft.paperColor??"#FFFFFF"} onChange={e=>patch({paperColor:e.target.value})}/></label><label>Text colour<input type="color" value={draft.textColor??"#18212D"} onChange={e=>patch({textColor:e.target.value})}/></label></div>
    <label data-layout-field="watermark">Watermark<select value={draft.showWatermark===true?"on":"off"} onChange={e=>patch({showWatermark:e.target.value==="on"})}><option value="on">Use branch watermark or logo</option><option value="off">No watermark</option></select></label>
    <label data-layout-field="footer">Footer text<input value={draft.footerText} maxLength={120} onChange={e=>patch({footerText:e.target.value})}/></label>
    <small>Applies to the whole document, including subsequent pages, Word and Print / PDF. Open View → Print layout to see exact page breaks and repeated headers and footers.</small>
   </div>
   <div className="docs-layout-preview" aria-label="Page geometry preview">
    <div className="docs-layout-sheet" style={{backgroundColor:draft.paperColor??"#FFFFFF",color:draft.textColor??"#18212D",aspectRatio:geometry.widthMm+"/"+geometry.heightMm,padding:[draft.top/geometry.widthMm,draft.right/geometry.widthMm,draft.bottom/geometry.widthMm,draft.left/geometry.widthMm].map(n=>Math.max(0,n*100)+"%").join(" ")}}>
     {draft.header!=="none"&&<div className="docs-layout-running">School · Branch</div>}
     {(structured||draft.firstPageHeading!==false)&&<div className="docs-layout-heading"/>}
     <div className="docs-layout-columns" style={{gridTemplateColumns:"repeat("+draft.columns+",minmax(0,1fr))",gap:Math.max(1,draft.gapMm/geometry.widthMm*100)+"%"}}>
      {Array.from({length:draft.columns},(_,i)=><div key={i} className="docs-layout-lines"/>)}
     </div>
     {(draft.footerText||draft.pageNumbers!=="none")&&<div className="docs-layout-running">{draft.footerText?"Footer":""} {pageNumberText(draft,hasCover?1:0,hasCover?3:2,hasCover)}</div>}
    </div>
    <small>{geometry.widthMm} × {geometry.heightMm} mm · {draft.columns} column{draft.columns===1?"":"s"}</small>
   </div>
  </div>
  {(message||validation)&&<div role="alert">{message||validation}</div>}
  <div className="docs-actions"><button type="button" onClick={()=>apply(true)}>Reset layout</button><button type="button" className="docs-primary" disabled={!!validation} onClick={()=>apply()}>Apply layout</button></div>
 </section>;
}
const css=`
.docs-page-layout{border:1px solid var(--border,#cbd5e1);border-radius:8px;padding:12px;margin:8px 0;min-width:0;background:var(--surface,#fff)}
.docs-page-layout-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}
.docs-page-layout-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(150px,230px);gap:16px;align-items:center}
.docs-page-settings{display:flex;flex-direction:column;gap:10px;min-width:0}
.docs-layout-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.docs-layout-fields.four{grid-template-columns:repeat(4,minmax(0,1fr))}
.docs-page-settings label{display:flex;flex-direction:column;gap:4px;font-size:12px;min-width:0}
.docs-page-settings input,.docs-page-settings select{width:100%;min-width:0;box-sizing:border-box}
.docs-layout-preview{max-width:230px;width:100%;margin:auto;text-align:center}
.docs-layout-sheet{width:100%;background:#fff;color:#14213d;border:1px solid #b4bcc7;box-shadow:0 2px 8px #0002;display:flex;flex-direction:column;gap:6px;box-sizing:border-box;overflow:hidden}
.docs-layout-running{font-size:8px;line-height:10px;white-space:nowrap;overflow:hidden}
.docs-layout-heading{height:13px;border-bottom:2px solid #526581;background:#eff1f5}
.docs-layout-columns{display:grid;flex:1;min-height:55px}
.docs-layout-lines{background:repeating-linear-gradient(to bottom,#9ca9bb 0 1px,transparent 1px 7px)}
.docs-page-layout [role=alert]{margin:8px 0;color:inherit;border-left:3px solid #e09b22;padding:6px}
@media(max-width:640px){.docs-page-layout-grid{grid-template-columns:1fr}.docs-layout-preview{max-width:140px}.docs-layout-fields.four{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
