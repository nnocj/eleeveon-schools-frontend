import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {ACCENTS,WAK_ROWS,WAK_CODES,wakLetter,composeWakText,queueWakAccent,replaceWakSelection,deleteWakGrapheme,moveWakCaret,wakPhysicalKey} from "../frontend/app/lib/documents/wak1.ts";
import {WORD_MIME,buildDocumentDocx,crc32,documentFileName,documentPlainText,escapeDocumentXml,storedZip} from "../frontend/app/lib/documents/documentExport.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("WAK-1 keeps the exact approved universal rows and all English letters",()=>{
 assert.deepEqual(WAK_ROWS.map(r=>r.join(" ")),["q w e ɛ r t y u i ɩ o ɔ p","a s d ɖ f ƒ g ɣ h j k l ŋ","z ʒ x c v ʋ b n m"]);
 const all=WAK_ROWS.flat();assert.equal(all.length,35);assert.equal(new Set(all).size,35);
 for(const c of "abcdefghijklmnopqrstuvwxyz")assert.ok(all.includes(c),c);
 assert.equal("ɛɔɩɖƒɣŋʒʋ".split("").map(c=>wakLetter(c,true)).join(""),"ƐƆƖƉƑƔŊƷƲ");
});
test("accent-first French, Ghanaian and approved additional combinations",()=>{
 for(const [accent,base,expected] of [
  ["grave","u","ù"],["grave","e","è"],["grave","a","à"],
  ["acute","e","é"],["acute","E","É"],["circumflex","o","ô"],["circumflex","e","ê"],["circumflex","u","û"],
  ["diaeresis","e","ë"],["diaeresis","i","ï"],["cedilla","c","ç"],["cedilla","C","Ç"],
  ["tilde","n","ñ"],["macron","a","ā"],["dotBelow","e","ẹ"],["dotBelow","o","ọ"],["dotBelow","s","ṣ"],["acute","ɛ","ɛ́"],["grave","ɔ","ɔ̀"],["acute","ŋ","ŋ́"],
 ])assert.equal(composeWakText([accent],base),expected,accent+" "+base);
 assert.equal(composeWakText(["tilde","acute"],"ɛ"),"ɛ̃́".normalize("NFC"));
 assert.equal(composeWakText([],"l'élève"),"l'élève");
});
test("invalid and repeated accents remain literal without dropping content",()=>{
 assert.equal(composeWakText(["grave"],"7"),"`7");
 assert.equal(composeWakText(["cedilla"]," "),ACCENTS.cedilla.spacing);
 assert.equal(composeWakText(["acute"],"q"),"´q");
 assert.deepEqual(queueWakAccent(["grave"],"grave"),{pending:[],literal:"`"});
 assert.deepEqual(queueWakAccent(["tilde"],"acute"),{pending:["tilde","acute"],literal:""});
 assert.equal(queueWakAccent(["tilde","acute","macron"],"grave").literal,"~´¯");
});
test("replace selection in the middle without losing adjacent Unicode or exceeding limits",()=>{
 assert.deepEqual(replaceWakSelection("AbɔɛZ",{start:2,end:4},"ŋ́"),{value:"Abŋ́Z",selection:{start:4,end:4}});
 assert.deepEqual(replaceWakSelection("abcd",{start:2,end:2},"ɛ́",5),{value:"abcd",selection:{start:2,end:2}});
 assert.deepEqual(replaceWakSelection("abcd",{start:1,end:3},"ɛ́",4),{value:"aɛ́d",selection:{start:3,end:3}});
});
test("delete a grapheme including combining marks and surrogate pairs",()=>{
 assert.deepEqual(deleteWakGrapheme("aɛ́b",{start:3,end:3},"backward"),{value:"ab",selection:{start:1,end:1}});
 assert.equal(deleteWakGrapheme("aɛ́b",{start:2,end:2},"forward").value,"ab");
 assert.equal(deleteWakGrapheme("a🚀b",{start:3,end:3},"backward").value,"ab");
 assert.equal(deleteWakGrapheme("aɔ̃b",{start:1,end:3},"backward").value,"ab");
 assert.equal(deleteWakGrapheme("abc",{start:0,end:0},"backward").value,"abc");
});
test("caret movement does not split an accented letter",()=>{
 assert.equal(moveWakCaret("aɛ́b",{start:3,end:3},"left").selection.start,1);
 assert.equal(moveWakCaret("aɛ́b",{start:1,end:1},"right").selection.start,3);
 assert.deepEqual(moveWakCaret("abcd",{start:1,end:3},"right").selection,{start:3,end:3});
});
test("physical shortcuts support extra letters, uppercase, Caps and ordinary English input",()=>{
 for(const [code,letter] of Object.entries(WAK_CODES)){
  const key=code.slice(3).toLowerCase();
  assert.deepEqual(wakPhysicalKey({key,code,altKey:true},[]),{type:"text",text:letter});
  assert.deepEqual(wakPhysicalKey({key,code,altKey:true,shiftKey:true},[]),{type:"text",text:wakLetter(letter,true)});
  assert.deepEqual(wakPhysicalKey({key,code,altKey:true,ctrlKey:true,capsLock:true},[]),{type:"text",text:wakLetter(letter,true)});
 }
 assert.equal(wakPhysicalKey({key:"e",code:"KeyE"},[]),null);
 assert.equal(wakPhysicalKey({key:"'",code:"Quote"},[]),null);
 assert.equal(wakPhysicalKey({key:"c",code:"KeyC",ctrlKey:true},[]),null);
 assert.equal(wakPhysicalKey({key:"v",code:"KeyV",ctrlKey:true},[]),null);
 assert.equal(wakPhysicalKey({key:"e",code:"KeyE",altKey:true,isComposing:true},[]),null);
 assert.deepEqual(wakPhysicalKey({key:"z",ctrlKey:true},[]),{type:"undo"});
 assert.deepEqual(wakPhysicalKey({key:"z",ctrlKey:true,shiftKey:true},[]),{type:"redo"});
});
test("physical dead keys preserve punctuation and compose only while activated",()=>{
 assert.deepEqual(wakPhysicalKey({key:"`",code:"Backquote"},[]),{type:"accent",accent:"grave"});
 assert.deepEqual(wakPhysicalKey({key:"'",code:"Quote",altKey:true},[]),{type:"accent",accent:"acute"});
 assert.deepEqual(wakPhysicalKey({key:'"',code:"Quote",altKey:true,shiftKey:true},[]),{type:"accent",accent:"diaeresis"});
 assert.deepEqual(wakPhysicalKey({key:"e"},["grave"]),{type:"text",text:"e"});
 assert.deepEqual(wakPhysicalKey({key:"Backspace"},["grave"]),{type:"cancelAccent"});
 assert.deepEqual(wakPhysicalKey({key:" "},["grave"]),{type:"text",text:" "});
 assert.equal(wakPhysicalKey({key:"Enter"},["grave"]),null);
});
const source={title:"Ga & French – Ɛ Ŋ",school:"School <A>",branch:"Main Campus",className:"Basic 6",subjectName:"Ga",period:"2026/2027 · Term 1",documentType:"Mock examination",body:"First line ɛ́ ɔ̃ ŋ Ɖ Ƒ Ɣ Ʋ Ɩ Ʒ\nÉlève <script> & \"bonjour\"\ttext\n\nLast line",url:"https://example.com/a?x=1&y=2"};
function unpack(bytes){
 const d=new DataView(bytes),u16=(at)=>d.getUint16(at,true),u32=(at)=>d.getUint32(at,true),data=new Uint8Array(bytes),decoder=new TextDecoder();
 const end=bytes.byteLength-22;assert.equal(u32(end),0x06054b50);
 const count=u16(end+10),start=u32(end+16),size=u32(end+12);
 assert.equal(start+size,end);let cursor=start;const output={};
 for(let i=0;i<count;i++){
  assert.equal(u32(cursor),0x02014b50);
  const nameLength=u16(cursor+28),extra=u16(cursor+30),comment=u16(cursor+32),local=u32(cursor+42),crc=u32(cursor+16),len=u32(cursor+24);
  assert.equal(u32(local),0x04034b50);assert.equal(u32(local+14),crc);assert.equal(u16(local+8),0);
  const name=decoder.decode(data.subarray(cursor+46,cursor+46+nameLength));
  assert.equal(decoder.decode(data.subarray(local+30,local+30+u16(local+26))),name);
  const at=local+30+u16(local+26)+u16(local+28);const content=data.subarray(at,at+len);assert.equal(crc32(content),crc);
  output[name]=decoder.decode(content);cursor+=46+nameLength+extra+comment;
 }
 assert.equal(cursor,end);return output;
}
test("CRC32 matches the standard reference vector",()=>assert.equal(crc32(new TextEncoder().encode("123456789")),0xcbf43926));
test("Word export is genuine editable OOXML ZIP with correct paths, offsets, CRCs and Unicode",()=>{
 const files=unpack(buildDocumentDocx(source));
 assert.deepEqual(Object.keys(files),["[Content_Types].xml","_rels/.rels","word/document.xml","word/_rels/document.xml.rels","word/footer1.xml"]);
 assert.ok(WORD_MIME.includes("wordprocessingml.document"));
 assert.match(files["[Content_Types].xml"],/wordprocessingml.document.main\+xml/);
 assert.match(files["_rels/.rels"],/Target="word\/document.xml"/);
 const xml=files["word/document.xml"];
 for(const value of ["School &lt;A&gt;","Ga &amp; French","Ɛ Ŋ","ɛ́ ɔ̃ ŋ","Élève","&lt;script&gt;","&amp; &quot;bonjour&quot;","<w:tab/>","Last line","11906"])assert.ok(xml.includes(value),value);
 assert.doesNotMatch(xml,/<script>|TargetMode="External"/);
 assert.match(xml,/w:sectPr/);
});
test("text export and names preserve Ghanaian/French text and sanitize Windows-invalid filenames",()=>{
 assert.ok(documentPlainText(source).includes(source.body));assert.ok(documentPlainText(source).includes(source.url));
 assert.equal(documentFileName("Ga / Français:*?","docx"),"Ga Français.docx");
 assert.equal(documentFileName("CON","docx"),"_CON.docx");
 assert.equal(documentFileName("...","txt"),"School document.txt");
 assert.equal(documentFileName("Ɛɔŋ","docx"),"Ɛɔŋ.docx");
 assert.equal(escapeDocumentXml('a\u0000<"&>'),"a&lt;&quot;&amp;&gt;");
 assert.throws(()=>storedZip([{name:"../unsafe",content:"no"}]),/Invalid export path/);
});
test("UI offers opt-in local keyboard, exact caret, title/body targets and actionable exports",()=>{
 const ui=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx"),docs=read("frontend/app/components/role-portals/documents/DocumentsWorkspace.tsx"),exp=read("frontend/app/lib/documents/documentExport.ts");
 for(const value of ["inputMode={enabled?\"none\":undefined}","if(!enabled)return","onCompositionStart","setSelectionRange","useLayoutEffect",'aria-label={"Daregine "+profile.name+" keyboard"}',"wakProfileStrip","queueWakAccent"])assert.ok(ui.includes(value),value);
 assert.match(ui,/maxLength=\{bodyMaxLength\}/);assert.match(ui,/maxLength=\{160\}/);
 assert.match(docs,/<RichDocumentEditor/);assert.match(read("frontend/app/components/role-portals/documents/RichDocumentEditor.tsx"),/<WakDocumentEditor/);assert.match(docs,/Word \(\.docx\)/);assert.match(docs,/Print \/ PDF/);assert.match(docs,/Text \(\.txt\)/);assert.match(docs,/print:\(\)=>\{if\(pageOpen\)exportCurrent\("pdf"\);else sharedPrint\(\);\}/);
 assert.match(docs,/canAccessGroup\(scope,target.group,relations\)/);
 assert.match(exp,/URL.createObjectURL/);assert.match(exp,/preview.print\(\)/);assert.match(exp,/el.textContent=text/);
 assert.doesNotMatch(exp,/document\.write|innerHTML\s*=|fetch\(/);
});
test("7D is cumulative and retains all WAK-1 requirements and files",()=>{
 const m=JSON.parse(read("manifest-phase8k3.json"));
 assert.equal(m.phase,"8K.3");assert.ok(m.includes.includes("7B"));assert.equal(m.files.length,332);assert.equal(m.backendFiles.length,14);
 assert.equal(m.keyboardPaths.length,9);assert.deepEqual(m.keyboardBackendPaths,[]);assert.equal(m.documentsPaths.length,268);
 for(const [dir,entries] of [["frontend",m.files],["backend",m.backendFiles]])for(const f of entries){
  assert.equal(f.targetHash,createHash("sha256").update(f.binary?readFileSync(new URL("../"+dir+"/"+f.path,import.meta.url)):read(dir+"/"+f.path).replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"")).digest("hex"),f.path);
 }
 const apply=read("Apply-Phase8K3.ps1"),push=read("Apply-and-Push-Phase8K3.ps1");
 assert.match(apply,/if \(\$LatestOnly\).*\$manifest.latestPaths/);
 assert.match(apply,/if \(!\$WebsiteOnly -and \$backendEntries.Count -gt 0\) \{\s*\$repos/);
 assert.match(push,/if \(\$LatestOnly\)/);assert.doesNotMatch(push,/(npm|pnpm|yarn)\s+(run\s+)?build|prisma\s+(migrate|generate)/i);
});
