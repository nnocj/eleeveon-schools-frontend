import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";

const root = new URL("../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const app = path => read("frontend/app/" + path);
const portals = [
  "branch-admin/modules/reports/StudentReports.tsx",
  "teacher/modules/Teacherreports.tsx"
];
const reports = "branch-admin/modules/reports/";
const workspace = "components/role-portals/assessments/ContextReportWorkspace.tsx";
for (const file of portals) {
  test(file + ": class and single cards use the same full-size template", () => {
    const src = app(file);
    const render = src.slice(src.indexOf("const renderActiveReport = () => {"));
    const cards = [...render.matchAll(/<TemplateAwareStudentReportCard\b[\s\S]*?\/>/g)];
    assert.equal(cards.length, 2);
    assert.match(cards[0][0], /compact=\{false\}/);
    assert.doesNotMatch(cards[1][0], /\bcompact(?:\s|=)/);
    for (const [card] of cards) {
      assert.match(card, /template=\{activeReportTemplate\}/);
      assert.match(card, /settings=\{activeReportTemplateSettings\}/);
      assert.match(card, /mobilePreview=\{false\}/);
    }
    assert.match(cards[0][0], /pageBreakAfter=\{index < output\.classReports\.length - 1\}/);
    assert.match(cards[1][0], /pageBreakAfter=\{false\}/);
    assert.match(src, /naturalWidth=\{794\}/);
  });
}
test("named assessments use the full-size template for single and batch", () => {
  const src = app(workspace);
  const [card] = src.match(/<StudentReportCard\b[\s\S]*?\/>/) || [];
  assert.ok(card);
  assert.match(card, /compact=\{false\}/);
  assert.match(card, /pageBreakAfter=\{index<cards\.length-1\}/);
  assert.match(src, /naturalWidth=\{p\.mode === "student" \? 794 : 1122\}/);
});
test("normal card default yields original Classic Formal header sizes", () => {
  assert.match(read("tests/fixtures/report-baseline/components/StudentReportCard.tsx"), /compact = false/);
  const header = app(reports+"shared/headers/student-reports/ClassicFormalHeader.tsx");
  assert.match(header, /const logoSize = compact \? 76 : 92/);
  assert.match(header, /fontSize: compact \? 18 : 22/);
  assert.match(header, /height: logoSize/);
  const template = app(reports+"student-report-templates/ClassicFormalTemplate.tsx");
  assert.match(template, /compact=\{compact\}/);
  assert.match(template, /padding: compact \? "8mm" : "9mm"/);
});
test("cumulative manifest hashes match the frontend files and preserve report-size correction", () => {
  const manifest = JSON.parse(read("manifest-phase8k3.json"));
  assert.deepEqual(manifest.includes, ["6A","6B","6C","6C.1","6D","6E","6F","6G","6G.1","6G.2","6G.3","7A","7B","7C","7D","7E","7F","7G","7H","7H.1","7I","7J","8A","8B","8C","8D","8E","8F","8G","8G.1","8G.2","8G.3","8G.4","8G.5","8H","8I","8J","8K.1","8K.2","8K.3"]);
  assert.ok(manifest.files.length>=37);
  for (const entry of manifest.files) {
    const content = read("frontend/"+entry.path).replaceAll("\r\n","\n").replaceAll("\r","\n").replace(/^\uFEFF/,"");
    assert.equal(createHash("sha256").update(entry.binary?readFileSync(new URL("../frontend/"+entry.path,import.meta.url)):content).digest("hex"), entry.targetHash);
    if (portals.map(p=>"app/"+p).includes(entry.path)) {
      const old = entry.path.endsWith("ContextReportWorkspace.tsx")
        ? content.replace("compact={false} mobilePreview={false}","compact={batch} mobilePreview={false}")
        : content.replace(/^(\s*)compact=\{false\}$/m,"$1compact");
      assert.ok(entry.previousHashes.includes(createHash("sha256").update(old).digest("hex")));
    }
  }
});
test("optional patch targets only the correct card prop and leaves other compact styles alone", () => {
  const ps = read("Apply-Report-Size-Fix.ps1");
  const portal = ps.match(/\$portalPattern = '([^']+)'/)[1].replace("(?m)","");
  const context = ps.match(/\$contextPattern = '([^']+)'/)[1].replace("(?m)","");
  const fixedPortal = ps.match(/\$portalFixed = '([^']+)'/)[1].replace("(?m)","");
  const fixedContext = ps.match(/\$contextFixed = '([^']+)'/)[1].replace("(?m)","");
  for (const file of [...portals,workspace]) {
    const target = app(file);
    const isContext = file===workspace;
    const old = isContext ? target.replace("templateAssignment={p.studentReport!.assignment} compact={false}", "templateAssignment={p.studentReport!.assignment} compact={batch}")
      : target.replace(/^(\s*)compact=\{false\}$/m, "$1compact");
    for (const eol of ["\n","\r\n"]) {
      const source = old.replaceAll("\n",eol);
      const pattern = new RegExp(isContext ? context : portal, "gm");
      assert.equal([...source.matchAll(pattern)].length,1);
      const updated = source.replace(pattern,"$1compact={false}");
      assert.equal(updated,target.replaceAll("\n",eol));
      assert.equal([...updated.matchAll(pattern)].length,0);
      assert.equal([...updated.matchAll(new RegExp(isContext ? fixedContext : fixedPortal,"gm"))].length,1);
    }
  }
});
