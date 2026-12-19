"use client";
import React,{useEffect,useRef,useState} from "react";
import WakDocumentEditor from "./WakDocumentEditor";
import {MAX_DRAWING_OBJECTS,MAX_RICH_IMAGES,alignDrawingObjects,drawingBounds,drawingSelection,fitDrawingObject,groupDrawingObjects,layerDrawingObjects,makeDrawingObject,moveDrawingObjects,penDrawingObject,resizeDrawingObjects,rotateDrawingObjects,type DrawingKind,type DrawingObject,type DrawingPoint,type RichDrawingBlock} from "../../../lib/documents/rich-document";
import {drawingPathData,drawingTransform} from "../../../lib/documents/drawing-render";
import {importRichIllustration} from "../../../lib/documents/rich-image";
type Props={value:RichDrawingBlock;imageCount:number;title:string;onTitleChange:(v:string)=>void;onChange:(v:RichDrawingBlock)=>void;wakEnabled?:boolean;onWakToggle?:(v:boolean)=>void;onUndo:()=>void;onRedo:()=>void;paperTitleHost?:HTMLElement|null};
type Gesture={mode:"move"|"resize"|"pen";pointer:number;start:DrawingPoint;scene:RichDrawingBlock;ids:string[];points:DrawingPoint[];id:string};
const shapes:{kind:Exclude<DrawingKind,"pen"|"image">;label:string}[]=[{kind:"rect",label:"Rectangle"},{kind:"ellipse",label:"Oval"},{kind:"triangle",label:"Triangle"},{kind:"line",label:"Line"},{kind:"arrow",label:"Arrow"},{kind:"text",label:"Text box"}];
function Visual({o}:{o:DrawingObject}){
 const w=o.width,h=o.height,paint={fill:o.fill,stroke:o.stroke,strokeWidth:o.strokeWidth,strokeLinejoin:"round" as const,strokeLinecap:"round" as const};
 if(o.kind==="rect")return <rect width={w} height={h} {...paint}/>;
 if(o.kind==="ellipse")return <ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2} {...paint}/>;
 if(o.kind==="triangle")return <polygon points={w/2+",0 "+w+","+h+" 0,"+h} {...paint}/>;
 if(o.kind==="image")return <image href={o.data} width={w} height={h} preserveAspectRatio="none"/>;
 if(o.kind==="text")return <svg width={w} height={h} overflow="hidden"><rect width={w} height={h} fill={o.fill}/><text fill={o.stroke} fontFamily="Arial, Noto Sans, sans-serif" fontSize={o.fontSize} fontWeight={o.bold?700:400} xmlSpace="preserve">{o.text.split(/\r?\n/).map((line,i)=><tspan key={i} x={3} y={o.fontSize+3+i*o.fontSize*1.2}>{line}</tspan>)}</text></svg>;
 return <path d={drawingPathData(o)} {...paint} fill="none"/>;
}
export default function DrawingEditor({value,imageCount,title,onTitleChange,onChange,wakEnabled,onWakToggle,onUndo,onRedo,paperTitleHost}:Props){
 const [selected,setSelected]=useState<string[]>([]),[multi,setMulti]=useState(false),[pen,setPen]=useState(false),[color,setColor]=useState("#283548"),[weight,setWeight]=useState(3),[draft,setDraft]=useState<RichDrawingBlock>(),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const svg=useRef<SVGSVGElement>(null),file=useRef<HTMLInputElement>(null),gesture=useRef<Gesture|undefined>(undefined),current=useRef(value),active=useRef(true),draftRef=useRef<RichDrawingBlock|undefined>(undefined);
 current.current=value;useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const scene=draft??value,ids=drawingSelection(scene,selected),objects=scene.objects.filter(o=>ids.includes(o.id)),one=objects.length===1?objects[0]:undefined,box=drawingBounds(objects),full=value.objects.length>=MAX_DRAWING_OBJECTS;
 function commit(v:RichDrawingBlock){onChange(v);setMessage("");}
 function add(kind:Exclude<DrawingKind,"pen"|"image">){
  if(full)return;const o=makeDrawingObject(crypto.randomUUID(),kind,value);
  commit({...value,objects:[...value.objects,o]});setSelected([o.id]);setPen(false);setMulti(false);
 }
 function patch(changes:Partial<DrawingObject>){if(!ids.length)return;commit({...value,objects:value.objects.map(o=>ids.includes(o.id)?{...o,...changes} as DrawingObject:o)});}
 function point(e:React.PointerEvent):DrawingPoint{
  const r=svg.current!.getBoundingClientRect();
  return {x:Math.max(0,Math.min(value.width,(e.clientX-r.left)*value.width/r.width)),y:Math.max(0,Math.min(value.height,(e.clientY-r.top)*value.height/r.height))};
 }
 function start(e:React.PointerEvent<SVGSVGElement>){
  if(gesture.current||e.button!==0)return;
  const p=point(e),el=e.target as Element,hit=el.closest("[data-object]")?.getAttribute("data-object"),resize=el.closest("[data-resize]");
  let mode:Gesture["mode"]="move",pick=ids;
  if(pen){if(full)return;mode="pen";pick=[];}
  else if(resize&&ids.length){mode="resize";}
  else if(hit){
   if(multi||e.ctrlKey||e.metaKey){const group=drawingSelection(value,[hit]);setSelected(ids.includes(hit)?ids.filter(i=>!group.includes(i)):drawingSelection(value,[...ids,hit]));return;}
   pick=ids.includes(hit)?ids:drawingSelection(value,[hit]);setSelected(pick);
  }else{setSelected([]);return;}
  e.preventDefault();gesture.current={mode,pointer:e.pointerId,start:p,scene:value,ids:pick,points:[p],id:crypto.randomUUID()};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e:React.PointerEvent<SVGSVGElement>){
  const g=gesture.current;if(!g||e.pointerId!==g.pointer)return;const p=point(e);let next=g.scene;
  if(g.mode==="move")next=moveDrawingObjects(g.scene,g.ids,p.x-g.start.x,p.y-g.start.y);
  else if(g.mode==="resize"){const b=drawingBounds(g.scene.objects.filter(o=>g.ids.includes(o.id)));next=resizeDrawingObjects(g.scene,g.ids,Math.max(.04,1+((p.x-g.start.x)*b.width+(p.y-g.start.y)*b.height)/(b.width*b.width+b.height*b.height)));}
  else{g.points.push(p);if(g.points.length>720)g.points=g.points.filter((_,i)=>i%2===0);const o=penDrawingObject(g.id,g.points,g.scene,color,weight);if(o)next={...g.scene,objects:[...g.scene.objects,o]};}
  draftRef.current=next;setDraft(next);
 }
 function end(e:React.PointerEvent<SVGSVGElement>,cancel=false){
  const g=gesture.current;if(!g||e.pointerId!==g.pointer)return;
  gesture.current=undefined;const next=draftRef.current;draftRef.current=undefined;setDraft(undefined);
  if(!cancel&&next){commit(next);if(g.mode==="pen")setSelected([g.id]);}
 }
 async function image(f:File){
  if(busy||full||imageCount>=MAX_RICH_IMAGES)return;setBusy(true);
  try{const im=await importRichIllustration(f);if(!active.current)return;const v=current.current;if(v.objects.length>=MAX_DRAWING_OBJECTS)return;
   const scale=Math.min(220/im.width,160/im.height,1),width=Math.max(4,Math.round(im.width*scale)),height=Math.max(4,Math.round(im.height*scale));
   const o=fitDrawingObject({id:crypto.randomUUID(),kind:"image",x:Math.round((v.width-width)/2),y:Math.round((v.height-height)/2),width,height,rotation:0,fill:"none",stroke:"none",strokeWidth:0,data:im.data,naturalWidth:im.width,naturalHeight:im.height},v);
   commit({...v,objects:[...v.objects,o]});setSelected([o.id]);setPen(false);setMulti(false);
  }catch(e){if(active.current)setMessage(e instanceof Error?e.message:"Could not add image.");}finally{if(active.current)setBusy(false);}
 }
 return <section className="drawing-tools" aria-label="Drawing workspace">
 <style>{`.drawing-tools{min-width:0}.drawing-bar{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin:7px 0}.drawing-bar button,.drawing-bar select{min-height:34px;padding:5px 8px!important;font-size:12px!important;width:auto!important}.drawing-bar .pressed{border-color:var(--primary-color,#9329bf)!important;background:color-mix(in srgb,var(--primary-color,#9329bf) 16%,var(--surface,#fff))!important}.drawing-bar label{display:flex!important;flex-direction:row!important;align-items:center;gap:5px;margin:0!important;font-size:12px}.drawing-bar input[type=color]{width:30px!important;height:30px;padding:2px!important}.drawing-canvas{display:block;width:100%;height:auto;background:white;border:1px solid #b7bfca;border-radius:5px;touch-action:none;user-select:none}.drawing-object-list{max-height:98px;overflow:auto}.drawing-hint{font-size:11px;opacity:.8;margin:5px 0}@media(pointer:coarse){.drawing-bar button,.drawing-bar select{min-height:42px}}`}</style>
 <div className="drawing-bar"><button type="button" className={!pen?"pressed":""} onClick={()=>setPen(false)}>Select</button><button type="button" className={pen?"pressed":""} aria-pressed={pen} disabled={full} onClick={()=>{setPen(!pen);setSelected([]);}}>Pen</button>{shapes.map(s=><button type="button" key={s.kind} disabled={full} onClick={()=>add(s.kind)}>{s.label}</button>)}<button type="button" disabled={busy||full||imageCount>=MAX_RICH_IMAGES} onClick={()=>file.current?.click()}>{busy?"Preparing…":"+ Image"}</button><input ref={file} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void image(f);}}/></div>
 {pen&&<div className="drawing-bar"><label>Pen colour <input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>Weight <select value={weight} onChange={e=>setWeight(Number(e.target.value))}>{[1,2,3,5,8,12].map(n=><option key={n}>{n}</option>)}</select></label></div>}
 <svg ref={svg} className="drawing-canvas" viewBox={`0 0 ${scene.width} ${scene.height}`} aria-label="Editable drawing canvas" onPointerDown={start} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
 {scene.objects.map(o=><g key={o.id} transform={drawingTransform(o)} data-object={o.id}><Visual o={o}/>{!pen&&<rect width={o.width} height={o.height} fill="transparent" cursor="move"/>}</g>)}
 {!pen&&ids.length>0&&<g><rect x={box.x} y={box.y} width={box.width} height={box.height} fill="none" stroke="#9150cf" strokeWidth={2} strokeDasharray="5 4" pointerEvents="none"/><rect data-resize="true" x={Math.max(0,box.x+box.width-12)} y={Math.max(0,box.y+box.height-12)} width={24} height={24} rx={4} stroke="#fff" strokeWidth={2} fill="#9150cf" cursor="nwse-resize"/><rect data-resize="true" x={Math.max(0,box.x+box.width-12)} y={Math.max(0,box.y+box.height-12)} width={24} height={24} fill="transparent" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" cursor="nwse-resize"/></g>}
 </svg>
 <div className="drawing-hint">{pen?"Draw directly with your finger, stylus or mouse.":"Select and drag objects, or use the resize handle. Use multi-select to group."} · {value.objects.length}/{MAX_DRAWING_OBJECTS}</div>
 <div className="drawing-bar"><button type="button" aria-pressed={multi} className={multi?"pressed":""} onClick={()=>{setMulti(!multi);setPen(false);}}>Multi-select</button><button type="button" onClick={()=>{setSelected(value.objects.map(o=>o.id));setPen(false);}}>Select all</button><button type="button" disabled={!ids.length} onClick={()=>{setSelected([]);}}>Clear selection</button></div>
 {value.objects.length>0&&<div className="drawing-bar drawing-object-list" aria-label="Object selection">{value.objects.map((o,i)=><button type="button" key={o.id} className={ids.includes(o.id)?"pressed":""} aria-pressed={ids.includes(o.id)} onClick={()=>{setPen(false);const g=drawingSelection(value,[o.id]);setSelected(multi?(ids.includes(o.id)?ids.filter(id=>!g.includes(id)):[...ids,...g]):g);}}>{i+1} {o.kind==="text"?"Label":o.kind}</button>)}</div>}
 {ids.length>0&&!pen&&<><div className="drawing-bar">
 <button type="button" disabled={ids.length<2} onClick={()=>commit(groupDrawingObjects(value,ids,crypto.randomUUID()))}>Group</button><button type="button" disabled={!objects.some(o=>o.group)} onClick={()=>commit(groupDrawingObjects(value,ids))}>Ungroup</button>
 <button type="button" onClick={()=>commit(layerDrawingObjects(value,ids,"front"))}>Bring to front</button><button type="button" onClick={()=>commit(layerDrawingObjects(value,ids,"back"))}>Send to back</button>
 <button type="button" onClick={()=>commit(rotateDrawingObjects(value,ids,-15))}>Rotate −15°</button><button type="button" onClick={()=>commit(rotateDrawingObjects(value,ids,15))}>Rotate +15°</button>
 {([{dx:-10,dy:0,label:"←",name:"Move left"},{dx:10,dy:0,label:"→",name:"Move right"},{dx:0,dy:-10,label:"↑",name:"Move up"},{dx:0,dy:10,label:"↓",name:"Move down"}]).map(n=><button key={n.name} type="button" aria-label={n.name} onClick={()=>commit(moveDrawingObjects(value,ids,n.dx,n.dy))}>{n.label}</button>)}
 <button type="button" onClick={()=>commit(resizeDrawingObjects(value,ids,.85))}>Smaller</button><button type="button" onClick={()=>commit(resizeDrawingObjects(value,ids,1.15))}>Larger</button>
 <select aria-label="Align selection to canvas" value="" onChange={e=>{const a=e.target.value as Parameters<typeof alignDrawingObjects>[2];if(a)commit(alignDrawingObjects(value,ids,a));}}><option value="">Align to canvas</option>{["left","center","right","top","middle","bottom"].map(a=><option key={a} value={a}>{a}</option>)}</select>
 <button type="button" onClick={()=>{commit({...value,objects:value.objects.filter(o=>!ids.includes(o.id))});setSelected([]);}}>Delete selection</button>
 </div><div className="drawing-bar"><label>Fill <input type="color" value={one?.fill&&one.fill!=="none"?one.fill:"#E9E0F7"} onChange={e=>patch({fill:e.target.value})}/></label><button type="button" onClick={()=>patch({fill:"none"})}>No fill</button><label>{one?.kind==="text"?"Text":"Stroke"} <input type="color" value={one?.stroke&&one.stroke!=="none"?one.stroke:"#283548"} onChange={e=>patch({stroke:e.target.value})}/></label><label>Stroke width <select value={one?.strokeWidth??2} onChange={e=>patch({strokeWidth:Number(e.target.value)})}>{[0,1,2,3,4,5,8,12,16].map(n=><option key={n}>{n}</option>)}</select></label>{one?.kind==="text"&&<><label>Text size <select value={one.fontSize} onChange={e=>patch({fontSize:Number(e.target.value)})}>{Array.from(new Set([8,12,16,20,24,32,40,48,64,72,one.fontSize])).sort((a,b)=>a-b).map(n=><option key={n}>{n}</option>)}</select></label><button type="button" aria-pressed={one.bold} onClick={()=>patch({bold:!one.bold})}>Bold</button></>}</div></>}
 {message&&<p role="status">{message}</p>}
 <WakDocumentEditor paperTitleHost={paperTitleHost} title={title} onTitleChange={onTitleChange} body={one?.kind==="text"&&!pen?one.text:value.caption} bodyLabel={one?.kind==="text"&&!pen?"Text box":"Drawing caption"} bodyIdentity={value.id+":"+(one?.kind==="text"&&!pen?one.id:"caption")} bodyRows={3} bodyMaxLength={500} wakEnabled={wakEnabled} onWakToggle={onWakToggle} onBodyChange={v=>one?.kind==="text"&&!pen?patch({text:v}):commit({...value,caption:v})} onBodyUndo={onUndo} onBodyRedo={onRedo}/>
 </section>;
}
