"use client";
import React from "react";
import type { StudentReportCardDataset, StudentSubjectResult } from "../engine/report-types";
import { formatPercent } from "./ReportTemplateUtils";

export function assessmentDocumentTitle(dataset: StudentReportCardDataset | undefined, fallback: string) {
  const doc = dataset?.assessmentDocument;
  return doc ? `${doc.title} — ${doc.statusLabel}` : fallback;
}
export function assessmentSubjectPercent(subject: StudentSubjectResult) {
  switch (subject.assessmentOutcomeStatus) {
    case "incomplete": return "Incomplete";
    case "absent": return "Absent";
    case "exempt": return "Exempt";
    case "not-applicable": return "N/A";
    default: return formatPercent(subject.percentage, 1, "-");
  }
}

/** Small printable section inside each existing template, not a new template.
 * No extra content is rendered for Continuous Assessment. */
export function AssessmentDocumentDetails({ dataset, primary }: {
  dataset?: StudentReportCardDataset; primary: string;
}) {
  const doc = dataset?.assessmentDocument;
  if (!doc?.aggregates.length) return null;
  return <section style={{ marginTop: 8, border: "1px solid #9ca3af", borderLeft: `4px solid ${primary}`, borderRadius: 5,
    padding: "6px 9px", background: "#fff", color: "#111", breakInside: "avoid", fontSize: 11 }}>
    <div style={{ fontSize: 10, fontWeight: 800, textTransform: "uppercase", marginBottom: 4 }}>Overall results</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 6 }}>
      {doc.aggregates.map(a => <div key={a.id} style={{ padding: "3px 5px" }}>
        <div style={{ fontSize: 10, fontWeight: 650 }}>{a.label}</div>
        <div style={{ fontSize: 14, fontWeight: 850 }}>{a.value === undefined ? "Incomplete" : String(Number(a.value.toFixed(4)))}</div>
        {a.value !== undefined && a.countedSubjects.length > 0 && <div style={{ fontSize: 9, lineHeight: 1.25, overflowWrap: "anywhere" }}>{a.countedSubjects.join(", ")}</div>}
      </div>)}
    </div>
  </section>;
}
