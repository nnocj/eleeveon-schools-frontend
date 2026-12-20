import test from "node:test";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
const root=resolve(process.env.ELEEVEON_FRONTEND_ROOT??"frontend");
const load=path=>import(pathToFileURL(resolve(root,path)).href);
const {paperViewMetrics,rulerTicks,CSS_PX_PER_MM}=await load("app/lib/documents/paper-view.ts");
const {DEFAULT_PAGE_LAYOUT,pageDimensions}=await load("app/lib/documents/page-layout.ts");
const {inlineRunStyle}=await load("app/lib/documents/rich-inline-dom.ts");
const {replaceRichRunText,richRunText}=await load("app/lib/documents/rich-document.ts");
const {replaceWakSelection,deleteWakGrapheme}=await load("app/lib/documents/wak1.ts");
const read=p=>readFileSync(resolve(root,p),"utf8");
test("fit width never overflows the measured workspace, margins scale proportionally",()=>{
 const m=paperViewMetrics(DEFAULT_PAGE_LAYOUT,390,"fit");
 assert.equal(m.width,390);
 assert.ok(Math.abs(m.left-18*390/210)<1e-9);
 assert.ok(Math.abs(m.contentWidth+m.left+m.right-m.width)<1e-9);
 assert.ok(Math.abs(m.height-297*390/210)<1e-9);
});
test("actual CSS width retains output page geometry and landscape dimensions",()=>{
 const portrait=paperViewMetrics(DEFAULT_PAGE_LAYOUT,390,"actual");
 assert.ok(Math.abs(portrait.width-210*CSS_PX_PER_MM)<1e-9);
 const layout={...DEFAULT_PAGE_LAYOUT,orientation:"landscape",paperSize:"Letter"};
 const g=pageDimensions(layout),m=paperViewMetrics(layout,320,"actual");
 assert.equal(m.widthMm,g.widthMm);assert.ok(Math.abs(m.width-g.widthMm*CSS_PX_PER_MM)<1e-9);
 assert.ok(Math.abs(m.height-g.heightMm*CSS_PX_PER_MM)<1e-9);
 assert.equal(paperViewMetrics(layout,Infinity,"fit").width,m.width);
});
test("ruler ticks use correct millimetre positions and centimetre labels",()=>{
 const t=rulerTicks(210);
 assert.equal(t[0].percent,0);assert.equal(t[4].mm,20);assert.equal(t[4].label,"2");
 assert.equal(t.at(-1).percent,100);assert.deepEqual(rulerTicks(0),[]);
});
test("mixed-run typography remains individually styled, including superscript and highlight",()=>{
 const a=inlineRunStyle({marks:["bold","sup"],format:{size:20,color:"#123456",highlight:"#FFFF00"}}),b=inlineRunStyle({marks:["italic"],format:{font:"Georgia",size:12}});
 assert.equal(a.fontWeight,"700");assert.equal(a.fontSize,"15pt");assert.equal(a.backgroundColor,"#FFFF00");
 assert.equal(b.fontStyle,"italic");assert.equal(b.fontSize,"12pt");assert.match(b.fontFamily,/Georgia/);
});
test("WAK replacement preserves unrelated run formatting and grapheme-safe deletion",()=>{
 const runs=[{text:"Ga ",marks:["bold"]},{text:"ɛŋɔ",marks:["italic"],format:{color:"#123456"}},{text:" é",marks:[]}];
 const old=richRunText(runs),v=replaceWakSelection(old,{start:3,end:6},"Ɛŋɔ");
 const next=replaceRichRunText(runs,v.value,undefined,{start:3,end:6});
 assert.equal(richRunText(next),"Ga Ɛŋɔ é");assert.deepEqual(next[0].marks,["bold"]);assert.equal(next[1].format.color,"#123456");
 const deleted=deleteWakGrapheme("e\u0301",{start:2,end:2},"backward");assert.equal(deleted.value,"");
});
test("rich editor shares the WAK bridge, fallback and actual page view",()=>{
 const base="app/components/role-portals/documents/",rich=read(base+"RichDocumentEditor.tsx"),wak=read(base+"WakDocumentEditor.tsx");
 assert.match(rich,/richRuns=\{pageMode&&!standardInput/);assert.match(rich,/inlineOffsetAtPoint/);assert.match(rich,/DocumentPaperCanvas/);
 assert.match(wak,/contentEditable suppressContentEditableWarning/);assert.match(wak,/paintInlineRuns/);assert.match(wak,/beforeinput/);
 assert.match(wak,/getData\("text\/plain"\)/);assert.match(wak,/composing.current/);assert.match(wak,/fieldset:disabled/);
 assert.match(wak,/max-width: 1100px.*any-pointer: coarse.*max-height: 600px/);
});
