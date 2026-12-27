const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const frontend=process.argv[2]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-frontend');
const backend=process.argv[3]||path.resolve(process.env.USERPROFILE||process.env.HOME,'github/eleeveon-schools-backend');
const ts=require(require.resolve('typescript',{paths:[frontend,__dirname]}));
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText,file);
const f=frontend+'/app/lib/documents',b=backend+'/src/sync/documents';
const l=require(f+'/question-layout.ts'),bl=require(b+'/question-layout.ts'),q=require(f+'/question-set.ts'),bq=require(b+'/question-set.ts'),a=require(f+'/answer-sheet.ts'),r=require(f+'/rich-document.ts'),p=require(f+'/page-pagination.ts');
for(const [id] of l.bodyPresets){const d=l.questionLayoutPreset(id);assert.deepEqual(l.validateQuestionLayoutDesign(d),bl.validateQuestionLayoutDesign(d));}
const design=l.questionLayoutPreset('bece'),question=(id)=>({...q.emptyQuestion(id),prompt:r.richFromPlain('What is 2 + 2?'),options:['1','2','3','4'],correctIndex:3,answer:'private answer'});
const set=q.validateQuestionSet({version:1,instructions:'Answer all questions',durationMinutes:40,answerSheet:l.DEFAULT_ANSWER_SHEET,sections:[{id:'a',title:'Objectives',instructions:'',bodyLayout:{...design.section,start:5,numberStyle:'parentheses'},questions:[question('q1'),question('q2')]},{id:'b',title:'Second',instructions:'',bodyLayout:{...design.section,start:1},questions:[question('q3')]}]});
assert.deepEqual(set,bq.validateQuestionSet(set));
assert.deepEqual(a.answerRows(set).map(x=>x.label),['A/(5)','A/(6)','B/1.']);
assert(!JSON.stringify(q.questionExportGroups(set,'student')).includes('private answer'));
assert(JSON.stringify(q.questionExportGroups(set,'key')).includes('private answer'));
assert.throws(()=>l.validateSectionLayout({...l.DEFAULT_SECTION,columns:0}));
assert.throws(()=>a.answerSheetPages(a.sampleRows(40,6),{...l.DEFAULT_ANSWER_SHEET,width:12,columns:4}));
for(const shape of l.ANSWER_SHAPES){const rows=a.sampleRows(100,6);const plan=a.answerSheetPages(rows,{...l.DEFAULT_ANSWER_SHEET,shape});assert.equal(plan.pages.flat().length,100);assert.deepEqual(plan.pages.flat().map(x=>x.id),rows.map(x=>x.id));}
const tokens=[{kind:'section',columns:2,layout:design.section},...Array.from({length:8},(_,i)=>({kind:'item',value:{id:i,height:50}})),{kind:'section',columns:1},{kind:'item',value:{id:8,height:160}}];
const pages=p.paginateDocument(tokens,{width:700,height:440,gap:30},{measure:x=>x.height,split:()=>null});assert.equal(pages.length,1);assert.equal(pages[0].bands[0].height,200);assert.deepEqual(pages.flatMap(x=>x.bands.flatMap(y=>y.cells.flatMap(z=>z.items.map(k=>k.id)))),[0,1,2,3,4,5,6,7,8]);
console.log('Question layout presets, validator parity, restarted numbering, answer secrecy, six answer shapes, exact row order and mixed section pagination passed.');
