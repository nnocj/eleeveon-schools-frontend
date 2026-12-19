import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {validateRichDocument,richFromPlain,richPlainText,richRunText,formatRichSelection,replaceRichRunText,moveRichBlock,jpegDimensions,jpegBytes} from "../frontend/app/lib/documents/rich-document.ts";
import {fieldsFor,emptyFields,parseCommand,prepareDocument,documentFields} from "../frontend/app/lib/documents/document-model.ts";
import {buildDocumentDocx,documentPlainText,crc32} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const photo=readFileSync(new URL("./fixtures/rich-diagram.jpeg",import.meta.url));
const photoData="data:image/jpeg;base64,"+photo.toString("base64");
const illustration={id:"diagram",type:"image",data:photoData,...jpegDimensions(photo),caption:"Ɛɔŋ & diagram"};
const paragraph=(id,text,style="paragraph",marks=[])=>({id,type:"text",style,align:"left",runs:[{text,marks}]});
const doc=()=>({version:1,blocks:[paragraph("p","Ga ɛ́ɔŋ et français","heading1",["bold"]),paragraph("n1","Read carefully","numbered"),paragraph("n2","Show working","numbered"),{id:"table",type:"table",header:true,rows:[["Word","Meaning"],["ŋɔ","Word"]]}, {id:"math",type:"equation",mode:"fraction",expression:"",numerator:"x²+1",denominator:"2"},illustration]});
const group={classId:"c",subjectId:"math",kind:"test"};
const scope={accountId:"a",schoolId:"s",branchId:"b",role:"teacher",membershipId:"m",teacherId:"t"};
const fields={...emptyFields("test","term"),title:"Test"};
const command=(changes={})=>parseCommand({id:randomUUID(),mutationId:randomUUID(),expectedVersion:0,group,operation:"save",fields,...changes});
test("rich protocol is identical on both sides and canonicalizes formatting and fallback text",()=>{
 assert.equal(read("frontend/app/lib/documents/rich-document.ts"),read("backend/src/sync/documents/rich-document.ts"));
 const original=doc(),normalized=validateRichDocument(original);assert.deepEqual(original,normalized);
 assert.equal(richPlainText(normalized),"Ga ɛ́ɔŋ et français\n1. Read carefully\n2. Show working\nWord\tMeaning\nŋɔ\tWord\n(x²+1) / (2)\n[Image: Ɛɔŋ & diagram]");
 assert.deepEqual(validateRichDocument({...original,ignored:"untrusted",blocks:[{...original.blocks[0],runs:[{text:"Yes",marks:["italic","bold","bold"]}]}]}),{version:1,blocks:[paragraph("p","Yes","heading1",["bold","italic"])]});
});
test("plain documents remain plain and can be converted without losing Unicode or line breaks",()=>{
 const body="Ga ɛ́ ɔ̀ ŋ\nFrançais çù\n\nLine";
 const old=fieldsFor("test",{...fields,body});assert.equal(old.body,body);assert.equal(old.richContent,undefined);
 const content=richFromPlain(body);assert.equal(richPlainText(validateRichDocument(content)),body);
 const normalized=fieldsFor("test",{...fields,body:"ignored",richContent:content});assert.equal(normalized.body,body);
});
test("invalid formatting, unknown blocks, duplicate ids, uneven and oversized tables are rejected",()=>{
 for(const blocks of [
 [{...paragraph("x","bad"),style:"<script>"}],[{...paragraph("x","bad"),runs:[{text:"bad",marks:["script"]}]}],
 [{id:"x",type:"html",html:"<img>"}],[paragraph("x","a"),paragraph("x","b")],
 [{id:"t",type:"table",header:true,rows:[["a"],["b","c"]]}],
 [{id:"t",type:"table",header:true,rows:[Array(9).fill("a")]}],
 Array.from({length:81},(_,i)=>paragraph(String(i),"a")),
 [paragraph("x","a".repeat(32001))]
 ])assert.throws(()=>validateRichDocument({version:1,blocks}));
 assert.throws(()=>validateRichDocument({...doc(),version:6}),/structure/);
});
test("compressed illustrations are bounded, must be genuine frame dimensions and cannot be remote URLs",()=>{
 assert.deepEqual(Buffer.from(jpegBytes(photoData)),photo);
 for(const bad of [{...illustration,width:9999},{...illustration,width:illustration.width+1},{...illustration,data:"https://example.com/photo.jpg"},{...illustration,data:"data:image/jpeg;base64,SGVsbG8="}])assert.throws(()=>validateRichDocument({version:1,blocks:[bad]}));
 assert.throws(()=>validateRichDocument({version:1,blocks:Array.from({length:4},(_,i)=>({...illustration,id:"img"+i}))}),/three/);
 assert.throws(()=>validateRichDocument({version:1,blocks:[paragraph("long","ɛ".repeat(32000))]}),/large/);
});
test("selection formatting, Unicode inserts, and block movement preserve unchanged styled text",()=>{
 const runs=[{text:"a",marks:["bold"]},{text:"bc ɛ́",marks:[]}];
 const changed=formatRichSelection(runs,1,3,"italic");
 assert.deepEqual(changed,[{text:"a",marks:["bold"]},{text:"bc",marks:["italic"]},{text:" ɛ́",marks:[]}]);
 assert.deepEqual(formatRichSelection(changed,1,3,"italic"),runs);
 const replaced=replaceRichRunText(changed,"aŋ ɛ́",["underline"],{start:1,end:3});
 assert.deepEqual(replaced,[{text:"a",marks:["bold"]},{text:"ŋ",marks:["underline"]},{text:" ɛ́",marks:[]}]);
 assert.equal(richRunText(replaceRichRunText([{text:"a😀b",marks:[]}],"a😁b")),"a😁b");
 const d=doc(),moved=moveRichBlock(d,"math",-1);
 assert.equal(moved.blocks[3].id,"math");assert.equal(d.blocks[3].id,"table");
 assert.equal(moveRichBlock(d,"p",-1),d);
});
test("rich content survives create, relabel, copy, archive and deletion; obsolete client cannot erase formatting",()=>{
 const content=doc(),original=prepareDocument(scope,"user",command({fields:{...fields,richContent:content}}),undefined,1);
 assert.deepEqual(original.richContent,content);
 assert.equal(original.body,richPlainText(content));
 const update=prepareDocument(scope,"user",command({id:original.id,expectedVersion:1,fields:{...documentFields(original),archived:true,academicPeriodId:"next"}}),original,2);
 assert.deepEqual(update.richContent,content);assert.equal(update.createdAt,1);assert.equal(update.archived,true);assert.equal(update.academicPeriodId,"next");
 const copied=prepareDocument(scope,"user",command({fields:{...documentFields(update),title:"Copy"}}),undefined,3);
 assert.notEqual(copied.id,original.id);assert.deepEqual(copied.richContent,content);
 assert.throws(()=>prepareDocument(scope,"user",command({id:original.id,expectedVersion:1,fields:{...fields,body:original.body}}),original,4),/Update the app/);
 const deleted=prepareDocument(scope,"user",command({id:original.id,expectedVersion:1,operation:"delete",fields}),original,5);
 assert.equal(deleted.isDeleted,true);assert.deepEqual(deleted.richContent,content);
});
function unpack(buffer){
 const b=new Uint8Array(buffer),d=new DataView(buffer),out={};let at=0;
 while(d.getUint32(at,true)===0x04034b50){
  const len=d.getUint32(at+18,true),nameLen=d.getUint16(at+26,true),extra=d.getUint16(at+28,true);
  const name=new TextDecoder().decode(b.subarray(at+30,at+30+nameLen)),start=at+30+nameLen+extra,data=b.slice(start,start+len);
  assert.equal(crc32(data),d.getUint32(at+14,true));out[name]=data;at=start+len;
 }
 return out;
}
test("Word contains native editable XML marks, tables, fractions, Unicode and embedded JPEG",()=>{
 const source={title:"Test","school":"Example","branch":"Main",className:"Basic 6",subjectName:"Math",documentType:"Mock",period:"Term 1",body:"legacy",richContent:doc()};
 const zip=unpack(buildDocumentDocx(source)),str=name=>new TextDecoder().decode(zip[name]),xml=str("word/document.xml");
 for(const value of ["<w:b/>","<w:tbl>","<m:f>","Ga ɛ́ɔŋ et français","<w:drawing>","Ɛɔŋ &amp; diagram"])assert.ok(xml.includes(value),value);
 assert.match(str("word/_rels/document.xml.rels"),/media\/image1\.jpeg/);
 assert.deepEqual(Buffer.from(zip["word/media/image1.jpeg"]),photo);
 assert.match(str("[Content_Types].xml"),/image\/jpeg/);
 assert.ok(documentPlainText(source).includes("Word\tMeaning"));assert.ok(!documentPlainText(source).includes("legacy"));
});
test("existing authentication guards local drafts, cached metadata and verified rich writes",()=>{
 const store=read("frontend/app/lib/documents/documentStore.ts"),service=read("backend/src/sync/sync.service.ts"),ui=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),controller=read("backend/src/sync/sync.controller.ts");
 assert.match(store,/version\(2\)\.stores\(\{entries:.*drafts:/);
 assert.match(store,/readDocumentDraft[\s\S]*?guard\(\);[\s\S]*?canAccessGroup\(scope,draft.group,relations\)/);
 assert.match(store,/saveDocumentDraft[\s\S]*?canAccessGroup\(scope,group,relations\)/);
 assert.match(store,/documents\/format/);
 assert.match(store,/formatVersion!==RICH_FORMAT_VERSION/);
 assert.match(store,/matchesDocumentAcknowledgement\(cmd,record\)/);assert.match(read("frontend/app/lib/documents/document-integration.ts"),/fieldsFor\(command.group.kind,documentFields\(record\)\)/);
 assert.match(store,/knownVersions/);assert.match(store,/unchangedIds/);
 assert.match(service,/select:\{localId:true,version:true\}/);
 assert.match(service,/verifiedDocumentScope\(tx,actor,dto,false\)/);
 assert.match(service,/entries.length>1000/);
 assert.match(controller,/documents\/format/);
 assert.match(ui,/Draft recovered on this device/);
 assert.match(ui,/setTimeout\(\(\)=>\{draftTimer.current=null;queueDraft\(edit\);\},650\)/);
 assert.match(ui,/deleteDocumentDraft\(scope,session.key,session.expectedUpdatedAt\)/);assert.match(store,/draftWriteDecision\(existing,next,expectedUpdatedAt\)/);
});
test("phase 7D full package carries previous overlays; editor-only still updates both repositories",()=>{
 const m=JSON.parse(read("manifest-phase8k3.json"));
 assert.ok(m.includes.includes("7C"));assert.equal(m.editorPaths.length,249);assert.equal(m.editorBackendPaths.length,6);
 for(const [folder,all] of [["frontend",m.files],["backend",m.backendFiles]])for(const f of all)assert.equal(f.targetHash,createHash("sha256").update(f.binary?readFileSync(new URL("../"+folder+"/"+f.path,import.meta.url)):read(folder+"/"+f.path).replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"")).digest("hex"),f.path);
 const push=read("Apply-and-Push-Phase8K3.ps1"),apply=read("Apply-Phase8K3.ps1");
 assert.match(apply,/\$manifest.latestBackendPaths/);assert.match(push,/\$manifest.latestBackendPaths/);assert.match(push,/\$manifest.latestPaths/);
 assert.doesNotMatch(push,/(npm|pnpm|yarn)\s+(run\s+)?build|prisma\s+(migrate|generate)/i);
});
