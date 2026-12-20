import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=name=>import(pathToFileURL(resolve(root,"app/lib/documents",name)).href);
const {paginateDocument}=await load("page-pagination.ts");
const {insertDocumentBreak,checkSectionBreak}=await load("page-break-edit.ts");
const {DEFAULT_PAGE_LAYOUT}=await load("page-layout.ts");
const {validateRichDocument,richRunText,newDrawing,makeDrawingObject,MAX_RICH_BLOCKS}=await load("rich-document.ts");
const {rotateDrawingByAngle}=await load("drawing-angle.ts");
const {drawingSvgMarkup}=await load("drawing-render.ts");
const {buildDocumentDocx}=await load("documentExport.ts");
const geom={width:600,height:100,gap:20};
const item=(id,h,more={})=>({kind:"item",value:{id,h,...more}});
const adapter={measure:(b,w)=>b.widths?b.widths(w):b.h,split:(b,w,h)=>b.split&&h>0&&h<b.h?[{...b,h},{...b,h:b.h-h}]:null};
const paginate=t=>paginateDocument(t,geom,adapter);
const flat=p=>p.bands.flatMap(b=>b.cells.flatMap(c=>c.items.map(i=>i.id)));
test("page overflow and explicit breaks preserve ordered content",()=>{
 const p=paginate([item("a",55),item("b",55),{kind:"page"},item("c",10),{kind:"page"}]);
 assert.deepEqual(p.map(flat),[["a"],["b"],["c"]]);
});
test("two columns respect width and column breaks",()=>{
 const p=paginate([{kind:"section",columns:2},item("a",0,{widths:w=>{assert.equal(w,290);return 25;}}),{kind:"column"},item("b",35),item("c",70)]);
 assert.deepEqual(p.map(flat),[["a","b"],["c"]]);assert.equal(p[0].bands[0].cells[1].items[0].id,"b");
});
test("continuous and next page section changes keep distinct bands",()=>{
 const p=paginate([item("a",15),{kind:"section",columns:2},item("b",40),{kind:"column"},item("c",35),{kind:"section",columns:1,nextPage:true},item("d",10)]);
 assert.equal(p[0].bands.length,2);assert.equal(p[0].bands[1].height,40);assert.deepEqual(p.map(flat),[["a","b","c"],["d"]]);
});
test("heading stays with following short content",()=>{
 const p=paginate([item("filler",70),{...item("heading",15),keepNext:true},item("body",25)]);
 assert.deepEqual(p.map(flat),[["filler"],["heading","body"]]);
});
test("splitting long text never drops content",()=>{
 const p=paginate([item("a",245,{split:true})]);assert.deepEqual(p.map(p=>p.bands[0].cells[0].height),[100,100,45]);assert.equal(p.flatMap(flat).length,3);
});
test("oversized indivisible objects and page cap trigger safe native fallback",()=>{
 assert.throws(()=>paginate([item("a",110)]),/indivisible/);
 assert.throws(()=>paginateDocument([item("a",80),item("b",80)],{...geom,maxPages:1},adapter),/limit/);
});
const paragraph=(id,text,marks=[])=>({id,type:"text",style:"paragraph",align:"left",runs:[{text,marks}]});
const doc=(...blocks)=>validateRichDocument({version:1,blocks});
const marker={id:"break1",type:"layout_break",kind:"page",columns:1,start:"continuous"};
let serial=0;const nextId=()=>"new"+ ++serial;
test("break at caret preserves styles, graphemes and surrounding text",()=>{
 const d=doc(paragraph("a","aɔ̃́b",["bold"]),paragraph("tail","later"));
 const result=insertDocumentBreak(d,"a",3,marker,nextId);
 assert.deepEqual(result.document.blocks.map(b=>b.type==="text"?richRunText(b.runs):b.type),["a","layout_break","ɔ̃́b","later"]);
 assert.equal(result.document.blocks[0].id,"a");assert.deepEqual(result.document.blocks[2].runs[0].marks,["bold"]);
 assert.equal(result.caret.id,result.document.blocks[2].id);
});
test("break before text preserves its identity and after object creates continuation",()=>{
 const d=doc(paragraph("a","text"));const r=insertDocumentBreak(d,"a",0,marker,nextId);
 assert.equal(r.document.blocks[1].id,"a");
 const v=insertDocumentBreak(doc({id:"t",type:"table",header:false,rows:[["abc"]]}),"t",0,marker,nextId);
 assert.equal(v.document.blocks[0].type,"table");assert.equal(v.document.blocks[2].type,"text");
});
test("invalid columns and block limits reject without data loss",()=>{
 assert.throws(()=>checkSectionBreak({...DEFAULT_PAGE_LAYOUT,paperSize:"A5"},{...marker,kind:"section",columns:3}),/narrow/);
 const d=doc(...Array.from({length:MAX_RICH_BLOCKS},(_,i)=>paragraph("p"+i,"abc")));
 assert.throws(()=>insertDocumentBreak(d,"p0",1,marker,nextId));assert.equal(d.blocks.length,MAX_RICH_BLOCKS);
});
const scene=()=>{const d=newDrawing("canvas");return {...d,objects:[makeDrawingObject("arrow","arrow",d),{...makeDrawingObject("rect","rect",d),x:100,y:100}]}};
test("set exact rotation, relative negative rotation, normalize, reject invalid angles",()=>{
 const d=scene();let r=rotateDrawingByAngle(d,["arrow"],37,"absolute");assert.equal(r.objects[0].rotation,37);assert.equal(r.objects[1],d.objects[1]);
 r=rotateDrawingByAngle(r,["arrow"],-45,"relative");assert.equal(r.objects[0].rotation,352);
 assert.equal(rotateDrawingByAngle(r,["arrow"],-8,"absolute"),r);
 assert.throws(()=>rotateDrawingByAngle(r,["arrow"],NaN,"relative"));assert.throws(()=>rotateDrawingByAngle(r,["arrow"],12.5,"relative"));
 assert.throws(()=>rotateDrawingByAngle(r,["arrow","rect"],90,"absolute"));
});
test("relative rotation keeps grouped objects and exports the exact angle",()=>{
 const d=scene();const grouped={...d,objects:d.objects.map(o=>({...o,group:"g"}))};
 const r=rotateDrawingByAngle(grouped,["arrow"],37,"relative");
 assert.deepEqual(r.objects.map(o=>[o.rotation,o.group]),[[37,"g"],[37,"g"]]);
 assert.match(drawingSvgMarkup(r),/rotate\(37 /);
 const content={title:"Drawing",body:"",school:"School",branch:"Campus",className:"Basic 6",subjectName:"Computing",period:"Term 1",documentType:"Lesson Note",richContent:doc(r)};
 const xml=new TextDecoder().decode(buildDocumentDocx(content));assert.match(xml,/rot="2220000"/);
});
test("Word export retains paper geometry, breaks, running headers and page fields",()=>{
 const r=doc(paragraph("a","first"),marker,paragraph("b","second"),{...marker,id:"break2",kind:"section",columns:2,start:"next_page"},paragraph("c","third"),{...marker,id:"break3",kind:"column"},paragraph("d","fourth"));
 const source={title:"Test",body:"",school:"School",branch:"Campus",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test Paper",richContent:r,pageLayout:{...DEFAULT_PAGE_LAYOUT,header:"school_title",footerText:"School document",pageNumbers:"number_total",orientation:"landscape"}};
 const xml=new TextDecoder().decode(buildDocumentDocx(source));
 for(const pattern of [/w:orient="landscape"/,/w:br w:type="page"/,/w:br w:type="column"/,/w:cols w:num="2"/,/w:updateFields/,/NUMPAGES/,/School document/,/w:headerReference/])assert.match(xml,pattern);
});
