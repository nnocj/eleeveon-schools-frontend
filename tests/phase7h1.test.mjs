import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const show=read("frontend/app/components/marketing/PremiumSchoolsShowcase.tsx");
const page=read("frontend/app/page.tsx");
const css=read("frontend/app/components/marketing/premium-schools.css");
const m=JSON.parse(read("manifest-phase8g4.json"));
const start=show.indexOf("function growthScenario("),end=show.indexOf("function GrowthStory(");
const calculate=Function(stripTypeScriptTypes(show.slice(start,end))+";return growthScenario;")();
test("growth scenario calculates illustrative gross fees in cents",()=>{
 assert.deepEqual(calculate("5","500"),{students:5,fee:500,valid:true,gross:2500});
 assert.equal(calculate("3","120.55").gross,361.65);
 assert.equal(calculate("0","500").gross,0);
 assert.equal(calculate("3","0").valid,true);
});
test("growth scenario rejects missing, fractional or invalid counts and fees",()=>{
 for(const [students,fee] of [["","500"],["5",""],["-1","500"],["1.5","500"],["abc","500"],["100001","500"],["2","-3"],["2","1.005"],["2","Infinity"],["2","1000001"]]){
  assert.equal(calculate(students,fee).valid,false);
 }
});
test("growth section explains business impact without forecasting or promising results",()=>{
 assert.ok(show.includes("Attract more families."));
 assert.ok(show.includes("Give parents confidence."));
 assert.ok(show.includes("Protect the income you earn."));
 assert.ok(show.includes("Grow without more complexity."));
 assert.match(show,/Assumes all additional students pay the full fee; excludes costs, discounts and unpaid balances/);
 assert.match(show,/It does not predict enrolment or revenue growth from Eleeveon/);
 assert.match(show,/aria-live="polite"/);
});
test("owner reassurance addresses access, internet, continuity, support and costs",()=>{
 for(const phrase of ["initial setup","still need an internet connection","assigned roles","backup, retention and restoration options","Eleeveon Support","review your confirmed price"]) assert.ok(show.includes(phrase),phrase);
 assert.ok(show.includes("id=\"confidence\""));
 assert.match(page,/href="#confidence"/);
});
test("growth and confidence are integrated alongside previous marketing sections and linked",()=>{
 assert.ok(show.indexOf("<GrowthStory/>")<show.indexOf("<InstitutionStory/>"));
 assert.ok(show.indexOf("<ConfidenceStory/>")<show.indexOf('className="ps-section ps-cloud"'));
 assert.match(page,/href="#growth"/);
 assert.match(show,/id="capabilities"/);
 assert.match(show,/id="documents"/);
 assert.match(show,/id="language"/);
 assert.match(show,/id="workspaces"/);
 assert.match(css,/@media\(max-width:400px\)\{\.ps-growth-inputs\{grid-template-columns:minmax\(0,1fr\)/);
});
test("website-only selector retains the three earlier marketing files",()=>{
 assert.equal(m.phase,"8G.4");
 assert.equal(m.websitePaths.length,3);
 assert.ok(m.includes.includes("7H.1"));
 assert.ok(m.websitePaths.every(p=>m.files.some(f=>f.path===p)));
 assert.equal(m.backendFiles.length,14);
 assert.equal(m.files.length,115);
 assert.match(read("Apply-Phase8G4.ps1"),/if \(!\$WebsiteOnly -and \$backendEntries.Count -gt 0\)/);
 assert.match(read("Apply-and-Push-Phase8G4.ps1"),/if \(@\(\$backendPaths\).Count -gt 0\)/);
});
