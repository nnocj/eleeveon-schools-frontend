/** Adapter from separately configured assessment results to the mature
 * student report-card contract. Never reads Continuous marks or report cards,
 * writes grades, or recalculates a published subject result. */
import type { AssessmentEntry, Student } from "../../../../lib/db/db";
import { computeStudentSubjectAssessmentForReport } from "../../../../lib/assessments/assessmentComputation";
import { resolveAssessmentReportSettings } from "../../../../lib/assessments/assessmentReportSettings";
import { assessmentChoices, cellKey, directItems, inScope, scoreRows, text, type RecordRow, type Row } from "../../../../lib/assessments/contextScoreEntry";
import { aggregateRanks, type ContextReport, type ReportData, type SubjectResult } from "../../../../lib/assessments/contextReportResults";
import type { PublishedContextReport } from "../../../../lib/assessments/publishedContextReport";
import type { Scope } from "../../../../lib/sync/financeAssessmentOutbox";
import { buildReportHeader } from "./report-engine";
import { reportBreakdownFromProjection } from "./report-utils";
import type { ReportEngineDataset, ReportFiltersState, ReportHeaderData, StudentReportCardDataset, StudentSubjectResult } from "./report-types";
import type { StudentReportTemplateSettings } from "../shared/ReportTemplateTypes";

export type AssessmentStudentReportInput = {
  report: ContextReport | PublishedContextReport;
  scope: Scope;
  records: RecordRow[];
  data: ReportData;
  engineDataset: ReportEngineDataset;
  settings: StudentReportTemplateSettings;
  selectedStudentId?: string;
  batch: boolean;
  rankRuleId: string;
  generatedAt: number;
};
const outcomeLabels = { complete: "", incomplete: "Incomplete", absent: "Absent", exempt: "Exempt", "not-applicable": "Not applicable" } as const;
const live = (r: unknown) => !!r && (r as Row).isDeleted !== true && (r as Row).active !== false;
const scoped = <T,>(rows: T[], s: Scope) => rows.filter(r => inScope(r as unknown as Row, s));
const round = (n: number) => Math.round(n * 100) / 100;
const isComplete = (r: SubjectResult | undefined): r is SubjectResult & { percentage: number } =>
  r?.status === "complete" && typeof r.percentage === "number" && Number.isFinite(r.percentage) && r.percentage >= 0 && r.percentage <= 100;
const blankAttendance = () => ({ totalDays: 0, presentDays: 0, absentDays: 0, lateDays: 0, attendancePercent: 0 });

/** Use the existing header engine with only exact school/branch records.
 * For a published cohort, the recorded period/class names override live names. */
export function assessmentHeader(input: Pick<AssessmentStudentReportInput,"engineDataset"|"scope"|"report">): ReportHeaderData {
  const { engineDataset: d, scope, report } = input;
  const history = "historical" in report ? report.historical : undefined;
  const owned = (r: unknown) => live(r) && String((r as Row).accountId ?? "") === scope.accountId;
  const schools = d.schools.filter(r => owned(r) && String(r.id) === scope.schoolId);
  const branches = d.branches.filter(r => owned(r) && String(r.id) === scope.branchId && String(r.schoolId) === scope.schoolId);
  const schoolBranchSettings = scoped(d.schoolBranchSettings, scope);
  const academicPeriods = scoped(d.academicPeriods, scope);
  const academicStructures = scoped(d.academicStructures, scope);
  const classes = scoped(d.classes, scope);
  const period = academicPeriods.find(r => r.id === report.period);
  const filters: ReportFiltersState = { branchId: scope.branchId, academicPeriodId: report.period,
    academicStructureId: period?.academicStructureId, classId: report.classId, sortMode: "alphabetical" };
  const header = buildReportHeader({ ...d, schools, branches, schoolBranchSettings, academicPeriods, academicStructures, classes }, filters);
  // The old snapshot format does not freeze year or date lines; never show a
  // different period's dates when generating an exam report.
  const academicPeriod = history
    ? { ...(period || { id: report.period, accountId: scope.accountId, schoolId: scope.schoolId, branchId: scope.branchId,
        academicStructureId: "", startDate: "", endDate: "", order: 0 }), name: history.periodName } as ReportHeaderData["academicPeriod"]
    : period;
  return { ...header, academicPeriod, currentAcademicPeriod: undefined, nextAcademicPeriod: undefined };
}
export function subjectPositions(report: ContextReport, subjectId: string) {
  const cohort = report.rows.map(r => ({ id: r.studentId, result: r.results.find(s => s.subjectId === subjectId) }))
    .filter(r => r.result?.status !== "not-applicable");
  const ranked = new Map<string, number>();
  if (!cohort.length || cohort.some(r => !isComplete(r.result))) return ranked;
  const sorted = cohort.map(r => ({ id: r.id, score: r.result!.percentage! })).sort((a,b) => b.score-a.score);
  let rank = 0;
  sorted.forEach((r,i) => { if (!i || r.score !== sorted[i-1].score) rank=i+1; ranked.set(r.id,rank); });
  return ranked;
}

/** Only exact assessment assignment and saved context-score cells are used.
 * The frozen publication format contains subject totals, not paper cells.
 * Missing/mixed-status cells must not produce a fabricated paper breakdown. */
export function liveBreakdown(input: Pick<AssessmentStudentReportInput,"report"|"records"|"scope"|"data">, result: SubjectResult, studentId: string, reportSettings: ReturnType<typeof resolveAssessmentReportSettings>) {
  if ("historical" in input.report || input.report.context.status === "published" || !isComplete(result) || !reportSettings.enabled) return undefined;
  const { report, records, scope, data } = input;
  const assignments = records.filter(r => r.tableName === "assessmentContextSubjects" && inScope(r.row, scope) &&
    r.row.contextId === report.context.id && r.row.classId === report.classId && r.row.academicPeriodId === report.period &&
    r.row.subjectId === result.subjectId).map(r => r.row);
  if (assignments.length !== 1) return undefined;
  const a = assignments[0];
  const choices = assessmentChoices(records, scope, { classId: report.classId, classSubjectId: text(a.classSubjectId), subjectId: result.subjectId, academicPeriodId: report.period })
    .filter(c => c.context.id === report.context.id && c.assignment.id === a.id);
  const structures = scoped(data.structures, scope).filter(r => r.id === a.assessmentStructureId);
  const items = scoped(data.items, scope).filter(r => r.assessmentStructureId === a.assessmentStructureId);
  if (choices.length !== 1 || structures.length !== 1) return undefined;
  const choice = choices[0];
  const direct = directItems(items, scope, choice);
  if (!direct.length || items.some(i => !["direct","from_children"].includes(String(i.entryMode)))) return undefined;
  try {
    const cells = scoreRows(records, scope, choice);
    const entries = direct.map(i => cells.get(cellKey(studentId, text(i.id))));
    if (entries.some((r,i) => r?.status !== "scored" || typeof r.score !== "number" || !Number.isFinite(r.score) || r.score < 0 || r.score > direct[i].maxScore)) return undefined;
    const gradeRules = scoped(data.gradeRules, scope).filter(r => (r.gradingStructureId ?? r.gradingSystemId) === a.gradingStructureId);
    const computed = computeStudentSubjectAssessmentForReport({
      structure: structures[0], items,
      entries: entries.map(r => ({ ...r, rawScore: r!.score, score: r!.score, assessmentStructureId: a.assessmentStructureId })) as unknown as AssessmentEntry[],
      gradeRules, reportSettings
    });
    if (!computed.complete || computed.warnings.some(w => w.severity === "error" || w.code === "CUSTOM_AGGREGATION_NOT_CONFIGURED") ||
      !Number.isFinite(computed.percentage) || Math.abs(computed.percentage - result.percentage) > 0.0001) return undefined;
    return { computed, assignment: a };
  } catch { return undefined; }
}
function subjectResult(input: AssessmentStudentReportInput, studentId: string, label: ContextReport["subjectLabels"][number],
  result: SubjectResult | undefined, ranks: Map<string, number>): StudentSubjectResult {
  const { scope, report, engineDataset } = input;
  const status = isComplete(result) ? "complete" : result?.status === "complete" || !result ? "incomplete" : result.status;
  const valid = isComplete(result);
  const paper = result ? liveBreakdown(input,result,studentId,resolveAssessmentReportSettings(input.settings)) : undefined;
  const projection = paper?.computed.reportProjection;
  // Teacher names are live metadata only. Frozen subject labels/grades do not
  // inherit the current teacher after publication.
  const assignments = scoped(engineDataset.classSubjects,scope).filter(s => s.classId === report.classId &&
    s.subjectId === label.id && (!s.academicPeriodId || s.academicPeriodId === report.period));
  const assigned = !("historical" in report) && assignments.length === 1 ? assignments[0] : undefined;
  const teacher = scoped(engineDataset.teachers,scope).find(t => !!assigned?.teacherId && t.id === assigned.teacherId);
  const roots = projection?.roots || [];
  const sum = (get: (r: (typeof roots)[number]) => number) => roots.length ? round(roots.reduce((n,r) => n+get(r),0)) : Number.NaN;
  return {
    classSubjectId: text(paper?.assignment.classSubjectId) || assigned?.id || label.id,
    subjectId: label.id, subjectName: label.name, teacherId: teacher?.id, teacherName: teacher?.fullName,
    assessmentStructureId: text(paper?.assignment.assessmentStructureId) || undefined,
    gradingStructureId: result?.gradingStructureId,
    assessmentOutcomeStatus: status, breakdown: reportBreakdownFromProjection(projection),
    assessmentProjection: projection, assessmentReportSettings: projection?.settings,
    rawTotal: sum(r=>r.rawScore), rawMaxTotal: sum(r=>r.maxScore),
    weightedTotal: sum(r=>r.weightedScore), totalWeight: sum(r=>r.effectiveWeight),
    percentage: valid ? result.percentage : Number.NaN,
    grade: valid ? result.grade || "—" : "—",
    remark: valid ? result.remark || "" : outcomeLabels[status],
    subjectPosition: valid ? ranks.get(studentId) : undefined
  };
}

/** Settings derive from the currently assigned school template, not another
 * settings record. Suppress fields the separate assessment does not store. */
export function assessmentStudentTemplateSettings(settings: StudentReportTemplateSettings, published: boolean, explicitRank: boolean): StudentReportTemplateSettings {
  return { ...settings, showAttendance: false, showAttendancePercent: false,
    showCurrentAcademicPeriodEnd: false, showNextAcademicPeriod: false, showPromotionStatus: false, showGPA: false,
    showAssessmentBreakdown: !published && settings.showAssessmentBreakdown,
    showClassPosition: explicitRank && settings.showClassPosition,
    numberOnRollLabel: "Candidates", generatedDateLabel: published ? "Published on" : settings.generatedDateLabel };
}

export function buildAssessmentStudentCards(input: AssessmentStudentReportInput): StudentReportCardDataset[] {
  const { report, scope, engineDataset } = input;
  if (!inScope(report.context,scope) || report.context.academicPeriodId !== report.period ||
    !["open","closed","published"].includes(text(report.context.status))) return [];
  const history = "historical" in report ? report.historical : undefined;
  if (report.context.status === "published" && !history) return [];
  if (new Set(report.rows.map(r=>r.studentId)).size !== report.rows.length) throw Error("Assessment candidates are duplicated.");
  const selected = input.batch ? [...report.rows].sort((a,b)=>a.name.localeCompare(b.name)||a.studentId.localeCompare(b.studentId)) :
    report.rows.filter(r=>r.studentId===input.selectedStudentId);
  if (!selected.length) return [];
  const header = assessmentHeader(input);
  const className = history?.className || header.classData?.name || report.classId;
  const localStudents = scoped(engineDataset.students,scope);
  const ranks = input.rankRuleId ? aggregateRanks(report,input.rankRuleId) : new Map<string,number>();
  const subjectRanks = new Map(report.subjectLabels.map(s=>[s.id,subjectPositions(report,s.id)]));
  const classTeacherIds = new Set(scoped(engineDataset.classTeachers,scope).filter(c=>c.classId===report.classId).map(c=>c.teacherId));
  const classTeacherName = !history && classTeacherIds.size===1 ? scoped(engineDataset.teachers,scope).find(t=>classTeacherIds.has(t.id!))?.fullName : undefined;
  return selected.map(row=>{
    const person = localStudents.find(s=>s.id===row.studentId);
    const photo = text((person as unknown as Row | undefined)?.resolvedStudentPhotoUrl) || person?.photo;
    // Keep the snapshot's own admission identity even when the live roster
    // changed. Current scoped photo/branding can be used as display metadata.
    const student = person ? { ...person, fullName: row.name, admissionNumber: row.admissionNumber || undefined } as Student : undefined;
    const subjectResults = report.subjectLabels.map(label=>subjectResult(input,row.studentId,label,row.results.find(r=>r.subjectId===label.id),subjectRanks.get(label.id)!));
    const applicable = subjectResults.filter(r=>r.assessmentOutcomeStatus!=="not-applicable");
    const complete = applicable.length>0 && applicable.every(r=>r.assessmentOutcomeStatus==="complete");
    const total = complete ? round(applicable.reduce((sum,r)=>sum+r.percentage,0)) : Number.NaN;
    const aggregate = report.rules.map(rule=>{
      const value=row.aggregates.find(a=>a.id===rule.id);
      return { id:rule.id,label:rule.rule.name,value:typeof value?.value==="number"&&Number.isFinite(value.value)?value.value:undefined,
        countedSubjects:value?.selectedSubjectIds.map(id=>report.subjectLabels.find(s=>s.id===id)?.name||id)||[] };
    });
    return {
      header, student, generatedAt: history?.issuedAt || input.generatedAt,
      assessmentDocument: { contextId:text(report.context.id), title:text(report.context.name) || "Assessment Report",
        statusLabel:history?"Published school results":"Assessment preview", publishedAt:history?.issuedAt, aggregates:aggregate },
      report: { studentId:row.studentId,studentName:row.name,admissionNumber:row.admissionNumber||undefined,gender:person?.gender,
        studentPhoto:photo,resolvedStudentPhotoUrl:photo, classId:report.classId,className,
        academicStructureId:header.academicStructure?.id, academicPeriodId:report.period,subjectResults,total,
        average:complete?round(total/applicable.length):Number.NaN,overallPosition:ranks.get(row.studentId),
        numberOnRoll:report.rows.length,classSize:report.rows.length,attendance:blankAttendance(),classTeacherName,
        branchId:scope.branchId,branchName:header.branchName,primaryColor:header.branding.primaryColor }
    };
  });
}
