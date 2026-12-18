/** Interim print projection. The existing academic document engine replaces
 * this projection in Phase 6C, without changing the assessment selector. */
import { aggregateRanks, type ContextReport, type ReportData, type SubjectResult } from "./contextReportResults";
import type { PublishedContextReport } from "./publishedContextReport";
import { statementResult, type StatementLayout } from "./contextReportArchive";
import { buildFormalStatementOptions, type FormalStatementSettings } from "./formalStatement";
import { inScope, text, type Row } from "./contextScoreEntry";
import type { Scope } from "../sync/financeAssessmentOutbox";
import type { BranchTablePrintOptions } from "../../components/role-portals/shell/BranchTablePrint";

const resultLabel = (r: SubjectResult | undefined) => statementResult(r, "detailed");
const overall = (v: number | undefined) => typeof v === "number" && Number.isFinite(v) ? String(Number(v.toFixed(4))) : "Incomplete";
export function contextReportLabels(
  report: ContextReport | PublishedContextReport, scope: Scope, classes: Row[], periods: Row[]
) {
  const history = "historical" in report ? report.historical : undefined;
  const label = (rows: Row[], id: unknown) => text(rows.find(r => inScope(r, scope) && r.id === id)?.name) || text(id);
  return {
    className: history?.className || label(classes, report.classId),
    periodName: history?.periodName || label(periods, report.period),
    publishedAt: history?.issuedAt
  };
}
export function buildContextReportPresentation(args: {
  report: ContextReport | PublishedContextReport;
  scope: Scope;
  data: ReportData;
  periods: Row[];
  schoolName: string;
  branchName: string;
  schoolLogo?: string;
  studentId: string;
  mode: "student" | "class";
  layout: StatementLayout;
  formalSettings: FormalStatementSettings;
  ruleId: string;
}): BranchTablePrintOptions | undefined {
  const { report, scope, data, schoolName, branchName, schoolLogo, studentId, mode, layout, formalSettings, ruleId } = args;
  if (!inScope(report.context, scope)) return;
  const { className, periodName, publishedAt } = contextReportLabels(report, scope, data.classes, args.periods);
  const subtitle = [schoolName, branchName, className, periodName,
    publishedAt ? "Published school results" : "Assessment preview"].filter(Boolean).join(" · ");
  const title = text(report.context.name);
  if (mode === "student") {
    const student = report.rows.find(r => r.studentId === studentId);
    if (!student) return;
    if (layout === "formal") {
      // A frozen published result can outlive the currently loaded student record.
      const students = publishedAt && !data.students.some(s => s.id === studentId && inScope(s, scope))
        ? [{ ...scope, id: studentId }]
        : data.students;
      return buildFormalStatementOptions({ report, scope, studentId, students,
        schoolName, branchName, className, periodName, schoolLogo, settings: formalSettings, publishedAt });
    }
    return {
      title: layout === "grades" ? "Statement of Results — " + title : title,
      subtitle: [subtitle, student.name, student.admissionNumber].filter(Boolean).join(" · "),
      columns: [{ key: "label", label: "Subject / aggregate" }, { key: "result", label: "Result" }, { key: "remark", label: "Remark / counted subjects" }],
      rows: [
        ...report.subjectLabels.map(s => {
          const r = student.results.find(r => r.subjectId === s.id);
          return { label: s.name, result: statementResult(r, layout), remark: r?.remark || "" };
        }),
        ...report.rules.map(r => {
          const a = student.aggregates.find(x => x.id === r.id);
          return { label: r.rule.name, result: overall(a?.value), remark: a?.selectedSubjectIds.map(id => report.subjectLabels.find(s => s.id === id)?.name || id).join(", ") || "" };
        })
      ],
      orientation: "portrait",
      ...(layout === "grades" && !publishedAt ? { presentation: "school-statement" as const } : {})
    };
  }
  const ranks = ruleId ? aggregateRanks(report, ruleId) : new Map<string, number>();
  return {
    title, subtitle, orientation: "landscape",
    columns: [{ key: "student", label: "Student" },
      ...report.subjectLabels.map(s => ({ key: "subject:" + s.id, label: s.name })),
      ...report.rules.map(r => ({ key: "rule:" + r.id, label: r.rule.name })),
      ...(ranks.size ? [{ key: "rank", label: "Position" }] : [])],
    rows: [...report.rows].sort((a, b) => (ranks.get(a.studentId) ?? 0) - (ranks.get(b.studentId) ?? 0) || a.name.localeCompare(b.name))
      .map(r => ({
        student: { text: r.name, detail: r.admissionNumber },
        ...Object.fromEntries(r.results.map(s => ["subject:" + s.subjectId, resultLabel(s)])),
        ...Object.fromEntries(r.aggregates.map(a => ["rule:" + a.id, overall(a.value)])),
        ...(ranks.size ? { rank: ranks.get(r.studentId) } : {})
      }))
  };
}
