'use client';
import React from 'react';
import {requiredGradeMappings,type Row,type Rule,type Group} from '../../../lib/assessments/aggregateConfiguration';
export const emptyAggregate=():Rule=>({name:'',classId:'',metric:'gradePoints',direction:'lowest',operation:'sum',groups:[],gradeMappings:[]});
const str=(v:unknown)=>typeof v==='string'?v:'';
export default function AggregateRuleFields({rule,onChange,assignments,classes,subjects,gradings,gradeRules,editing}:{rule:Rule;onChange:(r:Rule)=>void;assignments:Row[];classes:Row[];subjects:Row[];gradings:Row[];gradeRules:Row[];editing:boolean}){
 const label=(rows:Row[],id:unknown)=>str(rows.find(r=>r.id===id)?.name)||str(id);
 const available=[...new Set(assignments.filter(a=>a.classId===rule.classId).map(a=>str(a.subjectId)))].filter(Boolean);
 const updateGroup=(id:string,patch:Partial<Group>)=>onChange({...rule,groups:rule.groups.map(g=>g.id===id?{...g,...patch}:g),gradeMappings:patch.subjectIds?[]:rule.gradeMappings});
 let mappings:ReturnType<typeof requiredGradeMappings>=[],warning='';
 if(rule.metric==='gradePoints'&&rule.groups.some(g=>g.subjectIds.length)){try{mappings=requiredGradeMappings(rule,assignments,gradeRules);}catch(e){warning=e instanceof Error?e.message:'Grade rules unavailable.';}}
 return <div className="ba-form">
  <label className="wide"><span>Name</span><input required maxLength={160} value={rule.name} onChange={e=>onChange({...rule,name:e.target.value})}/></label>
  <label><span>Class</span><select required disabled={editing} value={rule.classId} onChange={e=>onChange({...rule,classId:e.target.value,groups:[],gradeMappings:[]})}><option value="">Select</option>{classes.filter(c=>assignments.some(a=>a.classId===c.id)).map(c=><option key={str(c.id)} value={str(c.id)}>{label(classes,c.id)}</option>)}</select></label>
  <label><span>Metric</span><select value={rule.metric} onChange={e=>onChange({...rule,metric:e.target.value==='percentage'?'percentage':'gradePoints',gradeMappings:[]})}><option value="gradePoints">Grade points</option><option value="percentage">Percentage</option></select></label>
  <label><span>Calculation</span><select value={rule.operation} onChange={e=>onChange({...rule,operation:e.target.value==='mean'?'mean':'sum'})}><option value="sum">Sum</option><option value="mean">Average</option></select></label>
  <label><span>Best result</span><select value={rule.direction} onChange={e=>onChange({...rule,direction:e.target.value==='highest'?'highest':'lowest'})}><option value="lowest">Lowest</option><option value="highest">Highest</option></select></label>
  {rule.groups.map(g=><div className="wide ba-form" key={g.id}>
    <label><span>Group name</span><input required maxLength={160} value={g.name} onChange={e=>updateGroup(g.id,{name:e.target.value})}/></label>
    <label><span>Selection</span><select value={g.mode} onChange={e=>updateGroup(g.id,{mode:e.target.value==='best'?'best':'all',count:1})}><option value="all">All subjects</option><option value="best">Best subjects</option></select></label>
    {g.mode==='best'&&<label><span>Count</span><input required type="number" min={1} max={Math.max(1,g.subjectIds.length)} value={g.count??1} onChange={e=>updateGroup(g.id,{count:Number(e.target.value)})}/></label>}
    <div className="wide">{available.map(id=><label key={id}><input type="checkbox" checked={g.subjectIds.includes(id)} disabled={rule.groups.some(other=>other.id!==g.id&&other.subjectIds.includes(id))} onChange={e=>updateGroup(g.id,{subjectIds:e.target.checked?[...g.subjectIds,id]:g.subjectIds.filter(x=>x!==id)})}/><span>{label(subjects,id)}</span></label>)}</div>
    <div className="ba-sheet-actions wide"><button type="button" onClick={()=>onChange({...rule,groups:rule.groups.filter(x=>x.id!==g.id),gradeMappings:[]})}>Remove group</button></div>
  </div>)}
  <div className="ba-sheet-actions wide"><button type="button" disabled={!rule.classId||rule.groups.length>=50} onClick={()=>onChange({...rule,groups:[...rule.groups,{id:crypto.randomUUID(),name:'',mode:'all',subjectIds:[]}],gradeMappings:[]})}>Add group</button></div>
  {warning&&<div className="wide ba-warning">{warning}</div>}
  {mappings.length>0&&<div className="wide ba-form"><strong className="wide">Grade points</strong>{mappings.map(m=>{const current=rule.gradeMappings.find(x=>x.gradingStructureId===m.gradingStructureId&&x.grade===m.grade);return <label key={JSON.stringify([m.gradingStructureId,m.grade])}><span>{label(gradings,m.gradingStructureId)} · {m.grade}</span><input required type="number" step="any" min={-1000000} max={1000000} value={current?.points??''} onChange={e=>onChange({...rule,gradeMappings:[...rule.gradeMappings.filter(x=>!(x.gradingStructureId===m.gradingStructureId&&x.grade===m.grade)),...(e.target.value===''?[]:[{...m,points:Number(e.target.value)}])]})}/></label>;})}</div>}
 </div>;
}
