/** Named assessment document preferences stored in the existing reportCardTemplateSettings
 * JSON rows. This distinct reportType never enters the Continuous/cumulative resolvers. */
export const ASSESSMENT_PREFERENCE_TYPE = "assessment_document_preferences";
export const ASSESSMENT_PREFERENCE_FORMAT = "eleeveon-assessment-document-v1";
export type PreferenceKind = "student" | "class" | "subject";
export type PreferenceScope = { accountId:string; schoolId:string; branchId:string };
export type PreferenceContext = { id:string; name:string; periodId:string };
export type PreferenceRow = Record<string,unknown>;
export type DisplayValue = boolean | string | number | null;
export type DocumentPreference = { templateCode:string; overrides:Record<string,DisplayValue> };
export const emptyPreference = (): DocumentPreference => ({templateCode:"",overrides:{}});
export const documentKinds:PreferenceKind[] = ["student","class","subject"];
export const studentTemplateCodes = ["classic_formal","modern_clean","compact_print","bordered_traditional","letterhead_premium","side_profile","cambridge","ib","kindergarten","montessori","university_transcript","school_bece_results","school_wassce_results"];
export const broadsheetTemplateCodes = ["broadsheet_classic","broadsheet_modern","broadsheet_compact","broadsheet_executive"];
export const templateCodes = (kind:PreferenceKind)=>kind==="student"?studentTemplateCodes:broadsheetTemplateCodes;

const paperFlags = {
 showAssessmentParentItems:"Parent items", showAssessmentChildItems:"Child items", showCalculatedAssessmentItems:"Calculated items",
 indentAssessmentChildren:"Indent children",showAssessmentMaximumScores:"Maximum scores",showAssessmentWeights:"Weights",showAssessmentRawScores:"Raw scores",
 showAssessmentWeightedScores:"Weighted scores",showAssessmentHierarchyPath:"Hierarchy path",
} as const;
export const displayControls:Record<PreferenceKind,Record<string,string>> = {
 student: {
  showStudentPhoto:"Student photo",showTeacherNames:"Teacher names",showGrade:"Grades",showSubjectRemarks:"Subject remarks",
  showSubjectPosition:"Subject positions",showClassPosition:"Class position",showNumberOnRoll:"Number of candidates",
  showAverage:"Average",showTotal:"Total",showWatermark:"Watermark",showParentSignature:"Parent signature line",
  showGeneratedDate:"Generated / publication date",showAssessmentBreakdown:"Paper breakdown",
  showAssessmentGroupHeaders:"Group headers",flattenSingleChildAssessmentGroups:"Flatten single-child groups",...paperFlags
 },
 class: {
  showBroadsheetLogo:"School logo",showBroadsheetWatermark:"Watermark",showBroadsheetGeneratedDate:"Generated / publication date",
  showBroadsheetPageNumber:"Page numbers",showBroadsheetSignatures:"Signature lines",showBroadsheetSummary:"Summary",
  showBroadsheetStatistics:"Statistics",showBroadsheetStudentPhoto:"Student photo",
  showBroadsheetSubjectScores:"Subject scores",showBroadsheetGrade:"Grades",showBroadsheetSubjectGrades:"Subject grades",
  showBroadsheetTotal:"Total",showBroadsheetAverage:"Average",showBroadsheetClassPosition:"Class position",
  showBroadsheetClassHighestAverage:"Highest average",showBroadsheetClassLowestAverage:"Lowest average"
 },
 subject:{
  showBroadsheetLogo:"School logo",showBroadsheetWatermark:"Watermark",showBroadsheetGeneratedDate:"Generated / publication date",
  showBroadsheetPageNumber:"Page numbers",showBroadsheetSignatures:"Signature lines",showBroadsheetSummary:"Summary",
  showBroadsheetStatistics:"Statistics",showBroadsheetStudentPhoto:"Student photo",
  showBroadsheetAssessmentBreakdown:"Paper breakdown",showBroadsheetWeightedTotal:"Weighted total",
  showBroadsheetPercentage:"Percentage",showBroadsheetGrade:"Grade",showBroadsheetRemark:"Remark",showBroadsheetPosition:"Position",
  showBroadsheetHighestScore:"Highest score",showBroadsheetLowestScore:"Lowest score",showBroadsheetClassAverage:"Class average",
  broadsheetShowAssessmentGroupHeaders:"Group headers",...paperFlags
 }
};
export const labelControls:Record<PreferenceKind,Record<string,string>> = {
 student:{classTeacherLabel:"Class teacher",headTeacherLabel:"Headteacher",parentLabel:"Parent / guardian",
 numberOnRollLabel:"Candidates",classPositionLabel:"Class position",subjectPositionLabel:"Subject position",generatedDateLabel:"Generated date"},
 class:{studentColumnLabel:"Student column",admissionNumberColumnLabel:"Admission number column",gradeColumnLabel:"Grade column",positionColumnLabel:"Position column",broadsheetGeneratedDateLabel:"Generated date"},
 subject:{studentColumnLabel:"Student column",admissionNumberColumnLabel:"Admission number column",gradeColumnLabel:"Grade column",positionColumnLabel:"Position column",remarkColumnLabel:"Remark column",broadsheetGeneratedDateLabel:"Generated date"}
};
export const hierarchyModes = ["item_rules","parents_only","children_only","parents_and_children","compact"];
export const densityModes = ["compact","comfortable","spacious"];
const record = (value:unknown):Record<string,unknown> => value && typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const own = (o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
const str=(value:unknown)=>typeof value==="string"?value:"";

export function cleanPreference(kind:PreferenceKind,value:unknown):DocumentPreference {
 const data=record(value),overrides=record(data.overrides),out:Record<string,DisplayValue>={};
 const code=str(data.templateCode);
 for(const key of Object.keys(displayControls[kind]))if(typeof overrides[key]==="boolean")out[key]=overrides[key] as boolean;
 for(const key of Object.keys(labelControls[kind]))if(typeof overrides[key]==="string" && String(overrides[key]).trim())out[key]=String(overrides[key]).trim().slice(0,100);
 if(densityModes.includes(str(overrides.density)))out.density=str(overrides.density);
 if(kind!=="class"){
  const mode=kind==="student"?"assessmentHierarchyDisplay":"broadsheetAssessmentHierarchyDisplay";
  const depth=kind==="student"?"assessmentMaximumVisibleDepth":"broadsheetMaximumAssessmentDepth";
  if(hierarchyModes.includes(str(overrides[mode])))out[mode]=str(overrides[mode]);
  if(overrides[depth]===null || (typeof overrides[depth]==="number"&&Number.isInteger(overrides[depth])&&Number(overrides[depth])>=0&&Number(overrides[depth])<=12))out[depth]=overrides[depth] as number|null;
 }
 return {templateCode:templateCodes(kind).includes(code)?code:"",overrides:out};
}
export function exactPreferenceScope(row:PreferenceRow,scope:PreferenceScope) {
 return !!scope.accountId&&!!scope.schoolId&&!!scope.branchId&&row.accountId===scope.accountId&&row.schoolId===scope.schoolId&&row.branchId===scope.branchId;
}
export function readPreferenceRow(row:PreferenceRow,scope:PreferenceScope,context:PreferenceContext,kind:PreferenceKind):DocumentPreference|undefined{
 if(!exactPreferenceScope(row,scope)||row.reportType!==ASSESSMENT_PREFERENCE_TYPE||row.active===false||row.isDeleted===true)return undefined;
 const meta=record(row.metadata);
 if(meta.format!==ASSESSMENT_PREFERENCE_FORMAT||meta.contextId!==context.id||meta.periodId!==context.periodId||meta.kind!==kind||!context.id||!context.periodId)return undefined;
 return cleanPreference(kind,meta.preference);
}
export function findPreference(rows:readonly PreferenceRow[],scope:PreferenceScope,context:PreferenceContext,kind:PreferenceKind):DocumentPreference {
 const matches=rows.filter(r=>readPreferenceRow(r,scope,context,kind)!==undefined)
  .sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0)||Number(b.version||0)-Number(a.version||0)||str(a.id).localeCompare(str(b.id)));
 return matches.length?readPreferenceRow(matches[0],scope,context,kind)!:emptyPreference();
}
export function preferencePayload(scope:PreferenceScope,context:PreferenceContext,kind:PreferenceKind,pref:DocumentPreference) {
 if(!scope.accountId||!scope.schoolId||!scope.branchId||!context.id||!context.periodId)throw Error("Choose an assessment first.");
 return {accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId,reportType:ASSESSMENT_PREFERENCE_TYPE,active:true,isDeleted:false,name:"Assessment document preferences",
  metadata:{format:ASSESSMENT_PREFERENCE_FORMAT,contextId:context.id,periodId:context.periodId,contextName:context.name.slice(0,160),kind,preference:cleanPreference(kind,pref)}};
}
/** Stable UUID for a single document family, scoped by branch, context and period.
 * Uses an RFC-compatible version-8 UUID derived from SHA-256. */
export async function preferenceId(scope:PreferenceScope,context:PreferenceContext,kind:PreferenceKind) {
 const source=JSON.stringify([ASSESSMENT_PREFERENCE_FORMAT,scope.accountId,scope.schoolId,scope.branchId,context.id,context.periodId,kind]);
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(source))).slice(0,16);
 bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
}
export function preferenceContextList(records:readonly {tableName:string;row:PreferenceRow}[],scope:PreferenceScope):PreferenceContext[]{
 const allowed=new Set(["draft","open","closed","published"]);
 return records.filter(r=>r.tableName==="assessmentContexts"&&exactPreferenceScope(r.row,scope)&&r.row.active!==false&&r.row.isDeleted!==true&&allowed.has(str(r.row.status)))
  .map(({row})=>({id:str(row.id),name:str(row.name),periodId:str(row.academicPeriodId)}))
  .filter(r=>r.id&&r.name&&r.periodId).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
/** Only catalog entries explicitly stored with preferences can be selected offline. */
export function cachedPreferenceContexts(rows:readonly PreferenceRow[],scope:PreferenceScope):PreferenceContext[]{
 const result=new Map<string,PreferenceContext>();
 for(const row of rows){
  if(!exactPreferenceScope(row,scope)||row.reportType!==ASSESSMENT_PREFERENCE_TYPE||row.isDeleted===true||row.active===false)continue;
  const meta=record(row.metadata);
  if(meta.format!==ASSESSMENT_PREFERENCE_FORMAT)continue;
  const id=str(meta.contextId),name=str(meta.contextName),periodId=str(meta.periodId);
  if(id&&name&&periodId)result.set(id,{id,name,periodId});
 }
 return [...result.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
export function setOverride(pref:DocumentPreference,key:string,value:DisplayValue|undefined):DocumentPreference {
 const overrides={...pref.overrides};
 if(value===undefined){if(own(overrides,key))delete overrides[key];}else overrides[key]=value;
 return {...pref,overrides};
}
