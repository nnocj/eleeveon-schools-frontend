import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {newDrawing,makeDrawingObject,drawingBounds,fitDrawingObject,drawingSelection,moveDrawingObjects,resizeDrawingObjects,rotateDrawingObjects,groupDrawingObjects,layerDrawingObjects,alignDrawingObjects,penDrawingObject,validateRichDocument,richImageCount,richPlainText,jpegDimensions,MAX_DRAWING_POINTS} from "../frontend/app/lib/documents/rich-document.ts";
import {drawingSvgMarkup,drawingSvgDataUrl,imageDisplayDimensions,imageLayoutDataUrl} from "../frontend/app/lib/documents/drawing-render.ts";
import {emptyFields,parseCommand,prepareDocument,documentFields,highestRichVersion} from "../frontend/app/lib/documents/document-model.ts";
import {emptyQuestionSet,emptyQuestion,appendQuestion} from "../frontend/app/lib/documents/question-set.ts";
import {buildDocumentDocx} from "../frontend/app/lib/documents/documentExport.ts";
const photo=readFileSync(new URL("./fixtures/rich-diagram.jpeg",import.meta.url)),dims=jpegDimensions(photo),data="data:image/jpeg;base64,"+photo.toString("base64");
const scene=newDrawing("drawing");
const rect={...makeDrawingObject("rect","rect",scene),x:80,y:70};
const ellipse={...makeDrawingObject("ellipse","ellipse",scene),x:280,y:40,rotation:15,fill:"#FDE68A"};
const label={...makeDrawingObject("label","text",scene),x:90,y:180,width:250,height:65,text:"Ɛŋɔ & français <tag>\nSecond line",bold:true,stroke:"#1638A0"};
const arrow={...makeDrawingObject("arrow","arrow",scene),x:200,y:110,rotation:350};
const image={...rect,id:"photo",kind:"image",x:550,y:120,width:120,height:90,data,naturalWidth:dims.width,naturalHeight:dims.height};
const pen=penDrawingObject("pen",[{x:50,y:300},{x:120,y:340},{x:190,y:320},{x:220,y:370}],scene,"#EF4444",4);
const diagram={...scene,caption:"Diagram of ɛ and é",objects:[rect,ellipse,label,arrow,image,pen]};
const rich=()=>validateRichDocument({version:1,blocks:[diagram]});
const validate=s=>validateRichDocument({version:3,blocks:[s]}).blocks[0];
test("editable scenes upgrade only when needed, keep embedded JPEG bytes and Unicode labels, and canonicalize on both sides",()=>{
 const d=rich();assert.equal(d.version,3);assert.equal(richImageCount(d),1);assert.deepEqual(validate(d.blocks[0]),d.blocks[0]);assert.match(richPlainText(d),/Ɛŋɔ & français <tag>/);
 assert.equal(readFileSync(new URL("../frontend/app/lib/documents/rich-document.ts",import.meta.url),"utf8"),readFileSync(new URL("../backend/src/sync/documents/rich-document.ts",import.meta.url),"utf8"));
});
test("version three rejects invalid geometry, untrusted URLs, malformed fill, invalid layout and oversized drawings",()=>{
 for(const o of [{...rect,x:-80},{...rect,rotation:360},{...rect,width:1},{...rect,fill:"url(https://bad.test)"},{...image,data:"https://bad.test/img.jpeg"},{...image,naturalWidth:999},{...pen,points:[{x:1,y:2}]}]){
  assert.throws(()=>validate({...scene,objects:[o]}));
 }
 assert.throws(()=>validate({...scene,objects:[rect,rect]}),/Duplicate/);
 assert.throws(()=>validate({...scene,objects:Array.from({length:41},(_,i)=>({...rect,id:"r"+i}))}),/Too many/);
 assert.throws(()=>validateRichDocument({version:3,blocks:[{...diagram,objects:[image,...[1,2,3].map(i=>({...image,id:"image"+i}))]}]}),/three/);
 assert.throws(()=>validateRichDocument({version:3,blocks:[{id:"img",type:"image",data,...dims,caption:"",layout:{widthPercent:101,align:"center",rotation:0}}]}));
});
test("drag, resize, rotate, group, layer and align preserve identities, coordinates and content",()=>{
 let s=validate({...scene,objects:[rect,ellipse,label]});s=validate(groupDrawingObjects(s,["rect","ellipse"],"g"));
 assert.deepEqual(drawingSelection(s,["rect"]),["rect","ellipse"]);
 s=validate(moveDrawingObjects(s,["rect"],10000,10000));let b=drawingBounds(s.objects.filter(o=>o.group));assert.ok(b.x+b.width<=s.width+1.5&&b.y+b.height<=s.height+1.5);assert.deepEqual(s.objects[2],label);
 s=validate(alignDrawingObjects(s,["ellipse"],"left"));assert.ok(drawingBounds(s.objects.filter(o=>o.group)).x<1);
 s=validate(rotateDrawingObjects(s,["rect"],15));assert.equal(s.objects[0].rotation,15);assert.equal(s.objects[1].rotation,30);
 s=validate(resizeDrawingObjects(s,["rect"],.5));assert.ok(s.objects[0].width<rect.width);
 s=validate(layerDrawingObjects(s,["rect"],"front"));assert.deepEqual(s.objects.map(o=>o.id),["label","rect","ellipse"]);
 s=validate(groupDrawingObjects(s,["rect"]));assert.ok(s.objects.every(o=>!o.group));
 assert.equal(validate({...scene,objects:[fitDrawingObject({...rect,x:-100,y:2000,rotation:35},scene)]}).objects.length,1);
});
test("dense pen gestures are bounded while preserving endpoints and normalized samples",()=>{
 const p=Array.from({length:700},(_,i)=>({x:10+i,y:50+Math.sin(i/9)*20}));
 const o=penDrawingObject("stroke",p,scene,"#223344",3);assert.equal(o.points.length,MAX_DRAWING_POINTS);assert.equal(o.points[0].x,0);assert.equal(o.points.at(-1).x,1000);assert.doesNotThrow(()=>validate({...scene,objects:[o]}));
});
test("older writers cannot strip top-level or nested v3 drawing content; v2 remains readable",()=>{
 const scope={accountId:"a",schoolId:"s",branchId:"b",membershipId:"m",role:"teacher",teacherId:"t"},group={classId:"c",subjectId:"ga",kind:"test"},fields={...emptyFields("test","term"),title:"Drawing"};
 const command=(f,previous,version)=>parseCommand({id:previous?.id??randomUUID(),mutationId:randomUUID(),expectedVersion:previous?.version??0,group,operation:"save",fields:f,richFormatVersion:version});
 const saved=prepareDocument(scope,"staff",command({...fields,richContent:rich()},undefined,3),undefined,1);
 assert.equal(highestRichVersion(saved),3);assert.deepEqual(saved.richContent,rich());
 assert.throws(()=>prepareDocument(scope,"staff",command({...fields,body:"old"},saved,2),saved,2),/Update the app/);
 const edited=prepareDocument(scope,"staff",command({...documentFields(saved),title:"Reuse"},saved,3),saved,3);assert.deepEqual(edited.richContent,saved.richContent);
 const q=appendQuestion(emptyQuestionSet("section"),"section",{...emptyQuestion("q","theory"),prompt:rich()});
 const nested=prepareDocument(scope,"staff",command({...fields,questionSet:q},undefined,3),undefined,1);assert.equal(highestRichVersion(nested),3);
 assert.throws(()=>prepareDocument(scope,"staff",command({...fields,questionSet:emptyQuestionSet("section")},nested,2),nested,2),/Update the app/);
});
test("vector print markup escapes labels; rotated images retain data and dimensions",()=>{
 const svg=drawingSvgMarkup(rich().blocks[0]);assert.match(svg,/Ɛŋɔ &amp; français &lt;tag&gt;/);assert.doesNotMatch(svg,/<tag>/);assert.match(svg,/<ellipse/);assert.match(svg,/<path/);assert.match(svg,/data:image\/jpeg;base64,/);
 assert.equal(Buffer.from(drawingSvgDataUrl(rich().blocks[0]).split(",")[1],"base64").toString(),svg);
 const im={id:"standalone",type:"image",data,...dims,caption:"Rotated",layout:{widthPercent:50,align:"right",rotation:90}};
 assert.deepEqual(imageDisplayDimensions(im),{width:dims.height,height:dims.width});assert.match(Buffer.from(imageLayoutDataUrl(im).split(",")[1],"base64").toString(),/rotate\(90\)/);
});
function unzip(buffer){
 const b=new Uint8Array(buffer),v=new DataView(buffer),out={};let i=0;
 while(v.getUint32(i,true)===0x04034b50){const n=v.getUint16(i+26,true),extra=v.getUint16(i+28,true),len=v.getUint32(i+18,true),key=new TextDecoder().decode(b.slice(i+30,i+30+n)),start=i+30+n+extra;out[key]=b.slice(start,start+len);i=start+len;}
 return out;
}
test("Word stores native shape groups, editable labels, vector pen paths and embedded image relationships",()=>{
 const content=validateRichDocument({version:3,blocks:[diagram,{id:"im",type:"image",data,...dims,caption:"Rotated",layout:{widthPercent:40,align:"right",rotation:90}},{...scene,id:"drawing2",objects:[rect]}]});
 const buf=buildDocumentDocx({title:"Editable diagrams",body:"",school:"Eleeveon Example School",branch:"Main",className:"Basic 6",subjectName:"Science",period:"Term 1",documentType:"Test paper",richContent:content});
 const files=unzip(buf),xml=new TextDecoder().decode(files["word/document.xml"]),rels=new TextDecoder().decode(files["word/_rels/document.xml.rels"]);
 for(const str of ["<wpg:wgp>","<wps:wsp>","<wps:txbx>","<a:custGeom>","Ɛŋɔ &amp; français &lt;tag&gt;",'prst="ellipse"','rot="5400000"','w:val="right"'])assert.ok(xml.includes(str),str);
 assert.equal(new Set([...xml.matchAll(/<wp:docPr id="(\d+)"/g)].map(m=>m[1])).size,3);assert.match(rels,/rIdImage1/);assert.match(rels,/rIdImage2/);assert.deepEqual(Buffer.from(files["word/media/image1.jpeg"]),photo);assert.deepEqual(Buffer.from(files["word/media/image2.jpeg"]),photo);
 if(process.env.PHASE8D_DOCX)writeFileSync(process.env.PHASE8D_DOCX,Buffer.from(buf));
});
