import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const show=read("frontend/app/components/marketing/PremiumSchoolsShowcase.tsx");
const page=read("frontend/app/page.tsx");
const css=read("frontend/app/components/marketing/premium-schools.css");
const m=JSON.parse(read("manifest-phase8k3.json"));
test("public growth calculator and speculative revenue claims are removed",()=>{
 for(const v of ["growthScenario","ps-growth-inputs","ps-growth-calculator","additional students pay","imagine more students"])assert.ok(!show.includes(v)&&!css.includes(v),v);
 assert.match(show,/href="#pricing"/);
});
test("school benefits are descriptive, not enrolment or revenue forecasts",()=>{
 for(const phrase of ["Make a strong first impression.","Give parents confidence.","Keep fee records clear.","Build consistent ways of working."])assert.ok(show.includes(phrase),phrase);
 assert.doesNotMatch(show,/gross additional fees|extra revenue|calculate your growth/i);
});
test("growth benefits retain responsive cards without the calculator",()=>{
 assert.match(css,/\.ps-growth-benefits\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(css,/\.ps-growth-benefits\{grid-template-columns:minmax\(0,1fr\)/);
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
 assert.match(css,/\.ps-growth-benefits\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test("website-only selector retains the three earlier marketing files",()=>{
 assert.equal(m.phase,"8K.3");
 assert.equal(m.websitePaths.length,3);
 assert.ok(m.includes.includes("7H.1"));
 assert.ok(m.websitePaths.every(p=>m.files.some(f=>f.path===p)));
 assert.equal(m.backendFiles.length,14);
 assert.equal(m.files.length,332);
 assert.match(read("Apply-Phase8K3.ps1"),/if \(!\$WebsiteOnly -and \$backendEntries.Count -gt 0\)/);
 assert.match(read("Apply-and-Push-Phase8K3.ps1"),/if \(@\(\$backendPaths\).Count -gt 0\)/);
});
