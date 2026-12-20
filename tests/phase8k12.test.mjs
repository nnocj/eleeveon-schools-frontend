import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=name=>import(pathToFileURL(resolve(root,"app/lib/documents",name)).href);
const {createTable,resizeDocumentTable,changeTableAxis,transposeDocumentTable,parseDocumentTableText,pasteDocumentTable,documentTableTsv,nextDocumentTableCell}=await load("table-tools.ts");
const {validateRichDocument}=await load("rich-document.ts");
const {buildDocumentDocx}=await load("documentExport.ts");
const t=(rows,header=true)=>({id:"table",type:"table",header,rows});
const validate=table=>validateRichDocument({version:1,blocks:[table]});
test("custom size creates independent cells and retains canonical schema",()=>{
 const x=createTable("t",12,8,false);assert.equal(x.rows.length,12);assert.equal(x.rows[0].length,8);x.rows[0][0]="a";assert.equal(x.rows[1][0],"");validate(x);
 assert.throws(()=>createTable("t",13,1));assert.throws(()=>createTable("t",1,9));assert.throws(()=>createTable("t",1.2,4));
});
test("resizing retains contents and refuses silent shrink of nonempty cells",()=>{
 const x=t([["A","B"],["C",""]]);const a=resizeDocumentTable(x,3,4);assert.deepEqual(a.rows,[["A","B","",""],["C","","",""],["","","",""]]);assert.equal(a.header,true);
 assert.throws(()=>resizeDocumentTable(x,1,2),/filled/);assert.throws(()=>resizeDocumentTable(x,2,1),/filled/);assert.equal(resizeDocumentTable(a,2,2).rows.length,2);
});
test("row insertion occurs at the selected position",()=>{
 const x=t([["A","B"],["C","D"]]);let r=changeTableAxis(x,{row:1,col:0},"row","before");assert.deepEqual(r.table.rows,[["A","B"],["",""],["C","D"]]);assert.deepEqual(r.cell,{row:1,col:0});
 r=changeTableAxis(r.table,r.cell,"row","after");assert.deepEqual(r.table.rows,[["A","B"],["",""],["",""],["C","D"]]);assert.equal(r.cell.row,2);assert.deepEqual(x.rows,[["A","B"],["C","D"]]);
});
test("column insertion, movement and deletion preserve every adjacent cell",()=>{
 const x=t([["A","B","C"],["D","E","F"]]);let r=changeTableAxis(x,{row:1,col:1},"column","after");assert.deepEqual(r.table.rows,[["A","B","","C"],["D","E","","F"]]);
 r=changeTableAxis(r.table,{row:1,col:3},"column","previous");assert.deepEqual(r.table.rows,[["A","B","C",""],["D","E","F",""]]);assert.equal(r.cell.col,2);
 r=changeTableAxis(r.table,{row:1,col:3},"column","delete");assert.deepEqual(r.table.rows,x.rows);validate(r.table);
});
test("clear and move row operate on selected row only",()=>{
 const x=t([["A","B"],["C","D"],["E","F"]]);let r=changeTableAxis(x,{row:2,col:1},"row","previous");assert.deepEqual(r.table.rows,[["A","B"],["E","F"],["C","D"]]);r=changeTableAxis(r.table,r.cell,"row","clear");assert.deepEqual(r.table.rows,[["A","B"],["",""],["C","D"]]);
 assert.throws(()=>changeTableAxis(t([["A"]]),{row:0,col:0},"row","delete"));
});
test("transpose preserves data and explicitly turns off header row",()=>{
 const x=t([["A","B","C"],["D","E","F"]]);const r=transposeDocumentTable(x);assert.deepEqual(r.rows,[["A","D"],["B","E"],["C","F"]]);assert.equal(r.header,false);
 assert.throws(()=>transposeDocumentTable(createTable("t",12,3)),/limit/);
});
test("spreadsheet text supports tabs, quoted cells, blank columns and Ghanaian characters",()=>{
 const raw='Name\tValue\tNotes\r\nƐsi\t001\t"first\nsecond"\r\nƆ̃́\t\t"quote ""test"""\r\n';
 const rows=parseDocumentTableText(raw,"\t");
 assert.deepEqual(rows,[["Name","Value","Notes"],["Ɛsi","001","first\nsecond"],["Ɔ̃́","","quote \"test\""]]);validate(t(rows));
 assert.deepEqual(parseDocumentTableText('A,"B,C"\nD',","),[["A","B,C"],["D",""]]);
});
test("pasting into selected cell expands, counts affected cells and retains unrelated text",()=>{
 const x=t([["Name","Age"],["Ama","9"],["Kojo","10"]]);const result=pasteDocumentTable(x,{row:1,col:1},[["11","Class"],["","Basic 5"],["12","Basic 6"]]);
 assert.equal(result.overwritten,2);assert.deepEqual(result.table.rows,[["Name","Age",""],["Ama","11","Class"],["Kojo","","Basic 5"],["","12","Basic 6"]]);
 assert.equal(x.rows[1][1],"9");validate(result.table);
});
test("paste rejects overflow, invalid quoting and overlong cells without truncation",()=>{
 assert.throws(()=>parseDocumentTableText('"unclosed',","));assert.throws(()=>parseDocumentTableText(Array.from({length:13},()=> "a").join("\n"),"\t"));assert.throws(()=>parseDocumentTableText("x".repeat(2001),"\t"));
 const x=createTable("t",12,8);assert.throws(()=>pasteDocumentTable(x,{row:11,col:7},[["A","B"]]));assert.throws(()=>pasteDocumentTable(x,{row:0,col:0},[["A"],["B","C"]]));
});
test("TSV round trip preserves formulas as literal text, quoting and whitespace",()=>{
 const x=t([["x","=A1+1"],["a\tb","c\nd"],["quote \"x\"","  "]]);
 assert.deepEqual(parseDocumentTableText(documentTableTsv(x),"\t"),x.rows);
 assert.equal(documentTableTsv(x,{start:{row:1,col:1},end:{row:0,col:1}}),'=A1+1\r\n"c\nd"');
});
test("cell navigation crosses rows and releases Tab at outer edges",()=>{
 const x=t([["a","b"],["c","d"]]);assert.deepEqual(nextDocumentTableCell(x,{row:0,col:1}),{row:1,col:0});
 assert.deepEqual(nextDocumentTableCell(x,{row:1,col:0},true),{row:0,col:1});assert.equal(nextDocumentTableCell(x,{row:0,col:0},true),null);assert.equal(nextDocumentTableCell(x,{row:1,col:1}),null);
});
test("real Word export retains data, editable cells, header, line breaks and blank answer space",()=>{
 const x=t([["Question","Answer","Mark"],["Ɛsi","Line one\nLine two",""]]);const xml=new TextDecoder().decode(buildDocumentDocx({title:"Table",body:"",school:"School",branch:"Campus",className:"Basic 6",subjectName:"Ga",period:"Term 1",documentType:"Test Paper",richContent:validate(x)}));
 assert.match(xml,/<w:tblHeader\/>/);assert.match(xml,/<w:trHeight w:val="400" w:hRule="atLeast"\/>/);assert.match(xml,/<w:tblCellMar>/);assert.match(xml,/Ɛsi/);assert.match(xml,/Line one<\/w:t><w:br\/><w:t xml:space="preserve">Line two/);
});
test("modal, clipboard preview consent, WAK navigation and stale table guard are wired",()=>{
 const r=readFileSync(resolve(root,"app/components/role-portals/documents/RichDocumentEditor.tsx"),"utf8"),w=readFileSync(resolve(root,"app/components/role-portals/documents/WakDocumentEditor.tsx"),"utf8"),d=readFileSync(resolve(root,"app/components/role-portals/documents/TableDesigner.tsx"),"utf8");
 assert.match(r,/tableDialog&&<AuthoringDialog/);assert.match(r,/JSON.stringify\(current\)!==JSON.stringify\(tableDialog.table\)/);assert.match(r,/onBodyTab=\{block.type==="table"\?navigateTable/);assert.match(w,/onBodyTab\?\.\(e.shiftKey\)/);assert.match(w,/onBodyTablePaste\?\.\(e.clipboardData.getData/);assert.match(d,/preview.overwritten>0&&!approve/);assert.match(d,/Restore original/);
});
