import {drawingBounds,drawingSelection,MAX_DRAWING_OBJECTS,MAX_RICH_IMAGES,type DrawingObject,type DrawingPoint,type RichDrawingBlock} from "./rich-document";

type Bounds=ReturnType<typeof drawingBounds>;
type Axis="horizontal"|"vertical";
type Alignment="left"|"center"|"right"|"top"|"middle"|"bottom";
const EPS=1.5;
const clamp=(x:number,a:number,b:number)=>Math.min(b,Math.max(a,x));
const within=(b:Bounds,s:RichDrawingBlock)=>b.x>=-EPS&&b.y>=-EPS&&b.x+b.width<=s.width+EPS&&b.y+b.height<=s.height+EPS;
function selection(s:RichDrawingBlock,ids:readonly string[]) {
 const picked=new Set(drawingSelection(s,ids)),objects=s.objects.filter(o=>picked.has(o.id));
 if(!objects.length)throw Error("Select an object first.");
 return {picked,objects,bounds:drawingBounds(objects)};
}
function apply(s:RichDrawingBlock,updates:Map<string,DrawingObject>):RichDrawingBlock {
 for(const o of updates.values())if(o.width<4||o.height<4||o.width>1000||o.height>800||!within(drawingBounds([o]),s))throw Error("The objects must fit within the drawing.");
 if(!Array.from(updates).some(([id,o])=>{const old=s.objects.find(v=>v.id===id);return !old||old.x!==o.x||old.y!==o.y||old.width!==o.width||old.height!==o.height;}))return s;
 return {...s,objects:s.objects.map(o=>updates.get(o.id)??o)};
}
/** Coordinates describe the visible selection bounds. A single object's size
 * is measured in its unrotated local axes; groups resize proportionally. */
export function setDrawingGeometry(s:RichDrawingBlock,ids:readonly string[],g:{x:number;y:number;width:number;height?:number}):RichDrawingBlock {
 const {objects,bounds}=selection(s,ids);
 if(![g.x,g.y,g.width,...(g.height===undefined?[]:[g.height])].every(Number.isSafeInteger)||g.x<0||g.y<0||g.width<4||(g.height!==undefined&&g.height<4))throw Error("Enter valid whole-number coordinates and dimensions.");
 if(objects.length>1&&g.height!==undefined)throw Error("A group keeps its proportions.");
 const initialWidth=objects.length===1?objects[0].width:bounds.width;
 const scale=g.width===Math.round(initialWidth)?1:g.width/initialWidth;
 const resized=objects.map(o=>{
  const w=Math.round(o.width*scale),h=objects.length===1&&g.height!==undefined?g.height:Math.round(o.height*scale);
  return {...o,x:Math.round(bounds.x+(o.x-bounds.x)*scale),y:Math.round(bounds.y+(o.y-bounds.y)*scale),width:w,height:h,...(o.kind==="text"?{fontSize:clamp(Math.round(o.fontSize*scale),8,72)}:{})} as DrawingObject;
 });
 const b=drawingBounds(resized),dx=Math.round(g.x-b.x),dy=Math.round(g.y-b.y);
 return apply(s,new Map(resized.map(o=>[o.id,{...o,x:o.x+dx,y:o.y+dy}])));
}
/** Dragging and keyboard nudging should never clip an object against an edge. */
export function moveDrawingPrecisely(s:RichDrawingBlock,ids:readonly string[],dx:number,dy:number,snap=false):RichDrawingBlock {
 const {objects,bounds:b}=selection(s,ids);
 if(!Number.isFinite(dx)||!Number.isFinite(dy))return s;
 if(snap){dx=Math.round((b.x+dx)/10)*10-b.x;dy=Math.round((b.y+dy)/10)*10-b.y;}
 const x=Math.round(clamp(dx,-b.x,s.width-b.x-b.width)),y=Math.round(clamp(dy,-b.y,s.height-b.y-b.height));
 return apply(s,new Map(objects.map(o=>[o.id,{...o,x:o.x+x,y:o.y+y}])));
}
/** A group is an indivisible unit when aligned or distributed. */
function units(objects:DrawingObject[]) {
 const groups=new Map<string,DrawingObject[]>();
 for(const o of objects){const key=o.group?"group:"+o.group:"object:"+o.id;const a=groups.get(key)??[];a.push(o);groups.set(key,a);}
 return Array.from(groups.values(),objects=>({objects,b:drawingBounds(objects)}));
}
export function countDrawingUnits(s:RichDrawingBlock,ids:readonly string[]){
 const picked=new Set(drawingSelection(s,ids));return units(s.objects.filter(o=>picked.has(o.id))).length;
}
export function arrangeDrawingSelection(s:RichDrawingBlock,ids:readonly string[],action:Alignment|Axis):RichDrawingBlock {
 const {objects,bounds:b}=selection(s,ids),items=units(objects),updates=new Map<string,DrawingObject>();
 function move(u:typeof items[number],dx:number,dy:number){for(const o of u.objects)updates.set(o.id,{...o,x:o.x+Math.round(dx),y:o.y+Math.round(dy)});}
 if(action==="horizontal"||action==="vertical"){
  if(items.length<3)throw Error("Select at least three separate objects or groups.");
  const horizontal=action==="horizontal",start=(v:Bounds)=>horizontal?v.x:v.y,size=(v:Bounds)=>horizontal?v.width:v.height;
  items.sort((a,b)=>start(a.b)-start(b.b));
  const gap=(size(b)-items.reduce((n,u)=>n+size(u.b),0))/(items.length-1);
  if(gap<0)throw Error("There is not enough room for even spacing. Spread the objects apart first.");
  let at=start(b);
  for(const u of items){const d=at-start(u.b);move(u,horizontal?d:0,horizontal?0:d);at+=size(u.b)+gap;}
 }else{
  if(items.length<2)throw Error("Select at least two separate objects or groups.");
  for(const u of items){
   const dx=action==="left"?b.x-u.b.x:action==="center"?b.x+b.width/2-u.b.x-u.b.width/2:action==="right"?b.x+b.width-u.b.x-u.b.width:0;
   const dy=action==="top"?b.y-u.b.y:action==="middle"?b.y+b.height/2-u.b.y-u.b.height/2:action==="bottom"?b.y+b.height-u.b.y-u.b.height:0;
   move(u,dx,dy);
  }
 }
 return apply(s,updates);
}
export function duplicateDrawingSelection(s:RichDrawingBlock,ids:readonly string[],imageCount:number,newId:()=>string){
 const {objects,bounds:b}=selection(s,ids);
 if(s.objects.length+objects.length>MAX_DRAWING_OBJECTS)throw Error("Too many drawing objects.");
 if(imageCount+objects.filter(o=>o.kind==="image").length>MAX_RICH_IMAGES)throw Error("Use up to three small illustrations per document.");
 const groups=new Map<string,string>(),reserved=new Set(s.objects.flatMap(o=>o.group?[o.id,o.group]:[o.id]));
 const fresh=()=>{const id=newId();if(reserved.has(id))throw Error("Could not create a unique drawing object.");reserved.add(id);return id;};
 const dx=b.x+b.width+12<=s.width?12:b.x>=12?-12:0,dy=b.y+b.height+12<=s.height?12:b.y>=12?-12:0;
 const copies=objects.map(o=>{
  const id=fresh();let group:string|undefined;
  if(o.group){group=groups.get(o.group);if(!group){group=fresh();groups.set(o.group,group);}}
  return {...o,id,group,x:o.x+dx,y:o.y+dy};
 });
 return {scene:{...s,objects:[...s.objects,...copies]},ids:copies.map(o=>o.id)};
}
/** Give the handle enough room inside the visible drawing, even at the edge. */
export function drawingRotationHandle(b:Bounds,s:Pick<RichDrawingBlock,"width"|"height">,inset=18,reach=36){
 const cx=b.x+b.width/2,cy=b.y+b.height/2;
 const candidates=[
  {x:cx,y:b.y-reach,room:b.y},{x:b.x+b.width+reach,y:cy,room:s.width-b.x-b.width},
  {x:cx,y:b.y+b.height+reach,room:s.height-b.y-b.height},{x:b.x-reach,y:cy,room:b.x}
 ];
 const choice=candidates.find(p=>p.room>=reach+inset)??candidates.reduce((a,b)=>a.room>=b.room?a:b);
 return {x:clamp(choice.x,inset,s.width-inset),y:clamp(choice.y,inset,s.height-inset)};
}
export function drawingPointerAngle(center:DrawingPoint,start:DrawingPoint,end:DrawingPoint,snap=false){
 const dx=end.x-center.x,dy=end.y-center.y;
 if(Math.hypot(dx,dy)<2)return 0;
 const degrees=(Math.atan2(dy,dx)-Math.atan2(start.y-center.y,start.x-center.x))*180/Math.PI;
 const rounded=snap?Math.round(degrees/15)*15:Math.round(degrees);
 return ((rounded+180)%360+360)%360-180;
}
