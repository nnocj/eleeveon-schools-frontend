import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WAK_ROWS,WAK_CODES,wakLetter,composeWakText,queueWakAccent,replaceWakSelection,deleteWakGrapheme,wakDockGeometry,wakWorkspaceInsets,wakPhysicalKey} from "../frontend/app/lib/documents/wak1.ts";
import {WAK_PROFILES,WAK_PROFILE_IDS,WAK_PROFILE_STORAGE_KEY,resolveWakProfile,isWakProfile,readWakProfile,rememberWakProfile,wakProfileStrip,wakProfilePhysicalKey} from "../frontend/app/lib/documents/wak-profiles.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const editor=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
const chars=keys=>keys.filter(k=>k.kind==="letter").map(k=>k.letter);
const accents=keys=>keys.filter(k=>k.kind==="accent").map(k=>k.accent);
const allEnglish=Array.from("abcdefghijklmnopqrstuvwxyz");
test("WAK-1 stays the approved exact universal arrangement, direct local letters and all dead accents",()=>{
 assert.equal(WAK_PROFILES.wak1.rows,WAK_ROWS);
 assert.deepEqual(WAK_PROFILES.wak1.rows.map(r=>r.join(" ")),["q w e ɛ r t y u i ɩ o ɔ p","a s d ɖ f ƒ g ɣ h j k l ŋ","z ʒ x c v ʋ b n m"]);
 assert.equal(WAK_PROFILES.wak1.codes,WAK_CODES);
 assert.equal(accents(wakProfileStrip("wak1",false)).length,8);
 assert.deepEqual(wakProfileStrip("wak1",true),wakProfileStrip("wak1",false));
});
test("WAK-2 retains all English and nine Ghanaian letters; all eight tone/diacritic controls are available",()=>{
 const p=WAK_PROFILES.wak2;
 assert.deepEqual(p.rows.flat().sort(),allEnglish);
 assert.deepEqual(chars(wakProfileStrip("wak2",false)).sort(),Object.values(WAK_CODES).sort());
 assert.deepEqual(accents(wakProfileStrip("wak2",true)).sort(),["acute","cedilla","circumflex","diaeresis","dotBelow","grave","macron","tilde"].sort());
 assert.equal(p.alternateLabel,"Tone");
 assert.equal(chars(p.primary).map(c=>wakLetter(c,true)).join(""),"ƐƆŊƉƑƔƖƲƷ");
});
test("French primary and additional strips contain all 16 dedicated French accented letters and ligatures",()=>{
 const p=WAK_PROFILES.wak3;
 assert.deepEqual(p.rows.flat().sort(),allEnglish);
 assert.equal(chars(p.primary).join(""),"éèêëàâçùûô");
 assert.equal(chars(p.alternate).join(""),"îïüœæÿ");
 const all=[...chars(p.primary),...chars(p.alternate)];
 assert.equal(new Set(all).size,16);
 assert.equal(all.map(c=>wakLetter(c,true)).join(""),"ÉÈÊËÀÂÇÙÛÔÎÏÜŒÆŸ");
 assert.deepEqual(Object.values(p.codes).sort(),all.sort());
});
test("focused layouts allocate larger keys at 320, 360 and 430 CSS pixels",()=>{
 for(const width of [320,360,430]){
  const gap=width<=340?2:3,padding=width<=340?4:6;
  const keyWidth=n=>(width-padding-gap*(n-1))/n;
  assert.equal(Math.max(...WAK_PROFILES.wak1.rows.map(r=>r.length)),13);
  for(const profile of [WAK_PROFILES.wak2,WAK_PROFILES.wak3]){
   const max=Math.max(...profile.rows.map(r=>r.length),profile.primary.length);
   assert.ok(max<=10);
   assert.ok(keyWidth(max)>keyWidth(13)*1.3);
  }
 }
});
test("Ghanaian tone composition and French Unicode round-trip through selection editing",()=>{
 let pending=queueWakAccent([],"acute").pending;
 const tone=composeWakText(pending,"Ɛ");
 assert.equal(tone.normalize("NFD"),"Ɛ\u0301");
 assert.equal(composeWakText(["grave"],"u"),"ù");
 const initial="Ga Français";
 const e=replaceWakSelection(initial,{start:3,end:initial.length},tone+" œ É");
 assert.equal(e.value,"Ga "+tone+" œ É");
 const removed=deleteWakGrapheme(e.value,{start:3+tone.length,end:3+tone.length},"backward");
 assert.equal(removed.value,"Ga  œ É");
});
test("profile-specific Alt shortcuts are explicit, uppercase-aware and maintain standard editing shortcuts",()=>{
 for(const id of WAK_PROFILE_IDS){
  for(const [code,letter] of Object.entries(WAK_PROFILES[id].codes)){
   const key=code.slice(3).toLowerCase();
   assert.deepEqual(wakProfilePhysicalKey(id,{key,code,altKey:true},[]),{type:"text",text:letter});
   assert.deepEqual(wakProfilePhysicalKey(id,{key,code,altKey:true,shiftKey:true},[]),{type:"text",text:wakLetter(letter,true)});
   assert.deepEqual(wakProfilePhysicalKey(id,{key,code,altKey:true,capsLock:true,shiftKey:true},[]),{type:"text",text:letter});
   assert.equal(wakProfilePhysicalKey(id,{key,code,altKey:true,isComposing:true},[]),null);
   assert.equal(wakProfilePhysicalKey(id,{key,code,altKey:true,metaKey:true},[]),null);
  }
  assert.equal(wakProfilePhysicalKey(id,{key:"c",code:"KeyC",ctrlKey:true},[]),null);
  assert.equal(wakProfilePhysicalKey(id,{key:"s",code:"KeyS",ctrlKey:true},[]),null);
  assert.equal(wakProfilePhysicalKey(id,{key:"'",code:"Quote"},[]),null);
  assert.deepEqual(wakProfilePhysicalKey(id,{key:"`",code:"Backquote"},[]),{type:"accent",accent:"grave"});
  assert.deepEqual(wakProfilePhysicalKey(id,{key:"e"},["acute"]),{type:"text",text:"e"});
 }
 assert.deepEqual(wakPhysicalKey({key:"e",code:"KeyE",altKey:true},[]),{type:"text",text:"ɛ"});
 assert.deepEqual(wakProfilePhysicalKey("wak3",{key:"e",code:"KeyE",altKey:true},[]),{type:"text",text:"é"});
});
test("preference is only a validated layout identifier; invalid storage and denial cannot break typing",()=>{
 const cache=new Map(),storage={getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)};
 assert.equal(resolveWakProfile("bad"),"wak1");assert.equal(isWakProfile("WAK-2"),false);assert.equal(isWakProfile("wak2"),true);
 assert.equal(rememberWakProfile("wak2",storage),"wak2");
 assert.deepEqual([...cache],[[WAK_PROFILE_STORAGE_KEY,"wak2"]]);
 assert.equal(readWakProfile(storage),"wak2");
 const denied={getItem(){throw Error("Denied");},setItem(){throw Error("Denied");}};
 assert.equal(rememberWakProfile("wak3",denied),"wak3");assert.equal(readWakProfile(denied),"wak3");
 cache.set(WAK_PROFILE_STORAGE_KEY,"unknown");
 assert.equal(readWakProfile(storage),"wak3");
 rememberWakProfile("wak1",storage);
});
test("layout controls preserve the selected text location and clear transient profile state",()=>{
 assert.match(editor,/aria-label="Daregine WAK layout"/);
 assert.match(editor,/setProfileId\(rememberWakProfile\(id,storage\)\);setPending\(\[\]\);setSymbols\(false\);setAlternate\(false\);setShift\(false\);setCaps\(false\)/);
 assert.match(editor,/onPointerDown=\{e=>e.preventDefault\(\)\}/);
 assert.match(editor,/useLayoutEffect\(\(\)=>\{[\s\S]*?const savedProfile=readWakProfile\(storage\);setProfileId\(savedProfile\)/);
 assert.match(editor,/const key=configuredWakPhysicalKey\(profileId,/);
 assert.match(editor,/wakProfileStrip\(profileId,alternate\).map\(stripKey\)/);
 assert.match(editor,/WAK_PROFILE_IDS.map\(id=>keyButton\(WAK_PROFILES\[id\].shortName/);
 assert.match(editor,/const enabled=wakEnabled\?\?localEnabled/);
});
test("desktop exposes readable physical shortcuts and optional special-character insertion, not a full desktop keyboard",()=>{
 assert.match(editor,/enabled&&!mobile&&\(!paperBody\|\|help\)&&<section className="wak-desktop"/);
 assert.match(editor,/Physical keyboard active/);
 assert.match(editor,/shortcutPairs.map/);
 assert.match(editor,/directLetters.map\(letter=>keyButton/);
 assert.doesNotMatch(editor,/className="wak-panel"/);
 assert.match(editor,/docked&&typeof document!=="undefined"&&createPortal/);
});
test("mobile compact dock remains fixed and themed, with no large active-field title strip",()=>{
 assert.match(editor,/\.wak-dock\{position:fixed/);
 assert.match(editor,/grid-template-rows:minmax\(20px,\.58fr\) repeat\(5,minmax\(0,1fr\)\)/);
 assert.match(editor,/data-profile=\{profileId\}/);assert.doesNotMatch(editor,/wak-dock-target/);
 assert.match(editor,/background:var\(--surface-2,var\(--surface,#e5e7eb\)\)/);
 assert.match(editor,/MutationObserver\(position\)/);
 assert.match(editor,/observer\?\.disconnect\(\)/);
 assert.match(editor,/env\(safe-area-inset-bottom,0px\)/);
 assert.match(editor,/wak-dock-space/);
 for(const [width,height] of [[320,568],[360,720],[430,890],[780,350]]){
  const g=wakDockGeometry({width,height});
  assert.equal(g.width,width);assert.equal(g.top+g.height,height);
  assert.ok(g.availableHeight>=90);
  assert.equal(wakWorkspaceInsets({top:0,bottom:height},g.top).inset,g.height);
 }
});
test("a Ghanaian tone mark returns directly to the language-letter strip while leaving pending composition intact",()=>{
 assert.match(editor,/apply\(\{type:"accent",accent:a\}\);if\(mobile&&profileId==="wak2"&&alternate\)setAlternate\(false\)/);
 assert.match(editor,/profileId==="wak2"&&accentDisplay.length\?literalAccents\(accentDisplay\)/);
 assert.match(editor,/button:focus-visible/);
});
