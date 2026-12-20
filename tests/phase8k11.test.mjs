import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=name=>import(pathToFileURL(resolve(root,"app/lib/documents",name)).href);
const {createEducationalDrawing,EDUCATIONAL_PRESETS,EDUCATIONAL_GROUPS,parseChartData}=await load("educational-diagrams.ts");
const {drawingBounds,validateRichDocument,newDrawing,makeDrawingObject,MAX_DRAWING_OBJECTS}=await load("rich-document.ts");
const {drawingSvgMarkup}=await load("drawing-render.ts");
const {fitDrawingFrame,resizeDrawingFrame}=await load("drawing-frame.ts");
const {buildDocumentDocx}=await load("documentExport.ts");
const make=(preset,options={})=>createEducationalDrawing("diagram",preset,options);
const validate=d=>validateRichDocument({version:1,blocks:[d]});
const labels=d=>d.objects.filter(o=>o.kind==="text").map(o=>o.text);
const near=(a,b,t=2)=>assert.ok(Math.abs(a-b)<=t,`${a} differs from ${b}`);
const endpoint=o=>{const p=o.points[o.points.length-1];return {x:o.x+p.x/1000*o.width,y:o.y+p.y/1000*o.height};};
test("all fifteen grouped presets are valid editable drawings within limits",()=>{
 assert.equal(EDUCATIONAL_PRESETS.length,15);assert.deepEqual([...EDUCATIONAL_GROUPS.flatMap(g=>g.presets)].sort(),[...EDUCATIONAL_PRESETS].sort());
 for(const p of EDUCATIONAL_PRESETS){const d=make(p);assert.ok(d.objects.length>0&&d.objects.length<=MAX_DRAWING_OBJECTS,p);validate(d);assert.match(drawingSvgMarkup(d),/<svg/);}
});
test("clock hands use exact minute and progressive hour geometry",()=>{
 const d=make("clock",{clock:{hour:3,minute:30,hands:true,digital:true}});
 const hands=d.objects.filter(o=>o.kind==="pen").slice(-2),h=endpoint(hands[0]),m=endpoint(hands[1]);
 near(h.x,400+94*Math.sin(3.5*Math.PI/6));near(h.y,210-94*Math.cos(3.5*Math.PI/6));near(m.x,400);near(m.y,342);
 assert.ok(labels(d).includes("3:30"));
 assert.throws(()=>make("clock",{clock:{hour:13,minute:60,hands:true,digital:false}}),/hour/);
});
test("blank clock omits hands and digital answer",()=>{
 const blank=make("clock",{clock:{hour:NaN,minute:NaN,hands:false,digital:true}});
 assert.equal(blank.objects.filter(o=>o.kind==="pen").length,14);
 assert.equal(labels(blank).length,12);assert.ok(!labels(blank).some(x=>x.includes(":")));validate(blank);
});
test("angle directions and answer suppression",()=>{
 for(const n of [5,45,90,135,175]){
  const d=make("angle",{angle:{degrees:n,showDegrees:false}}),p=endpoint(d.objects.filter(o=>o.kind==="pen")[1]);
  const degree=Math.atan2(344-p.y,p.x-400)*180/Math.PI;near(degree,n,1);
  assert.ok(!labels(d).includes(n+"°"));validate(d);
 }
 assert.ok(labels(make("angle",{angle:{degrees:120,showDegrees:true}})).includes("120°"));
 assert.throws(()=>make("angle",{angle:{degrees:180,showDegrees:true}}));
});
test("fraction strip has exact count and optional answer caption",()=>{
 for(const parts of [2,7,12]){const d=make("fraction_strip",{fraction:{parts,shaded:2,showFraction:false}}),rects=d.objects.filter(o=>o.kind==="rect");
  assert.equal(rects.length,parts);assert.equal(rects.filter(o=>o.fill!=="none").length,2);assert.equal(rects.reduce((sum,o)=>sum+o.width,0),660);assert.equal(labels(d).length,0);validate(d);}
 assert.ok(labels(make("fraction_strip",{fraction:{parts:5,shaded:2,showFraction:true}})).includes("2 / 5"));
 assert.throws(()=>make("fraction_strip",{fraction:{parts:4,shaded:5,showFraction:false}}));
});
test("two- and three-set Venn diagrams preserve custom language labels",()=>{
 for(const sets of [2,3]){const names=["A","Ɛ","Ɔ̃́"];const d=make("venn",{venn:{sets,labels:names}});assert.equal(d.objects.filter(o=>o.kind==="ellipse").length,sets);assert.deepEqual(labels(d),names.slice(0,sets));validate(d);}
 assert.throws(()=>make("venn",{venn:{sets:3,labels:["A","B"]}}));
});
test("square grid allows largest safe dimensions within drawing-object cap",()=>{
 const d=make("grid",{grid:{columns:20,rows:16}});assert.equal(d.objects.length,38);
 const x=d.objects.slice(0,21),y=d.objects.slice(21);
 near(x[1].x-x[0].x,y[1].y-y[0].y);validate(d);
 assert.throws(()=>make("grid",{grid:{columns:21,rows:16}}));
});
test("chart values can be hidden while preserving the bars or points",()=>{
 const chart=parseChartData("A, 13\nB, 17\nC, -11");
 for(const p of ["bar_chart","line_chart"]){const a=make(p,{chart,showValues:true}),b=make(p,{chart,showValues:false});assert.equal(a.objects.length-b.objects.length,3);assert.ok(!labels(b).includes("13"));validate(b);}
});
test("science and computing diagrams are editable and correctly ordered",()=>{
 assert.deepEqual(labels(make("food_chain")),["Grass","Grasshopper","Frog","Snake"]);
 assert.deepEqual(labels(make("water_cycle")),["Condensation","Precipitation","Collection","Evaporation"]);
 assert.ok(make("cuboid").objects.length<=MAX_DRAWING_OBJECTS);
 assert.ok(labels(make("flowchart")).includes("Decision?"));
});
const base=newDrawing("frame");
const shape=(id,x,y,extra={})=>({...makeDrawingObject(id,"arrow",base),x,y,...extra});
test("frame resizing retains object size and orientation",()=>{
 const d={...base,objects:[shape("a",300,200,{rotation:36})]};
 const r=resizeDrawingFrame(d,1000,600,"center");
 assert.deepEqual([r.width,r.height,r.objects[0].x,r.objects[0].y],[1000,600,400,270]);
 assert.equal(r.objects[0].width,d.objects[0].width);assert.equal(r.objects[0].rotation,36);validate(r);
 const tl=resizeDrawingFrame(d,1000,600,"top_left");assert.equal(tl.objects[0].x,300);assert.equal(tl.objects[0].y,200);
 assert.throws(()=>resizeDrawingFrame(d,240,120,"top_left"),/clip/);assert.throws(()=>resizeDrawingFrame(d,1001,460,"center"),/width/);
});
test("fit removes excess whitespace with no distortion and retains rotated bounds",()=>{
 const d={...base,objects:[shape("a",330,210,{rotation:37,strokeWidth:8})]};
 const r=fitDrawingFrame(d,24);assert.ok(r.width<d.width&&r.height<d.height);assert.equal(r.objects[0].width,d.objects[0].width);assert.equal(r.objects[0].rotation,37);
 const b=drawingBounds(r.objects);assert.ok(b.x>=28-1&&b.y>=28-1);validate(r);
 assert.throws(()=>fitDrawingFrame(base),/Add an object/);
});
test("new templates and fitted drawing keep editable Word vector paths",()=>{
 const d=fitDrawingFrame(make("clock",{clock:{hour:7,minute:15,hands:true,digital:false}}));
 const doc=validate(d);const xml=new TextDecoder().decode(buildDocumentDocx({title:"Clock",body:"",school:"School",branch:"Campus",className:"Basic 6",subjectName:"Math",period:"Term 1",documentType:"Test Paper",richContent:doc}));
 assert.match(xml,/wpg:wgp/);assert.match(xml,/a:custGeom/);assert.match(xml,/Clock face/);
});
test("picker uses grouped controls, optional captions and no false success on limits",()=>{
 const p=readFileSync(resolve(root,"app/components/role-portals/documents/EducationalDiagramPicker.tsx"),"utf8");
 const r=readFileSync(resolve(root,"app/components/role-portals/documents/RichDocumentEditor.tsx"),"utf8");
 const d=readFileSync(resolve(root,"app/components/role-portals/documents/DrawingEditor.tsx"),"utf8");
 assert.match(p,/<optgroup/);assert.match(p,/caption:caption.trim\(\)/);assert.match(p,/if\(ok===false\)/);assert.match(r,/if\(ok\)setDiagramsOpen\(false\)/);assert.match(d,/title="Drawing canvas"/);
});
