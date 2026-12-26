/** A school defines its own grade-point scale. Never infer a point value from a letter grade. */
export function normalizeGradePoints(value: unknown): number | undefined {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return undefined;
  const point = Number(value);
  return Number.isFinite(point) && point >= 0 ? point : undefined;
}

/** An incomplete mapping must not be presented as a complete student GPA. */
export function averageGradePoints(values: readonly unknown[]): number | undefined {
  if (!values.length) return undefined;
  const points = values.map(normalizeGradePoints);
  if (points.some(point => point === undefined)) return undefined;
  const mean = points.reduce<number>((sum, point) => sum + (point as number) / points.length, 0);
  return Number.isFinite(mean) ? Number(mean.toFixed(2)) : undefined;
}

export type GpaPolicy={
 method:"subject-mean"|"percentage-average"|"credit-weighted";
 decimals:number;
 scaleMax?:number;
 percentageGradingStructureId?:string;
 excludedSubjectIds:string[];
 creditOverrides:Record<string,number>;
 incomplete:"block"|"exclude";
 nonparticipation:"block"|"exclude";
};
export const DEFAULT_GPA_POLICY:GpaPolicy={method:"subject-mean",decimals:2,excludedSubjectIds:[],creditOverrides:{},incomplete:"block",nonparticipation:"exclude"};
export function normalizeGpaPolicy(input:unknown):GpaPolicy{
 const p=input&&typeof input==="object"?input as Partial<GpaPolicy>:{};
 const scale=normalizeGradePoints(p.scaleMax);
 const method=["subject-mean","percentage-average","credit-weighted"].includes(p.method||"")?p.method!:"subject-mean";
 return {method,decimals:Number.isInteger(p.decimals)&&p.decimals!>=0&&p.decimals!<=4?p.decimals!:2,
  ...(scale!==undefined&&scale>0?{scaleMax:scale}:{}),
  ...(typeof p.percentageGradingStructureId==="string"&&p.percentageGradingStructureId?{percentageGradingStructureId:p.percentageGradingStructureId}:{}),
  excludedSubjectIds:Array.isArray(p.excludedSubjectIds)?[...new Set(p.excludedSubjectIds.filter(x=>typeof x==="string"&&x))].slice(0,500):[],
  creditOverrides:Object.fromEntries(Object.entries(p.creditOverrides||{}).filter(([k,v])=>!!k&&typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1000).slice(0,500)),
  incomplete:p.incomplete==="exclude"?"exclude":"block",nonparticipation:p.nonparticipation==="block"?"block":"exclude"};
}
type GpaSubject={subjectId:string;percentage:number;gpa?:number;credits?:number;scaleMax?:number;outcome?:"complete"|"incomplete"|"absent"|"exempt"|"not-applicable"};
type GpaResolved={gpa?:number;scaleMax?:number;decimals:number;reason?:string};
export function calculateGpa(subjects:readonly GpaSubject[],input?:unknown,percentagePoint?:(percentage:number,systemId:string)=>{gpa?:number;scaleMax?:number}):GpaResolved{
 const p=normalizeGpaPolicy(input),fail=(reason:string):GpaResolved=>({decimals:p.decimals,scaleMax:p.scaleMax,reason});
 const selected=subjects.filter(s=>!p.excludedSubjectIds.includes(s.subjectId));
 const applicable:GpaSubject[]=[];
 for(const s of selected){
  if(s.outcome==="absent"||s.outcome==="exempt"||s.outcome==="not-applicable"){if(p.nonparticipation==="block")return fail("Non-participating subject");continue;}
  if(s.outcome==="incomplete"){if(p.incomplete==="block")return fail("Incomplete subject");continue;}
  if(!Number.isFinite(s.percentage)||s.percentage<0||s.percentage>100)return fail("Invalid subject percentage");
  applicable.push(s);
 }
 if(!applicable.length)return fail("No applicable results");
 let value:number|undefined,max=p.scaleMax;
 if(p.method==="percentage-average"){
  if(!percentagePoint||!p.percentageGradingStructureId)return fail("Select the overall grading system");
  const result=percentagePoint(applicable.reduce((n,s)=>n+s.percentage,0)/applicable.length,p.percentageGradingStructureId);
  if(max!==undefined&&result.scaleMax!==undefined&&result.scaleMax>max)return fail("Incompatible grade-point scales");
  value=normalizeGradePoints(result.gpa);max=max??result.scaleMax;
 }else{
  const points=applicable.map(s=>normalizeGradePoints(s.gpa));
  if(points.some(v=>v===undefined))return fail("Grade points are missing");
  const known=[...new Set(applicable.map(s=>s.scaleMax).filter((v):v is number=>typeof v==="number"&&v>0))];
  // Do not combine incompatible grade-point scales. A manually selected maximum
  // also cannot contradict a known grading system maximum.
  if(known.length>1||max!==undefined&&known.some(v=>v>max!))return fail("Incompatible grade-point scales");
  if(max===undefined&&applicable.every(s=>s.scaleMax!==undefined)&&known.length===1)max=known[0];
  if(max!==undefined&&points.some(v=>v!>max!))return fail("Grade points exceed configured maximum");
  const weights=p.method==="credit-weighted"?applicable.map(s=>p.creditOverrides[s.subjectId]??s.credits):applicable.map(()=>1);
  if(weights.some(w=>typeof w!=="number"||!Number.isFinite(w)||w<=0))return fail("Subject credits are missing");
  const denominator=weights.reduce<number>((n,w)=>n+w!,0);
  value=points.reduce<number>((n,v,i)=>n+v!*weights[i]!,0)/denominator;
 }
 if(value===undefined||!Number.isFinite(value)||max!==undefined&&value>max)return fail("GPA is unavailable or outside its configured scale");
 return {gpa:Number(value.toFixed(p.decimals)),scaleMax:max,decimals:p.decimals};
}
/** Exact inclusive matches first. Fill only the fractional gap in consecutive
 * whole-number bands or conventional hundredth endpoints (70–79.99 then 80–100).
 * Leave deliberate gaps and all exact custom matches unchanged. */
export function matchGradeBand<T extends {minScore:number;maxScore:number}>(percentage:number,rules:readonly T[]):T|undefined{
 if(!Number.isFinite(percentage))return undefined;
 const exact=rules.find(r=>percentage>=Number(r.minScore)&&percentage<=Number(r.maxScore));if(exact)return exact;
 return rules.find(r=>{
  const end=Number(r.maxScore),nextStart=Number.isInteger(end)?end+1:Math.ceil(end);
  const adjacent=Number.isInteger(end)||Math.abs(end-(nextStart-.01))<1e-9;
  return adjacent&&percentage>end&&percentage<nextStart&&rules.some(next=>Number(next.minScore)===nextStart);
 });
}
export function formatGpa(value:unknown,decimals=2,maximum?:number,withScale=false):string{
 const n=normalizeGradePoints(value);if(n===undefined)return "-";
 const digits=Number.isInteger(decimals)&&decimals>=0&&decimals<=4?decimals:2;
 return n.toFixed(digits)+(withScale&&typeof maximum==="number"&&Number.isFinite(maximum)?" / "+maximum.toFixed(digits):"");
}
