"use client";
import React,{useEffect,useRef,useState} from "react";
import WakDocumentEditor from "./WakDocumentEditor";
import AuthoringDialog from "./AuthoringDialog";
import {arrangeDrawingSelection,countDrawingUnits,drawingPointerAngle,drawingRotationHandle,duplicateDrawingSelection,moveDrawingPrecisely,setDrawingGeometry} from "../../../lib/documents/drawing-arrange";
import {fitDrawingFrame,resizeDrawingFrame} from "../../../lib/documents/drawing-frame";
import {rotateDrawingByAngle} from "../../../lib/documents/drawing-angle";
import {MAX_DRAWING_OBJECTS,MAX_RICH_IMAGES,alignDrawingObjects,drawingBounds,drawingSelection,fitDrawingObject,groupDrawingObjects,layerDrawingObjects,makeDrawingObject,moveDrawingObjects,penDrawingObject,resizeDrawingObjects,type DrawingKind,type DrawingObject,type DrawingPoint,type RichDrawingBlock} from "../../../lib/documents/rich-document";
import {drawingPathData,drawingTransform} from "../../../lib/documents/drawing-render";
import {importRichIllustration} from "../../../lib/documents/rich-image";
type Props={value:RichDrawingBlock;imageCount:number;title:string;onTitleChange:(v:string)=>void;onChange:(v:RichDrawingBlock)=>boolean|void;wakEnabled?:boolean;onWakToggle?:(v:boolean)=>void;onUndo:()=>void;onRedo:()=>void;paperTitleHost?:HTMLElement|null;hideTitle?:boolean};
type Gesture={mode:"move"|"resize"|"rotate"|"pen";pointer:number;start:DrawingPoint;scene:RichDrawingBlock;ids:string[];points:DrawingPoint[];id:string};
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
export default function DrawingEditor({value,imageCount,title,onTitleChange,onChange,wakEnabled,onWakToggle,onUndo,onRedo,paperTitleHost,hideTitle=false}:Props){
 const [selected,setSelected]=useState<string[]>([]),[multi,setMulti]=useState(false),[pen,setPen]=useState(false),[color,setColor]=useState("#283548"),[weight,setWeight]=useState(3),[draft,setDraft]=useState<RichDrawingBlock>(),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [rotation,setRotation]=useState<{angle:string;mode:"absolute"|"relative";ids:string[]}|null>(null),[rotationError,setRotationError]=useState("");
 const [snap,setSnap]=useState(false),[geometry,setGeometry]=useState<{ids:string[];x:string;y:string;width:string;height:string;lock:boolean}|null>(null),[geometryError,setGeometryError]=useState(""),[turn,setTurn]=useState<{point:DrawingPoint;angle:number}|null>(null),[toolsDialog,setToolsDialog]=useState<"arrange"|"appearance"|null>(null);
 const [frame,setFrame]=useState<{width:string;height:string;anchor:"top_left"|"center";padding:string}|null>(null),[frameError,setFrameError]=useState("");
 const svg=useRef<SVGSVGElement>(null),file=useRef<HTMLInputElement>(null),gesture=useRef<Gesture|undefined>(undefined),current=useRef(value),active=useRef(true),draftRef=useRef<RichDrawingBlock|undefined>(undefined);
 current.current=value;useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const scene=draft??value,ids=drawingSelection(scene,selected),objects=scene.objects.filter(o=>ids.includes(o.id)),one=objects.length===1?objects[0]:undefined,box=drawingBounds(objects),full=value.objects.length>=MAX_DRAWING_OBJECTS;
 const unitCount=countDrawingUnits(scene,ids),handle=drawingRotationHandle(box,scene);
 function commit(v:RichDrawingBlock){if(v===value)return true;if(onChange(v)===false){setMessage("This change exceeds document limits. Your previous drawing is unchanged.");return false;}setMessage("");return true;}
 function safely(action:()=>void){try{action();}catch(e){setMessage(e instanceof Error?e.message:"Could not arrange the objects.");}}
 function duplicate(){safely(()=>{const next=duplicateDrawingSelection(value,ids,imageCount,()=>crypto.randomUUID());if(commit(next.scene)){setSelected(next.ids);setMulti(false);}});}
 function remove(){if(ids.length){commit({...value,objects:value.objects.filter(o=>!ids.includes(o.id))});setSelected([]);}}
 function openGeometry(){setGeometryError("");setGeometry({ids:[...ids],x:String(Math.max(0,Math.round(box.x))),y:String(Math.max(0,Math.round(box.y))),width:String(Math.round(one?.width??box.width)),height:String(Math.round(one?.height??box.height)),lock:!one||one.kind==="image"});}
 function applyGeometry(){
  if(!geometry)return;
  try{
   if(![geometry.x,geometry.y,geometry.width,...(!geometry.lock?[geometry.height]:[])].every(v=>v.trim()))throw Error("Enter every dimension.");
   const next=setDrawingGeometry(value,geometry.ids,{x:Number(geometry.x),y:Number(geometry.y),width:Number(geometry.width),...(!geometry.lock?{height:Number(geometry.height)}:{})});
   if(!commit(next))throw Error("The document could not accept this change.");setGeometry(null);setGeometryError("");
  }catch(e){setGeometryError(e instanceof Error?e.message:"Could not set dimensions.");}
 }
 function keyboard(e:React.KeyboardEvent<SVGSVGElement>){
  if(gesture.current||pen||!ids.length)return;
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();setSelected([]);return;}
  if(e.key==="Delete"||e.key==="Backspace"){e.preventDefault();e.stopPropagation();remove();return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="d"){e.preventDefault();e.stopPropagation();duplicate();return;}
  const directions:Record<string,[number,number]>={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  const d=directions[e.key];if(!d||e.altKey||e.ctrlKey||e.metaKey)return;
  e.preventDefault();e.stopPropagation();const step=e.shiftKey?10:1;
  safely(()=>commit(moveDrawingPrecisely(value,ids,d[0]*step,d[1]*step)));
 }
 function applyFrame(fit=false){
  if(!frame)return;
  try{
   const next=fit?fitDrawingFrame(value,Number(frame.padding)):resizeDrawingFrame(value,Number(frame.width),Number(frame.height),frame.anchor);
   if(!commit(next))throw Error("The document could not accept this canvas size.");
   setFrame(null);setFrameError("");
  }catch(e){setFrameError(e instanceof Error?e.message:"Could not resize drawing.");}
 }
 function rotateQuick(degrees:number){
  try{const next=rotateDrawingByAngle(value,ids,degrees,"relative");if(next!==value)commit(next);}catch(e){setMessage(e instanceof Error?e.message:"Rotation failed.");}
 }
 function applyRotation(){
  if(!rotation)return;
  try{
   if(!rotation.angle.trim())throw Error("Enter a rotation angle.");
   const next=rotateDrawingByAngle(value,rotation.ids,Number(rotation.angle),rotation.mode);
   if(!commit(next))throw Error("The document could not accept this rotation.");
   setRotation(null);setRotationError("");
  }catch(e){setRotationError(e instanceof Error?e.message:"Rotation failed.");}
 }
 function add(kind:Exclude<DrawingKind,"pen"|"image">){
  if(full)return;const o=makeDrawingObject(crypto.randomUUID(),kind,value);
  if(commit({...value,objects:[...value.objects,o]})){setSelected([o.id]);setPen(false);setMulti(false);}
 }
 function patch(changes:Partial<DrawingObject>){if(!ids.length)return;commit({...value,objects:value.objects.map(o=>ids.includes(o.id)?{...o,...changes} as DrawingObject:o)});}
 function point(e:React.PointerEvent):DrawingPoint{
  const root=svg.current!,matrix=root.getScreenCTM();
  if(matrix){const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());return {x:p.x,y:p.y};}
  const r=root.getBoundingClientRect();return {x:(e.clientX-r.left)*value.width/Math.max(1,r.width),y:(e.clientY-r.top)*value.height/Math.max(1,r.height)};
 }
 function start(e:React.PointerEvent<SVGSVGElement>){
  if(gesture.current||e.button!==0)return;
  const p=point(e),el=e.target as Element,hit=el.closest("[data-object]")?.getAttribute("data-object"),resize=el.closest("[data-resize]"),rotate=el.closest("[data-rotate]");
  let mode:Gesture["mode"]="move",pick=ids;
  if(pen){if(full)return;mode="pen";pick=[];}
  else if(rotate&&ids.length){mode="rotate";}
  else if(resize&&ids.length){mode="resize";}
  else if(hit){
   if(multi||e.ctrlKey||e.metaKey){const group=drawingSelection(value,[hit]);setSelected(ids.includes(hit)?ids.filter(i=>!group.includes(i)):drawingSelection(value,[...ids,hit]));e.preventDefault();svg.current?.focus({preventScroll:true});return;}
   pick=ids.includes(hit)?ids:drawingSelection(value,[hit]);setSelected(pick);
  }else{setSelected([]);return;}
  e.preventDefault();svg.current?.focus({preventScroll:true});gesture.current={mode,pointer:e.pointerId,start:p,scene:value,ids:pick,points:[p],id:crypto.randomUUID()};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e:React.PointerEvent<SVGSVGElement>){
  const g=gesture.current;if(!g||e.pointerId!==g.pointer)return;const p=point(e);let next=g.scene;
  if(g.mode==="move"){try{next=moveDrawingPrecisely(g.scene,g.ids,p.x-g.start.x,p.y-g.start.y,snap||e.shiftKey);}catch{return;}}
  else if(g.mode==="rotate"){
   const b=drawingBounds(g.scene.objects.filter(o=>g.ids.includes(o.id))),center={x:b.x+b.width/2,y:b.y+b.height/2};
   if(Math.hypot(p.x-center.x,p.y-center.y)<2)return;
   const angle=drawingPointerAngle(center,g.start,p,snap||e.shiftKey);
   try{next=rotateDrawingByAngle(g.scene,g.ids,angle,"relative");setTurn({point:{x:Math.max(18,Math.min(g.scene.width-18,p.x)),y:Math.max(18,Math.min(g.scene.height-18,p.y))},angle});}catch{return;}
  }
  else if(g.mode==="resize"){const b=drawingBounds(g.scene.objects.filter(o=>g.ids.includes(o.id)));next=resizeDrawingObjects(g.scene,g.ids,Math.max(.04,1+((p.x-g.start.x)*b.width+(p.y-g.start.y)*b.height)/(b.width*b.width+b.height*b.height)));}
  else{g.points.push({x:Math.max(0,Math.min(g.scene.width,p.x)),y:Math.max(0,Math.min(g.scene.height,p.y))});if(g.points.length>720)g.points=g.points.filter((_,i)=>i%2===0);const o=penDrawingObject(g.id,g.points,g.scene,color,weight);if(o)next={...g.scene,objects:[...g.scene.objects,o]};}
  draftRef.current=next;setDraft(next);
 }
 function end(e:React.PointerEvent<SVGSVGElement>,cancel=false){
  const g=gesture.current;if(!g||e.pointerId!==g.pointer)return;
  gesture.current=undefined;const next=draftRef.current;draftRef.current=undefined;setDraft(undefined);setTurn(null);
  if(!cancel&&next&&next!==g.scene&&commit(next)&&g.mode==="pen")setSelected([g.id]);
 }
 async function image(f:File){
  if(busy||full||imageCount>=MAX_RICH_IMAGES)return;setBusy(true);
  try{const im=await importRichIllustration(f);if(!active.current)return;const v=current.current;if(v.objects.length>=MAX_DRAWING_OBJECTS)return;
   const scale=Math.min(220/im.width,160/im.height,1),width=Math.max(4,Math.round(im.width*scale)),height=Math.max(4,Math.round(im.height*scale));
   const o=fitDrawingObject({id:crypto.randomUUID(),kind:"image",x:Math.round((v.width-width)/2),y:Math.round((v.height-height)/2),width,height,rotation:0,fill:"none",stroke:"none",strokeWidth:0,data:im.data,naturalWidth:im.width,naturalHeight:im.height},v);
   if(commit({...v,objects:[...v.objects,o]})){setSelected([o.id]);setPen(false);setMulti(false);}
  }catch(e){if(active.current)setMessage(e instanceof Error?e.message:"Could not add image.");}finally{if(active.current)setBusy(false);}
 }
 return <section className="drawing-tools" aria-label="Drawing workspace">
 <style>{`.drawing-tools{min-width:0}.drawing-bar{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin:7px 0}.drawing-bar button,.drawing-bar select{min-height:34px;padding:5px 8px!important;font-size:12px!important;width:auto!important}.drawing-bar .pressed{border-color:var(--primary-color,#9329bf)!important;background:color-mix(in srgb,var(--primary-color,#9329bf) 16%,var(--surface,#fff))!important}.drawing-bar label{display:flex!important;flex-direction:row!important;align-items:center;gap:5px;margin:0!important;font-size:12px}.drawing-bar input[type=color]{width:30px!important;height:30px;padding:2px!important}.drawing-canvas{display:block;width:100%;height:auto;background:white;border:1px solid #b7bfca;border-radius:5px;touch-action:none;user-select:none}.drawing-canvas:focus-visible{outline:2px solid var(--primary-color,#9329bf);outline-offset:2px}.drawing-object-list{max-height:98px;overflow:auto}.drawing-hint{font-size:11px;opacity:.8;margin:5px 0}@media(pointer:coarse){.drawing-bar button,.drawing-bar select{min-height:42px}}`}</style>
 <div className="drawing-bar"><button type="button" className={!pen?"pressed":""} onClick={()=>setPen(false)}>Select</button><button type="button" className={pen?"pressed":""} aria-pressed={pen} disabled={full} onClick={()=>{setPen(!pen);setSelected([]);}}>Pen</button>{shapes.map(s=><button type="button" key={s.kind} disabled={full} onClick={()=>add(s.kind)}>{s.label}</button>)}<button type="button" disabled={busy||full||imageCount>=MAX_RICH_IMAGES} onClick={()=>file.current?.click()}>{busy?"Preparing…":"+ Image"}</button><input ref={file} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void image(f);}}/></div>
 {pen&&<div className="drawing-bar"><label>Pen colour <input type="color" value={color} onChange={e=>setColor(e.target.value)}/></label><label>Weight <select value={weight} onChange={e=>setWeight(Number(e.target.value))}>{[1,2,3,5,8,12].map(n=><option key={n}>{n}</option>)}</select></label></div>}
 <svg ref={svg} tabIndex={0} onKeyDown={keyboard} className="drawing-canvas" viewBox={`0 0 ${scene.width} ${scene.height}`} aria-label="Editable drawing canvas" onPointerDown={start} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
 {scene.objects.map(o=><g key={o.id} transform={drawingTransform(o)} data-object={o.id}><Visual o={o}/>{!pen&&<rect width={o.width} height={o.height} fill="transparent" cursor="move"/>}</g>)}
 {!pen&&ids.length>0&&<g>
 <line x1={box.x+box.width/2} y1={box.y+box.height/2} x2={turn?.point.x??handle.x} y2={turn?.point.y??handle.y} stroke="#9150cf" strokeDasharray="4 4" strokeWidth={1.5} pointerEvents="none"/>
 <rect x={box.x} y={box.y} width={box.width} height={box.height} fill="none" stroke="#9150cf" strokeWidth={2} strokeDasharray="5 4" pointerEvents="none"/><rect data-resize="true" x={Math.max(0,box.x+box.width-12)} y={Math.max(0,box.y+box.height-12)} width={24} height={24} rx={4} stroke="#fff" strokeWidth={2} fill="#9150cf" cursor="nwse-resize"/><rect data-resize="true" x={Math.max(0,box.x+box.width-12)} y={Math.max(0,box.y+box.height-12)} width={24} height={24} fill="transparent" stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" cursor="nwse-resize"/>
 <g transform={`translate(${turn?.point.x??handle.x} ${turn?.point.y??handle.y})`} data-rotate="true" cursor="grab">
 <circle r={12} fill="#9150cf" stroke="white" strokeWidth={2}/><path d="M -5 1 A 5 5 0 1 1 2 5 M -5 1 L -8 -2 M -5 1 L -2 -2" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"/><circle r={22} fill="transparent" stroke="transparent" strokeWidth={20} vectorEffect="non-scaling-stroke"/>
 </g></g>}
 </svg>
 {turn&&<output aria-live="off" className="drawing-hint">Rotation: {turn.angle}°</output>}
 <div className="drawing-hint">{pen?"Draw directly with your finger, stylus or mouse.":"Drag to move, resize or rotate. Shift snaps to grid or 15°; arrow keys nudge the selection."} · {value.objects.length}/{MAX_DRAWING_OBJECTS}</div>
 <div className="drawing-bar"><button type="button" aria-pressed={multi} className={multi?"pressed":""} onClick={()=>{setMulti(!multi);setPen(false);}}>Multi-select</button><button type="button" onClick={()=>{setSelected(value.objects.map(o=>o.id));setPen(false);}}>Select all</button><button type="button" onClick={()=>{setFrameError("");setFrame({width:String(value.width),height:String(value.height),anchor:"center",padding:"24"});}}>Canvas…</button><button type="button" disabled={!ids.length} onClick={()=>{setSelected([]);}}>Clear selection</button><button type="button" aria-pressed={snap} className={snap?"pressed":""} onClick={()=>setSnap(!snap)}>Snap {snap?"on":"off"}</button></div>
 {value.objects.length>0&&<div className="drawing-bar drawing-object-list" aria-label="Object selection">{value.objects.map((o,i)=><button type="button" key={o.id} className={ids.includes(o.id)?"pressed":""} aria-pressed={ids.includes(o.id)} onClick={()=>{setPen(false);const g=drawingSelection(value,[o.id]);setSelected(multi?(ids.includes(o.id)?ids.filter(id=>!g.includes(id)):[...ids,...g]):g);}}>{i+1} {o.kind==="text"?"Label":o.kind}</button>)}</div>}
 {ids.length>0&&!pen&&<><div className="drawing-bar">
 <button type="button" onClick={openGeometry}>Size &amp; position…</button><button type="button" disabled={value.objects.length+ids.length>MAX_DRAWING_OBJECTS} onClick={duplicate}>Duplicate</button>
 <button type="button" onClick={()=>setToolsDialog("arrange")}>Arrange…</button><button type="button" onClick={()=>setToolsDialog("appearance")}>Appearance…</button>
 <button type="button" onClick={()=>{setRotationError("");setRotation({angle:one?String(one.rotation):"90",mode:one?"absolute":"relative",ids:[...ids]});}}>Rotate…{one?" ("+one.rotation+"°)":""}</button><button type="button" onClick={remove}>Delete selection</button>
 </div></>}
 {toolsDialog==="arrange"&&<AuthoringDialog title="Arrange objects" onClose={()=>setToolsDialog(null)}><div className="drawing-bar">
 <button type="button" disabled={unitCount<2} onClick={()=>commit(groupDrawingObjects(value,ids,crypto.randomUUID()))}>Group</button><button type="button" disabled={!objects.some(o=>o.group)} onClick={()=>commit(groupDrawingObjects(value,ids))}>Ungroup</button>
 <button type="button" onClick={()=>commit(layerDrawingObjects(value,ids,"front"))}>Bring to front</button><button type="button" onClick={()=>commit(layerDrawingObjects(value,ids,"back"))}>Send to back</button>
 <button type="button" aria-label="Rotate counterclockwise 15 degrees" onClick={()=>rotateQuick(-15)}>↶ 15°</button><button type="button" aria-label="Rotate clockwise 15 degrees" onClick={()=>rotateQuick(15)}>↷ 15°</button>
 {([{dx:-10,dy:0,label:"←",name:"Move left"},{dx:10,dy:0,label:"→",name:"Move right"},{dx:0,dy:-10,label:"↑",name:"Move up"},{dx:0,dy:10,label:"↓",name:"Move down"}]).map(n=><button key={n.name} type="button" aria-label={n.name} onClick={()=>commit(moveDrawingObjects(value,ids,n.dx,n.dy))}>{n.label}</button>)}
 <button type="button" onClick={()=>commit(resizeDrawingObjects(value,ids,.85))}>Smaller</button><button type="button" onClick={()=>commit(resizeDrawingObjects(value,ids,1.15))}>Larger</button>
 <select aria-label="Align selection to canvas" value="" onChange={e=>{const a=e.target.value as Parameters<typeof alignDrawingObjects>[2];if(a)commit(alignDrawingObjects(value,ids,a));}}><option value="">Align to canvas</option>{["left","center","right","top","middle","bottom"].map(a=><option key={a} value={a}>{a}</option>)}</select>
 <select aria-label="Align or distribute selected objects" disabled={unitCount<2} value="" onChange={e=>{const action=e.target.value as Parameters<typeof arrangeDrawingSelection>[2];if(action)safely(()=>commit(arrangeDrawingSelection(value,ids,action)));}}><option value="">Align selection</option>{["left","center","right","top","middle","bottom"].map(a=><option key={a} value={a}>{a}</option>)}<option value="horizontal" disabled={unitCount<3}>Distribute horizontally</option><option value="vertical" disabled={unitCount<3}>Distribute vertically</option></select>
 </div>{message&&<small role="alert">{message}</small>}</AuthoringDialog>}
 {toolsDialog==="appearance"&&<AuthoringDialog title="Object appearance" onClose={()=>setToolsDialog(null)}><div className="drawing-bar"><label>Fill <input type="color" value={one?.fill&&one.fill!=="none"?one.fill:"#E9E0F7"} onChange={e=>patch({fill:e.target.value})}/></label><button type="button" onClick={()=>patch({fill:"none"})}>No fill</button><label>{one?.kind==="text"?"Text":"Stroke"} <input type="color" value={one?.stroke&&one.stroke!=="none"?one.stroke:"#283548"} onChange={e=>patch({stroke:e.target.value})}/></label><label>Stroke width <select value={one?.strokeWidth??2} onChange={e=>patch({strokeWidth:Number(e.target.value)})}>{[0,1,2,3,4,5,8,12,16].map(n=><option key={n}>{n}</option>)}</select></label>{one?.kind==="text"&&<><label>Text size <select value={one.fontSize} onChange={e=>patch({fontSize:Number(e.target.value)})}>{Array.from(new Set([8,12,16,20,24,32,40,48,64,72,one.fontSize])).sort((a,b)=>a-b).map(n=><option key={n}>{n}</option>)}</select></label><button type="button" aria-pressed={one.bold} onClick={()=>patch({bold:!one.bold})}>Bold</button></>}</div>{message&&<small role="alert">{message}</small>}</AuthoringDialog>}
 {frame&&<AuthoringDialog title="Drawing canvas" onClose={()=>setFrame(null)}>
 <div className="rich-paragraph">
 <label>Width (px)<input type="number" min={240} max={1000} step={1} value={frame.width} onChange={e=>{setFrame(v=>v?{...v,width:e.target.value}:v);setFrameError("");}}/></label>
 <label>Height (px)<input type="number" min={120} max={800} step={1} value={frame.height} onChange={e=>{setFrame(v=>v?{...v,height:e.target.value}:v);setFrameError("");}}/></label>
 <label>Keep position<select value={frame.anchor} onChange={e=>setFrame(v=>v?{...v,anchor:e.target.value as "top_left"|"center"}:v)}><option value="center">Centered</option><option value="top_left">Top left</option></select></label>
 <div className="drawing-bar">{[{label:"Standard",width:800,height:460},{label:"Square",width:640,height:640},{label:"Wide",width:960,height:360},{label:"Tall",width:460,height:700}].map(p=><button key={p.label} type="button" onClick={()=>{setFrame(v=>v?{...v,width:String(p.width),height:String(p.height)}:v);setFrameError("");}}>{p.label}</button>)}</div>
 <button type="button" onClick={()=>applyFrame(false)}>Apply canvas size</button>
 <label>Fit margin (px)<input type="number" min={8} max={60} value={frame.padding} onChange={e=>{setFrame(v=>v?{...v,padding:e.target.value}:v);setFrameError("");}}/></label>
 <button type="button" disabled={!value.objects.length} onClick={()=>applyFrame(true)}>Fit canvas to content</button>
 <small>Canvas size changes do not stretch objects. Fit removes unused space around the drawing.</small>
 {frameError&&<small role="alert">{frameError}</small>}
 </div></AuthoringDialog>}
 {geometry&&<AuthoringDialog title="Size and position" onClose={()=>setGeometry(null)}><form className="rich-paragraph" onSubmit={e=>{e.preventDefault();e.stopPropagation();applyGeometry();}}>
 {([{key:"x",label:"Left (px)"},{key:"y",label:"Top (px)"},{key:"width",label:one?"Width (px)":"Selection width (px)"},{key:"height",label:"Height (px)"}] as const).map(f=><label key={f.key}>{f.label}<input type="number" step="1" min={f.key==="x"||f.key==="y"?0:4} required disabled={f.key==="height"&&geometry.lock} value={f.key==="height"&&geometry.lock&&one?String(Math.max(4,Math.round(one.height*Number(geometry.width)/one.width))):f.key==="height"&&geometry.lock&&!one?String(Math.round(box.height*Number(geometry.width)/Math.max(1,box.width))):geometry[f.key]} onChange={e=>{setGeometry(v=>v?{...v,[f.key]:e.target.value}:v);setGeometryError("");}}/></label>)}
 {one&&<label><input type="checkbox" checked={geometry.lock} onChange={e=>setGeometry(v=>v?{...v,lock:e.target.checked,height:String(Math.max(4,Math.round(one.height*Number(v.width)/one.width)))}:v)}/> Lock proportions</label>}
 <small>Position is measured from the drawing's top-left. Group sizes keep their proportions.</small>
 {geometryError&&<small role="alert">{geometryError}</small>}<button type="submit">Apply size and position</button>
 </form></AuthoringDialog>}
 {rotation&&<AuthoringDialog title="Rotate objects" onClose={()=>setRotation(null)}><form className="rich-paragraph" onSubmit={e=>{e.preventDefault();e.stopPropagation();applyRotation();}}>
 <label>{rotation.mode==="absolute"?"Orientation (degrees)":"Rotate selection by (degrees)"}<input type="number" step="1" required value={rotation.angle} onChange={e=>{setRotation(v=>v?{...v,angle:e.target.value}:v);setRotationError("");}}/></label>
 {one&&<label>Mode<select value={rotation.mode} onChange={e=>{const mode=e.target.value as "absolute"|"relative";setRotation(v=>v?{...v,mode,angle:mode==="absolute"?String(one.rotation):"90"}:v);setRotationError("");}}><option value="absolute">Set exact orientation</option><option value="relative">Rotate by angle</option></select></label>}
 <small>Positive angles turn clockwise; negative angles turn counterclockwise.</small>
 <div className="drawing-bar">{[0,30,45,90,180,270].map(n=><button type="button" key={n} onClick={()=>{setRotation(v=>v?{...v,angle:String(n)}:v);setRotationError("");}}>{n}°</button>)}</div>
 {rotationError&&<small role="alert">{rotationError}</small>}<button type="submit">Apply rotation</button>
 </form></AuthoringDialog>}
 {message&&!toolsDialog&&<p role="status">{message}</p>}
 <WakDocumentEditor hideTitle={hideTitle} paperTitleHost={paperTitleHost} title={title} onTitleChange={onTitleChange} body={one?.kind==="text"&&!pen?one.text:value.caption} bodyLabel={one?.kind==="text"&&!pen?"Text box":"Drawing caption"} bodyIdentity={value.id+":"+(one?.kind==="text"&&!pen?one.id:"caption")} bodyRows={3} bodyMaxLength={500} wakEnabled={wakEnabled} onWakToggle={onWakToggle} onBodyChange={v=>one?.kind==="text"&&!pen?patch({text:v}):commit({...value,caption:v})} onBodyUndo={onUndo} onBodyRedo={onRedo}/>
 </section>;
}
