import type { StudentReportCardDataset, StudentSubjectResult } from "../engine/report-types";
import type { StudentReportTemplateSettings } from "./ReportTemplateTypes";

/** Presentation only. Never assign an external examination grade or recompute an aggregate. */
export function schoolResultNumber(value: unknown, suffix = ""): string {
  return typeof value === "number" && Number.isFinite(value)
    ? String(Number(value.toFixed(4))) + suffix : "—";
}

export function schoolResultSubject(subject: StudentSubjectResult) {
  const complete = subject.assessmentOutcomeStatus === "complete" && Number.isFinite(subject.percentage);
  const status = complete ? "" : subject.assessmentOutcomeStatus === "absent" ? "Absent" :
    subject.assessmentOutcomeStatus === "exempt" ? "Exempt" :
    subject.assessmentOutcomeStatus === "not-applicable" ? "N/A" : "Incomplete";
  return {
    result: complete ? schoolResultNumber(subject.percentage, "%") : status,
    grade: complete ? subject.grade || "—" : "—",
    remark: complete ? subject.remark || "" : "",
    position: complete && typeof subject.subjectPosition === "number" && subject.subjectPosition > 0
      ? schoolResultNumber(subject.subjectPosition) : "—",
  };
}

export function schoolResultSummary(report: NonNullable<StudentReportCardDataset["report"]>, settings: StudentReportTemplateSettings) {
  return [
    ...(settings.showTotal ? [{label:"Total", value:schoolResultNumber(report.total)}] : []),
    ...(settings.showAverage ? [{label:"Average", value:schoolResultNumber(report.average,"%")}] : []),
    ...(settings.showClassPosition && typeof report.overallPosition === "number" && report.overallPosition > 0 ?
      [{label:settings.classPositionLabel || "Position", value:schoolResultNumber(report.overallPosition)}] : []),
    ...(settings.showNumberOnRoll ? [{label:settings.numberOnRollLabel || "Candidates", value:schoolResultNumber(report.numberOnRoll)}] : []),
  ];
}

export function schoolResultPublicationLabel(doc: NonNullable<StudentReportCardDataset["assessmentDocument"]>) {
  return doc.statusLabel === "Published school results" && typeof doc.publishedAt === "number" && Number.isFinite(doc.publishedAt) && doc.publishedAt > 0
    ? "Published school results" : "Assessment preview";
}

export const SCHOOL_RESULT_NOTICE = "School assessment results only. Not an official external examination certificate.";
