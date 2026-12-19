"use client";

import React, { type CSSProperties } from "react";
import type { StudentReportTemplateBaseProps, StudentReportTemplateSettings, SchoolExamResultTemplateCode } from "../shared/ReportTemplateTypes";
import { getStudentReportTemplateDefinitionByCode, mergeStudentReportTemplateSettings } from "../shared/ReportTemplateTypes";
import { createReportPageStyle, generatedDateText, resolveReportBranding, getContrastTextColor } from "../shared/ReportTemplateUtils";
import { schoolResultNumber, schoolResultSubject, schoolResultSummary, schoolResultPublicationLabel, SCHOOL_RESULT_NOTICE } from "../shared/school-exam-result";
import { assessmentColumnLabel, collectAssessmentColumns } from "./student-report-template-utils";
import type { StudentSubjectResult } from "../engine/report-types";
import ClassicFormalTemplate from "./ClassicFormalTemplate";

const labelStyle: CSSProperties = { fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".045em", color: "#475569" };
const valueStyle: CSSProperties = { fontSize: 13, fontWeight: 700, overflowWrap: "anywhere" };

function Field({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return <div style={{ padding: "8px 10px", borderBottom: "1px solid #d1d5db", minWidth: 0 }}>
    <div style={labelStyle}>{label}</div><div style={valueStyle}>{value}</div>
  </div>;
}

/** Paper data comes only from the existing trusted projection for the selected assessment. */
function PaperDetails({ subject, settings }: { subject: StudentSubjectResult; settings: StudentReportTemplateSettings }) {
  if (!settings.showAssessmentBreakdown || subject.assessmentOutcomeStatus !== "complete" || !subject.assessmentProjection) return null;
  const columns = collectAssessmentColumns([subject], settings);
  return <div style={{ fontSize: 10.5, color: "#475569", lineHeight: 1.4 }}>
    {columns.map(column => {
      const item = subject.breakdown.find(row => row.assessmentStructureItemId === column.assessmentStructureItemId);
      if (!item) return null;
      const values = [
        settings.showAssessmentRawScores ? "Score " + schoolResultNumber(item.rawScore ?? item.score) : "",
        settings.showAssessmentMaximumScores ? "Max " + schoolResultNumber(item.maxScore) : "",
        settings.showAssessmentWeightedScores ? "Weighted " + schoolResultNumber(item.weightedScore) : "",
        settings.showAssessmentWeights ? "Weight " + schoolResultNumber(column.effectiveWeight ?? column.weight) : "",
      ].filter(Boolean);
      return values.length ? <div key={column.assessmentStructureItemId}>{assessmentColumnLabel(column, settings)}: {values.join(" · ")}</div> : null;
    })}
  </div>;
}

function SchoolExaminationResultTemplate(props: StudentReportTemplateBaseProps & { code: SchoolExamResultTemplateCode }) {
  const { dataset, code, pageBreakAfter = true, showWatermark = true } = props;
  // A stale or manually selected exam code must not change a Continuous report.
  if (!dataset?.assessmentDocument || !dataset.report || !dataset.header) {
    const classic = getStudentReportTemplateDefinitionByCode("classic_formal");
    return <ClassicFormalTemplate {...props} template={classic} settings={mergeStudentReportTemplateSettings(props.settings, classic)} />;
  }

  const { report, header, assessmentDocument: doc } = dataset;
  const definition = getStudentReportTemplateDefinitionByCode(code);
  const settings = { ...mergeStudentReportTemplateSettings(props.settings, definition), orientation: "portrait" as const, paperSize: "A4" as const };
  const basic = code === "school_bece_results";
  const branding = resolveReportBranding(dataset);
  const primary = branding.primaryColor || "#243b66";
  const ink = "#172033";
  const accentText = getContrastTextColor(primary);
  const watermark = branding.reportCardWatermark || branding.logo;
  const photo = report.resolvedStudentPhotoUrl || report.studentPhoto;
  const published = schoolResultPublicationLabel(doc);
  const generated = generatedDateText(dataset.generatedAt, settings);
  const summary = schoolResultSummary(report, settings);
  const rankColumn = settings.showSubjectPosition && report.subjectResults.some(s => Number.isFinite(s.subjectPosition) && s.subjectPosition! > 0);
  const contacts = [branding.address, branding.phone, branding.email, branding.website].filter(Boolean).join(" · ");
  const cell: CSSProperties = { padding: "9px 8px", borderBottom: "1px solid #bdc5d1", verticalAlign: "top", fontSize: 12.5, lineHeight: 1.35, overflowWrap: "anywhere" };
  const th: CSSProperties = { ...cell, fontSize: 11, fontWeight: 750, textAlign: "left", verticalAlign: "middle", background: primary, color: accentText };

  return <section className="print-page report-page-break student-report-card-page school-examination-result-page" style={{
    ...createReportPageStyle({settings, fontFamily:branding.fontFamily, compact:false, pageBreakAfter}),
    width:"210mm", minHeight:"297mm", padding:"9mm", color:ink, lineHeight:1.4,
    position:"relative", isolation:"isolate", overflow:"visible", WebkitPrintColorAdjust:"exact", printColorAdjust:"exact",
  }}>
    {branding.reportCardBackgroundImage && <img alt="" src={branding.reportCardBackgroundImage} style={{position:"absolute", inset:0, width:"100%", height:"100%", objectFit:"cover", opacity:.025, zIndex:0, pointerEvents:"none"}}/>}
    {showWatermark && settings.showWatermark && watermark && <div style={{position:"absolute", inset:0, display:"flex",alignItems:"center",justifyContent:"center", pointerEvents:"none", zIndex:0, opacity:.065}}>
      <img alt="" src={watermark} style={{width:"56%",maxHeight:"56%",objectFit:"contain"}}/>
    </div>}
    <div style={{ position:"relative", zIndex:1, border:basic ? `2px solid ${primary}` : undefined, padding:basic ? "15px 18px 22px" : "0 0 18px", minHeight:"265mm", boxSizing:"border-box" }}>
      <header style={{ padding:basic ? "0 0 14px" : "16px 0 14px", borderBottom:`2px solid ${primary}`, borderTop:basic ? undefined : `9px solid ${primary}`, display:"grid", gridTemplateColumns:basic ? "80px minmax(0,1fr) 80px" : "80px minmax(0,1fr)", gap:12, alignItems:"center", textAlign:basic ? "center" : "left", breakInside:"avoid" }}>
        {branding.logo ? <img src={branding.logo} alt="School logo" style={{width:78,height:78,objectFit:"contain"}}/> : <div aria-hidden="true" />}
        <div style={{ minWidth:0 }}>
          <div style={{ color:primary, fontSize:24, fontWeight:850, lineHeight:1.13, overflowWrap:"anywhere" }}>{branding.schoolName}</div>
          {branding.motto && <div style={{ fontSize:12, fontStyle:"italic", marginTop:3 }}>{branding.motto}</div>}
          {branding.branchName && <div style={{fontSize:12,fontWeight:700,marginTop:4}}>{branding.branchName}{branding.branchAddress && branding.branchAddress!==branding.address ? " · "+branding.branchAddress : ""}</div>}
          {contacts && <div style={{fontSize:10.5,overflowWrap:"anywhere",marginTop:3}}>{contacts}</div>}
        </div>
        {basic && (settings.showStudentPhoto && photo ? <img src={photo} alt="Student photo" style={{width:80,height:90,objectFit:"cover",border:"1px solid #cbd5e1"}}/> : <div aria-hidden="true"/>)}
      </header>
      <div style={{ margin:"18px 0 14px", textAlign:basic?"center":"left", borderLeft:basic?undefined:`5px solid ${primary}`,paddingLeft:basic?0:13, breakInside:"avoid" }}>
        <div style={{ fontSize:12, fontWeight:800, color:"#475569",letterSpacing:".06em",textTransform:"uppercase" }}>{basic?"Basic education":"Senior secondary"} · School examination results</div>
        <div style={{ color:ink,fontSize:23,fontWeight:800,lineHeight:1.2,margin:"5px 0",overflowWrap:"anywhere" }}>{doc.title}</div>
        <div style={{ fontSize:12,fontWeight:700,color:primary }}>{published}</div>
      </div>
      <section style={{ display:"flex", gap:12, alignItems:"stretch", marginBottom:18, border:"1px solid #cbd5e1", breakInside:"avoid" }}>
        <div style={{ flex:1,minWidth:0, display:"grid", gridTemplateColumns:"1.35fr 1fr" }}>
          <Field label="Student name" value={report.studentName}/>
          <Field label="Admission number" value={report.admissionNumber}/>
          <Field label="Class" value={report.className}/>
          <Field label="Academic period" value={header.academicPeriod?.name}/>
          <Field label="Academic structure" value={header.academicStructure?.name}/>
          <Field label="Gender" value={report.gender}/>
        </div>
        {!basic && settings.showStudentPhoto && photo && <img src={photo} alt="Student photo" style={{width:88,height:108,objectFit:"cover",margin:8,border:"1px solid #cbd5e1"}}/>}
      </section>
      <table style={{width:"100%",borderCollapse:"collapse",tableLayout:"fixed",border:basic?"1px solid #bdc5d1":undefined}}>
        <thead><tr>
          <th style={{...th,width:settings.showSubjectRemarks?"39%":"48%"}}>Subject</th>
          <th style={{...th,textAlign:"center"}}>Result</th>
          {settings.showGrade && <th style={{...th,textAlign:"center"}}>Grade</th>}
          {rankColumn && <th style={{...th,textAlign:"center"}}>{settings.subjectPositionLabel || "Position"}</th>}
          {settings.showSubjectRemarks && <th style={th}>Remark</th>}
        </tr></thead>
        <tbody>{report.subjectResults.map((subject,i)=>{
          const row = schoolResultSubject(subject);
          return <tr key={subject.subjectId} style={{background: !basic && i%2 ? "#f3f5f8" : "transparent",breakInside:"avoid"}}>
            <td style={cell}><strong>{subject.subjectName}</strong>
              {settings.showTeacherNames && subject.teacherName && <div style={{fontSize:10.5,color:"#475569"}}>{subject.teacherName}</div>}
              {!doc.publishedAt && <PaperDetails subject={subject} settings={settings}/>}
            </td>
            <td style={{...cell,textAlign:"center",fontWeight:700}}>{row.result}</td>
            {settings.showGrade && <td style={{...cell,textAlign:"center",fontWeight:850}}>{row.grade}</td>}
            {rankColumn && <td style={{...cell,textAlign:"center"}}>{row.position}</td>}
            {settings.showSubjectRemarks && <td style={cell}>{row.remark || "—"}</td>}
          </tr>;
        })}</tbody>
      </table>
      {(summary.length>0 || doc.aggregates.length>0) && <section style={{marginTop:16,breakInside:"avoid"}}>
        {summary.length>0 && <div style={{display:"grid",gridTemplateColumns:`repeat(${Math.min(summary.length,4)}, minmax(0, 1fr))`,border:`1px solid ${primary}`,marginBottom:10}}>
          {summary.map(metric=><div key={metric.label} style={{textAlign:"center",padding:8,borderRight:"1px solid #cbd5e1"}}><div style={labelStyle}>{metric.label}</div><div style={{fontSize:17,fontWeight:800}}>{metric.value}</div></div>)}
        </div>}
        {doc.aggregates.length>0 && <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))",gap:8}}>
          {doc.aggregates.map(a=><div key={a.id} style={{border:"1px solid #bdc5d1",borderLeft:`4px solid ${primary}`,padding:"8px 12px"}}>
            <div style={labelStyle}>{a.label}</div>
            <div style={{fontSize:18,fontWeight:850}}>{Number.isFinite(a.value)?schoolResultNumber(a.value):"Incomplete"}</div>
            {Number.isFinite(a.value) && a.countedSubjects.length>0 && <div style={{fontSize:10.5,overflowWrap:"anywhere"}}>{a.countedSubjects.join(", ")}</div>}
          </div>)}
        </div>}
      </section>}
      <footer style={{marginTop:32,breakInside:"avoid"}}>
        <div style={{display:"grid",gridTemplateColumns:settings.showParentSignature?"repeat(3,minmax(0,1fr))":"repeat(2,minmax(0,1fr))",gap:30}}>
          {[settings.classTeacherLabel || "Class teacher",settings.headTeacherLabel || "Headteacher", ...(settings.showParentSignature ? [settings.parentLabel || "Parent / Guardian"] : [])].map((label,i)=><div key={i} style={{borderTop:"1px solid #475569",paddingTop:5,textAlign:"center",fontSize:10.5}}>{label}</div>)}
        </div>
        <div style={{borderTop:`2px solid ${primary}`,marginTop:18,paddingTop:9,fontSize:11,fontWeight:650,color:"#475569"}}>{SCHOOL_RESULT_NOTICE}</div>
        {generated && <div style={{fontSize:10,marginTop:4,color:"#475569"}}>{generated}</div>}
      </footer>
    </div>
  </section>;
}

export function SchoolBeceResultsTemplate(props: StudentReportTemplateBaseProps) {
  return <SchoolExaminationResultTemplate {...props} code="school_bece_results"/>;
}
export function SchoolWassceResultsTemplate(props: StudentReportTemplateBaseProps) {
  return <SchoolExaminationResultTemplate {...props} code="school_wassce_results"/>;
}
