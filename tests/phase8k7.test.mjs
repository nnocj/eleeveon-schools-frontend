import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=path=>import(pathToFileURL(resolve(root,"app/lib/documents",path)).href);
const {WAK_ROWS,WAK_CODES,ACCENTS,composeWakText,queueWakAccent,wakLetter,deleteWakGrapheme,moveWakCaret,replaceWakSelection}=await load("wak1.ts");
const {WAK_PROFILES,WAK_TWI_GA_MODES,WAK_TWI_GA_VOWELS,wakTwiGaStrip,wakTwiGaDirectCharacters,wakProfileStrip,wakProfilePhysicalKey}=await load("wak-profiles.ts");
const {defaultWakShortcuts,configuredWakPhysicalKey,validateWakShortcuts,readWakShortcuts,saveWakShortcuts,WAK_SHORTCUT_STORAGE_PREFIX}=await load("wak-shortcuts.ts");
const {validateRichDocument,richFromPlain}=await load("rich-document.ts");
const {buildDocumentDocx}=await load("documentExport.ts");
const {editRichParagraph}=await load("rich-paragraph-edit.ts");
const letterKeys=strip=>strip.filter(k=>k.kind==="letter").map(k=>k.letter);
const physical=(profile,code,extra={})=>configuredWakPhysicalKey(profile,{key:code.slice(3).toLowerCase(),code,altKey:true,...extra},[],defaultWakShortcuts(profile));
test("WAK-1 primary alphabet is compact and dedicated to Twi/Ga",()=>{
 assert.equal(WAK_PROFILES.wak1.description,"Twi & Ga");
 assert.deepEqual(WAK_ROWS.map(r=>r.length),[10,10,6]);
 const alphabet=WAK_ROWS.flat();
 assert.equal(new Set(alphabet).size,26);
 for(const c of "aeɛiouɔŋjvz")assert.ok(alphabet.includes(c));
 for(const c of "qcxɖƒɣɩʋʒ")assert.ok(!alphabet.includes(c));
 assert.deepEqual(Object.keys(WAK_CODES),["KeyE","KeyO","KeyN"]);
});
test("each primary tone strip contains seven ready-to-insert vowels plus high and low keys",()=>{
 for(const [mode,mark] of [["nasal","tilde"],["high","acute"],["low","grave"]]){
  const strip=wakTwiGaStrip(mode);assert.equal(strip.length,9);
  assert.deepEqual(letterKeys(strip),WAK_TWI_GA_VOWELS.map(v=>(v+ACCENTS[mark].mark).normalize("NFC")));
  assert.deepEqual(strip.slice(-2),[{kind:"accent",accent:"acute"},{kind:"accent",accent:"grave"}]);
 }
 assert.deepEqual(wakProfileStrip("wak1",false),wakTwiGaStrip("nasal"));
});
test("secondary borrowed-word letters and additional marks are available without cluttering the main rows",()=>{
 const more=wakTwiGaStrip("more");
 assert.deepEqual(letterKeys(more),["q","c","x"]);
 for(const accent of ["tilde","macron","circumflex","dotBelow"])assert.ok(more.some(k=>k.kind==="accent"&&k.accent===accent));
 assert.equal(wakTwiGaDirectCharacters().length,24);
 assert.deepEqual(WAK_TWI_GA_MODES,["nasal","high","low","more"]);
});
test("marked vowels and local letters have proper uppercase output",()=>{
 for(const mode of ["nasal","high","low"])for(const letter of letterKeys(wakTwiGaStrip(mode)))assert.equal(wakLetter(letter,true),letter.toUpperCase());
 assert.equal(wakLetter("ɛ",true),"Ɛ");assert.equal(wakLetter("ɔ",true),"Ɔ");assert.equal(wakLetter("ŋ",true),"Ŋ");
});
test("physical WAK-1 default Alt shortcuts and Shift/Caps semantics",()=>{
 for(const [code,c] of Object.entries({KeyE:"ɛ",KeyO:"ɔ",KeyN:"ŋ"})){
  assert.deepEqual(physical("wak1",code),{type:"text",text:c});
  assert.equal(physical("wak1",code,{shiftKey:true}).text,c.toUpperCase());
  assert.equal(physical("wak1",code,{capsLock:true,shiftKey:true}).text,c);
 }
 assert.equal(physical("wak1","KeyD"),null);
 assert.equal(physical("wak1","KeyE",{altGraph:true}),null);
 assert.equal(physical("wak1","KeyE",{isComposing:true}),null);
 assert.equal(physical("wak1","KeyE",{metaKey:true}),null);
});
test("WAK-2 and WAK-3 retain all original shortcuts and primary strips",()=>{
 assert.equal(letterKeys(wakProfileStrip("wak2",false)).join(""),"ɛɔŋɖƒɣɩʋʒ");
 assert.equal(letterKeys(wakProfileStrip("wak3",false)).join(""),"éèêëàâçùûô");
 assert.equal(physical("wak2","KeyD").text,"ɖ");assert.equal(physical("wak2","KeyV").text,"ʋ");
 assert.equal(physical("wak3","KeyE").text,"é");assert.equal(physical("wak3","KeyJ").text,"œ");
 assert.equal(wakProfilePhysicalKey("wak2",{key:"g",code:"KeyG",altKey:true},[]).text,"ɣ");
});
test("queued tone and direct nasal vowel stack, in both insertion orders and capitalized forms",()=>{
 for(const v of WAK_TWI_GA_VOWELS){
  const nasal=(v+"\u0303").normalize("NFC"),high=(v+"\u0301").normalize("NFC");
  const expected=(v+"\u0303\u0301").normalize("NFC");
  assert.equal(composeWakText(["acute"],nasal),expected);
  assert.equal(composeWakText(["tilde"],high),expected);
  assert.equal(composeWakText(["acute","tilde"],v),expected);
  assert.equal(composeWakText(["tilde","acute"],v.toUpperCase()),expected.toUpperCase());
  assert.equal(composeWakText(["grave"],nasal),(v+"\u0303\u0300").normalize("NFC"));
 }
});
test("combining an already-marked character avoids duplicate marks and does not normalize unrelated content",()=>{
 assert.equal(composeWakText(["acute"],"á"),"á");
 assert.equal(composeWakText(["tilde"],"ɔ̃"),"ɔ̃");
 assert.equal(composeWakText(["acute"],"ã"+"e\u0301"),"ã́"+"e\u0301");
 assert.equal(composeWakText(["acute"]," "),ACCENTS.acute.spacing);
 assert.equal(composeWakText(["acute"],"x"),"´x");
 assert.equal(composeWakText(["cedilla"],"c"),"ç");
 assert.equal(composeWakText(["circumflex"],"e"),"ê");
 assert.equal(composeWakText(["acute"],"ŋ"),"ŋ́");
 assert.deepEqual(queueWakAccent(["acute"],"acute"),{pending:[],literal:"´"});
});
test("marked Ga and Twi letters move and delete as complete graphemes",()=>{
 const text="mɔ̃́ɛ̀n",after=text.indexOf("ɛ");
 assert.equal(moveWakCaret(text,{start:after,end:after},"left").selection.start,1);
 assert.equal(deleteWakGrapheme(text,{start:after,end:after},"backward").value,"mɛ̀n");
 assert.equal(deleteWakGrapheme(text,{start:2,end:2},"backward").value,"mɛ̀n");
 assert.equal(replaceWakSelection("abc",{start:1,end:2},"ɛ̃́").value,"aɛ̃́c");
});
test("legacy WAK-1 custom shortcuts are migrated without altering WAK-2 or WAK-3 choices",()=>{
 const old=defaultWakShortcuts("wak2");old.modifier="ctrl-alt";old.letters["ɛ"]="KeyQ";
 const values=new Map([[WAK_SHORTCUT_STORAGE_PREFIX+"wak1",JSON.stringify(old)]]);
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
 const result=readWakShortcuts("wak1",storage);
 assert.deepEqual(result.letters,{"ɛ":"KeyQ","ɔ":"KeyO","ŋ":"KeyN"});
 assert.equal(result.modifier,"ctrl-alt");assert.deepEqual(result.accents,old.accents);
 assert.equal(validateWakShortcuts("wak1",result).issues.length,0);
 assert.equal(configuredWakPhysicalKey("wak1",{key:"q",code:"KeyQ",altKey:true,ctrlKey:true},[],result).text,"ɛ");
 assert.equal(saveWakShortcuts("wak1",result,storage).persisted,true);
 assert.deepEqual(readWakShortcuts("wak1",storage),result);
});
test("only the active profile's letters can be assigned, with conflicts rejected",()=>{
 const settings=defaultWakShortcuts("wak1");settings.letters["ɖ"]="KeyD";
 assert.equal(validateWakShortcuts("wak1",settings).settings,null);
 delete settings.letters["ɖ"];settings.letters["ɛ"]="KeyO";
 assert.equal(validateWakShortcuts("wak1",settings).settings,null);
});
test("existing rich-text model, paragraph editing and actual Word export retain combined marks",()=>{
 const d=validateRichDocument(richFromPlain("ã́ ɛ̃ ɔ̃̀ Ŋ́"));
 const r=editRichParagraph(d,"legacy-text",{start:3,end:3},"enter",()=>"next");
 assert.equal(r.document.blocks[0].runs[0].text+r.document.blocks[1].runs[0].text,"ã́ ɛ̃ ɔ̃̀ Ŋ́");
 const docx=buildDocumentDocx({title:"Ga and Twi",body:"",school:"School",branch:"",className:"Basic 6",subjectName:"",period:"",documentType:"Lesson Note",richContent:d});
 assert.ok(new TextDecoder().decode(docx).includes("ã́ ɛ̃ ɔ̃̀ Ŋ́"));
});
const read=name=>readFileSync(resolve(root,"app/components/role-portals/documents",name),"utf8");
test("compact ribbon controls use stable host and established viewport dialogs",()=>{
 const r=read("AuthoringRibbon.tsx");
 assert.match(r,/window\.matchMedia\(compactQuery\)/);
 assert.match(r,/parent\.appendChild\(host\)/);
 assert.match(r,/createPortal\(<div className="author-ribbon-controls"/);
 assert.match(r,/<AuthoringDialog title=\{label\} onClose=\{close\}/);
 assert.match(r,/<div ref=\{inline\} hidden=\{compact\}/);
 assert.match(r,/if\(open&&e.target instanceof Element&&e.target.closest\("button:not\(:disabled\)"\)\)close\(\)/);
 assert.match(r,/author-quick-tools/);assert.match(r,/context.setOpenGroup\(null\)/);
});
test("real editor tools are reorganized, and clipboard failures cannot delete text",()=>{
 const rich=read("RichDocumentEditor.tsx"),question=read("QuestionPaperEditor.tsx");
 for(const group of ["Clipboard","Font","Paragraph","Tables","Equations","Illustrations","Reuse"])assert.ok(rich.includes('label="'+group+'"'));
 for(const group of ["Paper details","Add questions and sections","Import and reuse","Organization"])assert.ok(question.includes('label="'+group+'"'));
 assert.match(rich,/await navigator.clipboard.writeText/);assert.match(rich,/documentRef.current!==original/);
 assert.match(rich,/selectionRef.current.start!==range.start/);assert.match(rich,/Paste plain text/);
});
test("dock contains the direct tone-strip controls while retaining WAK switch and structural editing",()=>{
 const w=read("WakDocumentEditor.tsx");assert.match(w,/WAK_TWI_GA_MODES.map/);
 assert.match(w,/wakTwiGaStrip\(toneMode\)/);assert.match(w,/data-tone-modes=/);
 assert.match(w,/<AuthoringQuickSlot>/);assert.match(w,/runBodyParagraph\("enter"/);
});
