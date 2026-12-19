import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const show=read("frontend/app/components/marketing/PremiumSchoolsShowcase.tsx");
const page=read("frontend/app/page.tsx");
const css=read("frontend/app/components/marketing/premium-schools.css");
const m=JSON.parse(read("manifest-phase8g4.json"));
test("approved philosophy and persuasive questions are preserved exactly",()=>{
 assert.ok(show.includes("Your school is more than its classrooms, buildings and personnel. It is an institution whose knowledge, identity and standards deserve to be preserved and strengthened."));
 assert.match(show,/When a teacher leaves your school, does their knowledge leave with them\?/);
 assert.match(show,/Would your school run smoothly if your most experienced administrator were absent tomorrow\?/);
 assert.match(show,/Give your teachers something to thank you for/);
});
test("existing product showcases and four document sample selections use fictional data",()=>{
 for(const feature of ["speed tests","entrance exams","midterms","mocks","BECE- and WASSCE-inspired","class and subject broadsheets","Daily and term-based attendance","QR-code verification","admission numbering","individual term notices","payment history","Eleeveon Hub","Light mode"]){
  assert.ok(show.includes(feature),feature);
 }
 for(const kind of ["student","exam","class","subject"]) assert.ok(show.includes('id:"'+kind+'"'));
 assert.match(show,/subjectSheet\?"SUBJECT ASSESSMENT BROADSHEET"/);
 assert.match(show,/Sample Student/);
 assert.match(show,/No active credential or verification code is shown/);
});
test("the teacher document library roadmap and WAK availability are clearly distinguished",()=>{
 assert.match(show,/Documents workspace · In development/);
 assert.match(show,/Daregine WAK-1 · Language input/);
 assert.match(show,/Planned capabilities are not included as available features in current Cloud packages/);
 assert.match(show,/Available within supported document editors/);assert.match(show,/standalone keyboard development is planned/);
 assert.match(show,/Teaching materials/);
 assert.match(show,/authorised staff/);
});
test("About Eleeveon links directly to requested fragment; existing pricing and sign-in stay intact",()=>{
 assert.match(page,/href="https:\/\/eleeveon\.com\/#about">About Eleeveon/);
 assert.match(page,/<PublicPurchaseConfigurator apiBase=\{API_BASE_URL\} cloudOnly\/>/);
 assert.match(page,/<Link href="\/login"/);
 assert.match(page,/<PremiumHero\/>/);
 assert.match(page,/<PremiumSchoolsShowcase\/>/);
 for(const section of ["institution","documents","language","capabilities","workspaces","essentials","pricing"]){
  assert.ok((show+page).includes('id="'+section+'"'));
 }
});
test("new responsive blocks inherit the public theme and keep mobile layout",()=>{
 assert.match(css,/\.ps-philosophy\{/);
 assert.match(css,/\.ps-institution-intro,\.ps-language-grid,\.ps-retention-grid\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.ps-principles,\.ps-document-types\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/\.ps-retention-card\{[^}]*var\(--ps-line\)/);
});
test("website-only application and push are limited to three manifest paths",()=>{
 assert.deepEqual(m.websitePaths,["app/components/marketing/PremiumSchoolsShowcase.tsx","app/components/marketing/premium-schools.css","app/page.tsx"]);
 assert.equal(m.files.length,115);assert.equal(m.backendFiles.length,14);
 for(const p of m.websitePaths){
  const f=m.files.find(e=>e.path===p);
  assert.ok(f.previousHashes.length>0);
  assert.equal(f.targetHash,createHash("sha256").update(read("frontend/"+p).replace(/\r\n?/g,"\n")).digest("hex"));
 }
 const apply=read("Apply-Phase8G4.ps1"),push=read("Apply-and-Push-Phase8G4.ps1");
 assert.match(apply,/if \(\$WebsiteOnly\).*\$manifest.websitePaths/);
 assert.match(apply,/if \(!\$WebsiteOnly -and \$backendEntries.Count -gt 0\) \{\s*\$repos \+=/);
 assert.match(push,/\$frontendPaths = @\(\$manifest.websitePaths\)/);
 assert.match(push,/if \(!\$WebsiteOnly\) \{\s*\$backendPaths[\s\S]*?Push-Release -Root \$Backend/);
 assert.doesNotMatch(push,/(npm|pnpm|yarn)\s+(run\s+)?build|prisma\s+(migrate|generate)/i);
});
