import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ACCENTS,WAK_CODES,wakLetter} from "../frontend/app/lib/documents/wak1.ts";
import {WAK_PROFILE_IDS,WAK_PROFILES} from "../frontend/app/lib/documents/wak-profiles.ts";
import {WAK_ACCENT_KEYS,WAK_ACCENT_NAMES,WAK_LETTER_KEYS,WAK_SHORTCUT_STORAGE_PREFIX,MAX_WAK_PRACTICE,applyWakPracticeKey,cloneWakShortcuts,configuredWakPhysicalKey,defaultWakShortcuts,readWakShortcuts,sameWakShortcuts,saveWakShortcuts,validateWakShortcuts,wakChordLabel,wakChordWarning,wakShortcutEntries,wakShortcutLetters} from "../frontend/app/lib/documents/wak-shortcuts.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const editor=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
const panel=read("frontend/app/components/role-portals/documents/WakShortcutSettingsPanel.tsx");
const key=(code,extra={})=>({code,key:code.startsWith("Key")?code.slice(3).toLowerCase():code,altKey:true,...extra});
const resolve=(profile,settings,code,extra={},pending=[])=>configuredWakPhysicalKey(profile,key(code,extra),pending,settings);
const cache=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};};
const initial=(value="",start=value.length,end=start)=>({value,selection:{start,end}});
test("all three default configurations preserve documented direct letters, eight accents and uppercase behavior",()=>{
 for(const profile of WAK_PROFILE_IDS){
  const defaults=defaultWakShortcuts(profile);
  assert.equal(defaults.modifier,"alt");assert.deepEqual(validateWakShortcuts(profile,defaults).issues,[]);
  for(const [code,letter] of Object.entries(WAK_PROFILES[profile].codes)){
   assert.equal(defaults.letters[letter],code);
   assert.deepEqual(resolve(profile,defaults,code),{type:"text",text:letter});
   assert.deepEqual(resolve(profile,defaults,code,{shiftKey:true}),{type:"text",text:wakLetter(letter,true)});
   assert.deepEqual(resolve(profile,defaults,code,{capsLock:true}),{type:"text",text:wakLetter(letter,true)});
   assert.deepEqual(resolve(profile,defaults,code,{shiftKey:true,capsLock:true}),{type:"text",text:letter});
  }
  for(const accent of WAK_ACCENT_NAMES){
   const chord=defaults.accents[accent],shift=chord.startsWith("Shift+");
   assert.deepEqual(resolve(profile,defaults,shift?chord.slice(6):chord,{shiftKey:shift}),{type:"accent",accent});
  }
 }
});
test("direct-letter reassignment and unassignment do not silently activate the old mapping",()=>{
 const d=defaultWakShortcuts("wak1");d.letters["ɛ"]="KeyA";d.letters["ɔ"]="";
 assert.deepEqual(resolve("wak1",d,"KeyA"),{type:"text",text:"ɛ"});
 assert.equal(resolve("wak1",d,"KeyE"),null);assert.equal(resolve("wak1",d,"KeyO"),null);
 assert.equal(WAK_CODES[defaultWakShortcuts("wak1").letters["ɛ"]],"ɛ");
});
test("duplicate letters and duplicate accent chords are rejected; swaps can be applied atomically",()=>{
 const d=defaultWakShortcuts("wak2");d.letters["ɛ"]="KeyO";d.accents.acute=d.accents.grave;
 const bad=validateWakShortcuts("wak2",d);
 assert.equal(bad.settings,null);assert.ok(bad.issues.some(i=>i.fields.includes("letter:ɛ")&&i.fields.includes("letter:ɔ")));
 assert.ok(bad.issues.some(i=>i.fields.includes("accent:acute")&&i.fields.includes("accent:grave")));
 assert.equal(resolve("wak2",d,"KeyO"),null);
 d.letters["ɔ"]="KeyE";d.accents.grave="Quote";
 assert.ok(validateWakShortcuts("wak2",d).settings);
 assert.deepEqual(resolve("wak2",d,"KeyO"),{type:"text",text:"ɛ"});
 assert.deepEqual(resolve("wak2",d,"Backquote"),{type:"accent",accent:"acute"});
});
test("accent bindings can move between allowed punctuation or digits, with independent Shift chord",()=>{
 const d=defaultWakShortcuts("wak3");d.accents.acute="Semicolon";d.accents.diaeresis="Shift+Semicolon";
 assert.deepEqual(resolve("wak3",d,"Semicolon"),{type:"accent",accent:"acute"});
 assert.deepEqual(resolve("wak3",d,"Semicolon",{shiftKey:true}),{type:"accent",accent:"diaeresis"});
 assert.equal(resolve("wak3",d,"Quote"),null);assert.equal(resolve("wak3",d,"Quote",{shiftKey:true}),null);
 d.accents.acute="";
 assert.equal(resolve("wak3",d,"Semicolon"),null);
 assert.deepEqual(configuredWakPhysicalKey("wak3",{key:"´"},[],d),{type:"accent",accent:"acute"});
});
test("illegal keys, arbitrary text, unknown output, missing properties and malformed modifiers are rejected",()=>{
 for(const code of ["F4","ArrowLeft","Space","Delete","MetaLeft","Shift+KeyA","KeyAA","__proto__","Control+KeyA"]){
  const d=defaultWakShortcuts("wak1");d.letters["ɛ"]=code;assert.equal(validateWakShortcuts("wak1",d).settings,null,code);
 }
 for(const code of ["KeyA","Enter","Tab","Escape","F12","Ctrl+Quote","Shift+Shift+Quote"]){
  const d=defaultWakShortcuts("wak1");d.accents.acute=code;assert.equal(validateWakShortcuts("wak1",d).settings,null,code);
 }
 const unknown=defaultWakShortcuts("wak1");unknown.letters["evil"]="KeyA";
 assert.equal(validateWakShortcuts("wak1",unknown).settings,null);
 const missing=defaultWakShortcuts("wak3");delete missing.letters["é"];assert.equal(validateWakShortcuts("wak3",missing).settings,null);
 for(const v of [null,[],{}, {...defaultWakShortcuts("wak3"),modifier:"meta"}])assert.equal(validateWakShortcuts("wak3",v).settings,null);
 assert.ok(WAK_LETTER_KEYS.every(code=>/^Key[A-Z]$/.test(code)));
 assert.ok(!WAK_ACCENT_KEYS.some(code=>/F[0-9]|Arrow|Meta|Control/.test(code)));
});
test("optional Ctrl+Alt mode requires both modifiers and native AltGraph remains untouched",()=>{
 const d=defaultWakShortcuts("wak3");
 assert.deepEqual(resolve("wak3",d,"KeyE",{ctrlKey:true}),{type:"text",text:"é"});
 d.modifier="ctrl-alt";
 assert.equal(resolve("wak3",d,"KeyE"),null);assert.deepEqual(resolve("wak3",d,"KeyE",{ctrlKey:true}),{type:"text",text:"é"});
 for(const modifier of ["alt","ctrl-alt"]){
  d.modifier=modifier;
  for(const flags of [{altGraph:true,ctrlKey:true},{metaKey:true,ctrlKey:true},{isComposing:true},{key:"Dead"},{key:"Process"}])assert.equal(resolve("wak3",d,"KeyE",flags),null);
  assert.equal(configuredWakPhysicalKey("wak3",{key:"c",code:"KeyC",ctrlKey:true},[],d),null);
  assert.equal(configuredWakPhysicalKey("wak3",{key:"s",code:"KeyS",ctrlKey:true},[],d),null);
  assert.equal(resolve("wak3",d,"ArrowLeft"),null);
  assert.deepEqual(configuredWakPhysicalKey("wak3",{key:"z",ctrlKey:true},[],d),{type:"undo"});
 }
});
test("physical key position is authoritative on non-QWERTY keyboards and missing code has a narrow fallback",()=>{
 const d=defaultWakShortcuts("wak1");
 assert.equal(resolve("wak1",d,"KeyA",{key:"e"}),null);
 assert.deepEqual(resolve("wak1",d,"KeyE",{key:"q"}),{type:"text",text:"ɛ"});
 assert.deepEqual(configuredWakPhysicalKey("wak1",{key:"e",code:"Unidentified",altKey:true},[],d),{type:"text",text:"ɛ"});
 assert.equal(configuredWakPhysicalKey("wak1",{key:"é",altKey:true},[],d),null);
});
test("warnings distinguish likely system conflicts from hard errors, and reference follows the effective map",()=>{
 const d=defaultWakShortcuts("wak1");
 assert.match(wakChordWarning("alt","KeyD"),/reserved/);assert.match(wakChordWarning("alt","Digit6"),/reserved/);assert.equal(wakChordWarning("alt","KeyN"),undefined);
 assert.ok(validateWakShortcuts("wak1",d).settings);
 d.letters["ɛ"]="KeyA";d.modifier="ctrl-alt";d.accents.acute="Shift+Semicolon";
 const entries=wakShortcutEntries("wak1",d);
 assert.equal(entries.find(e=>e.field==="letter:ɛ").label,"Ctrl + Alt + A");
 assert.equal(entries.find(e=>e.field==="accent:acute").label,"Ctrl + Alt + Shift + ;");
 assert.equal(wakChordLabel("alt",""),"Not assigned");
});
test("draft settings are independent, storage is per profile and only validated settings are saved",()=>{
 const storage=cache(),w1=defaultWakShortcuts("wak1"),w2=defaultWakShortcuts("wak2"),w3=defaultWakShortcuts("wak3");
 const draft=cloneWakShortcuts(w1);draft.letters["ɛ"]="KeyA";draft.accents.acute="Semicolon";
 assert.equal(w1.letters["ɛ"],"KeyE");assert.ok(!sameWakShortcuts("wak1",w1,draft));
 const result=saveWakShortcuts("wak1",draft,storage);assert.equal(result.persisted,true);
 assert.deepEqual(readWakShortcuts("wak1",storage),draft);
 assert.deepEqual(readWakShortcuts("wak2",storage),w2);assert.deepEqual(readWakShortcuts("wak3",storage),w3);
 const invalid=cloneWakShortcuts(draft);invalid.letters["ɔ"]="KeyA";
 assert.equal(saveWakShortcuts("wak1",invalid,storage),null);
 assert.deepEqual(readWakShortcuts("wak1",storage),draft);
 const returned=readWakShortcuts("wak1",storage);returned.letters["ɛ"]="KeyB";
 assert.deepEqual(readWakShortcuts("wak1",storage),draft);
 assert.deepEqual([...storage.data.keys()],[WAK_SHORTCUT_STORAGE_PREFIX+"wak1"]);
 assert.equal(saveWakShortcuts("wak1",w1,storage).persisted,true);
 assert.ok(sameWakShortcuts("wak1",readWakShortcuts("wak1",storage),w1));
});
test("malformed, oversized and storage-denied preferences have safe fallbacks",()=>{
 const storage=cache(),d=defaultWakShortcuts("wak2"),name=WAK_SHORTCUT_STORAGE_PREFIX+"wak2";
 for(const raw of ["not JSON","{}",JSON.stringify({modifier:"alt",letters:[],accents:[]}),"x".repeat(12001)]){
  storage.data.set(name,raw);assert.deepEqual(readWakShortcuts("wak2",storage),d);
 }
 const custom=cloneWakShortcuts(d);custom.letters["ŋ"]="KeyA";
 const denied={getItem(){throw Error("Denied");},setItem(){throw Error("Denied");}};
 assert.equal(saveWakShortcuts("wak2",custom,denied).persisted,false);
 assert.deepEqual(readWakShortcuts("wak2",denied),custom);
 assert.deepEqual(readWakShortcuts("wak2",storage),custom);
 assert.equal(saveWakShortcuts("wak2",d,storage).persisted,true);
 assert.deepEqual(readWakShortcuts("wak2",storage),d);
});
test("practice composes using draft map without changing any document value and enforces text bound",()=>{
 const d=defaultWakShortcuts("wak2");d.letters["ɛ"]="KeyA";d.accents.acute="Semicolon";
 const original=initial("School");
 let p=applyWakPracticeKey(initial(),[],resolve("wak2",d,"Semicolon"));
 assert.deepEqual(p.pending,["acute"]);
 p=applyWakPracticeKey(p.edit,p.pending,resolve("wak2",d,"KeyA",{shiftKey:true}));
 assert.equal(p.edit.value.normalize("NFD"),"Ɛ\u0301");assert.deepEqual(p.pending,[]);
 p=applyWakPracticeKey(initial("replace",0,7),[],{type:"text",text:"œ"});
 assert.equal(p.edit.value,"œ");assert.equal(original.value,"School");
 assert.equal(applyWakPracticeKey(initial("a".repeat(MAX_WAK_PRACTICE)),[],{type:"text",text:"ɛ"}).edit.value.length,MAX_WAK_PRACTICE);
 const accent=applyWakPracticeKey(initial(),["acute"],{type:"accent",accent:"acute"});assert.equal(accent.edit.value,ACCENTS.acute.spacing);
 assert.deepEqual(applyWakPracticeKey(initial(),["grave"],{type:"cancelAccent"}).pending,[]);
});
test("practice and document share the configured resolver; draft edits never call document change callbacks",()=>{
 assert.match(editor,/configuredWakPhysicalKey\(profileId,[\s\S]*?pending.current,shortcutSettings\)/);
 assert.match(panel,/configuredWakPhysicalKey\(profileId,[\s\S]*?pending.current,settings\)/);
 assert.match(panel,/PracticeArea profileId=\{profileId\} settings=\{validated.settings\}/);
 assert.match(panel,/e.stopPropagation\(\)/);assert.match(panel,/Practice is never saved to the school document/);
 assert.doesNotMatch(panel,/onBodyChange|onTitleChange|documentStore|queueDraft|fetch\(/);
 assert.match(panel,/e.ctrlKey\|\|e.metaKey/);
 assert.match(panel,/MAX_WAK_PRACTICE/);
});
test("settings UI validates duplicates before saving, offers explicit discard and restores defaults as draft",()=>{
 assert.match(panel,/disabled=\{!dirty\|\|!validated.settings\}/);
 assert.match(panel,/Restore defaults/);assert.match(panel,/update\(defaultWakShortcuts\(profileId\)\)/);
 assert.match(panel,/Discard & close/);assert.match(panel,/onDirty\(dirty\)/);
 assert.match(panel,/role="alert"/);assert.match(panel,/aria-invalid=\{issues.length>0\}/);
 assert.match(editor,/Discard unsaved keyboard shortcut changes and switch layout/);
 assert.match(editor,/saveWakShortcuts\(profileId,draft,wakShortcutStorage\(\)\)/);
 assert.match(editor,/setShortcutSettings\(readWakShortcuts\(id,storage\)\)/);
 assert.match(editor,/wakShortcutEntries\(profileId,shortcutSettings\)/);
});
