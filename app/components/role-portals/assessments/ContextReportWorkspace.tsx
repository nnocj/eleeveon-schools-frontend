"use client";

import React, { useEffect, useRef, useState } from "react";
import { prefetchAssessmentEntry, readCachedAssessmentEntry, readFinanceAssessmentPreview, type FinanceAssessmentPreviewResponse } from "../../../lib/sync/financeAssessmentPreview";
import { financeActionMessage } from "../../../lib/sync/financePortalRequests";
import { assertAccountId } from "../../../lib/sync/syncConfig";
import { readFinancePortalMembership } from "../../../lib/sync/financePortalMembership";
import { getSessionGeneration, isSessionGenerationCurrent, subscribeToSessionGeneration } from "../../../lib/auth/sessionGeneration";
import { IS_INDEPENDENT_RUNTIME, isIndependentPwaRoute } from "../../../lib/independent/runtimeMode";
import { buildContextReport, reportChoices, aggregateRanks, type ContextReport, type ReportData } from "../../../lib/assessments/contextReportResults";
import { publishedReportChoices, readPublishedContextReport, type PublishedContextReport } from "../../../lib/assessments/publishedContextReport";
import { inScope, text, type Row } from "../../../lib/assessments/contextScoreEntry";
import { assessmentOptions, resolveReportSelection, sameReportScope, CONTINUOUS_ASSESSMENT } from "../../../lib/assessments/contextReportSelection";
import { buildContextReportPresentation, contextReportLabels } from "../../../lib/assessments/contextReportPresentation";
import { freezeReportPreview, downloadReportArchive, type StatementLayout } from "../../../lib/assessments/contextReportArchive";
import { defaultFormalStatementSettings, type FormalStatementSettings } from "../../../lib/assessments/formalStatement";
import type { Scope } from "../../../lib/sync/financeAssessmentOutbox";
import { printBranchTable, type BranchTablePrintOptions } from "../shell/BranchTablePrint";
import BranchReportPreview from "../shell/BranchReportPreview";
import AcademicTemplateFilter from "../../templates/AcademicTemplateFilter";
import StudentReportCard from "../../../branch-admin/modules/reports/components/StudentReportCard";
import { printReportTarget } from "../../../branch-admin/modules/reports/components/ReportExportTools";
import { buildAssessmentStudentCards, assessmentStudentTemplateSettings } from "../../../branch-admin/modules/reports/engine/context-student-report";
import type { ReportEngineDataset, StudentReportCardDataset } from "../../../branch-admin/modules/reports/engine/report-types";
import { ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS, isSchoolExamResultTemplateCode, getStudentReportTemplateDefinitionByCode, type SchoolExamResultTemplateCode } from "../../../branch-admin/modules/reports/shared/ReportTemplateTypes";
import type { ReportCardTemplateLike, ReportCardTemplateAssignmentLike, StudentReportTemplateSettings } from "../../../branch-admin/modules/reports/shared/ReportTemplateTypes";

import ClassBroadsheet from "../../../branch-admin/modules/reports/components/ClassBroadSheet";
import SubjectBroadsheet from "../../../branch-admin/modules/reports/components/SubjectBroadSheet";
import { subjectBroadsheetChoices, buildSubjectContextReport } from "../../../lib/assessments/contextSubjectBroadsheet";
import { buildAssessmentClassBroadsheet, buildAssessmentSubjectBroadsheet } from "../../../branch-admin/modules/reports/engine/context-broadsheet";
import { getBroadsheetTemplateDefinition } from "../../../branch-admin/modules/reports/broadsheet-templates";
import { findPreference, emptyPreference } from "../../../lib/assessments/contextReportPreferences";
import { useAssessmentPreferenceRows } from "../../../lib/assessments/contextReportPreferenceStore";
import type { BroadsheetTemplateRecord, BroadsheetTemplateDefinition, BroadsheetTemplateSettings } from "../../../branch-admin/modules/reports/broadsheet-templates/broadsheet-template-types";

type BroadsheetMode = "subject" | "class";
type BroadsheetConfig = {template:BroadsheetTemplateRecord|BroadsheetTemplateDefinition;settings:BroadsheetTemplateSettings};
type Props = {
  accountId: string; schoolId: string; branchId: string;
  role: Scope["role"]; teacherId?: string;
  enabled: boolean; filterOpen: boolean;
  schoolName: string; branchName: string; schoolLogo?: string;
  periods: Row[]; data: ReportData; mode: "student" | "class";
  preferredClass?: string; preferredStudent?: string;
  primary: string; printZoneId: string;
  broadsheet?: {
    kind: BroadsheetMode; preferredSubject?:string; engineDataset:ReportEngineDataset;
    configs: Record<BroadsheetMode,BroadsheetConfig>;
  };
  studentReport?: {
    engineDataset: ReportEngineDataset;
    template: ReportCardTemplateLike;
    settings: StudentReportTemplateSettings;
    assignment?: ReportCardTemplateAssignmentLike | null;
  };
};
type Selection = { workspace: string; contextId: string; classId: string; studentId: string; ruleId: string; kind?:BroadsheetMode; classSubjectId?:string };
type Snapshot = { workspace: string; generation: ReturnType<typeof getSessionGeneration>; value: FinanceAssessmentPreviewResponse; capturedAt: number };
type ReportLayout = StatementLayout | "branded" | SchoolExamResultTemplateCode;
const isCardLayout = (value: ReportLayout) => value === "branded" || isSchoolExamResultTemplateCode(value);
const statementLayout = (value: ReportLayout): StatementLayout =>
  value === "grades" || value === "formal" ? value : "detailed";
const fresh = (workspace: string): Selection => ({ workspace, contextId: CONTINUOUS_ASSESSMENT, classId: "", studentId: "", ruleId: "" });

/** Existing report pages own this hook. No new workspace, login, toolbar, or
 * modal. Assessment selection is independent from the Continuous filters. */
export function useContextReportWorkspace(p: Props) {
  const workspace = JSON.stringify([p.accountId, p.schoolId, p.branchId, p.role, p.teacherId || ""]);
  const enabled = p.enabled && !!p.accountId && !!p.schoolId && !!p.branchId &&
    !IS_INDEPENDENT_RUNTIME && !isIndependentPwaRoute();
  const preferenceRows = useAssessmentPreferenceRows(p,enabled);
  const [selection, setSelection] = useState<Selection>(() => fresh(workspace));
  const current = selection.workspace === workspace ? selection : fresh(workspace);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [,setCatalogueRevision]=useState(0);
  const [message, setMessage] = useState("");
  const [layout, setLayout] = useState<ReportLayout>("branded");
  const [batch, setBatch] = useState(false);
  const [formalSettings, setFormalSettings] = useState<FormalStatementSettings>(defaultFormalStatementSettings);
  const request = useRef(0);
  const loadingRef = useRef(false);
  const active = enabled && !!current.contextId;

  function liveScope(): Scope {
    if (!enabled || assertAccountId() !== p.accountId) throw Error("Session changed.");
    const member = readFinancePortalMembership(p.accountId);
    if (member.role !== p.role || member.schoolId !== p.schoolId || member.branchId !== p.branchId ||
      (p.role === "teacher" && (!p.teacherId || member.teacherId !== p.teacherId))) throw Error("Session changed.");
    return { accountId: p.accountId, schoolId: p.schoolId, branchId: p.branchId,
      role: p.role, membershipId: member.membershipId };
  }
  function verifiedSnapshot(value: Snapshot): Scope {
    const scope = liveScope();
    if (value.workspace !== workspace || !isSessionGenerationCurrent(value.generation) ||
      !sameReportScope(scope, value.value)) throw Error("Session changed.");
    return scope;
  }
  async function refresh() {
    if (!enabled || loadingRef.current) return;
    loadingRef.current=true;
    const id = ++request.current;
    setBusy(true);
    setMessage("");
    try {
      const generation = getSessionGeneration();
      const scope = liveScope();
      const value = await readFinanceAssessmentPreview();
      if (request.current !== id) return;
      const next = { value, generation, workspace, capturedAt: Date.now() };
      if (!sameReportScope(scope, verifiedSnapshot(next))) throw Error("Session changed.");
      setSnapshot(next);
    } catch (error) {
      if (request.current === id) { if([401,403].includes(Number((error as {status?:number})?.status)))setSnapshot(null); setMessage(financeActionMessage(error)); }
    } finally {
      if (request.current === id) { loadingRef.current=false; setBusy(false); }
    }
  }
  useEffect(() => {
    request.current++;
    loadingRef.current=false;
    setSelection(fresh(workspace));
    setSnapshot(null);
    setBusy(false);
    setMessage("");
    setLayout("branded");
    setBatch(false);
    setFormalSettings(defaultFormalStatementSettings);
    const unsubscribe = subscribeToSessionGeneration(() => {
      request.current++;
      loadingRef.current=false;
      setSnapshot(null);
      setSelection(fresh(workspace));
      setLayout("branded");
      setBatch(false);
      setMessage("");
      setBusy(false);
    });
    return () => { request.current++; loadingRef.current=false; unsubscribe(); };
  }, [workspace, enabled]);
  // Prewarm the existing shared catalogue, without a second full report read
  // just for opening the filter or rendering Continuous Assessment.
  useEffect(() => {
    if (!enabled || !p.filterOpen) return;
    let live=true;
    try { const selected=liveScope(); void prefetchAssessmentEntry(selected).then(()=>{if(live)setCatalogueRevision(n=>n+1);}).catch(()=>{}); } catch {}
    return ()=>{live=false;};
  }, [workspace, enabled, p.filterOpen]);
  useEffect(() => {
    if (enabled && active && (!snapshot || Date.now()-snapshot.capturedAt>30_000)) void refresh();
  }, [workspace, enabled, current.contextId, p.filterOpen]);

  let scope: Scope | undefined;
  if (snapshot && enabled) {
    try { scope = verifiedSnapshot(snapshot); } catch { /* do not render a stale workspace */ }
  }
  const records = scope && snapshot ? snapshot.value.records : [];
  const choices = scope ? [
    ...reportChoices(records, scope, p.data, p.teacherId).filter(c => c.context.status !== "published"),
    ...publishedReportChoices(records, scope, p.data, p.teacherId)
  ] : [];
  const subjectChoices = scope && p.broadsheet ? subjectBroadsheetChoices(records,scope,p.data,p.teacherId) : [];
  // The shared catalogue already contains authorized context and assignment
  // labels. It does NOT contain published reports or score authority.
  let catalogueScope: Scope|undefined;
  let cachedRecords: typeof records=[];
  try {
    if(enabled){catalogueScope=liveScope();const cached=readCachedAssessmentEntry(catalogueScope);
      if(cached)cachedRecords=cached.records.filter(r=>r.tableName==='assessmentContexts'||r.tableName==='assessmentContextSubjects') as typeof records;}
  } catch { /* The actual signed-in membership must match before showing cards. */ }
  const cachedChoices=catalogueScope?reportChoices(cachedRecords,catalogueScope,p.data,p.teacherId):[];
  const cachedSubjectChoices=catalogueScope&&p.broadsheet?cachedRecords.filter(r=>r.tableName==='assessmentContextSubjects'&&inScope(r.row,catalogueScope!)).flatMap(({row:a})=>{
    const context=cachedRecords.find(r=>r.tableName==='assessmentContexts'&&r.row.id===a.contextId&&r.row.academicPeriodId===a.academicPeriodId&&['open','closed','published'].includes(text(r.row.status)))?.row;
    const cs=p.data.classSubjects.find(r=>inScope(r,catalogueScope!)&&r.id===a.classSubjectId&&r.classId===a.classId&&r.subjectId===a.subjectId&&(!r.academicPeriodId||r.academicPeriodId===a.academicPeriodId));
    if(!context||!cs||!inScope(context,catalogueScope!)||catalogueScope!.role==='teacher'&&cs.teacherId!==p.teacherId)return [];
    return [{context,classId:text(a.classId)}];
  }):[];
  // A full authenticated response wins; the lightweight catalogue is an
  // immediate fallback only until the actual report data arrives.
  const assessments=assessmentOptions(scope?[...choices,...subjectChoices]:[...cachedChoices,...cachedSubjectChoices]);
  const assessment = assessments.find(a => a.id === current.contextId);
  const contextClassChoices = (scope?choices:cachedChoices).filter(c=>c.context.id===current.contextId);
  const contextSubjectChoices = subjectChoices.filter(c=>c.context.id===current.contextId);
  const availableKinds:BroadsheetMode[] = [
    ...(contextSubjectChoices.length?["subject" as const]:[]),
    ...(contextClassChoices.length?["class" as const]:[])
  ];
  const preferredKind = p.broadsheet?.kind || "class";
  const kind = current.kind && availableKinds.includes(current.kind) ? current.kind :
    availableKinds.includes(preferredKind) ? preferredKind : availableKinds[0] || preferredKind;
  const classIds = p.broadsheet ? [...new Set((kind==="subject"?contextSubjectChoices:contextClassChoices).map(c=>c.classId))] : assessment?.classIds ?? [];
  const classId = resolveReportSelection(classIds, current.classId, p.preferredClass);
  const label = (rows: Row[], id: string) => text(rows.find(r => (scope||catalogueScope) && inScope(r, (scope||catalogueScope)!) && r.id === id)?.name) || id;
  const className = (id: string) => {
    const name = label(p.data.classes, id);
    if (!assessment || assessment.id !== current.contextId) return name;
    const published = records.find(r => r.tableName === "contextReportSnapshots" &&
      scope && inScope(r.row, scope) && r.row.contextId === assessment.id && r.row.classId === id);
    const subjectPublished=records.find(r=>r.tableName==="publishedSubjectBroadsheets"&&scope&&inScope(r.row,scope)&&r.row.contextId===assessment.id&&r.row.classId===id);
    return text((published?.row.payload as Row | undefined)?.className) || text(subjectPublished?.row.className) || name;
  };
  let report: ContextReport | PublishedContextReport | undefined;
  let problem = "";
  const choice = contextClassChoices.find(c => c.classId === classId);
  const subjectOptions = contextSubjectChoices.filter(c=>c.classId===classId);
  const classSubjectId = resolveReportSelection(subjectOptions.map(c=>c.classSubjectId), current.classSubjectId||"",p.broadsheet?.preferredSubject);
  const subjectMode = !!p.broadsheet && kind==="subject";
  if (active && scope && (subjectMode ? !!classSubjectId : !!choice)) {
    try {
      report = subjectMode
        ? buildSubjectContextReport(records,scope,p.data,current.contextId,classId,classSubjectId,p.teacherId)
        : choice?.context.status === "published"
          ? readPublishedContextReport(records, scope, p.data, current.contextId, classId, p.teacherId)
          : buildContextReport(records, scope, p.data, current.contextId, classId, p.teacherId);
    } catch (error) { problem = financeActionMessage(error); }
  }
  const studentId = resolveReportSelection(report?.rows.map(r => r.studentId) ?? [], current.studentId, p.preferredStudent);
  const ruleId = report?.rules.some(r => r.id === current.ruleId) ? current.ruleId : "";
  // Display preferences never participate in result selection or access checks.
  // Resolve only after the existing authenticated assessment choice is known.
  const preferenceContext = report ? {id:text(report.context.id),name:text(report.context.name),periodId:report.period} : undefined;
  const studentPreference = scope && preferenceContext ? findPreference(preferenceRows.rows,scope,preferenceContext,"student") : emptyPreference();
  const sheetPreference = scope && preferenceContext && p.broadsheet ? findPreference(preferenceRows.rows,scope,preferenceContext,kind) : emptyPreference();
  const configuredStudentTemplate = studentPreference.templateCode ? getStudentReportTemplateDefinitionByCode(studentPreference.templateCode) : p.studentReport?.template;
  const selectedExamTemplate = isSchoolExamResultTemplateCode(layout) ? getStudentReportTemplateDefinitionByCode(layout) : undefined;
  const activeCardTemplate = selectedExamTemplate || configuredStudentTemplate;
  const activeSheetTemplate = sheetPreference.templateCode ? getBroadsheetTemplateDefinition(sheetPreference.templateCode) : p.broadsheet?.configs[kind].template;
  const branded = p.mode === "student" && !!p.studentReport && isCardLayout(layout);
  let cards: StudentReportCardDataset[] = [];
  let cardSettings: StudentReportTemplateSettings | undefined;
  let output: BranchTablePrintOptions | undefined;
  let sheet: ReturnType<typeof buildAssessmentClassBroadsheet>|ReturnType<typeof buildAssessmentSubjectBroadsheet>|undefined;
  if (report && scope) {
    try {
      if (p.broadsheet) {
        const input={report,scope,records,data:p.data,engineDataset:p.broadsheet.engineDataset,
          settings:{...p.broadsheet.configs[kind].settings,...sheetPreference.overrides,
            ...(sheetPreference.templateCode && activeSheetTemplate ? {templateCode:(activeSheetTemplate as BroadsheetTemplateDefinition).code,
              layoutKey:activeSheetTemplate.layoutKey,templateName:activeSheetTemplate.name} : {}),
            orientation:"landscape" as const,paperSize:"A4" as const},rankRuleId:ruleId,generatedAt:snapshot?.capturedAt??Date.now()};
        sheet=kind==="subject"?buildAssessmentSubjectBroadsheet(input,classSubjectId):buildAssessmentClassBroadsheet(input);
      } else if (branded && p.studentReport) {
        cardSettings = assessmentStudentTemplateSettings({...p.studentReport.settings,...studentPreference.overrides},
          report.context.status === "published", !!ruleId && aggregateRanks(report, ruleId).size > 0);
        if (typeof studentPreference.overrides.numberOnRollLabel === "string") cardSettings.numberOnRollLabel = studentPreference.overrides.numberOnRollLabel;
        if (activeCardTemplate && (selectedExamTemplate || studentPreference.templateCode)) {
          const definition = getStudentReportTemplateDefinitionByCode(activeCardTemplate.code);
          cardSettings = { ...cardSettings, templateCode:definition.code, layoutKey:definition.layoutKey,
            templateName:definition.name, orientation:"portrait", paperSize:"A4",
            templateId:undefined, templateSettingsId:undefined };
        }
        cards = buildAssessmentStudentCards({ report, scope, records, data:p.data,
          engineDataset:p.studentReport.engineDataset, settings:cardSettings,
          selectedStudentId:studentId, batch, rankRuleId:ruleId, generatedAt:snapshot?.capturedAt ?? Date.now() });
      } else {
        output = buildContextReportPresentation({ ...p, report, scope, studentId,
          layout:statementLayout(layout), formalSettings, ruleId });
      }
    } catch (error) { problem = financeActionMessage(error); }
  }
  const hasOutput = p.broadsheet ? !!sheet?.broadsheet.students.length : branded ? cards.length > 0 : !!output?.rows.length;

  function patch(part: Partial<Selection>) {
    setSelection(old => ({ ...(old.workspace === workspace ? old : fresh(workspace)), ...part }));
  }
  function selectAssessment(id: string) {
    const option = assessments.find(a => a.id === id);
    if (id && !option) return;
    patch({ contextId: id, classId: p.broadsheet ? "" : resolveReportSelection(option?.classIds ?? [], "", p.preferredClass), studentId: "", ruleId: "", kind:undefined, classSubjectId:"" });
    setLayout("branded");
    setBatch(false);
    setMessage("");
  }
  function print() {
    if (!snapshot || !report || !hasOutput || busy || problem) return;
    try {
      verifiedSnapshot(snapshot);
      if (sheet) {
        void printReportTarget({targetId:p.printZoneId,mode:"current-view",orientation:"landscape",pageSize:"A4",
          title:sheet.broadsheet.assessmentDocumentTitle||"Assessment Broadsheet"})
          .catch(error=>setMessage(financeActionMessage(error)));
      } else if (branded) {
        void printReportTarget({ targetId:p.printZoneId, mode:batch ? "whole-class-reports" : "single-student",
          orientation:"portrait", pageSize:"A4", title:text(report.context.name) || "Assessment Report" })
          .catch(error=>setMessage(financeActionMessage(error)));
      } else if (output && !printBranchTable(output)) setMessage("Allow the print window to open.");
    } catch (error) { setSnapshot(null); setMessage(financeActionMessage(error)); }
  }
  function archive() {
    if (!snapshot || !report || !hasOutput || busy || problem) return;
    if ((p.mode === "student" && !batch && !studentId) || subjectMode) return;
    try {
      const scope = verifiedSnapshot(snapshot);
      const { className, periodName } = contextReportLabels(report, scope, p.data.classes, p.periods);
      downloadReportArchive(freezeReportPreview({ report, scope, studentId: p.mode === "student" && !batch ? studentId : undefined,
        schoolName: p.schoolName, branchName: p.branchName, className, periodName,
        layout: p.mode === "student" ? statementLayout(layout) : "detailed",
        formalSettings: p.mode === "student" && layout === "formal" ? formalSettings : undefined,
        rankRuleId: ruleId || undefined, capturedAt: Date.now() }));
    } catch (error) { setMessage(financeActionMessage(error)); }
  }

  const controls = enabled ? <>
    <label>
      <span>Assessment</span>
      <select value={current.contextId} onChange={e => selectAssessment(e.target.value)}>
        <option value={CONTINUOUS_ASSESSMENT}>Continuous Assessment</option>
        {!!current.contextId && !assessment && <option value={current.contextId} disabled>Selected assessment</option>}
        {assessments.map(a => <option key={a.id} value={a.id}>{a.name} · {label(p.periods, a.periodId)}</option>)}
      </select>
    </label>
    {busy && !assessments.length && active && <small role="status">Preparing results…</small>}
    {!busy && message && !assessments.length && active && <small role="alert">{message}</small>}
    {active && <>
      {(p.broadsheet||branded&&p.studentReport)&&<AcademicTemplateFilter key={p.broadsheet?kind:"student"} kind={p.broadsheet?(kind==="subject"?"Subject broadsheet":"Class broadsheet"):"Student report"}/>}
      {p.broadsheet && availableKinds.length>0 && <label>
        <span>Broadsheet Mode</span>
        <select value={kind} onChange={e=>patch({kind:e.target.value as BroadsheetMode,classId:"",classSubjectId:"",ruleId:""})}>
          {availableKinds.includes("subject")&&<option value="subject">Subject Broadsheet</option>}
          {availableKinds.includes("class")&&<option value="class">Class Broadsheet</option>}
        </select>
      </label>}
      <label>
        <span>Class</span>
        <select value={classId} onChange={e => patch({ classId: e.target.value, studentId: "", ruleId: "", classSubjectId:"" })}>
          <option value="" disabled>Select class</option>
          {classIds.map(id => <option value={id} key={id}>{className(id)}</option>)}
        </select>
      </label>
      {subjectMode && <label>
        <span>Subject</span>
        <select value={classSubjectId} onChange={e=>patch({classSubjectId:e.target.value})}>
          <option value="" disabled>Select subject</option>
          {subjectOptions.map(c=><option key={c.classSubjectId} value={c.classSubjectId}>{c.subjectName}</option>)}
        </select>
      </label>}
      {report && p.mode === "student" && <>
        {p.studentReport && <label>
          <span>Report mode</span>
          <select value={batch ? "class" : "student"} onChange={e=>{setBatch(e.target.value==="class"); if(e.target.value==="class" && !isCardLayout(layout))setLayout("branded");}}>
            <option value="student">Single student report</option>
            <option value="class">Class batch reports</option>
          </select>
        </label>}
        {!batch && <label>
          <span>Student</span>
          <select value={studentId} onChange={e => patch({ studentId: e.target.value })}>
            <option value="" disabled>Select student</option>
            {report.rows.map(r => <option value={r.studentId} key={r.studentId}>{r.name}{r.admissionNumber ? " · " + r.admissionNumber : ""}</option>)}
          </select>
        </label>}
        <label>
          <span>Layout</span>
          <select value={layout} onChange={e => setLayout(e.target.value as ReportLayout)}>
            {p.studentReport && <option value="branded">Report default — {configuredStudentTemplate?.name || p.studentReport.settings.templateName}</option>}
            {p.studentReport && ASSESSMENT_RESULT_TEMPLATE_DEFINITIONS.map(def=><option key={def.code} value={def.code}>{def.name}</option>)}
            {!batch && <>
              <option value="detailed">Detailed results</option>
              <option value="grades">Statement of results (grades)</option>
              <option value="formal">Formal school statement</option>
            </>}
          </select>
        </label>
        {layout === "formal" && <details>
          <summary>Statement options</summary>
          {([
            ["showLogo", "School logo"], ["showPhoto", "Student photo"],
            ["showAdmissionNumber", "Admission number"], ["showDateOfBirth", "Date of birth"],
            ["showMarks", "Scores"], ["showInterpretation", "Grade interpretation"],
            ["showAggregates", "Overall results"], ["showCountedSubjects", "Counted subjects"]
          ] as [keyof FormalStatementSettings, string][]).map(([key, title]) =>
            <label key={key}><span>{title}</span><input type="checkbox" checked={formalSettings[key]}
              disabled={key === "showCountedSubjects" && !formalSettings.showAggregates}
              onChange={e => setFormalSettings(old => ({ ...old, [key]: e.target.checked }))} /></label>)}
        </details>}
      </>}
      {((p.mode === "class" && !subjectMode) || branded) && report && <>
        {!!report.rules.length && <label>
          <span>Rank by</span>
          <select value={ruleId} onChange={e => patch({ ruleId: e.target.value })}>
            <option value="">No ranking</option>
            {report.rules.map(r => <option value={r.id} key={r.id}>{r.rule.name}</option>)}
          </select>
        </label>}
      </>}
    </>}
  </> : undefined;

  const preview = active ? <section className="ba-print-card">
    {busy && !hasOutput ? <p role="status">Preparing results…</p> : problem ? <p role="alert">{problem}</p> :
      !hasOutput ? <p role="status">{message || (!assessment ? "This assessment is unavailable. Choose another in Filter." : p.mode === "student" ? "Choose a class and student in Filter to view results." : subjectMode ? "Choose a class and subject in Filter to view results." : "Choose a class in Filter to view results.")}</p> :
      <>
        <BranchReportPreview printZoneId={p.printZoneId} naturalWidth={p.mode === "student" ? 794 : 1122}>
          {sheet && p.broadsheet ? (sheet.kind==="subject"
            ? <SubjectBroadsheet broadsheet={sheet.broadsheet} header={sheet.header} template={activeSheetTemplate || p.broadsheet.configs.subject.template}
                settings={sheet.settings} generatedAt={sheet.generatedAt} compact={false} mobilePreview={false} pageBreakAfter={false} showWatermark={sheet.settings.showBroadsheetWatermark}/>
            : <ClassBroadsheet broadsheet={sheet.broadsheet} header={sheet.header} template={activeSheetTemplate || p.broadsheet.configs.class.template}
                settings={sheet.settings} generatedAt={sheet.generatedAt} compact={false} mobilePreview={false} pageBreakAfter={false} showWatermark={sheet.settings.showBroadsheetWatermark}/>)
            : branded && p.studentReport && cardSettings
            ? cards.map((card,index)=><StudentReportCard key={card.report?.studentId || index}
                dataset={card} template={activeCardTemplate || p.studentReport!.template} settings={cardSettings}
                templateAssignment={p.studentReport!.assignment} compact={false} mobilePreview={false}
                pageBreakAfter={index<cards.length-1} />)
            : output && <ContextReportPaper output={output} primary={p.primary} schoolName={p.schoolName} />}
        </BranchReportPreview>
        {ruleId && report && !aggregateRanks(report, ruleId).size && <p className="report-no-print">Ranking is available when all results are complete.</p>}
        {message && <p role="alert" className="report-no-print">{message}</p>}
        {p.role === "branch_admin" && !subjectMode && report && ["closed", "published"].includes(text(report.context.status)) &&
          <div className="ba-sheet-actions report-no-print"><button type="button" onClick={archive}>Export snapshot</button></div>}
      </>}
  </section> : null;
  return { active, classId, classSubjectId, controls, preview, reset: () => selectAssessment(CONTINUOUS_ASSESSMENT), refresh, print };
}

/** Retain the optional detailed/statement previews for student reports. */
function ContextReportPaper({ output, primary, schoolName }: { output: BranchTablePrintOptions; primary: string; schoolName: string }) {
  const formal = output.formalStatement;
  return <article className="context-report-paper" style={{ background: "#fff", color: "#18202c", padding: "clamp(12px,3vw,32px)",
    width: "100%", maxWidth: output.orientation === "landscape" ? 1122 : 794, margin: "0 auto", boxSizing: "border-box", overflow: "auto" }}>
    <header style={{ textAlign: "center", borderBottom: "2px solid " + primary, paddingBottom: 12, marginBottom: 12 }}>
      {formal?.logo && <img src={formal.logo} alt="School logo" style={{ width: 54, height: 54, objectFit: "contain" }} />}
      <h2 style={{ color: primary, margin: "0 0 8px" }}>{formal?.schoolName || schoolName}</h2>
      <h3 style={{ margin: "0 0 6px" }}>{output.title}</h3>
      {formal ? <>
        <div>{formal.branchName} · {formal.assessmentName}</div>
        <div>{formal.className} · {formal.periodName}</div>
        {formal.photo && <img src={formal.photo} alt="" style={{ width: 54, height: 65, objectFit: "cover" }} />}
        <div><strong>{formal.candidateName}</strong>{formal.admissionNumber ? " · " + formal.admissionNumber : ""}</div>
        {formal.dateOfBirth && <div>Date of birth: {formal.dateOfBirth}</div>}
        <small>{formal.publishedAt ? "Published school results" : "Assessment preview"}</small>
      </> : <small>{output.subtitle}</small>}
    </header>
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
      <thead><tr>{output.columns.map(c => <th key={c.key} style={{ background: primary, color: "#fff", border: "1px solid #9ca3af", padding: 7 }}>{c.label}</th>)}</tr></thead>
      <tbody>{output.rows.map((r, i) => <tr key={i}>{output.columns.map(c => {
        const v = r[c.key];
        return <td key={c.key} style={{ border: "1px solid #9ca3af", padding: 7, verticalAlign: "top" }}>
          {v && typeof v === "object" ? <>{String(v.text ?? "—")}{v.detail && <div style={{ fontSize: 10 }}>{v.detail}</div>}</> : String(v ?? "—")}
        </td>;
      })}</tr>)}</tbody>
    </table>
    {formal?.aggregates.map(a => <div key={a.label} style={{ marginTop: 8 }}><strong>{a.label}: {a.value}</strong>{a.detail && <div>{a.detail}</div>}</div>)}
  </article>;
}
