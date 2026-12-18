/** Configuration commands for the explicitly gated Cloud assessment preview.
 * Stable IDs, not names, determine relationships. No legacy score writes. */
export type ConfigRow = Record<string,unknown>;
export type ConfigScope = {accountId:string;schoolId:string;branchId:string};
export type ConfigTable = 'assessmentContexts'|'assessmentContextSubjects'|'assessmentContextCandidates'|'aggregateRuleSets';
export type ConfigCommand = {tableName:ConfigTable;localId:string;expectedVersion:number;payload:ConfigRow};
export type ConfigCatalog = {periods:ConfigRow[];classes:ConfigRow[];subjects:ConfigRow[];classSubjects:ConfigRow[];structures:ConfigRow[];gradings:ConfigRow[];students:ConfigRow[];enrollments:ConfigRow[]};
export type ConfigDraft = {name:string;shortName:string;description:string;order:string;academicPeriodId:string};
export type SubjectDraft = {classSubjectId:string;assessmentStructureId:string;gradingStructureId:string;candidateMode:'all'|'selected'};
const str=(v:unknown)=>typeof v==='string'?v:'';
export function scopedRows(rows:readonly ConfigRow[],scope:ConfigScope){return rows.filter(r=>r.accountId===scope.accountId&&r.schoolId===scope.schoolId&&r.branchId===scope.branchId&&r.isDeleted!==true&&r.active!==false);}
function one(rows:readonly ConfigRow[],id:unknown){const hits=rows.filter(r=>r.id===id);if(hits.length!==1)throw Error('Configuration record unavailable. Refresh and try again.');return hits[0];}
function version(row:ConfigRow){if(typeof row.version!=='number'||!Number.isSafeInteger(row.version)||row.version<1)throw Error('Refresh before editing this record.');return row.version;}
function contextPayload(row:ConfigRow):ConfigRow{return Object.fromEntries(['academicPeriodId','name','shortName','description','order','active','revision','status','opensAt','closesAt'].filter(k=>row[k]!==undefined).map(k=>[k,row[k]]));}
export function createContextCommand(id:string,draft:ConfigDraft,catalog:ConfigCatalog,previous?:ConfigRow):ConfigCommand{
 const name=draft.name.trim(),shortName=draft.shortName.trim(),description=draft.description.trim(),order=Number(draft.order);
 if(!name||name.length>160||shortName.length>40||description.length>1000||!draft.order.trim()||!Number.isSafeInteger(order)||order<0)throw Error('Enter a valid assessment name and order.');
 one(catalog.periods,draft.academicPeriodId);
 if(previous&&(previous.id!==id||previous.status!=='draft'||previous.academicPeriodId!==draft.academicPeriodId||typeof previous.revision!=='number'||!Number.isSafeInteger(previous.revision)||previous.revision<1))throw Error('Only a draft may be edited; its period cannot change.');
 return {tableName:'assessmentContexts',localId:id,expectedVersion:previous?version(previous):0,payload:{...(previous?contextPayload(previous):{}),academicPeriodId:draft.academicPeriodId,name,shortName:shortName||null,description:description||null,order,active:true,revision:previous?Number(previous.revision)+1:1,status:'draft'}};
}
export function availableClassSubjects(ctx:ConfigRow,catalog:ConfigCatalog){const period=one(catalog.periods,ctx.academicPeriodId);return catalog.classSubjects.filter(cs=>cs.academicStructureId===period.academicStructureId&&(!cs.academicPeriodId||cs.academicPeriodId===period.id)&&catalog.classes.some(c=>c.id===cs.classId)&&catalog.subjects.some(s=>s.id===cs.subjectId));}
export function availableStructures(ctx:ConfigRow,catalog:ConfigCatalog){const period=one(catalog.periods,ctx.academicPeriodId);return catalog.structures.filter(s=>s.academicStructureId===period.academicStructureId);}
export function createSubjectCommand(id:string,ctx:ConfigRow,draft:SubjectDraft,catalog:ConfigCatalog,previous?:ConfigRow):ConfigCommand{
 if(ctx.status!=='draft')throw Error('Only draft assignments can change.');
 const cs=one(availableClassSubjects(ctx,catalog),draft.classSubjectId);one(availableStructures(ctx,catalog),draft.assessmentStructureId);
 if(draft.gradingStructureId)one(catalog.gradings,draft.gradingStructureId);
 if(!['all','selected'].includes(draft.candidateMode))throw Error('Choose a valid candidate mode.');
 if(previous&&(previous.id!==id||previous.contextId!==ctx.id))throw Error('This assignment does not belong to the assessment.');
 return {tableName:'assessmentContextSubjects',localId:id,expectedVersion:previous?version(previous):0,payload:{academicPeriodId:ctx.academicPeriodId,contextId:ctx.id,classId:cs.classId,classSubjectId:cs.id,subjectId:cs.subjectId,assessmentStructureId:draft.assessmentStructureId,gradingStructureId:draft.gradingStructureId||null,candidateMode:draft.candidateMode,active:true}};
}
export function eligibleCandidates(ctx:ConfigRow,classId:string,catalog:ConfigCatalog){const ids=new Set(catalog.enrollments.filter(e=>e.academicPeriodId===ctx.academicPeriodId&&e.classId===classId&&e.status==='active').map(e=>e.studentId));return catalog.students.filter(s=>ids.has(s.id)&&(!s.status||s.status==='active'));}
export function createCandidateCommand(id:string,ctx:ConfigRow,classId:string,studentId:string,catalog:ConfigCatalog,assignments:ConfigRow[]):ConfigCommand{
 if(ctx.status!=='draft'||!assignments.some(a=>a.contextId===ctx.id&&a.classId===classId&&a.candidateMode==='selected'&&a.active!==false))throw Error('Assign a selected-student subject for this class first.');
 one(eligibleCandidates(ctx,classId,catalog),studentId);
 return {tableName:'assessmentContextCandidates',localId:id,expectedVersion:0,payload:{academicPeriodId:ctx.academicPeriodId,contextId:ctx.id,classId,studentId,active:true}};
}
export function lifecycleCommand(ctx:ConfigRow,status:'open'|'closed'|'published'|'draft',assignments:ConfigRow[],candidates:ConfigRow[]):ConfigCommand{
 if(typeof ctx.revision!=='number'||!Number.isSafeInteger(ctx.revision)||ctx.revision<1)throw Error('Invalid revision.');
 if(status==='draft'){if(!['open','closed'].includes(String(ctx.status)))throw Error('This assessment is already editable or published.');}
 else if(status==='open'&&ctx.status!=='closed'){
  const subjects=assignments.filter(a=>a.contextId===ctx.id&&a.academicPeriodId===ctx.academicPeriodId&&a.active!==false&&a.isDeleted!==true);
  if(ctx.status!=='draft'||!subjects.length)throw Error('Assign subjects before opening.');
  if(subjects.some(a=>a.candidateMode==='selected'&&!candidates.some(c=>c.contextId===ctx.id&&c.academicPeriodId===ctx.academicPeriodId&&c.classId===a.classId&&c.active!==false&&c.isDeleted!==true)))throw Error('Select candidates for every selected-student class.');
 }else if(status==='open'){if(ctx.status!=='closed')throw Error('This assessment cannot be reopened.');}else if(status==='published'){if(ctx.status!=='closed')throw Error('Only a closed assessment may be published.');}else if(status!=='closed'||ctx.status!=='open')throw Error('Only an open assessment may be closed.');
 return {tableName:'assessmentContexts',localId:str(ctx.id),expectedVersion:version(ctx),payload:{...contextPayload(ctx),status,revision:ctx.revision+(status==='open'&&ctx.status==='draft'?1:0)}};
}
