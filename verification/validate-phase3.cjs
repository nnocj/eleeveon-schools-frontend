const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),ts=require('typescript');
const root=path.resolve(process.argv[2]||'inspect/frontend');
for(const ext of ['.ts','.tsx'])require.extensions[ext]=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const picker='app/components/role-portals/assessments/WorkspacePickerCards.tsx';
const {WorkspacePickerTrail,WorkspacePickerCard,WorkspacePickerGrid,WorkspacePickerEmpty}=require(path.join(root,picker));
const e=React.createElement;
let back=0,filter=0,open=0,checks=0;
const check=(condition,msg)=>{assert(condition,msg);checks++};
const html=node=>renderToStaticMarkup(node);
const trail=WorkspacePickerTrail({back:{label:'Classes',onClick:()=>back++},context:'Basic 6 · 10 class subject(s)',onContext:()=>filter++});
const trailChildren=React.Children.toArray(trail.props.children);
const trailButtons=trailChildren.filter(c=>c.type==='button');
check(trailButtons.length===2,'Back and context are two compact controls');
trailButtons[0].props.onClick();trailButtons[1].props.onClick();
check(back===1&&filter===1,'Back and context callbacks are retained');
const trailHtml=html(trail);
check(trailHtml.includes('workspace-picker-back')&&trailHtml.includes('← Classes')&&trailHtml.includes('Basic 6 · 10 class subject(s)'),'Reference trail markup');
const passive=WorkspacePickerTrail({context:'Term 1'});
check(React.Children.toArray(passive.props.children).filter(c=>c.type==='button').length===0,'Passive context not an inert button');
check(WorkspacePickerTrail({})===null,'No empty trail on root');
const card=WorkspacePickerCard({kind:'subject',title:'Computing',detail:'Teacher · Term 1',note:'27 students · 6 items · 64% done',status:'orange',onOpen:()=>open++});
card.props.onClick();
check(open===1,'Navigation card retains click callback');
check(html(card).includes('workspace-picker-dot orange')&&html(card).includes('Computing'),'Reference card retains useful metadata and status');
check(html(e(WorkspacePickerGrid,{label:'Subjects'},card)).includes('aria-label="Subjects"'),'Grid has accessible label');
check(html(e(WorkspacePickerEmpty,null,'No test papers found.')).includes('role="status"'),'Empty status is contained in shared surface');
const source=fs.readFileSync(path.join(root,picker),'utf8');
for(const token of ['repeat(3,minmax(0,1fr))','grid-template-columns:minmax(0,1fr)','min-height:130px','border-radius:13px','93%,var(--pick-text) 7%','max-width:1180px','gap:7px','padding:1px 0 8px','border-radius:999px','font-size:12px;font-weight:850','var(--pick-primary) 10%,var(--pick-card)','var(--pick-primary) 22%,var(--pick-border)','var(--primary-color,#2563eb)','flex-wrap:wrap','overflow-wrap:anywhere'])check(source.includes(token),'Reference CSS token: '+token);
const doc=fs.readFileSync(path.join(root,'app/components/role-portals/documents/DocumentsWorkspace.tsx'),'utf8');
check(doc.includes('WorkspacePickerTrail label="Document navigation"')&&!doc.includes('className="docs-trail"')&&!doc.includes('{!classId&&<strong>Classes</strong>}'),'Documents has no loose class headings');
check(doc.includes('back={subjectId?{label:"Subjects"')&&doc.includes('label:"Classes"'),'Documents uses one-level back navigation');
check(doc.includes('<WorkspacePickerEmpty>{documentGroupDenied')&&!doc.includes('className="docs-filter-summary"'),'Documents contains empty state and active filter metadata');
const finance=fs.readFileSync(path.join(root,'app/branch-admin/modules/finance/TermFeesRequirements.tsx'),'utf8');
check(!finance.includes('className="ef-scope-guide"')&&!finance.includes('className="ef-class-browser-caption"')&&!finance.includes('className="ef-class-detail-top"'),'Finance has no loose captions or left/right header');
check(finance.includes('WorkspacePickerTrail label="Selected class" back={{label:"Students"')&&finance.includes('WorkspacePickerTrail label="Selected class" back={{label:"Classes"'),'Finance student register and class browser back actions preserved');
check(finance.includes('ef-notices-desktop')&&finance.includes('ef-notices-mobile')&&finance.includes('projectFeeLedger'),'Phase 1/2 finance register and ledger retained');
const setup=fs.readFileSync(path.join(root,'app/branch-admin/page.tsx'),'utf8');
check(setup.includes('WorkspacePickerGrid label="Setup"')&&!setup.includes('className="ba-setup-number"')&&!setup.includes('className="ba-setup-section-toggle"'),'Setup uses navigation cards rather than numbered accordions');
check(setup.includes('<ActiveEditor {...props}/>')&&setup.includes('key={openedEditor}')&&setup.includes('setOpenSection(null);setOpenedEditor(null)'),'Setup route/editor and back behavior preserved');
for(const file of ['app/branch-admin/modules/AssessmentEntries.tsx','app/teacher/modules/Assessmententry.tsx','app/teacher/modules/StudentAssessmentEntry.tsx','app/branch-admin/modules/Assessmentapplicability.tsx','app/branch-admin/modules/SubjectSetup.tsx','app/branch-admin/modules/assessments/AssessmentContexts.tsx','app/components/role-portals/assessments/ContextScoreEntry.tsx','app/branch-admin/modules/identity/IdentityCardBatch.tsx']){
 const text=fs.readFileSync(path.join(root,file),'utf8');
 check(text.includes('<WorkspacePickerTrail')&&text.includes('<WorkspacePickerGrid')&&text.includes('<WorkspacePickerCard'),'Shared navigation: '+file);
}
console.log('Phase 3:',checks,'navigation, CSS reference, callback and integration checks passed.');
// Generate a static, fictional-data sample from the actual components, optional QA only.
// It is not application content, and the purple here illustrates the supplied screenshot.
if(process.argv[3]){
 const fixture=e(React.Fragment,null,e(WorkspacePickerTrail,{back:{label:'Classes',onClick:()=>{}},context:'Basic 6 · 10 class subject(s)',onContext:()=>{}}),
 e(WorkspacePickerGrid,{label:'Class subjects'},['Computing','Creative Arts and Design','English Language','French Language','Ghanaian Language','History'].map((title,i)=>e(WorkspacePickerCard,{key:title,kind:'subject',title,detail:'Sample teacher · Term 1',note:`27 students · 6 items · ${[64,0,83,82,79,0][i]}% done`,status:'orange',onOpen:()=>{}}))));
 fs.writeFileSync(process.argv[3],`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Shared navigation layout — QA fixture</title><style>*{box-sizing:border-box}body{margin:0;padding:5px;font-family:system-ui,sans-serif;--text:#182235;--muted:#53606f;--border:#cbd1d6;--card-bg:#fff;--bg:#f2f5f8;--primary-color:#a42ccb;background:var(--bg);color:var(--text)}</style></head><body>${html(fixture)}</body></html>`);
}
