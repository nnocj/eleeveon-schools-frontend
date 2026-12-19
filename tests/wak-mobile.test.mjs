import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WAK_ROWS,wakDockGeometry} from "../frontend/app/lib/documents/wak1.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("phone portrait keyboard fills the viewport width and leaves most of the viewport for editing",()=>{
 const d=wakDockGeometry({width:360,height:720});
 assert.equal(d.width,360);assert.equal(d.height,310);assert.equal(d.top,410);
 assert.equal(d.availableHeight,410);assert.ok(d.height<720/2);
 assert.deepEqual(WAK_ROWS.map(r=>r.length),[13,13,9]);
});
test("short landscape and visual viewport offsets leave room above the dock",()=>{
 const g=wakDockGeometry({width:780,height:350,offsetLeft:2,offsetTop:10});
 assert.equal(g.left,2);assert.equal(g.top+g.height,360);assert.ok(g.availableHeight>=90);assert.equal(g.width,780);
 const small=wakDockGeometry({width:320,height:190,offsetTop:5});
 assert.equal(small.height,100);assert.equal(small.top,95);
});
test("mobile implementation is fixed full-width outside scrolling editor and releases the modal constraints",()=>{
 const w=read("frontend/app/components/role-portals/documents/WakDocumentEditor.tsx");
 for(const v of ["createPortal(","document.body","position:fixed","window.visualViewport","setDockOpen(true)","Hide keyboard","data-wak-docked","removeProperty(\"--wak-modal-max\")","removeProperty(\"--wak-visible-height\")","scrollIntoView","inputMode={enabled?\"none\":undefined}","wak-dock-space","env(safe-area-inset-bottom","onBlur={fieldBlur}","onClick={e=>activateOnMobile"])assert.ok(w.includes(v),v);
 assert.match(w,/enabled&&!mobile&&\(!paperBody\|\|help\)&&<section className="wak-desktop"/);
 assert.match(w,/docked&&typeof document!=="undefined"&&createPortal/);
 assert.match(w,/symbolsOpen\?symbols.slice\(1\).concat/);
 assert.match(w,/keyButton\("Next",advance/);
 assert.match(w,/repeat\(5,minmax\(0,1fr\)\)/);
});
test("website states the approved language philosophy without presenting WAK as a system-wide OS keyboard",()=>{
 const website=read("frontend/app/components/marketing/PremiumSchoolsShowcase.tsx");
 for(const v of ["Your language should never be a limitation.","There is something particularly meaningful about allowing children to learn computing without making their own alphabet feel like an inconvenience.","Your language belongs in the digital world.","within supported document editors","standalone keyboard development is planned"])assert.ok(website.includes(v),v);
});
