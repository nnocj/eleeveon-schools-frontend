import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=name=>import(pathToFileURL(resolve(root,"app/lib/documents",name)).href);
const {drawingBounds,newDrawing,makeDrawingObject,validateRichDocument,MAX_DRAWING_OBJECTS}=await load("rich-document.ts");
const {setDrawingGeometry,moveDrawingPrecisely,arrangeDrawingSelection,duplicateDrawingSelection,countDrawingUnits,drawingRotationHandle,drawingPointerAngle}=await load("drawing-arrange.ts");
const {rotateDrawingByAngle}=await load("drawing-angle.ts");
const {buildDocumentDocx}=await load("documentExport.ts");
const {drawingSvgMarkup}=await load("drawing-render.ts");
const base=newDrawing("drawing");
const shape=(id,x,y,opts={})=>({...makeDrawingObject(id,"rect",base),x,y,width:40,height:30,...opts});
const scene=(...objects)=>({...base,objects});
const validate=s=>validateRichDocument({version:1,blocks:[s]});
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1.5, String(a)+" differs from "+String(b));
test("exact local dimensions and visible position after rotation",()=>{
 const d=scene(shape("a",100,100,{rotation:37}),shape("b",250,200));
 const r=setDrawingGeometry(d,["a"],{x:50,y:60,width:80,height:42});
 assert.equal(r.objects[0].width,80);assert.equal(r.objects[0].height,42);assert.equal(r.objects[0].rotation,37);
 const b=drawingBounds([r.objects[0]]);near(b.x,50);near(b.y,60);assert.equal(r.objects[1],d.objects[1]);validate(r);
});
test("group geometry preserves proportions, identity, and independent objects",()=>{
 const d=scene(shape("a",100,100,{group:"g"}),shape("b",160,100,{group:"g"}),shape("c",300,100));
 assert.equal(countDrawingUnits(d,["a","b","c"]),2);
 const r=setDrawingGeometry(d,["a"],{x:20,y:50,width:200});
 assert.equal(r.objects[0].width,80);assert.equal(r.objects[1].width,80);assert.equal(r.objects[1].x-r.objects[0].x,120);assert.equal(r.objects[0].group,"g");
 assert.equal(r.objects[2],d.objects[2]);validate(r);
 assert.throws(()=>setDrawingGeometry(d,["a"],{x:20,y:50,width:200,height:200}),/proportions/);
});
test("invalid and oversized size changes fail atomically",()=>{
 const d=scene(shape("a",20,20));
 for(const g of [{x:-1,y:5,width:20},{x:1,y:5,width:2},{x:25,y:5,width:900},{x:1,y:5,width:NaN},{x:1,y:5,width:25.5}])assert.throws(()=>setDrawingGeometry(d,["a"],g));
 assert.equal(d.objects[0].x,20);assert.equal(d.objects[0].width,40);
});
test("drag snap and keyboard-sized nudges do not clip",()=>{
 const d=scene(shape("a",103,104));
 let r=moveDrawingPrecisely(d,["a"],14,14,true);assert.equal(r.objects[0].x,120);assert.equal(r.objects[0].y,120);
 r=moveDrawingPrecisely(r,["a"],1,-1);assert.deepEqual([r.objects[0].x,r.objects[0].y],[121,119]);
 r=moveDrawingPrecisely(r,["a"],999,-999);assert.deepEqual([r.objects[0].x,r.objects[0].y],[760,0]);validate(r);
});
test("align selected objects without breaking a group",()=>{
 const d=scene(shape("a",80,80,{group:"g"}),shape("b",130,100,{group:"g"}),shape("c",280,150));
 const r=arrangeDrawingSelection(d,["a","c"],"top");
 assert.deepEqual(r.objects.map(o=>o.y),[80,100,80]);assert.equal(r.objects[1].x-r.objects[0].x,50);validate(r);
 assert.throws(()=>arrangeDrawingSelection(d,["a"],"left"),/at least two/);
});
test("distribute three individual objects with equal gaps",()=>{
 const d=scene(shape("a",30,50),shape("b",100,50),shape("c",350,50,{width:80}));
 const r=arrangeDrawingSelection(d,["c","b","a"],"horizontal");
 const bounds=r.objects.map(o=>drawingBounds([o]));near(bounds[1].x-bounds[0].x-bounds[0].width,bounds[2].x-bounds[1].x-bounds[1].width);
 assert.equal(r.objects[0].x,30);assert.equal(r.objects[2].x,350);validate(r);
 const vertical=scene(shape("a",20,20),shape("b",20,80),shape("c",20,230));
 const v=arrangeDrawingSelection(vertical,["a","b","c"],"vertical");
 near(v.objects[1].y-v.objects[0].y,v.objects[2].y-v.objects[1].y);validate(v);
});
test("distribute rejects overlapping selections without changing positions",()=>{
 const d=scene(shape("a",30,30),shape("b",31,30),shape("c",32,30));
 assert.throws(()=>arrangeDrawingSelection(d,["a","b","c"],"horizontal"),/room/);
 assert.deepEqual(d.objects.map(o=>o.x),[30,31,32]);
});
test("duplicate assigns distinct ids and group identity and keeps the source intact",()=>{
 let i=0;const d=scene(shape("a",30,30,{group:"g",rotation:37}),shape("b",100,30,{group:"g"}));
 const r=duplicateDrawingSelection(d,["a"],0,()=>"new-"+ ++i);
 assert.equal(r.scene.objects.length,4);assert.equal(r.ids.length,2);assert.notEqual(r.scene.objects[2].group,"g");
 assert.equal(r.scene.objects[2].group,r.scene.objects[3].group);assert.equal(r.scene.objects[2].rotation,37);
 assert.equal(r.scene.objects[2].x,42);assert.equal(r.scene.objects[0],d.objects[0]);validate(r.scene);
 assert.throws(()=>duplicateDrawingSelection(d,["a"],0,()=>"a"),/unique/);
});
test("duplicate respects the object and illustration limits",()=>{
 const d=scene(...Array.from({length:MAX_DRAWING_OBJECTS},(_,i)=>shape("s"+i,10,10)));
 assert.throws(()=>duplicateDrawingSelection(d,["s0"],0,()=>"new"),/Too many/);
 const img={...shape("image",20,20),kind:"image",data:"",naturalWidth:10,naturalHeight:10};
 assert.throws(()=>duplicateDrawingSelection(scene(img),["image"],3,()=>"new"),/illustrations/);
});
test("rotation handle and pointer rotation are bounded, with fifteen degree snapping",()=>{
 const c={x:100,y:100},start={x:100,y:50};
 assert.equal(drawingPointerAngle(c,start,{x:150,y:100}),90);
 assert.equal(drawingPointerAngle(c,start,{x:50,y:100}),-90);
 const a=37*Math.PI/180,end={x:100+50*Math.sin(a),y:100-50*Math.cos(a)};
 assert.equal(drawingPointerAngle(c,start,end),37);assert.equal(drawingPointerAngle(c,start,end,true),30);
 const h=drawingRotationHandle({x:0,y:0,width:800,height:460},base);assert.ok(h.x>=18&&h.y>=18&&h.x<=782&&h.y<=442);
});
test("arranged and rotated objects remain editable drawing vectors in Word and SVG",()=>{
 const d=scene(shape("a",100,100)),s=setDrawingGeometry(d,["a"],{x:20,y:30,width:90,height:40}),r=rotateDrawingByAngle(s,["a"],57,"absolute");
 assert.match(drawingSvgMarkup(r),/rotate\(57 /);
 const bytes=buildDocumentDocx({title:"Diagram",body:"",school:"School",branch:"Campus",className:"Basic 6",subjectName:"Science",period:"Term 1",documentType:"Lesson Note",richContent:validate(r)});
 const xml=new TextDecoder().decode(bytes);assert.match(xml,/rot="3420000"/);assert.match(xml,/wpg:wgp/);
});
test("drawing UI exposes pointer handle and modal tools without new persistence",()=>{
 const ui=readFileSync(resolve(root,"app/components/role-portals/documents/DrawingEditor.tsx"),"utf8");
 for(const pat of [/data-rotate="true"/,/drawingPointerAngle\(center,g.start,p/,/onKeyDown=\{keyboard\}/,/title="Size and position"/,/title="Arrange objects"/,/title="Object appearance"/,/onChange\(v\)===false/])assert.match(ui,pat);
});
