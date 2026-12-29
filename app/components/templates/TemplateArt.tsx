"use client";
import React,{useEffect,useMemo,useState} from "react";
import {ART_PLACEMENTS,DEFAULT_DECORATION,FRAME_STYLES,validateDecoration,type Decoration,type ArtId,type TemplateStyle} from "../../lib/template-art/design-style";
import {MOTIFS,motifById,motifData,decorationData} from "../../lib/template-art/motifs";
import {loadTemplateFonts} from "../../lib/template-art/fonts";
export function useDesignFonts(names:(string|undefined)[]){
 const key=Array.from(new Set(names.filter(Boolean))).sort().join("|");
 useEffect(()=>{void loadTemplateFonts(document,key.split("|")).catch(()=>{/* printing checks selected font availability explicitly */});},[key]);
}
export function DecorationView({decoration,width,height}:{decoration:Decoration;width:number;height:number}){
 const src=useMemo(()=>{try{return decorationData(decoration,width,height);}catch{return ""; }},[decoration,width,height]);
 if(!src)return null;
 return <img aria-hidden="true" alt="" draggable={false} src={src} style={{width:"100%",height:"100%",display:"block",pointerEvents:"none",objectFit:"fill"}}/>;
}
const placementLabel:Record<string,string>={single:"Single ornament",all:"All around",horizontal:"Top and bottom",vertical:"Left and right",top:"Top",bottom:"Bottom",left:"Left",right:"Right",corners:"Four corners","top-left":"Top left","top-right":"Top right","bottom-left":"Bottom left","bottom-right":"Bottom right",watermark:"Watermark"};
export function OrnamentLibrary({initial,width,height,onClose,onApply,allowReplace}:{initial?:Decoration;allowReplace?:boolean;width:number;height:number;onClose:()=>void;onApply:(a:Decoration,meaning:boolean,replaceFrames:boolean)=>void}){
 const [value,setValue]=useState<Decoration>(initial??{...DEFAULT_DECORATION}),[query,setQuery]=useState(""),[collection,setCollection]=useState("All"),[meaning,setMeaning]=useState(false),[replace,setReplace]=useState(false);
 const collections=["All",...new Set(MOTIFS.map(m=>m.collection))];
 const shown=useMemo(()=>MOTIFS.filter(m=>(collection==="All"||m.collection===collection)&&[m.name,m.meaning,m.translation,m.origin,m.collection].join(" ").toLowerCase().includes(query.trim().toLowerCase())),[collection,query]);
 const patch=(a:Partial<Decoration>)=>setValue(v=>({...v,...a}));
 const chosen=motifById(value.motif);
 const colour=(label:string,k:"colour"|"secondColour")=><label>{label}<span className="td-art-colour"><input aria-label={label} type="color" value={value[k]} onChange={e=>patch({[k]:e.target.value})}/><input aria-label={label+" hex"} key={value[k]} defaultValue={value[k]} maxLength={7} pattern="#[0-9A-Fa-f]{6}" onBlur={e=>{const hex=e.target.value.trim();if(/^#[0-9a-f]{6}$/i.test(hex))patch({[k]:hex});else e.target.value=value[k];}}/></span></label>;
 const previewSingle=!initial&&value.placement==="single";
 const previewW=previewSingle?Math.min(.65*width,35):width,previewH=previewSingle?Math.min(.65*height,35):height;
 const number=(label:string,k:"size"|"gap"|"inset"|"rotation"|"thickness"|"frameGap"|"radius",min:number,max:number,step=1)=><label>{label}<input type="number" value={value[k]} min={min} max={max} step={step} onChange={e=>patch({[k]:Math.max(min,Math.min(max,Number(e.target.value)))})}/></label>;
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopImmediatePropagation();onClose();}};window.addEventListener("keydown",key,true);return()=>window.removeEventListener("keydown",key,true);},[onClose]);
 return <div className="td-art-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><section className="td-art-dialog" role="dialog" aria-modal="true" aria-label="Borders and ornaments"><header className="td-art-head"><strong>Borders &amp; ornaments</strong><button aria-label="Close ornament library" type="button" onClick={onClose}>×</button></header>
 <div className="td-art-body">
 <div className="td-art-catalogue"><div className="td-art-search"><label>Collection<select value={collection} onChange={e=>setCollection(e.target.value)}>{collections.map(c=><option key={c}>{c}</option>)}</select></label><label>Search by name or meaning<input autoFocus placeholder="Leadership, Sankofa…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
 <div className="td-art-grid" aria-label="Ornament styles"><button type="button" aria-pressed={value.motif==="none"} onClick={()=>patch({motif:"none",alternate:"none"})}><span className="td-art-none">—</span><strong>No ornament</strong></button>{shown.map(m=><button key={m.id} type="button" aria-pressed={value.motif===m.id} aria-label={m.name+" — "+m.meaning} title={m.meaning} onClick={()=>patch({motif:m.id})}><img alt="" src={motifData(m.id,value.colour)}/><strong>{m.name}</strong>{(m.collection==="Adinkra"||m.origin)&&<small>{m.meaning}</small>}</button>)}</div>
 {!shown.length&&<p>No matching ornaments.</p>}
 {(collection==="Adinkra"||collection==="All")&&<small className="td-art-source">Traditional Akan motifs, simplified vector interpretations. <a href="https://csdt.org/culture/adinkra/symbols.html" target="_blank" rel="noreferrer">Symbol reference</a> · <a href="https://www.adinkrasymbols.org/" target="_blank" rel="noreferrer">Meanings</a></small>}
 </div>
 <div className="td-art-config">
 <div className="td-art-preview" style={{aspectRatio:width+"/"+height,"--art-aspect":width/height} as React.CSSProperties}><div style={{position:"absolute",left:(1-previewW/width)/2*100+"%",top:(1-previewH/height)/2*100+"%",width:previewW/width*100+"%",height:previewH/height*100+"%"}}><DecorationView decoration={value} width={previewW} height={previewH}/></div></div>
 {chosen&&<div className="td-art-meaning"><strong>{chosen.name}</strong>{chosen.origin&&<span>{chosen.origin}</span>}{chosen.translation&&<span>{chosen.translation}</span>}<p>{chosen.meaning}</p>{chosen.source&&<a className="td-art-source" href={chosen.source} target="_blank" rel="noreferrer">Collection reference</a>}</div>}
 <div className="td-art-control-grid">
 <label>Placement<select value={value.placement} onChange={e=>{const placement=e.target.value as Decoration["placement"];patch({placement,...(placement==="watermark"?{opacity:.12,frame:"none"}:placement==="single"?{frame:"none",opacity:1}:{})});}}>{ART_PLACEMENTS.map(p=><option key={p} value={p}>{placementLabel[p]}</option>)}</select></label>
 <label>Frame<select value={value.frame} onChange={e=>patch({frame:e.target.value as Decoration["frame"]})}>{FRAME_STYLES.map(f=><option key={f} value={f}>{f==="none"?"No frame":f[0].toUpperCase()+f.slice(1)}</option>)}</select></label>
 {colour("Main colour","colour")}{colour("Accent colour","secondColour")}
 {value.placement!=="single"&&value.placement!=="watermark"&&<><label>Alternate symbol<select value={value.alternate} onChange={e=>patch({alternate:e.target.value as ArtId})}><option value="none">No alternation</option>{MOTIFS.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>{number("Motif size (mm)","size",2,80)}{number("Gap (mm)","gap",0,100,.5)}{number("Inset (mm)","inset",0,60,.5)}</>}
 {value.frame!=="none"&&<>{number("Line thickness (mm)","thickness",.15,5,.15)}{number("Frame gap (mm)","frameGap",.2,12,.2)}{number("Corner radius (mm)","radius",0,50)}</>}
 {number("Rotation (°)","rotation",-180,180,5)}
 <label>Opacity ({Math.round(value.opacity*100)}%)<input type="range" min=".02" max="1" step=".01" value={value.opacity} onChange={e=>patch({opacity:Number(e.target.value)})}/></label>
 <label className="td-art-check"><input type="checkbox" checked={value.flipX} onChange={e=>patch({flipX:e.target.checked})}/> Flip horizontal</label><label className="td-art-check"><input type="checkbox" checked={value.flipY} onChange={e=>patch({flipY:e.target.checked})}/> Flip vertical</label>
 </div>
 {chosen&&(chosen.collection==="Adinkra"||chosen.origin)&&<label className="td-art-check"><input type="checkbox" checked={meaning} onChange={e=>setMeaning(e.target.checked)}/> Insert meaning as editable text</label>}
 {!initial&&allowReplace&&<label className="td-art-check"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/> Replace built-in certificate frames</label>}
 </div></div>
 <footer className="td-art-foot"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="td-primary" disabled={value.motif==="none"&&value.frame==="none"} onClick={()=>onApply(validateDecoration(value),meaning,replace)}>{initial?"Apply changes":"Add to design"}</button></footer>
 </section></div>;
}
export function AdvancedTextTools({style,onChange}:{style:TemplateStyle;onChange:(s:TemplateStyle)=>void}){
 return <div className="td-art-control-grid"><label>Letter spacing (em)<input type="number" step=".01" min="-.05" max=".3" value={style.letterSpacing??0} onChange={e=>onChange({letterSpacing:Math.max(-.05,Math.min(.3,Number(e.target.value)))})}/></label><label>Line height<input type="number" step=".05" min=".85" max="2.5" value={style.lineHeight??1.18} onChange={e=>onChange({lineHeight:Math.max(.85,Math.min(2.5,Number(e.target.value)))})}/></label><label>Letter case<select value={style.textCase??"none"} onChange={e=>onChange({textCase:e.target.value as TemplateStyle["textCase"]})}><option value="none">As typed</option><option value="uppercase">UPPERCASE</option><option value="lowercase">lowercase</option><option value="small-caps">Small caps</option></select></label><label className="td-art-check"><input type="checkbox" checked={!!style.underline} onChange={e=>onChange({underline:e.target.checked})}/> Underline</label><label className="td-art-check"><input type="checkbox" checked={!!style.textShadow} onChange={e=>onChange({textShadow:e.target.checked})}/> Text shadow</label></div>;
}
