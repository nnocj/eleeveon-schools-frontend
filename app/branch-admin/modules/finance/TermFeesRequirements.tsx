"use client";
import {useProgressiveScope,ScopeDownloadGate} from "../../../components/role-portals/shell/ProgressiveWorkspace";
import {WorkspacePickerGrid,WorkspacePickerCard,WorkspacePickerTrail,WorkspacePickerEmpty} from "../../../components/role-portals/assessments/WorkspacePickerCards";

/**
 * Eleeveon Schools — Term Fees & Requirements, V1.
 * Uses the existing synchronized feeStructures, studentFeeInvoices,
 * studentFeeInvoiceItems and studentFeePayments stores. No schema version bump.
 * Non-cash requirements are always zero-value invoice items; delivery counts
 * are encoded in the existing description string and never change fee totals.
 */
import { createFallbackUuid } from "../../../lib/sync/syncConfig";
import { financeActionMessage } from '../../../lib/sync/financePortalRequests';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import DedicatedRequirementsPreview from "./DedicatedRequirementsPreview";
import {projectDedicatedNotice, type DedicatedNoticeLine} from "../../../lib/finance/dedicatedNoticeProjection";
import {financeRequirementsPreviewEnabled, type FinancePreviewRow} from "../../../lib/sync/financeRequirementsPreview";
import {isIndependentPwaRoute} from "../../../lib/independent/runtimeMode";
import TermNoticePrintTemplate from "./TermNoticePrintTemplate";
import StudentTrackingPrintTemplate, { type TrackingPrintRow } from "./StudentTrackingPrintTemplate";
import BranchReportPreview, { BranchReportZoomControls, BranchReportZoomProvider } from "../../../components/role-portals/shell/BranchReportPreview";
import { FINANCE_CURRENCIES, formatFinanceMoney, preferredFinanceCurrency } from "./financeCurrency";
import { useSettings } from "../../../context/settings-context";
import { useActiveBranch } from "../../../context/active-branch-context";
import { useBranchWorkspaceScope } from "../../../hooks/useBranchWorkspaceScope";
import { useBranchTableRevision } from "../../../hooks/useBranchTableRevision";
import { useEntityMediaUrls } from "../../../hooks/useEntityMediaUrls";
import { useRegisterBranchWorkspaceToolbar } from "../../../components/role-portals/shell/BranchWorkspaceToolbar";
import { createLocal, updateLocal, listActiveLocal, softDeleteLocal, recordFeePaymentAtomic } from "../../../lib/sync/syncUtils";
import type {
  AcademicPeriod, AcademicStructure, Class, Organization, FeeStructure, FeeStructureItem,
  Student, StudentEnrollment, StudentFeeInvoice, StudentFeeInvoiceItem,
  StudentFeePayment, PaymentChannel,
} from "../../../lib/db/db";

const MARKER = "ELEEVEON_REQUIREMENT_V1:";
const NOTICE_MARKER = "ELEEVEON_TERM_NOTICE_V1";
// Student-specific notice details live inside the existing synchronized class
// feeStructure.items JSON, without creating another billable FeeStructure.
import { STUDENT_NOTICE_MARKER, hasClassNoticeItems, validateNoticeRecipients, replaceSelectedNoticeOverrides } from "../../../lib/finance/noticeRecipientPlanning";
import { createProspectusTemplate, parseProspectusTemplate, serializeProspectusTemplate, templateDraftItems, prospectusFileName, MAX_TEMPLATE_BYTES, type ProspectusTemplate } from "../../../lib/finance/prospectusTemplates";
import { appendRequirementReceipt, readRequirementReceiptHistory } from "../../../lib/finance/requirementReceiptHistory";
import { deleteFeePayment } from "../../../lib/finance/deleteFeePayment";
import { feeCents, findNextFeePeriod, isIssuedFeeInvoice, normalizeFeeCurrency, projectFeeLedger, resolveFeePeriodClass, selectStudentTermInvoice } from "../../../lib/finance/feeLedgerProjection";
import { isCancelledInvoice } from "../../../lib/finance/issuedNoticeCancellation";
type StudentNoticeOverride = {
  currencyCode: string; notice: string; dueDate: string;
  fees: FeeStructureItem[]; requirements: FeeStructureItem[];
};
function readStudentNotice(structure: FeeStructure | undefined, studentId: string): StudentNoticeOverride | null {
  if (!structure || !studentId) return null;
  const item = (structure.items || []).find(row =>
    row.kind === "notice_meta" && row.name === `${STUDENT_NOTICE_MARKER}${studentId}`);
  if (!item?.description) return null;
  try {
    const data = JSON.parse(item.description) as StudentNoticeOverride;
    if (!Array.isArray(data.fees) || !Array.isArray(data.requirements)) return null;
    return { currencyCode: id(data.currencyCode), notice: id(data.notice),
      dueDate: id(data.dueDate), fees: data.fees, requirements: data.requirements };
  } catch { return null; }
}
type Section = "notices" | "tracking";
type RequirementEvent = { quantity: number; at: string; note?: string };
type RequirementState = { sourceKey: string; unit: string; required: boolean; instructions?: string; received: number; events: RequirementEvent[] };
type DraftLine = FeeStructureItem & { key: string };
type Scope = { accountId: string; schoolId: string; branchId: string };
type NoticeJob = { classId: string; studentId?: string; dedicated?: { scopeKey:string; nextPeriodId:string; lines:DedicatedNoticeLine[]; summary:string; guard:()=>void } };
const id = (v: unknown) => String(v ?? "").trim();
const money = (n: unknown) => Math.round(Math.max(0, Number(n) || 0) * 100) / 100;
const titleCase = (s: unknown) => id(s).toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_m, a, b) => a + b.toUpperCase());

const today = () => new Date().toISOString().slice(0, 10);
const usable = (r: { isDeleted?: boolean; active?: boolean }) => r.isDeleted !== true && r.active !== false;
function isTenant(row: any, scope: Scope) {
  return usable(row) && id(row.accountId) === scope.accountId && id(row.schoolId) === scope.schoolId && id(row.branchId) === scope.branchId;
}
const isRequirement = (item: FeeStructureItem) => item.kind === "requirement";
const isNoticeMeta = (item: FeeStructureItem) => item.kind === "notice_meta";
function parseRequirement(text?: string): RequirementState | null {
  if (!text?.startsWith(MARKER)) return null;
  try {
    const value = JSON.parse(text.slice(MARKER.length));
    if (!value || typeof value.sourceKey !== "string") return null;
    return {
      sourceKey: value.sourceKey, unit: id(value.unit) || "pcs", required: value.required !== false,
      instructions: id(value.instructions), received: Math.max(0, Number(value.received) || 0),
      events: Array.isArray(value.events) ? value.events : [],
    };
  } catch { return null; }
}
const serializeRequirement = (state: RequirementState) => MARKER + JSON.stringify(state);
function makeKey() { return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`; }
async function readRows<T>(table: string) { return (await listActiveLocal(table as any) || []) as T[]; }

export default function TermFeesRequirements({ mode = "notices" }: { mode?: Section }) {
  const workspace = useBranchWorkspaceScope() as any;
  const { settings } = useSettings() as any;
  const { activeSchool, activeBranch } = useActiveBranch() as any;
  const { accountId, schoolId, branchId, authenticated, ready, restoring, branchLoading } = workspace;
  const scope = useMemo<Scope | null>(() => accountId && schoolId && branchId ? { accountId: id(accountId), schoolId: id(schoolId), branchId: id(branchId) } : null, [accountId, schoolId, branchId]);
  const revision = useBranchTableRevision(["feeStructures", "studentFeeInvoices", "studentFeeInvoiceItems", "studentFeePayments", "students", "studentEnrollments", "classes", "organizations", "academicStructures", "academicPeriods", "schoolBranchSettings", "schoolCurrencySettings", "mediaAssets", "mediaBlobs"]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  // An issuance writes many local-first records. Revision events from those writes
  // must not reload/unmount Finance until the entire operation has completed.
  const writeLockRef = useRef(false);
  const loadSequenceRef = useRef(0);
  const loadedScopeRef = useRef("");
  const [issueProgress, setIssueProgress] = useState<{ done: number; total: number; created: number } | null>(null);
  const [noticeRows, setNoticeRows] = useState<FeeStructure[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  // Batch application is deliberately class-scoped: one canonical feeStructure
  // per class/term, no duplicate shared fee record or duplicate student billing.
  const [batchMode, setBatchMode] = useState<"single" | "selected" | "organization" | "student" | "students">("single");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedNoticeStudentId, setSelectedNoticeStudentId] = useState("");
  const [selectedNoticeStudentIds, setSelectedNoticeStudentIds] = useState<string[]>([]);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [appliedClassIds, setAppliedClassIds] = useState<string[]>([]);
  const [structures, setStructures] = useState<AcademicStructure[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  // Read the same branch settings that Academic Systems updates. This avoids
  // relying on a potentially stale settings context after changing the term.
  const [branchAcademicSettings, setBranchAcademicSettings] = useState<any>(null);
  const [invoices, setInvoices] = useState<StudentFeeInvoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<StudentFeeInvoiceItem[]>([]);
  const [payments, setPayments] = useState<StudentFeePayment[]>([]);
  const section = mode;
  const [structureId, setStructureId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [classId, setClassId] = useState("");
  const [query, setQuery] = useState("");
  const [noticeListClassId, setNoticeListClassId] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [dedicatedOpen,setDedicatedOpen]=useState(false);
  const [dedicatedAvailable,setDedicatedAvailable]=useState(false);
  useEffect(()=>{setDedicatedAvailable(financeRequirementsPreviewEnabled && !isIndependentPwaRoute());},[]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [feeLines, setFeeLines] = useState<DraftLine[]>([]);
  const [requirementLines, setRequirementLines] = useState<DraftLine[]>([]);
  const [templatePanelOpen, setTemplatePanelOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateError, setTemplateError] = useState("");
  const [templateSourceId, setTemplateSourceId] = useState("");
  const templateReadSequence = useRef(0);
  const templateContextRef = useRef("");
  useEffect(() => () => { templateReadSequence.current++; }, []);
  const [noticeNote, setNoticeNote] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [trackingStudentId, setTrackingStudentId] = useState("");
  const [message, setMessage] = useState("");
  const [receivedEditor, setReceivedEditor] = useState<StudentFeeInvoiceItem | null>(null);
  const [receiveQty, setReceiveQty] = useState("1");
  const [receiveNote, setReceiveNote] = useState("");
  const [paymentStudent, setPaymentStudent] = useState<Student | null>(null);
  const [paymentHistoryStudentId, setPaymentHistoryStudentId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState<PaymentChannel>("cash");
  const [payReference, setPayReference] = useState("");
  const [printJobs, setPrintJobs] = useState<NoticeJob[]>([]);
  const [trackingPrintRows, setTrackingPrintRows] = useState<TrackingPrintRow[] | null>(null);
  const [individualPrintPickerOpen, setIndividualPrintPickerOpen] = useState(false);
  const [individualIssuePickerOpen, setIndividualIssuePickerOpen] = useState(false);
  const [individualIssueStudentId, setIndividualIssueStudentId] = useState("");
  const [individualPrintStudentId, setIndividualPrintStudentId] = useState("");
  const [groupAction, setGroupAction] = useState<"issue" | "preview" | "cancel" | "delete-overrides" | null>(null);
  const [groupActionIds, setGroupActionIds] = useState<string[]>([]);
  const [groupActionScope, setGroupActionScope] = useState("");
  const [previewSelectedIds, setPreviewSelectedIds] = useState<string[]>([]);
  const [previewSelectedScope, setPreviewSelectedScope] = useState("");
  const [canPortal, setCanPortal] = useState(false);
  const [currencyCode, setCurrencyCode] = useState("GHS");
  const [currencySettings, setCurrencySettings] = useState<Array<{currencyCode?: string;defaultForFees?: boolean;active?: boolean;updatedAt?:number}>>([]);
  const [payPickerOpen, setPayPickerOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [payPickerStudentId, setPayPickerStudentId] = useState("");
  const [view, setView] = useState<"cards" | "table">("table");
  const templateContextKey = JSON.stringify([scope, authenticated, ready, editorOpen, templatePanelOpen, structureId, periodId, classId, batchMode, selectedNoticeStudentId, selectedNoticeStudentIds, selectedClassIds, selectedOrganizationId, requirementLines, templateName, templateSourceId, busy]);
  templateContextRef.current = templateContextKey;

  // Term Notices opens on the branch student register; class details are secondary.
  const [openedNoticeClass, setOpenedNoticeClass] = useState(false);
  // Fee Tracking has its own class browser; keep its navigation independent
  // from Term Notices while reusing the same compact class-card design.
  const [openedTrackingClass, setOpenedTrackingClass] = useState(false);
  const [trackingPreviewRows, setTrackingPreviewRows] = useState<TrackingPrintRow[] | null>(null);
  // The preview is separate from the document-only print root. Users can
  // inspect a general class notice or every student's personalised notice.
  const [previewMode, setPreviewMode] = useState<"class" | "batch" | "student" | "classes" | "all_students" | "selected_students" | "dedicated" | null>(null);
  const [dedicatedNoticeJob,setDedicatedNoticeJob]=useState<NoticeJob|null>(null);
  const [previewStudentId, setPreviewStudentId] = useState("");
  // Prevent all-student previews from mounting hundreds of A4 components at once.
  const [previewVisibleCount, setPreviewVisibleCount] = useState(8);
  const resolvedMediaById = useEntityMediaUrls({
    accountId,
    ownerTable: "students",
    rows: students,
    fields: [{ fieldKey: "photo", mediaIdKey: "photoMediaId" }],
  });
  const branchMedia = useEntityMediaUrls({accountId,ownerTable:"branches",rows:activeBranch?[activeBranch]:[],fields:[{fieldKey:"logo",mediaIdKey:"logoMediaId"}]});
  const schoolMedia = useEntityMediaUrls({accountId,ownerTable:"schools",rows:activeSchool?[activeSchool]:[],fields:[{fieldKey:"logo",mediaIdKey:"logoMediaId"}]});
  const resolvedSchoolLogo=branchMedia[id(activeBranch?.id)]?.logo || schoolMedia[id(activeSchool?.id)]?.logo || "";
  const studentPhoto = (student: Student) =>
    resolvedMediaById[id(student.id)]?.photo ||
    (!student.photoMediaId && student.photo && !student.photo.startsWith("blob:") ? student.photo : "");
  const studentAvatar = (student: Student) => {
    const photo = studentPhoto(student);
    return <span className="ef-avatar" aria-label={`${titleCase(student.fullName)} photo`}>
      {photo ? <img src={photo} alt="" loading="lazy" /> : <span aria-hidden="true">{titleCase(student.fullName).charAt(0) || "S"}</span>}
    </span>;
  };

  useEffect(() => { setCanPortal(true); }, []);
  useEffect(() => {
    const clearPrintRoot = () => {
      setPrintJobs([]);
      setTrackingPrintRows(null);
    };
    window.addEventListener("afterprint", clearPrintRoot);
    return () => window.removeEventListener("afterprint", clearPrintRoot);
  }, []);
  // Keep body and shell content behind the modal; restore previous scroll values on exit.
  const anyFinanceDialogOpen = Boolean(trackingStudentId || payPickerOpen || editorOpen || receivedEditor ||
    paymentStudent || paymentHistoryStudentId || filterOpen || summaryOpen || moreOpen || individualPrintPickerOpen || individualIssuePickerOpen ||
    previewMode || trackingPreviewRows || groupAction || dedicatedOpen);
  useEffect(() => {
    if (!anyFinanceDialogOpen || typeof document === "undefined") return;
    const previousBody = document.body.style.overflow;
    const previousHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBody;
      document.documentElement.style.overflow = previousHtml;
    };
  }, [anyFinanceDialogOpen]);

  useEffect(() => {
    if (typeof window !== "undefined") setView(window.matchMedia("(min-width: 900px)").matches ? "table" : "cards");
  }, []);

  const load = useCallback(async (force = false) => {
    if (!scope || !authenticated || !ready) {
      if (!writeLockRef.current) setLoading(false);
      return;
    }
    // Thousands of local-first change notifications can occur while issuing
    // invoices. Re-read once after the operation, not after every Dexie write.
    if (writeLockRef.current && !force) return;
    const scopeKey = `${scope.accountId}:${scope.schoolId}:${scope.branchId}`;
    const isNewScope = loadedScopeRef.current !== scopeKey;
    const sequence = ++loadSequenceRef.current;
    if (isNewScope) setLoading(true);
    try {
      const [a, b, c, d, e, f, g, h, i, j, k, l] = await Promise.all([
        readRows<FeeStructure>("feeStructures"), readRows<Student>("students"),
        readRows<StudentEnrollment>("studentEnrollments"), readRows<Class>("classes"),
        readRows<AcademicStructure>("academicStructures"), readRows<AcademicPeriod>("academicPeriods"),
        readRows<StudentFeeInvoice>("studentFeeInvoices"), readRows<StudentFeeInvoiceItem>("studentFeeInvoiceItems"),
        readRows<StudentFeePayment>("studentFeePayments"), readRows<any>("schoolCurrencySettings"),
        readRows<Organization>("organizations"), readRows<any>("schoolBranchSettings"),
      ]);
      // Do not publish an old snapshot after a newer load or during a write.
      if (sequence !== loadSequenceRef.current || (writeLockRef.current && !force)) return;
      setNoticeRows(a.filter(row => isTenant(row, scope)));
      setStudents(b.filter(row => isTenant(row, scope) && row.status !== "withdrawn"));
      setEnrollments(c.filter(row => isTenant(row, scope) && row.status !== "withdrawn"));
      setClasses(d.filter(row => isTenant(row, scope)).sort((x, y) => x.name.localeCompare(y.name)));
      setOrganizations(k.filter(row => isTenant(row, scope)).sort((x, y) => x.name.localeCompare(y.name)));
      setStructures(e.filter(row => isTenant(row, scope)).sort((x, y) => x.name.localeCompare(y.name)));
      setPeriods(f.filter(row => isTenant(row, scope)).sort((x, y) => Number(x.order || 0) - Number(y.order || 0)));
      setInvoices(g.filter(row => isTenant(row, scope)));
      setInvoiceItems(h.filter(row => isTenant(row, scope)));
      setPayments(i.filter(row => isTenant(row, scope)));
      setCurrencySettings(j.filter((row: any) => isTenant(row, scope)));
      const matchingBranchSettings = l.filter((row: any) =>
        usable(row) && id(row.schoolId) === scope.schoolId &&
        id(row.branchId) === scope.branchId &&
        (!row.accountId || id(row.accountId) === scope.accountId),
      );
      setBranchAcademicSettings(matchingBranchSettings.sort((x: any, y: any) =>
        Number(y.updatedAt || 0) - Number(x.updatedAt || 0))[0] || null);
      loadedScopeRef.current = scopeKey;
    } catch (error) {
      console.error("Finance load failed", error);
      if (sequence === loadSequenceRef.current) {
        setMessage("Could not load the branch's finance records.");
      }
    } finally {
      if (sequence === loadSequenceRef.current && (!writeLockRef.current || force)) {
        setLoading(false);
      }
    }
  }, [scope, authenticated, ready]);
  useEffect(() => {
    if (!writeLockRef.current) void load();
  }, [load, revision]);
  const configuredStructureId = branchAcademicSettings
    ? id(branchAcademicSettings.currentAcademicStructureId)
    : id(settings?.currentAcademicStructureId);
  const configuredPeriodId = branchAcademicSettings
    ? id(branchAcademicSettings.currentAcademicPeriodId)
    : id(settings?.currentAcademicPeriodId);
  useEffect(() => {
    if (!structures.length) return;
    setStructureId(current => structures.some(row => row.id === current) ? current :
      (structures.some(row => row.id === configuredStructureId) ? configuredStructureId :
      structures.find(row => periods.some(p => p.academicStructureId === row.id && p.startDate && p.endDate &&
        String(p.startDate).slice(0, 10) <= today() && String(p.endDate).slice(0, 10) >= today()))?.id || structures[0].id));
  }, [structures, periods, configuredStructureId]);
  const visiblePeriods = useMemo(() => periods.filter(p => !structureId || p.academicStructureId === structureId), [periods, structureId]);
  useEffect(() => {
    setPeriodId(current => visiblePeriods.some(p => p.id === current) ? current :
      (visiblePeriods.some(p => p.id === configuredPeriodId) ? configuredPeriodId :
      visiblePeriods.find(row => row.startDate && row.endDate &&
        String(row.startDate).slice(0, 10) <= today() && String(row.endDate).slice(0, 10) >= today())?.id || visiblePeriods[0]?.id || ""));
  }, [visiblePeriods, configuredPeriodId]);
  useEffect(() => { if (!classes.some(c => c.id === classId)) setClassId(classes[0]?.id || ""); }, [classes, classId]);
  useEffect(() => {
    if (noticeListClassId && !classes.some(c => c.id === noticeListClassId)) setNoticeListClassId("");
  }, [classes, noticeListClassId]);

  // Class membership must correspond to the selected term. Never assign an
  // old term's records to the student's present class just because they moved.
  const feePeriod = periods.find(row => row.id === periodId && row.academicStructureId === structureId);
  const feePeriodAllowsCurrentClass = Boolean(feePeriod && (
    (feePeriod.id === configuredPeriodId && (!configuredStructureId || structureId === configuredStructureId)) ||
    (feePeriod.endDate && String(feePeriod.endDate).slice(0,10) >= today())
  ));
  const enrollmentsByStudent=useMemo(()=>{
    const map=new Map<string,StudentEnrollment[]>();for(const e of enrollments){const rows=map.get(e.studentId)||[];rows.push(e);map.set(e.studentId,rows);}return map;
  },[enrollments]);
  const allInvoicesByStudent=useMemo(()=>{
    const map=new Map<string,StudentFeeInvoice[]>();for(const i of invoices){const rows=map.get(i.studentId)||[];rows.push(i);map.set(i.studentId,rows);}return map;
  },[invoices]);
  const latestClassByStudent = useMemo(() => new Map(students.map(student => [
    student.id, resolveFeePeriodClass({ studentId: student.id, currentClassId: student.currentClassId,
      structureId, periodId, enrollments:enrollmentsByStudent.get(student.id)||[], invoices:allInvoicesByStudent.get(student.id)||[], allowCurrentFallback: feePeriodAllowsCurrentClass }),
  ])), [students, enrollmentsByStudent, allInvoicesByStudent, structureId, periodId, feePeriodAllowsCurrentClass]);
  const studentsForClass = (targetClassId: string) => students
    .filter(student => latestClassByStudent.get(student.id) === targetClassId)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const targetStudents = useMemo(() => studentsForClass(classId), [students, latestClassByStudent, classId]);
  const eligibleClasses = classes;
  const editTargetClassIds = batchMode === "single" || batchMode === "student" || batchMode === "students" ? (classId ? [classId] : [])
    : batchMode === "selected" ? eligibleClasses.filter(row => selectedClassIds.includes(row.id)).map(row => row.id)
    : eligibleClasses.filter(row => row.organizationId && row.organizationId === selectedOrganizationId).map(row => row.id);
  const getNoticeForClass = (targetClassId: string): FeeStructure | undefined => noticeRows
    .filter(row => id(row.academicStructureId) === structureId && id(row.academicPeriodId) === periodId && id(row.classId) === targetClassId)
    .sort((a, b) => {
      const aNotice = (a.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
      const bNotice = (b.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
      return Number(bNotice) - Number(aNotice) || (b.updatedAt || 0) - (a.updatedAt || 0);
    })[0];
  const classLabel = (targetClassId: string) => classes.find(row => row.id === targetClassId)?.name || "Class";
  const selectedStructure = structures.find(r => r.id === structureId);
  const selectedPeriod = periods.find(r => r.id === periodId);
  const openNoticeClass = (targetClassId: string) => {
    // Retain the academic period selected in the existing Filter dialog.
    setClassId(targetClassId);
    setAppliedClassIds([]);
    setQuery("");
    setOpenedNoticeClass(true);
  };
  const openTrackingClass = (targetClassId: string) => {
    setClassId(targetClassId);
    // Search in the class browser is for class names; clear it before showing students.
    setQuery("");
    setStatusFilter("all");
    setOpenedTrackingClass(true);
  };
  const closeTrackingClass = () => {
    setOpenedTrackingClass(false);
    setQuery("");
    setStatusFilter("all");
  };
  // One chronological calendar resolver for every notice preview.
  const nextPeriod = findNextFeePeriod(periods, feePeriod);
  const nextStructureName = structures.find(row => row.id === nextPeriod?.academicStructureId)?.name;
  const getNoticeForPeriod = (targetClassId: string, targetPeriodId: string, targetStructureId: string): FeeStructure | undefined => noticeRows
    .filter(row => id(row.academicStructureId) === targetStructureId && id(row.academicPeriodId) === targetPeriodId && id(row.classId) === targetClassId)
    .sort((a, b) => {
      const markedA = (a.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
      const markedB = (b.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
      return Number(markedB) - Number(markedA) || (b.updatedAt || 0) - (a.updatedAt || 0);
    })[0];

  const selectedClass = classes.find(r => r.id === classId);
  // Reuse the canonical fee structure for this class/term. Creating a second
  // feeStructure could double-count charges in the existing Fees module.
  // Prefer an already tagged notice if several legacy records exist.
  const notice = useMemo(() => getNoticeForClass(classId), [noticeRows, structureId, periodId, classId]);
  const hasClassNotice = (value: FeeStructure | undefined) => hasClassNoticeItems(value?.items);
  const hasStudentNotice = (value: FeeStructure | undefined, studentId: string) => hasClassNotice(value) || Boolean(readStudentNotice(value, studentId));
  const preparedStudents = targetStudents.filter(student => hasStudentNotice(notice, student.id));
  const upcomingClassFor = (cid:string, studentId?:string) => {
    if(!nextPeriod || !studentId)return cid;
    return resolveFeePeriodClass({studentId,currentClassId:cid,structureId:id(nextPeriod.academicStructureId),
      periodId:nextPeriod.id,enrollments:enrollmentsByStudent.get(studentId)||[],invoices:allInvoicesByStudent.get(studentId)||[],allowCurrentFallback:Boolean(nextPeriod.id===configuredPeriodId||(nextPeriod.endDate&&String(nextPeriod.endDate).slice(0,10)>=today()))});
  };
  const canPreviewNotice = (cid:string,studentId?:string) => {
    if(!cid||!structureId||!periodId)return false;
    const current=getNoticeForClass(cid);
    if(studentId ? hasStudentNotice(current,studentId) : hasClassNotice(current)) return true;
    if(studentId && selectStudentTermInvoice(allInvoicesByStudent.get(studentId)||[],studentId,cid,structureId,periodId).state!=="none")return true;
    if(!nextPeriod)return false;
    const nextCid=upcomingClassFor(cid,studentId);
    if(!nextCid)return false;
    const upcoming=getNoticeForPeriod(nextCid,nextPeriod.id,id(nextPeriod.academicStructureId));
    return (studentId ? hasStudentNotice(upcoming,studentId) : hasClassNotice(upcoming)) ||
      Boolean(studentId && selectStudentTermInvoice(allInvoicesByStudent.get(studentId)||[],studentId,nextCid,id(nextPeriod.academicStructureId),nextPeriod.id).state!=="none");
  };
  // Read-only projection over the already loaded branch records. The class
  // record remains the underlying source of the shared notice/override.
  const noticeRegisterRows = (() => {
    if (section !== "notices" || !openedNoticeClass) return [];
    const classById = new Map(classes.map(row => [row.id, row]));
    const noticeByClass = new Map(classes.map(row => [row.id, getNoticeForClass(row.id)]));
    const issued = new Set(invoices.filter(inv =>
      id(inv.academicStructureId) === structureId && id(inv.academicPeriodId) === periodId &&
      isIssuedFeeInvoice(inv)
    ).map(inv => JSON.stringify([id(inv.classId), inv.studentId])));
    const search = query.toLowerCase().trim();
    return [...students].sort((a,b)=>a.fullName.localeCompare(b.fullName)).flatMap(student => {
      const assignedClass = classById.get(latestClassByStudent.get(student.id) || "");
      const cid = assignedClass?.id || "";
      if (cid !== classId) return [];
      if (search && !`${student.fullName} ${student.admissionNumber || ""} ${assignedClass?.name || "Unassigned"}`.toLowerCase().includes(search)) return [];
      const source = noticeByClass.get(cid);
      return [{student, cid, className: assignedClass?.name || "Unassigned",
        prepared: Boolean(cid && structureId && periodId && hasStudentNotice(source, student.id)),
        previewable: canPreviewNotice(cid,student.id),
        issued: Boolean(cid && issued.has(JSON.stringify([cid, student.id])))}];
    });
  })();
  const previewableStudents=targetStudents.filter(student=>canPreviewNotice(classId,student.id));
  const noticeMetadata = (notice?.items || []).find(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
  const preferredCurrency = preferredFinanceCurrency(currencySettings,"fees");
  // Stored in the metadata item's description because feeStructures.items is already
  // a synchronized JSON array; no backend schema changes are required.
  const noticeCurrency = id(noticeMetadata?.description) || preferredCurrency;
  const formatAmount = (amount: number) => formatFinanceMoney(amount, noticeCurrency);
  const fees = useMemo(() => (notice?.items || []).filter(item => !isRequirement(item) && !isNoticeMeta(item)), [notice]);
  const requirements = useMemo(() => (notice?.items || []).filter(isRequirement), [notice]);
  const feesTotal = fees.reduce((sum, item) => sum + money(item.amount), 0);
  const scopedInvoices = useMemo(() => invoices.filter(inv => id(inv.academicStructureId) === structureId &&
    id(inv.academicPeriodId) === periodId && id(inv.classId) === classId && isIssuedFeeInvoice(inv)),
    [invoices, structureId, periodId, classId]);
  const paymentsByInvoice = useMemo(() => {
    const result = new Map<string, StudentFeePayment[]>();
    for (const payment of payments) {
      const key = id(payment.invoiceId); if (!key) continue;
      const rows = result.get(key) || []; rows.push(payment); result.set(key, rows);
    }
    return result;
  }, [payments]);
  const invoiceSelections = useMemo(() => new Map(targetStudents.map(student => [
    student.id, selectStudentTermInvoice(allInvoicesByStudent.get(student.id)||[], student.id, classId, structureId, periodId),
  ])), [targetStudents, allInvoicesByStudent, classId, structureId, periodId]);
  const invoicesByStudent = useMemo(() => new Map(targetStudents.flatMap(student => {
    const selection = invoiceSelections.get(student.id);
    return selection?.state === "ready" ? [[student.id, selection.invoice] as const] : [];
  })), [targetStudents, invoiceSelections]);
  const receivedByStudent = useMemo(() => {
    const itemsByInvoice = new Map<string, StudentFeeInvoiceItem[]>();
    for (const item of invoiceItems) {
      const rows=itemsByInvoice.get(item.invoiceId)||[];rows.push(item);itemsByInvoice.set(item.invoiceId,rows);
    }
    const result = new Map<string, { total: number; received: number; entries: Array<{ item: StudentFeeInvoiceItem; state: RequirementState }> }>();
    for (const [studentId,invoice] of invoicesByStudent) {
      const entries = (itemsByInvoice.get(invoice.id)||[]).flatMap(item => {
        const state = parseRequirement(item.description);
        return state ? [{ item, state }] : [];
      });
      result.set(studentId, { total: entries.reduce((a, r) => a + Math.max(0, Number(r.item.quantity) || 0), 0), received: entries.reduce((a, r) => a + Math.min(Number(r.item.quantity) || 0, r.state.received), 0), entries });
    }
    return result;
  }, [invoicesByStudent, invoiceItems]);
  const studentRow = (student: Student) => {
    const selection = invoiceSelections.get(student.id);
    const invoice = selection?.state === "ready" ? selection.invoice : undefined;
    const override = readStudentNotice(notice, student.id);
    const expectedCurrency = normalizeFeeCurrency(override?.currencyCode || noticeCurrency);
    const expected = hasStudentNotice(notice,student.id)
      ? (override ? override.fees.reduce((sum, item) => sum + money(item.amount), 0) : feesTotal) : undefined;
    const ledger = invoice ? projectFeeLedger(invoice, paymentsByInvoice.get(invoice.id)||[], expectedCurrency) : undefined;
    const resolved = ledger?.state === "ready" ? ledger : undefined;
    const reviewReason = selection?.state === "review" ? selection.reason : ledger?.state === "review" ? ledger.reason : "";
    const billed=resolved?.billed ?? 0, paid=resolved?.paid ?? 0, balance=resolved?.balance ?? 0;
    const items = receivedByStudent.get(student.id);
    const paidStatus = reviewReason ? "review" : !resolved ? "not_issued" : balance === 0 ? "paid" : paid > 0 ? "part" : "unpaid";
    return { student, invoice, ledger:resolved, currencyCode:ledger?.currencyCode || expectedCurrency || preferredCurrency,
      billed, paid, expected, expectedCurrency, balance, items, paidStatus, reviewReason };
  };
  const studentRows = targetStudents.map(studentRow);
  const statusLabel = (row:ReturnType<typeof studentRow>) => row.paidStatus === "review" ? "Needs review" :
    row.paidStatus === "not_issued" ? "Not issued" : row.paidStatus === "part" ? "Part paid" :
    row.paidStatus === "paid" ? "Paid" : "Unpaid";
  const ledgerAmount=(row:ReturnType<typeof studentRow>,key:"billed"|"paid"|"balance") =>
    row.ledger ? formatFinanceMoney(row[key],row.currencyCode) : "—";
  const displayed = studentRows.filter(r => {
    const match = `${r.student.fullName} ${r.student.admissionNumber || ""}`.toLowerCase().includes(query.toLowerCase().trim());
    return match && (statusFilter === "all" || statusFilter === r.paidStatus ||
      (statusFilter === "items_pending" && Boolean(r.items && r.items.received < r.items.total)));
  });
  // Never combine unlike currencies, and never include unissued or ambiguous
  // amounts as billed fees. Expected is a separate, prepared-notice forecast.
  const collectionTotals = new Map<string,{expected:number;billed:number;paid:number;balance:number}>();
  const currencyTotals=(code:string)=>{const key=normalizeFeeCurrency(code)||preferredCurrency;let total=collectionTotals.get(key);
    if(!total){total={expected:0,billed:0,paid:0,balance:0};collectionTotals.set(key,total);}return total;};
  for(const row of studentRows){
    if(row.expected!==undefined){const total=currencyTotals(row.expectedCurrency);total.expected=money(total.expected+row.expected);}
    if(row.ledger){const total=currencyTotals(row.currencyCode);total.billed=money(total.billed+row.billed);
      total.paid=money(total.paid+row.paid);total.balance=money(total.balance+row.balance);}
  }
  const requireScope = () => { if (!scope || !structureId || !periodId || !classId) { setMessage("Select a branch, academic structure, period and class."); return false; } return true; };

  // Keep the notice editor tied to its selected academic period and class.
  // Changing any selector loads that target's existing notice (or a clean draft),
  // rather than accidentally carrying another period's fees into a new notice.
  const loadEditorDraft = (targetStructureId: string, targetPeriodId: string, targetClassId: string, targetStudentId = "") => {
    const targetNotice = targetStructureId && targetPeriodId && targetClassId
      ? getNoticeForPeriod(targetClassId, targetPeriodId, targetStructureId)
      : undefined;
    const targetItems = targetNotice?.items || [];
    const targetMeta = targetItems.find(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
    const override = readStudentNotice(targetNotice, targetStudentId);
    setCurrencyCode(override?.currencyCode || id(targetMeta?.description) || preferredCurrency);
    setNoticeNote(override ? override.notice : (targetMeta?.instructions || ""));
    setDueDate(override ? override.dueDate : (targetMeta?.dueDate || ""));
    setFeeLines((override?.fees || targetItems.filter(item => !isRequirement(item) && !isNoticeMeta(item)))
      .map(item => ({ ...item, key: makeKey() })));
    setRequirementLines((override?.requirements || targetItems.filter(isRequirement))
      .map(item => ({ ...item, key: makeKey() })));
  };

  const chooseEditorStructure = (nextStructureId: string) => {
    setSelectedNoticeStudentIds([]);
    const matchingPeriods = periods.filter(row => row.academicStructureId === nextStructureId);
    const nextPeriodId = matchingPeriods.some(row => row.id === periodId)
      ? periodId : matchingPeriods[0]?.id || "";
    setStructureId(nextStructureId);
    setPeriodId(nextPeriodId);
    loadEditorDraft(nextStructureId, nextPeriodId, classId, batchMode === "student" ? selectedNoticeStudentId : "");
  };
  const chooseEditorPeriod = (nextPeriodId: string) => {
    setSelectedNoticeStudentIds([]);
    setPeriodId(nextPeriodId);
    loadEditorDraft(structureId, nextPeriodId, classId, batchMode === "student" ? selectedNoticeStudentId : "");
  };
  const chooseEditorClass = (nextClassId: string) => {
    setClassId(nextClassId);
    setBatchMode("single");
    setSelectedClassIds(nextClassId ? [nextClassId] : []);
    setSelectedNoticeStudentId("");
    setSelectedNoticeStudentIds([]);
    loadEditorDraft(structureId, periodId, nextClassId);
  };

  const openEditor = (target?: {classId: string; studentId: string}) => {
    // The editor itself must open even when a period or class is not selected.
    // saveNotice already validates required targets before saving.
    if (!scope) return;
    const draftClassId = target?.classId || classId;
    if (target && (!draftClassId || !structureId || !periodId ||
        !studentsForClass(draftClassId).some(student => student.id === target.studentId))) return;
    if (target) setClassId(draftClassId);
    setTemplatePanelOpen(false); setTemplateName(""); setTemplateError(""); setTemplateSourceId(""); templateReadSequence.current++;
    setBatchMode(target ? "student" : "single");
    setSelectedNoticeStudentId(target?.studentId || "");
    setSelectedNoticeStudentIds([]);
    setSelectedClassIds(draftClassId ? [draftClassId] : []);
    setSelectedOrganizationId("");
    loadEditorDraft(structureId, periodId, draftClassId, target?.studentId);
    setEditorOpen(true);
  };
  const reusableNotices = useMemo(() => scope ? noticeRows.filter(row => isTenant(row, scope) && Boolean(row.classId) && (row.items || []).some(item => isRequirement(item) && id(item.name))) : [], [scope, noticeRows]);
  const applyRequirementTemplate = (template: ProspectusTemplate) => {
    if (!scope || !authenticated || !ready || !editorOpen || busy || writeLockRef.current) return;
    const next = templateDraftItems(template, makeKey);
    if (requirementLines.some(line => id(line.name)) && !window.confirm("Replace the draft requirements? Fees and saved records will not change.")) return;
    setRequirementLines(next); setTemplateName(template.name); setTemplateError("");
  };
  const copySavedRequirements = () => {
    if (!scope || loadedScopeRef.current !== `${scope.accountId}:${scope.schoolId}:${scope.branchId}`) return;
    const source = reusableNotices.find(row => row.id === templateSourceId && isTenant(row, scope));
    if (!source) { setTemplateError("Select a saved notice."); return; }
    try { applyRequirementTemplate(createProspectusTemplate(classLabel(id(source.classId)), source.items || [])); }
    catch (error) { setTemplateError(error instanceof Error ? error.message : "Invalid saved requirements."); }
  };
  const importRequirementTemplate = async (file: File) => {
    if (!scope || !authenticated || !ready || !editorOpen || busy || writeLockRef.current) return;
    const context = templateContextRef.current;
    const sequence = ++templateReadSequence.current;
    setTemplateError("");
    try {
      if (file.size > MAX_TEMPLATE_BYTES) throw Error("Template file is too large.");
      const template = parseProspectusTemplate(await file.text());
      if (sequence !== templateReadSequence.current || context !== templateContextRef.current || writeLockRef.current) return;
      applyRequirementTemplate(template);
    } catch (error) {
      if (sequence === templateReadSequence.current && context === templateContextRef.current) setTemplateError(error instanceof Error ? error.message : "Unable to read template.");
    }
  };
  const exportRequirementTemplate = () => {
    if (!scope || !authenticated || !ready || !editorOpen || busy || writeLockRef.current) return;
    try {
      const template = createProspectusTemplate(templateName, requirementLines);
      const url = URL.createObjectURL(new Blob([serializeProspectusTemplate(template)], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url; link.download = prospectusFileName(template.name);
      document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setTemplateError("");
    } catch (error) { setTemplateError(error instanceof Error ? error.message : "Unable to export template."); }
  };
  // A notice is a fee schedule, not its issued invoices. Deleting it must
  // never erase or change previously recorded money or material receipts.
  const deleteNotice = async (studentIds?: string[]) => {
    if (!scope || !authenticated || !ready || busy || writeLockRef.current || !notice || (!studentIds && !hasClassNotice(notice))) return;
    const target = notice;
    const selected = new Set(studentIds || []);
    if (studentIds && (!selected.size || !target.items?.some(item => item.kind === "notice_meta" && [...selected].some(s => item.name === STUDENT_NOTICE_MARKER + s)))) {
      setMessage("No selected student overrides to delete."); return;
    }
    if (!window.confirm(studentIds
      ? "Delete the selected individual notices? Existing issued records will remain."
      : `Delete the notice for ${classLabel(classId)}? Issued invoices and receipts will remain in Fee Tracking.`)) return;
    writeLockRef.current = true; loadSequenceRef.current++; setBusy(true);
    try {
      const latest = await readRows<FeeStructure>("feeStructures");
      const stored = latest.find(r => r.id === target.id && isTenant(r, scope));
      if (!stored || stored.version !== target.version || stored.updatedAt !== target.updatedAt ||
          id(stored.classId) !== classId || id(stored.academicPeriodId) !== periodId || id(stored.academicStructureId) !== structureId) {
        throw Error("This notice changed on another device.");
      }
      const expected = { version: stored.version, updatedAt: stored.updatedAt, accountId: scope.accountId,
        schoolId: scope.schoolId, branchId: scope.branchId, isDeleted: stored.isDeleted };
      const items = studentIds
        ? (stored.items || []).filter(item => !(item.kind === "notice_meta" && [...selected].some(s => item.name === STUDENT_NOTICE_MARKER + s)))
        : (stored.items || []).filter(item => item.kind === "notice_meta" && item.name.startsWith(STUDENT_NOTICE_MARKER));
      const result = items.length ? await updateLocal("feeStructures", stored.id, { items }, expected)
        : await softDeleteLocal("feeStructures", stored.id, expected);
      if (!result) throw Error("Unable to delete this notice.");
      setEditorOpen(false); setMoreOpen(false); setAppliedClassIds([]);
      await load(true);
      setMessage(studentIds ? "Student notice overrides deleted." : "Notice deleted. Issued records remain in Fee Tracking.");
    } catch (error) { await load(true); setMessage(financeActionMessage(error)); }
    finally { writeLockRef.current = false; setBusy(false); }
  };

  // Explicit deletion uses the existing cancellation status and payment deletion path.
  const cancelIssuedRecords = async (studentIds?: readonly string[]) => {
    if (!scope || !authenticated || !ready || busy || writeLockRef.current || !requireScope()) return;
    const selected = studentIds ? new Set(studentIds) : null;
    if (selected && !selected.size) return;
    const matches = (r: StudentFeeInvoice) => isTenant(r, scope) &&
      id(r.classId) === classId && id(r.academicStructureId) === structureId &&
      id(r.academicPeriodId) === periodId && (!selected || selected.has(r.studentId)) &&
      isIssuedFeeInvoice(r);
    writeLockRef.current = true; loadSequenceRef.current++; setBusy(true);
    let cancelled = 0, removedPayments = 0, retained = 0;
    try {
      const bills = await readRows<StudentFeeInvoice>("studentFeeInvoices");
      const candidates = bills.filter(matches);
      if (!candidates.length) { setMessage("No issued records to delete."); return; }
      if (!window.confirm(`Delete ${candidates.length} issued record(s) for ${classLabel(classId)} in the selected academic period? Linked payment records will also be deleted. This does not refund money. Locked records will be kept.`)) return;
      const reason=window.prompt("Reason for cancelling these issued financial records (required):")?.trim().slice(0,300);
      if(!reason)return;
      for (const invoice of candidates) {
        const fresh = await readRows<StudentFeeInvoice>("studentFeeInvoices");
        let current = fresh.find(r => r.id === invoice.id && matches(r));
        if (!current || current.locked) { retained++; continue; }
        const linked = (await readRows<StudentFeePayment>("studentFeePayments")).filter(r => isTenant(r, scope) && r.invoiceId === invoice.id);
        if (linked.some(r => r.studentId !== current!.studentId)) { retained++; continue; }
        for (const payment of linked) {
          await deleteFeePayment(scope, payment.id,reason);
          removedPayments++;
        }
        current = (await readRows<StudentFeeInvoice>("studentFeeInvoices")).find(r => r.id === invoice.id && matches(r));
        if (!current || current.locked) { retained++; continue; }
        const remaining = (await readRows<StudentFeePayment>("studentFeePayments")).some(r => isTenant(r, scope) && r.invoiceId === invoice.id);
        if (remaining) { retained++; continue; }
        const saved = await updateLocal("studentFeeInvoices", current.id,
          { status: "cancelled", balance: 0, amountPaid: 0, paidAt: null, auditReason:reason }, {
            ...scope, classId, academicStructureId: structureId, academicPeriodId: periodId,
            studentId: current.studentId, version: current.version, updatedAt: current.updatedAt,
            status: current.status, amountPaid: current.amountPaid, isDeleted: current.isDeleted,
          });
        if (!saved) throw Error("Unable to delete an issued record.");
        cancelled++;
      }
      await load(true);
      setMessage(`${cancelled} issued record(s) deleted. ${removedPayments} payment record(s) deleted.${retained ? ` ${retained} protected record(s) kept.` : ""}`);
    } catch (error) {
      await load(true);
      setMessage(`${cancelled} issued record(s) and ${removedPayments} payment record(s) deleted. ${financeActionMessage(error)}`);
    } finally { writeLockRef.current = false; setBusy(false); }
  };
  const saveNotice = async () => {
    if (writeLockRef.current) return;
    if (!scope || !structureId || !periodId) {
      setMessage("Choose an academic structure and period before saving."); return;
    }
    const targetIds = [...new Set(editTargetClassIds)].filter(cid => eligibleClasses.some(row => row.id === cid));
    if (!targetIds.length) { setMessage("Choose at least one class or an organization with classes."); return; }
    const validFees = feeLines.filter(item => id(item.name)).map(({ key: _key, ...r }) => ({ ...r, kind: "fee" as const, amount: money(r.amount) }));
    const validReqs = requirementLines.filter(item => id(item.name)).map(({ key: _key, ...r }) => ({ ...r, kind: "requirement" as const, amount: 0, quantity: Math.max(1, Math.floor(Number(r.quantity) || 1)) }));
    const clearingNotice = !validFees.length && !validReqs.length;
    if (validFees.some(row => row.amount <= 0)) { setMessage("Fees must have positive amounts."); return; }
    const nextTotal = money(validFees.reduce((sum, line) => sum + line.amount, 0));
    const freshInvoices = (await readRows<StudentFeeInvoice>("studentFeeInvoices")).filter(row => isTenant(row, scope));
    if (batchMode === "student" || batchMode === "students") {
      const eligible = studentsForClass(classId).map(row => row.id);
      let recipients: string[];
      try { recipients = validateNoticeRecipients(batchMode === "student" ? [selectedNoticeStudentId] : selectedNoticeStudentIds, eligible); }
      catch { setMessage("Select students from the chosen class."); return; }
      const existingNotice = getNoticeForPeriod(classId, periodId, structureId);
      
      // Do not change a selected student's already-issued checklist or fee notice.
      // This avoids preview/ledger disagreement and preserves receipt history.
      const wanted = new Set(recipients);
      const hasIssuedRecords = freshInvoices.some(row => wanted.has(row.studentId) &&
        id(row.classId) === classId &&
        id(row.academicStructureId) === structureId && id(row.academicPeriodId) === periodId &&
        row.status !== "void" && row.status !== "cancelled");
      if (hasIssuedRecords && !clearingNotice) {
        setMessage("One or more selected students already have issued records. Select unissued students; existing invoices and receipts are protected."); return;
      }
      if (clearingNotice && hasIssuedRecords && !window.confirm("Clear configured fees and requirements? Existing issued invoices and payments will remain in Fee Tracking.")) return;
      if (recipients.length > 1 && !window.confirm(`Apply these fees and requirements to ${recipients.length} selected students? Their existing notice overrides will be replaced.`)) return;
      try {
        writeLockRef.current = true; loadSequenceRef.current++; setBusy(true);
        const latest = (await readRows<FeeStructure>("feeStructures")).filter(row => isTenant(row, scope));
        const stored = latest.filter(row => id(row.classId) === classId && id(row.academicPeriodId) === periodId && id(row.academicStructureId) === structureId)
          .sort((a,b) => Number((b.items||[]).some(item=>isNoticeMeta(item)&&item.name===NOTICE_MARKER))-Number((a.items||[]).some(item=>isNoticeMeta(item)&&item.name===NOTICE_MARKER)) || (b.updatedAt||0)-(a.updatedAt||0))[0];
        if (existingNotice && (!stored || stored.id !== existingNotice.id || stored.updatedAt !== existingNotice.updatedAt || stored.version !== existingNotice.version)) throw Error("This notice changed on another device.");
        const payload: StudentNoticeOverride = {
          currencyCode, notice: id(noticeNote).slice(0, 1000), dueDate: id(dueDate),
          fees: validFees.map(row => ({ ...row, itemKey: row.itemKey || makeKey() })),
          requirements: validReqs.map(row => ({ ...row, itemKey: row.itemKey || makeKey() })),
        };
        const updatedItems = replaceSelectedNoticeOverrides<FeeStructureItem>(stored?.items || [], recipients, eligible, studentId => ({
          kind: "notice_meta", name: `${STUDENT_NOTICE_MARKER}${studentId}`, amount: 0, description: JSON.stringify(payload),
        }));
        const saved = stored
          ? await updateLocal("feeStructures", stored.id, { items: updatedItems }, {...scope,version:stored.version,updatedAt:stored.updatedAt,isDeleted:stored.isDeleted})
          : await createLocal("feeStructures", {...scope, classId, academicStructureId:structureId,academicPeriodId:periodId,items:updatedItems} as FeeStructure);
        if (!saved) throw Error("Unable to save the student notice.");
        setAppliedClassIds([]); setOpenedNoticeClass(true); setEditorOpen(false);
        await load(true);
        setMessage(`Notice saved for ${recipients.length} selected student(s). Other students retain their existing notices.`);
      } catch (error) {
        console.error("Selected notice save failed", error);
        setMessage(financeActionMessage(error));
        await load(true);
      } finally { writeLockRef.current = false; setBusy(false); }
      return;
    }
    // Prevent hidden repricing of students who already received invoices.
    const blocked = targetIds.filter(cid => freshInvoices.some(inv =>
      id(inv.classId) === cid && id(inv.academicStructureId) === structureId && id(inv.academicPeriodId) === periodId &&
      !readStudentNotice(getNoticeForPeriod(cid,periodId,structureId),inv.studentId) && inv.status !== "void" && inv.status !== "cancelled" &&
      (Math.abs(money(inv.total) - nextTotal) > 0.005 || Boolean(inv.currencyCode && inv.currencyCode !== currencyCode))
    ));
    if (blocked.length && clearingNotice && !window.confirm("Clear configured fees and requirements? Existing issued invoices and payments will remain in Fee Tracking.")) return;
    if (blocked.length && !clearingNotice) {
      setMessage(`Cannot overwrite billed amounts or currencies for ${blocked.map(classLabel).join(", ")}. Existing invoices and payments are protected. Select unaffected classes or review those invoices first.`);
      return;
    }
    if (targetIds.length > 1 && !window.confirm(`Apply the same fees and materials to ${targetIds.length} classes: ${targetIds.map(classLabel).join(", ")}? Existing invoices and payments will not be changed.`)) return;
    try {
      writeLockRef.current = true;
      loadSequenceRef.current++;
      setBusy(true);
      let completed: string[] = [];
      // Fetch before writing, to avoid duplicating a notice if another device
      // created one since this workspace was opened.
      const latestNotices = (await readRows<FeeStructure>("feeStructures")).filter(row => isTenant(row, scope));
      for (const cid of targetIds) {
        const candidates = latestNotices.filter(row => id(row.classId) === cid && id(row.academicStructureId) === structureId && id(row.academicPeriodId) === periodId)
          .sort((a, b) => Number((b.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER)) - Number((a.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER)) || (b.updatedAt || 0) - (a.updatedAt || 0));
        const existing = candidates[0];
        const items: FeeStructureItem[] = [
          // Preserve student overrides when updating the shared class notice.
          ...(existing?.items || []).filter(item => item.kind === "notice_meta" && item.name?.startsWith(STUDENT_NOTICE_MARKER)),
          { kind: "notice_meta", name: NOTICE_MARKER, amount: 0, instructions: id(noticeNote).slice(0, 1000), dueDate: id(dueDate), description: currencyCode },
          ...validFees.map(line => ({ ...line, itemKey: line.itemKey || makeKey() })),
          ...validReqs.map(line => ({ ...line, itemKey: line.itemKey || makeKey() })),
        ];
        if (existing) await updateLocal("feeStructures", existing.id, { items });
        else await createLocal("feeStructures", { ...scope, classId: cid, academicStructureId: structureId, academicPeriodId: periodId, items } as FeeStructure);
        completed.push(cid);
      }
      setAppliedClassIds(completed);
      setClassId(completed[0] || classId);
      setOpenedNoticeClass(true);
      setEditorOpen(false);
      await load(true);
      setMessage(`Notice saved for ${completed.length} ${completed.length === 1 ? "class" : "classes"}: ${completed.map(classLabel).join(", ")}. You can preview, print, or issue student records.`);
    } catch (error) {
      console.error("Unable to save class batch", error);
      await load(true);
      setMessage("Some class notices may have saved. Reopen and verify the targeted classes before retrying; existing records were not deleted.");
    } finally { writeLockRef.current = false; setBusy(false); }
  };

  const issueInvoices = async (onlyStudentId = "", selectedIds?: readonly string[]) => {
    if (writeLockRef.current || !scope || !structureId || !periodId || !requireScope()) return;
    if (selectedIds) {
      try { validateNoticeRecipients(selectedIds, studentsForClass(classId).map(student => student.id)); }
      catch { setMessage("Select valid students from this class."); return; }
    }
    const wanted = selectedIds ? new Set(selectedIds) : null;
    // Never carry a previous class-batch selection into a different class.
    const classIds = [...new Set(!onlyStudentId && !selectedIds && section === "notices" && appliedClassIds.includes(classId) && appliedClassIds.length
      ? appliedClassIds : [classId])].filter(Boolean);
    const jobs = classIds.flatMap(cid => studentsForClass(cid).map(student => ({ cid, student })))
      .filter(({ student }) => wanted ? wanted.has(student.id) : !onlyStudentId || student.id === onlyStudentId)
      .filter(({cid,student}) => hasStudentNotice(getNoticeForClass(cid),student.id));
    if (!jobs.length) { setMessage("No prepared notices for the selected students."); return; }
    if (!window.confirm(`Create missing student invoices and material checklists for ${jobs.length} students across ${classIds.length} class(es)? Existing invoices and payments will be kept.`)) return;

    // Synchronous ref lock prevents a second click or a competing write while
    // React is scheduling the busy-state render.
    writeLockRef.current = true;
    loadSequenceRef.current++;
    setBusy(true);
    setIssueProgress({ done: 0, total: jobs.length, created: 0 });
    let processed = 0;
    let created = 0;
    let addedItems = 0;
    try {
      // Read authoritative local rows ONCE. Do not use possibly stale React
      // notice state or rebuild all student lists after each invoice write.
      const [allInvoices, allItems, latestNotices] = await Promise.all([
        readRows<StudentFeeInvoice>("studentFeeInvoices"),
        readRows<StudentFeeInvoiceItem>("studentFeeInvoiceItems"),
        readRows<FeeStructure>("feeStructures"),
      ]);
      const activeInvoices = allInvoices.filter(row => isTenant(row, scope) && row.status !== "void" && row.status !== "cancelled");
      const activeItems = allItems.filter(row => isTenant(row, scope));
      const currentNotices = latestNotices.filter(row => isTenant(row, scope));
      const classNotices = new Map<string, FeeStructure>();
      for (const cid of classIds) {
        const noticeForClass = currentNotices
          .filter(row => id(row.classId) === cid && id(row.academicStructureId) === structureId && id(row.academicPeriodId) === periodId)
          .sort((a, b) =>
            Number((b.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER)) -
            Number((a.items || []).some(item => isNoticeMeta(item) && item.name === NOTICE_MARKER)) ||
            (b.updatedAt || 0) - (a.updatedAt || 0))[0];
        if (noticeForClass) classNotices.set(cid, noticeForClass);
      }
      const missing = [...new Set(jobs.filter(({cid,student})=>!hasStudentNotice(classNotices.get(cid),student.id)).map(({cid})=>cid))];
      if (missing.length) {
        setMessage(`Save notices for ${missing.map(classLabel).join(", ")} before issuing records.`);
        return;
      }

      const invoiceKey = (studentId: string, cid: string) => `${studentId}:${cid}:${structureId}:${periodId}`;
      const invoiceByKey = new Map<string, StudentFeeInvoice>();
      const invoiceKeysWithDuplicates = new Set<string>();
      for (const invoice of activeInvoices) {
        if (id(invoice.academicStructureId) !== structureId || id(invoice.academicPeriodId) !== periodId) continue;
        const key = invoiceKey(invoice.studentId, id(invoice.classId));
        if (invoiceByKey.has(key)) invoiceKeysWithDuplicates.add(key);
        else invoiceByKey.set(key, invoice);
      }
      const duplicatesInJobs = jobs.filter(({ cid, student }) => invoiceKeysWithDuplicates.has(invoiceKey(student.id, cid)));
      if (duplicatesInJobs.length) {
        setMessage("Multiple active invoices already exist for a selected student and term. Resolve those records before issuing again; no changes were made.");
        return;
      }
      const itemsByInvoice = new Map<string, StudentFeeInvoiceItem[]>();
      for (const item of activeItems) {
        const rows = itemsByInvoice.get(item.invoiceId) || [];
        rows.push(item);
        itemsByInvoice.set(item.invoiceId, rows);
      }

      // Validate every target before writing anything. Existing invoices and
      // payments must never be repriced or automatically replaced.
      for (const { cid, student } of jobs) {
        const invoice = invoiceByKey.get(invoiceKey(student.id, cid));
        if (!invoice) continue;
        const noticeForClass = classNotices.get(cid)!;
        const meta = (noticeForClass.items || []).find(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
        const override = readStudentNotice(noticeForClass, student.id);
        const code = override?.currencyCode || id(meta?.description) || preferredCurrency;
        if (invoice.currencyCode && invoice.currencyCode !== code) {
          setMessage(`Currency conflict for ${classLabel(cid)} (${titleCase(student.fullName)}). Existing invoices are preserved.`);
          return;
        }
      }

      for (const { cid, student } of jobs) {
        const noticeForClass = classNotices.get(cid)!;
        const meta = (noticeForClass.items || []).find(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
        const override = readStudentNotice(noticeForClass, student.id);
        const contents = override
          ? [...override.fees, ...override.requirements]
          : (noticeForClass.items || []).filter(item => !isNoticeMeta(item));
        const code = override?.currencyCode || id(meta?.description) || preferredCurrency;
        const payable = money(contents.filter(item => !isRequirement(item) && !isNoticeMeta(item))
          .reduce((total, line) => total + money(line.amount), 0));
        const key = invoiceKey(student.id, cid);
        let invoice = invoiceByKey.get(key);
        const alreadyIssued = Boolean(invoice);
        if (!invoice) {
          const invoiceNumber = `EFE-${id(selectedPeriod?.name).replace(/\W/g, "").slice(0, 5).toUpperCase() || "TERM"}-${student.id.slice(0, 8)}-${Date.now().toString(36).slice(-5)}-${Math.random().toString(36).slice(2, 5)}`;
          invoice = await createLocal("studentFeeInvoices", {
            ...scope, studentId: student.id, classId: cid,
            academicStructureId: structureId, academicPeriodId: periodId,
            invoiceNumber, currencyCode: code,
            subtotal: payable, total: payable, amountPaid: 0,
            balance: payable, status: "issued", issueDate: today(),
          } as StudentFeeInvoice) as StudentFeeInvoice;
          if (!invoice?.id) throw new Error(`The invoice for ${student.fullName} could not be verified after saving.`);
          invoiceByKey.set(key, invoice);
          created++;
        }
        const existing = itemsByInvoice.get(invoice.id) || [];
        for (let index = 0; index < contents.length; index++) {
          const item = contents[index];
          if (!item || isNoticeMeta(item) || (alreadyIssued && !isRequirement(item))) continue;
          const sourceKey = item.itemKey || `${noticeForClass.id}:${index}`;
          const found = existing.some(row => row.feeStructureId === noticeForClass.id &&
            (parseRequirement(row.description)?.sourceKey === sourceKey ||
              (!isRequirement(item) && row.name === item.name && money(row.amount) === money(item.amount))));
          if (found) continue;
          const description = isRequirement(item)
            ? serializeRequirement({ sourceKey, unit: id(item.unit) || "pcs", required: item.required !== false,
                instructions: item.instructions, received: 0, events: [] })
            : undefined;
          const saved = await createLocal("studentFeeInvoiceItems", {
            ...scope, invoiceId: invoice.id, feeStructureId: noticeForClass.id,
            currencyCode: code, name: item.name, description,
            quantity: isRequirement(item) ? Math.max(1, Number(item.quantity) || 1) : 1,
            unitAmount: isRequirement(item) ? 0 : money(item.amount),
            amount: isRequirement(item) ? 0 : money(item.amount),
            required: item.required !== false, order: index + 1,
          } as StudentFeeInvoiceItem) as StudentFeeInvoiceItem;
          if (!saved?.id) throw new Error(`Could not verify the saved item for ${student.fullName}.`);
          existing.push(saved);
          addedItems++;
        }
        itemsByInvoice.set(invoice.id, existing);
        processed++;
        // Allow a real render between batches. Large classes no longer freeze
        // the browser while updating hundreds of Dexie objects.
        if (processed % 8 === 0 || processed === jobs.length) {
          setIssueProgress({ done: processed, total: jobs.length, created });
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
      }
      await load(true);
      setMessage(`Prepared ${processed} student records across ${classIds.length} classes: ${created} new invoices and ${addedItems} new line items. Existing payments were preserved.`);
    } catch (error) {
      console.error("Term notice issuance failed", error);
      // Successful records remain intact. The operation is idempotent on retry
      // for the same device; we must not erase any existing payments or invoices.
      setMessage(`Issuance stopped after ${processed} of ${jobs.length} students. Saved records remain in place. Reopen Finance, verify the records and retry the missing ones. ${error instanceof Error ? error.message.slice(0, 140) : ""}`);
      await load(true);
    } finally {
      writeLockRef.current = false;
      setIssueProgress(null);
      setBusy(false);
    }
  };
  const receiveItem = async () => {
    if (writeLockRef.current) return;
    const item = receivedEditor;
    if (!item) return;
    if (!scope || !isTenant(item, scope) || !scopedInvoices.some(inv => inv.id === item.invoiceId && inv.studentId === trackingStudentId)) { setMessage("Student or branch changed. Reopen the item."); return; }
    if (item.amount !== 0 || (item.unitAmount !== undefined && item.unitAmount !== 0)) { setMessage("This item has a monetary amount and needs review."); return; }
    try {
      writeLockRef.current = true;
      loadSequenceRef.current++;
      setBusy(true);
      const currentInvoice = (await readRows<StudentFeeInvoice>("studentFeeInvoices")).find(r => r.id === item.invoiceId && isTenant(r, scope));
      if (!currentInvoice || isCancelledInvoice(currentInvoice)) throw Error("This issued record was deleted.");
      const description = appendRequirementReceipt(item.description, Number(item.quantity), Number(receiveQty), new Date().toISOString(), receiveNote);
      const saved = await updateLocal("studentFeeInvoiceItems", item.id, { description }, {
        accountId: scope.accountId, schoolId: scope.schoolId, branchId: scope.branchId,
        invoiceId: item.invoiceId, description: item.description, quantity: item.quantity, amount: item.amount, unitAmount: item.unitAmount,
        version: item.version, updatedAt: item.updatedAt, isDeleted: item.isDeleted,
      });
      if (!saved) throw Error("Workspace changed before receipt confirmation.");
      setReceivedEditor(null); setReceiveQty("1"); setReceiveNote(""); await load(true);
      setMessage("Item receipt recorded.");
    } catch (e) { console.error(e); setReceivedEditor(null); await load(true); setMessage(e instanceof Error ? e.message : "Could not record item receipt."); }
    finally { writeLockRef.current = false; setBusy(false); }
  };
  const recordPayment = async () => {
    if (writeLockRef.current) return;
    if (!scope || !paymentStudent) return;
    const invoice = invoicesByStudent.get(paymentStudent.id);
    const row = studentRow(paymentStudent);
    if (!invoice || !row.ledger) { setMessage(row.reviewReason || "Issue this student's invoice before recording a payment."); return; }
    const amount = feeCents(payAmount);
    if (!amount || Math.abs(Number(payAmount)*100-amount)>0.000001 || amount > Math.round(row.balance*100)) {
      setMessage(`Enter an amount between ${formatFinanceMoney(0.01,row.currencyCode)} and ${formatFinanceMoney(row.balance,row.currencyCode)}.`); return;
    }
    let attemptedReceipt=false;
    try {
      writeLockRef.current = true;
      loadSequenceRef.current++;
      setBusy(true);
      const [freshInvoices,freshPayments]=await Promise.all([readRows<StudentFeeInvoice>("studentFeeInvoices"),readRows<StudentFeePayment>("studentFeePayments")]);
      const selection=selectStudentTermInvoice(freshInvoices.filter(r=>isTenant(r,scope)),paymentStudent.id,classId,structureId,periodId);
      if(selection.state!=="ready"||selection.invoice.id!==invoice.id)throw Error("The selected invoice changed. Reopen it to record payment.");
      const current=selection.invoice;
      const ledger=projectFeeLedger(current,freshPayments.filter(r=>isTenant(r,scope)),row.currencyCode);
      if(ledger.state!=="ready"||current.version!==invoice.version||current.updatedAt!==invoice.updatedAt||ledger.paid!==row.paid||ledger.billed!==row.billed||ledger.currencyCode!==row.currencyCode)
        throw Error("The student’s invoice or receipts changed. Reopen the payment form.");
      if(amount>Math.round(ledger.balance*100))throw Error("The payment exceeds the current outstanding balance.");
      const receiptData={ ...scope,receiptNumber:`RCPT-${(globalThis.crypto?.randomUUID?.()||createFallbackUuid()).replace(/-/g,"").slice(0,12).toUpperCase()}`, invoiceId:invoice.id,studentId:paymentStudent.id,currencyCode:ledger.currencyCode,amount:amount/100,method:payMethod,status:"paid",date:today(),paidAt:new Date().toISOString(),referenceNumber:id(payReference)||undefined };
      if(!await recordFeePaymentAtomic(scope,current,receiptData,ledger.paid,ledger.billed)){
      attemptedReceipt=true;
      const receipt=await createLocal("studentFeePayments",receiptData);
      if(!receipt)throw Error("Receipt confirmation unavailable.");
      const settled=(Math.round(ledger.paid*100)+amount)/100, balance=money(Math.max(0,ledger.billed-settled));
      const saved=await updateLocal("studentFeeInvoices",invoice.id,{amountPaid:settled,balance,status:balance===0?"paid":"part_paid",paidAt:balance===0?today():undefined},{
        accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId,studentId:paymentStudent.id,
        version:current.version,updatedAt:current.updatedAt,isDeleted:current.isDeleted,status:current.status,amountPaid:current.amountPaid,
      });
      if(!saved)throw Error("Invoice update confirmation unavailable.");
      }
      setPaymentStudent(null); setPayAmount(""); setPayReference(""); await load(true); setMessage("Payment recorded.");
    } catch (e) { console.error(e); setPaymentStudent(null); await load(true);
      setMessage(attemptedReceipt?"Payment may have been recorded. Check payment history and invoice balance before retrying.":e instanceof Error?e.message:"Could not prepare payment."); }
    finally { writeLockRef.current = false; setBusy(false); }
  };

  const deletePaymentHistoryEntry = async (payment: StudentFeePayment) => {
    if (!scope || !isTenant(payment, scope) || writeLockRef.current || busy ||
        !studentRows.some(row=>row.student.id===paymentHistoryStudentId && row.ledger && row.invoice?.id===payment.invoiceId && payment.studentId===row.student.id)) return;
    if (!window.confirm("Delete this payment record? The invoice balance will be updated. This does not refund money.")) return;
    const reason=window.prompt("Reason for deleting this payment (required):")?.trim().slice(0,300);
    if(!reason)return;
    writeLockRef.current = true; loadSequenceRef.current++; setBusy(true);
    try {
      await deleteFeePayment(scope, payment.id,reason);
      await load(true);
      setMessage("Payment deleted.");
    } catch (error) { await load(true); setMessage(financeActionMessage(error)); }
    finally { writeLockRef.current = false; setBusy(false); }
  };
  const groupScopeKey = JSON.stringify([accountId, schoolId, branchId, structureId, periodId, classId]);
  const openGroupAction = (action: "issue" | "preview" | "cancel" | "delete-overrides") => {
    setGroupActionIds([]); setGroupActionScope(groupScopeKey); setGroupAction(action);
  };
  const runGroupAction = () => {
    if (groupActionScope !== groupScopeKey) { setGroupAction(null); setMessage("The selected class or period changed. Select students again."); return; }
    let recipients: string[];
    try { recipients = validateNoticeRecipients(groupActionIds, targetStudents.map(student => student.id)); }
    catch { setMessage("Select students from this class."); return; }
    const action = groupAction; setGroupAction(null);
    if (action === "cancel") { void cancelIssuedRecords(recipients); return; }
    if (action!=="preview" && !notice) { setMessage("No prepared notices for these students."); return; }
    if (action === "delete-overrides") { void deleteNotice(recipients); return; }
    if (action === "issue") void issueInvoices("", recipients);
    else if (action === "preview") {
      setPreviewSelectedIds(recipients); setPreviewSelectedScope(groupScopeKey);
      setPreviewVisibleCount(8); setPreviewMode("selected_students");
    }
  };
  const dedicatedScopeKey = JSON.stringify([groupScopeKey,nextPeriod?.id,authenticated,ready]);
  const dedicatedScopeRef=useRef(dedicatedScopeKey);dedicatedScopeRef.current=dedicatedScopeKey;
  const openDedicatedNotice = (studentId:string, records:FinancePreviewRow[], guard:()=>void) => {
    guard();
    if(dedicatedScopeRef.current!==dedicatedScopeKey||!scope||!authenticated||!ready||!nextPeriod||!targetStudents.some(s=>s.id===studentId))throw Error("Workspace changed or upcoming period is unavailable.");
    if(!hasStudentNotice(getNoticeForClass(classId),studentId)||!hasStudentNotice(getNoticeForPeriod(classId,nextPeriod.id,id(nextPeriod.academicStructureId)),studentId))throw Error("Prepare this student’s current and upcoming notices before previewing.");
    const projection=projectDedicatedNotice({...scope,classId,studentId,academicPeriodId:nextPeriod.id},records.flatMap(r=>r.tableName==='studentRequirements'?[r.row]:[]),records.flatMap(r=>r.tableName==='studentRequirementReceipts'?[r.row]:[]));
    if(!window.confirm("Preview dedicated upcoming requirements instead of legacy supplies? Fee balances and issued records will not change."))return;
    const summary=`PREVIEW (${new Date().toISOString()}) — dedicated supplies only; legacy supplies excluded. ${projection.lines.length} outstanding, ${projection.fulfilled} fulfilled, ${projection.inactive} waived or cancelled.`;
    setDedicatedNoticeJob({classId,studentId,dedicated:{scopeKey:dedicatedScopeKey,nextPeriodId:nextPeriod.id,lines:projection.lines,summary,guard}});
    setDedicatedOpen(false);setPreviewVisibleCount(8);setPreviewMode("dedicated");
  };
  const previewJobs: NoticeJob[] = previewMode === "dedicated" ? (dedicatedNoticeJob?.dedicated?.scopeKey===dedicatedScopeKey?[dedicatedNoticeJob]:[])
    : previewMode === "selected_students" ? (previewSelectedScope === groupScopeKey ? previewableStudents.filter(student => previewSelectedIds.includes(student.id)).map(student => ({ classId, studentId: student.id })) : [])
    : previewMode === "classes" ? (appliedClassIds.length ? appliedClassIds : [classId]).map(cid => ({ classId: cid }))
    : previewMode === "all_students" ? (appliedClassIds.length ? appliedClassIds : [classId]).flatMap(cid => studentsForClass(cid).filter(student=>canPreviewNotice(cid,student.id)).map(student => ({ classId: cid, studentId: student.id })))
    : previewMode === "batch" ? previewableStudents.map(student => ({ classId, studentId: student.id }))
    : previewMode === "student" ? [{ classId, studentId: previewStudentId }]
    : [{ classId }];
  const openRegisterPreview = (cid: string, studentId: string) => {
    if (!structureId || !periodId || !studentsForClass(cid).some(student => student.id === studentId) ||
        !canPreviewNotice(cid,studentId)) {
      setMessage("No notice or issued invoice is available for this student."); return;
    }
    setClassId(cid);
    setPreviewStudentId(studentId);
    setPreviewVisibleCount(8);
    setPreviewMode("student");
  };
  const openPreview = (kind: NonNullable<typeof previewMode>, studentId = "") => {
    const ids = (kind === "classes" || kind === "all_students") && appliedClassIds.length ? appliedClassIds : [classId];
    if ((kind === "class" || kind === "classes") && ids.some(cid => !canPreviewNotice(cid))) { setMessage("No class notice has been prepared."); return; }
    if (kind === "student" && !canPreviewNotice(classId,studentId)) { setMessage("No notice has been prepared for this student."); return; }
    if ((kind === "batch" || kind === "all_students") && !ids.some(cid => studentsForClass(cid).some(student=>canPreviewNotice(cid,student.id)))) {
      setMessage("No student notices have been prepared."); return;
    }
    setPreviewStudentId(studentId);
    setPreviewVisibleCount(8);
    setPreviewMode(kind);
  };
  const renderDocument = (job: NoticeJob, key: string) => {
    if(job.dedicated){try{job.dedicated.guard();}catch{return null;}if(job.dedicated.scopeKey!==dedicatedScopeKey || job.dedicated.nextPeriodId!==nextPeriod?.id || !targetStudents.some(s=>s.id===job.studentId))return null;}
    if (!canPreviewNotice(job.classId,job.studentId)) return null;
    const documentNotice = getNoticeForClass(job.classId);
    const personalNotice = job.studentId ? readStudentNotice(documentNotice, job.studentId) : null;
    const documentItems = documentNotice?.items || [];
    const documentFees = personalNotice?.fees || documentItems.filter(item => !isRequirement(item) && !isNoticeMeta(item));
    const documentRequirements = personalNotice?.requirements || documentItems.filter(isRequirement);
    const meta = documentItems.find(item => isNoticeMeta(item) && item.name === NOTICE_MARKER);
    const documentCurrency = personalNotice?.currencyCode || id(meta?.description) || preferredCurrency;
    const student = job.studentId ? students.find(row => row.id === job.studentId) : undefined;
    if(job.studentId&&!student)return null;
    const currentSelection=student?selectStudentTermInvoice(allInvoicesByStudent.get(student.id)||[],student.id,job.classId,structureId,periodId):undefined;
    const currentInvoice=currentSelection?.state==="ready"?currentSelection.invoice:undefined;
    const currentLedger=currentInvoice?projectFeeLedger(currentInvoice,paymentsByInvoice.get(currentInvoice.id)||[],documentCurrency):undefined;
    const currentBalanceReason=currentSelection?.state==="review"?currentSelection.reason:currentLedger?.state==="review"?currentLedger.reason:
      currentSelection?.state==="none"?currentSelection.reason:undefined;
    const nextCid=upcomingClassFor(job.classId,job.studentId);
    const nextNotice=nextPeriod&&nextCid?getNoticeForPeriod(nextCid,nextPeriod.id,id(nextPeriod.academicStructureId)):undefined;
    const nextItems=nextNotice?.items||[];
    const nextPersonalNotice=job.studentId?readStudentNotice(nextNotice,job.studentId):null;
    const nextPrepared=job.studentId?hasStudentNotice(nextNotice,job.studentId):hasClassNotice(nextNotice);
    const nextMeta=nextItems.find(item=>isNoticeMeta(item)&&item.name===NOTICE_MARKER);
    const nextNoticeCurrency=nextPersonalNotice?.currencyCode||id(nextMeta?.description)||preferredCurrency;
    const nextSelection=student&&nextPeriod&&nextCid?
      selectStudentTermInvoice(allInvoicesByStudent.get(student.id)||[],student.id,nextCid,id(nextPeriod.academicStructureId),nextPeriod.id):undefined;
    const nextInvoice=nextSelection?.state==="ready"?nextSelection.invoice:undefined;
    const nextLedger=nextInvoice?projectFeeLedger(nextInvoice,paymentsByInvoice.get(nextInvoice.id)||[],nextNoticeCurrency):undefined;
    let nextReviewReason=nextPeriod&&!nextCid?"Upcoming class enrollment needs review.":
      nextSelection?.state==="review"?nextSelection.reason:nextLedger?.state==="review"?nextLedger.reason:undefined;
    const issuedItems=nextInvoice?invoiceItems.filter(item=>item.invoiceId===nextInvoice.id):[];
    const plannedFees=nextPrepared?(nextPersonalNotice?.fees||nextItems.filter(item=>!isRequirement(item)&&!isNoticeMeta(item))):[];
    const plannedRequirements=nextPrepared?(nextPersonalNotice?.requirements||nextItems.filter(isRequirement)):[];
    const explicitlyEmpty=nextPrepared && plannedFees.length===0 && plannedRequirements.length===0;
    const feeLines=nextInvoice?issuedItems.filter(item=>!parseRequirement(item.description)):plannedFees;
    if(!nextReviewReason && feeLines.some(item=>feeCents(item.amount)===undefined))
      nextReviewReason="A next-term fee has an invalid amount.";
    if(!nextReviewReason && nextLedger?.state==="ready" && issuedItems.some(item=>item.currencyCode&&normalizeFeeCurrency(item.currencyCode)!==nextLedger.currencyCode))
      nextReviewReason="An invoice item has a different currency.";
    // Issued invoice lines and total supersede mutable fee plans.
    const nextFees=explicitlyEmpty?[]:nextInvoice?issuedItems.filter(item=>!parseRequirement(item.description)).flatMap(item=>{
      const amount=feeCents(item.amount);
      return amount===undefined?[]:[{name:item.name,amount:amount/100,itemKey:item.id,kind:"fee" as const}];
    }):plannedFees;
    const nextRequirements=job.dedicated?.lines??(explicitlyEmpty?[]:nextInvoice?
      issuedItems.flatMap(item=>{const state=parseRequirement(item.description);return state?[{name:item.name,quantity:item.quantity,unit:state.unit,
        instructions:state.instructions,required:state.required,amount:0,kind:"requirement" as const}]:[];}):
      nextPrepared?(nextPersonalNotice?.requirements||nextItems.filter(isRequirement)):[]);
    return <TermNoticePrintTemplate
      key={key}
      schoolName={id(activeSchool?.name) || "School"}
      branchName={id(activeBranch?.name)}
      schoolLogo={resolvedSchoolLogo}
      schoolMotto={id((activeSchool as any)?.motto)}
      schoolAddress={id((activeBranch as any)?.address || (activeSchool as any)?.address)}
      schoolPhone={id((activeBranch as any)?.phone || (activeSchool as any)?.phone)}
      primaryColor={id(settings?.primaryColor) || "#1e4f83"}
      academicStructure={selectedStructure?.name || "Academic Structure"}
      academicPeriod={selectedPeriod?.name || "Academic Period"}
      nextAcademicPeriod={nextPeriod?.name}
      nextAcademicStructure={nextStructureName}
      nextPeriodConfigured={Boolean(nextPrepared||nextInvoice||nextReviewReason)}
      nextClassName={nextCid?classLabel(nextCid):undefined}
      nextFeesPrepared={nextPrepared}
      nextConfigurationEmpty={explicitlyEmpty}
      nextInvoiceNumber={nextInvoice?.invoiceNumber}
      nextInvoiceTotal={nextLedger?.state==="ready"?nextLedger.billed:undefined}
      nextInvoicePaid={nextLedger?.state==="ready"?nextLedger.paid:undefined}
      nextInvoiceBalance={nextLedger?.state==="ready"?nextLedger.balance:undefined}
      nextReviewReason={nextReviewReason}
      nextFees={nextFees}
      nextRequirements={nextRequirements}
      nextCurrencyCode={nextLedger?.currencyCode||nextNoticeCurrency}
       nextDueDate={nextInvoice?.dueDate||(nextPrepared?(nextPersonalNotice?nextPersonalNotice.dueDate:nextMeta?.dueDate):undefined)}
      nextNotice={job.dedicated ? [job.dedicated.summary, nextPrepared?(nextPersonalNotice?nextPersonalNotice.notice:nextMeta?.instructions):undefined].filter(Boolean).join("\n") : (nextPrepared?(nextPersonalNotice?nextPersonalNotice.notice:nextMeta?.instructions):undefined)}
      className={classLabel(job.classId)}
      studentName={student ? titleCase(student.fullName) : undefined}
      admissionNumber={student?.admissionNumber}
      studentId={student?.id}
      nextInvoiceId={nextInvoice?.id}
      fees={documentFees}
      requirements={documentRequirements}
       dueDate={personalNotice ? personalNotice.dueDate : meta?.dueDate}
      notice={personalNotice ? personalNotice.notice : meta?.instructions}
      studentBalance={currentLedger?.state==="ready"?currentLedger.balance:undefined}
      currentInvoiceNumber={currentInvoice?.invoiceNumber}
      currentBalanceReason={currentBalanceReason}
      currencyCode={currentLedger?.currencyCode||documentCurrency}
      issuedOn={today()}
    />;
  };
  const printNotice = (jobs: NoticeJob[]) => {
    if (!jobs.length) { setMessage("No notices selected for printing."); return; }
    try { for(const job of jobs)if(job.dedicated){job.dedicated.guard();if(job.dedicated.scopeKey!==dedicatedScopeKey||!nextPeriod||job.dedicated.nextPeriodId!==nextPeriod.id||!targetStudents.some(s=>s.id===job.studentId)||!hasStudentNotice(getNoticeForPeriod(job.classId,nextPeriod.id,id(nextPeriod.academicStructureId)),job.studentId||""))throw Error("Workspace or notice changed. Reopen the dedicated preview.");} } catch(e){setMessage(e instanceof Error?e.message:"Preview unavailable.");setPreviewMode(null);return;}
    const missingClasses = [...new Set(jobs.filter(job=>!canPreviewNotice(job.classId,job.studentId)).map(job=>job.classId))];
    if (missingClasses.length) {
      setMessage(`Save the notice for ${missingClasses.map(classLabel).join(", ")} before batch printing.`);
      return;
    }
    // Print roots are attached directly to BODY. Do not print the portal scroll pane.
    flushSync(() => { setTrackingPrintRows(null); setPrintJobs(jobs); });
    window.print();
  };
  const printTrackingList = () => {
    if (!displayed.length) { setMessage("No student records match the current filters."); return; }
    const rows: TrackingPrintRow[] = displayed.map(row => ({
      studentName: titleCase(row.student.fullName),
      admissionNumber: row.student.admissionNumber || "—",
      billed: row.billed, paid: row.paid, balance: row.balance,
      currencyCode: row.currencyCode,
      ledgerAvailable: Boolean(row.ledger), reviewReason: row.reviewReason,
      expected: row.expected, expectedCurrencyCode:row.expectedCurrency,
      itemsReceived: row.items?.received,
      itemsRequired: row.items?.total,
      status: statusLabel(row),
    }));
    setTrackingPreviewRows(rows);
  };
  const printTrackingNow = () => {
    if (!trackingPreviewRows?.length) return;
    flushSync(() => { setPrintJobs([]); setTrackingPrintRows(trackingPreviewRows); });
    window.print();
  };
  const printOneFromPicker = () => {
    const studentId = individualPrintStudentId;
    if (!studentId || !studentsForClass(classId).some(student => student.id === studentId)) {
      setMessage("Choose a student from the selected class."); return;
    }
    setIndividualPrintPickerOpen(false);
    setIndividualPrintStudentId("");
    openPreview("student", studentId);
  };
  const progressive = useProgressiveScope("finance",section==="notices"?(openedNoticeClass?noticeListClassId:undefined):(openedTrackingClass?classId:undefined));
  useRegisterBranchWorkspaceToolbar("financeWorkspace", {
    add: () => section === "notices" ? openEditor() :
      openedTrackingClass ? setPayPickerOpen(true) : setMessage("Choose a class card to record a payment."),
    search: setQuery,
    filter: () => setFilterOpen(true),
    more: () => setMoreOpen(true),
    print: () => section === "tracking" ?
      (openedTrackingClass ? printTrackingList() : setMessage("Choose a class card to print fee tracking.")) :
      openedNoticeClass ? openPreview("class") : setMessage("Choose Preview beside a student to open and print their term notice."),
  });

  const schoolName = id(activeSchool?.name) || "School";
  const branchName = id(activeBranch?.name);
  const academicTitle = selectedStructure?.name || "Academic Structure";
  const periodTitle = selectedPeriod?.name || "Academic Period";
  const classTitle = selectedClass?.name || "Class";

  const field = (label: string, children: React.ReactNode) => <label className="ef-field"><span>{label}</span>{children}</label>;
  const button = (text: string, onClick: () => void, disabled = false) => <button type="button" disabled={disabled || (busy && text !== "Cancel" && text !== "Close")} onClick={onClick}>{text}</button>;

  if (restoring || branchLoading || (ready && loading)) return <section className="ef-page"><div className="ef-empty">Opening Finance…</div></section>;
  if (!authenticated || !scope) return <section className="ef-page"><div className="ef-empty">Choose an authorized branch workspace to manage its finances.</div></section>;

  if ((section==="notices"?openedNoticeClass:openedTrackingClass) && !progressive.ready) return <ScopeDownloadGate onBack={()=>{setOpenedNoticeClass(false);setOpenedTrackingClass(false);setNoticeListClassId("");setClassId("");}}/>;
  return <><section className="ef-page" style={{"--ef-primary":id(settings?.primaryColor)||"var(--primary-color,#2563eb)"} as React.CSSProperties}>
    <style>{styles}</style>
    <div className="ef-no-print">
      {issueProgress && (
        <div className="ef-issue-progress" role="status" aria-live="polite" aria-label="Issuing student records">
          <div><strong>Issuing student records</strong><span>{issueProgress.done} / {issueProgress.total} students · {issueProgress.created} new invoices</span></div>
          <progress max={Math.max(1, issueProgress.total)} value={issueProgress.done} />
          <small>Do not close this page until issuance finishes. Existing payments remain unchanged.</small>
        </div>
      )}
      {message && <div role="status" className="ef-message" onClick={() => setMessage("")}>{message} <span>×</span></div>}
      {section === "notices" && <>
        {!openedNoticeClass ? <>
          <WorkspacePickerTrail context={`${academicTitle} · ${periodTitle}`} onContext={()=>setFilterOpen(true)}/>
          <WorkspacePickerGrid label="Term notice classes">{classes.filter(row=>(!noticeListClassId||row.id===noticeListClassId)&&(!query.trim()||row.name.toLowerCase().includes(query.trim().toLowerCase()))).map(row=><WorkspacePickerCard key={row.id} kind="class" title={row.name} detail={progressive.ready?`${studentsForClass(row.id).length} student(s)`:undefined} onOpen={()=>openNoticeClass(row.id)}/>)}</WorkspacePickerGrid>
        </> : <>
        <WorkspacePickerTrail label="Selected class" back={{label:"Classes",onClick:()=>{setQuery("");setNoticeListClassId("");setOpenedNoticeClass(false);}}}
          context={`${classTitle} · ${academicTitle} · ${periodTitle}${preparedStudents.length>0&&!hasClassNotice(notice)?` · ${preparedStudents.length} individual notice(s)`:""}`}
          onContext={()=>setFilterOpen(true)}>
          {hasClassNotice(notice)&&<button type="button" className="workspace-picker-pill" disabled={busy} onClick={()=>void deleteNotice()}>Delete Class Notice</button>}
        </WorkspacePickerTrail>
        <div className="ef-grid">
          <article className="ef-panel"><header>Fees Payable <span>{fees.length} entries</span></header>{fees.length ? fees.map((item, n) => <div className="ef-line" key={n}><span>{item.name}</span><b>{formatAmount(item.amount)}</b></div>) : <div className="ef-muted">No fees configured for this class and period.</div>}<div className="ef-line total"><span>Total</span><b>{formatAmount(feesTotal)}</b></div></article>
          <article className="ef-panel"><header>Items to Bring or Purchase <span>{requirements.length} entries</span></header>{requirements.length ? requirements.map((item, n) => <div className="ef-line" key={n}><span>{item.name}{item.instructions ? <small>{item.instructions}</small> : null}</span><b>{item.quantity || 1} {item.unit || "pcs"}</b></div>) : <div className="ef-muted">No physical requirements configured.</div>}</article>
        </div>
          <section className="ef-table-card ef-notices-desktop" aria-label="Student term notices">
            <div className="ef-table-wrap">
              <table className="ef-table ef-notice-register">
                <thead><tr><th>Students ({noticeRegisterRows.length})</th><th>Admission No.</th><th>Class</th><th>Notice</th><th>Issued record (current term)</th><th>Actions</th></tr></thead>
                <tbody>{noticeRegisterRows.map(row => <tr key={row.student.id}>
                  <td><div className="ef-table-person">{studentAvatar(row.student)}<strong>{titleCase(row.student.fullName)}</strong></div></td>
                  <td>{row.student.admissionNumber || "—"}</td><td>{row.className}</td>
                  <td><span className={`ef-status ${row.prepared ? "paid" : "not_issued"}`}><i/>{row.prepared ? "Prepared" : "Not prepared"}</span></td>
                  <td><span className={`ef-status ${row.issued ? "paid" : "not_issued"}`}><i/>{row.issued ? "Issued" : "Not issued"}</span></td>
                  <td><div className="ef-row-actions">
                    {button("Preview", () => openRegisterPreview(row.cid, row.student.id), !row.previewable)}
                    {button("Edit notice", () => openEditor({classId:row.cid,studentId:row.student.id}), !row.cid || !periodId || !structureId)}
                    {button("Manage class", () => openNoticeClass(row.cid), !row.cid)}
                  </div></td>
                </tr>)}</tbody>
              </table>
            </div>
          </section>
          <div className="ef-cards ef-notices-mobile" aria-label="Student term notices">{noticeRegisterRows.map(row => <article className="ef-student" key={row.student.id}>
            <div className="ef-student-head">{studentAvatar(row.student)}
              <div className="ef-student-identity"><b>{titleCase(row.student.fullName)}</b><small>{row.student.admissionNumber || "No admission number"} · {row.className}</small></div>
            </div>
            <div className="ef-metrics"><span>Notice <b>{row.prepared ? "Prepared" : "Not prepared"}</b></span><span>Issued record <b>{row.issued ? "Issued" : "Not issued"}</b></span></div>
            <div className="ef-actions">
              {button("Preview", () => openRegisterPreview(row.cid, row.student.id), !row.previewable)}
              {button("Edit notice", () => openEditor({classId:row.cid,studentId:row.student.id}), !row.cid || !periodId || !structureId)}
              {button("Manage class", () => openNoticeClass(row.cid), !row.cid)}
            </div>
          </article>)}</div>
          {!noticeRegisterRows.length && <WorkspacePickerEmpty>No students match the selected filters.</WorkspacePickerEmpty>}
        </>}
      </>}
      {section === "tracking" && <>
        {!openedTrackingClass ? <>
          <WorkspacePickerTrail context={`${academicTitle} · ${periodTitle}`} onContext={()=>setFilterOpen(true)}/>
          <WorkspacePickerGrid label="Fee tracking classes">
            {classes.filter(row => !query.trim() || `${row.name} ${row.code || ""}`.toLowerCase().includes(query.toLowerCase().trim())).map(row => {
              const classStudents = studentsForClass(row.id);
              const currentInvoices = invoices.filter(inv =>
                id(inv.classId) === row.id &&
                id(inv.academicStructureId) === structureId &&
                id(inv.academicPeriodId) === periodId && isIssuedFeeInvoice(inv)
              );
              const issuedStudentIds = new Set(currentInvoices.map(inv => inv.studentId));
              const issuedCount = classStudents.filter(student => issuedStudentIds.has(student.id)).length;
              return <WorkspacePickerCard key={row.id} kind="class" title={row.name} detail={progressive.ready?`${classStudents.length} student(s)`:undefined} note={!progressive.ready?undefined:issuedCount?`${issuedCount} issued`:"Not issued"} status={!progressive.ready?undefined:issuedCount?"green":"orange"} onOpen={()=>openTrackingClass(row.id)}/>;
            })}
          </WorkspacePickerGrid>
          {!classes.length && <WorkspacePickerEmpty>Create classes in Setup before tracking fees.</WorkspacePickerEmpty>}
        </> : <>
          <WorkspacePickerTrail label="Selected class" back={{label:"Classes",onClick:closeTrackingClass}}
            context={`${classTitle} · ${academicTitle} · ${periodTitle}`} onContext={()=>setFilterOpen(true)}/>
        {view === "table" ? (
          <section className="ef-table-card" aria-label="Student fee records">
            <div className="ef-table-wrap">
              <table className="ef-table">
                <thead><tr>
                  <th>Students ({displayed.length})</th><th>Admission No.</th>
                  <th>Configured fees</th><th>Billed</th><th>Paid</th><th>Balance</th><th>Items Received</th><th>Status</th><th>Actions</th>
                </tr></thead>
                <tbody>{displayed.map(row => (
                  <tr key={row.student.id}>
                    <td><div className="ef-table-person">{studentAvatar(row.student)}<div><strong>{titleCase(row.student.fullName)}</strong>{row.invoice && <small className="ef-invoice-source">{row.invoice.invoiceNumber}</small>}{row.reviewReason&&<small className="ef-invoice-source">{row.reviewReason}</small>}</div></div></td>
                    <td>{row.student.admissionNumber || "—"}</td>
                    <td>{row.expected!==undefined?formatFinanceMoney(row.expected,row.expectedCurrency):"—"}</td>
                    <td>{ledgerAmount(row,"billed")}</td>
                    <td>{ledgerAmount(row,"paid")}</td>
                    <td><strong>{ledgerAmount(row,"balance")}</strong></td>
                    <td>{row.items ? `${row.items.received}/${row.items.total}` : "Not issued"}</td>
                    <td><span className={`ef-status ${row.paidStatus}`}><i />{statusLabel(row)}</span></td>
                    <td><div className="ef-row-actions">
                      {button("Payment", () => { setPaymentStudent(row.student); setPayAmount(String(row.balance || "")); }, !row.ledger || !row.balance)}
                      {button("Items", () => setTrackingForStudent(row.student.id), !row.invoice)}
                      {button("Preview", () => openPreview("student", row.student.id), !canPreviewNotice(classId,row.student.id))}
                      {row.invoice && button("Payment History", () => setPaymentHistoryStudentId(row.student.id))}
                      {row.invoice && button("Delete Issued Record", () => void cancelIssuedRecords([row.student.id]))}
                    </div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        ) : (
          <div className="ef-cards">{displayed.map(row => (
            <article key={row.student.id} className="ef-student">
              <div className="ef-student-head">
                {studentAvatar(row.student)}
                <div className="ef-student-identity"><b>{titleCase(row.student.fullName)}</b><small>{row.student.admissionNumber || "No admission number"}</small></div>
                <span className={`ef-status ${row.paidStatus}`}><i />{statusLabel(row)}</span>
              </div>
              {row.reviewReason && <small className="ef-invoice-source">{row.reviewReason}</small>}
              {row.invoice && <small className="ef-invoice-source">{row.invoice.invoiceNumber}</small>}
              <div className="ef-metrics">
                <span>Configured fees <b>{row.expected!==undefined?formatFinanceMoney(row.expected,row.expectedCurrency):"—"}</b></span>
                <span>Billed <b>{ledgerAmount(row,"billed")}</b></span>
                <span>Paid <b>{ledgerAmount(row,"paid")}</b></span>
                <span>Balance <b>{ledgerAmount(row,"balance")}</b></span>
                <span>Items <b>{row.items ? `${row.items.received}/${row.items.total}` : "—"}</b></span>
              </div>
              <div className="ef-actions">
                {button("Record Payment", () => { setPaymentStudent(row.student); setPayAmount(String(row.balance || "")); }, !row.ledger || !row.balance)}
                {button("Receive Items", () => setTrackingForStudent(row.student.id), !row.invoice)}
                {button("Preview", () => openPreview("student", row.student.id), !canPreviewNotice(classId,row.student.id))}
                      {row.invoice && button("Payment History", () => setPaymentHistoryStudentId(row.student.id))}
                      {row.invoice && button("Delete Issued Record", () => void cancelIssuedRecords([row.student.id]))}
              </div>
            </article>
          ))}</div>
        )}
        {!displayed.length && <WorkspacePickerEmpty>No students match the selected class and filters.</WorkspacePickerEmpty>}
        </>}
      </>}
    </div>
  </section>
  {canPortal && createPortal(
    <div className="ef-page ef-modal-host" style={{ "--ef-primary": id(settings?.primaryColor) || "#2563eb" } as React.CSSProperties}>
        {dedicatedOpen && dedicatedAvailable && scope && classId && periodId && <DedicatedRequirementsPreview key={JSON.stringify([scope,classId,periodId])} scope={scope} classId={classId} periodId={periodId} className={classTitle} periodName={periodTitle} students={targetStudents} requirements={requirements} onClose={()=>setDedicatedOpen(false)} onPreviewNotice={openDedicatedNotice}/>}
        {trackingStudentId && <div className="ef-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setTrackingStudentId(""); }}><section className="ef-sheet" role="dialog" aria-modal="true" aria-label="Item submissions"><header><strong>Materials Received</strong><button onClick={() => setTrackingStudentId("")}>×</button></header><p>{titleCase(students.find(s => s.id === trackingStudentId)?.fullName)}</p>{(receivedByStudent.get(trackingStudentId)?.entries || []).map(({ item, state }) => <React.Fragment key={item.id}><div className="ef-line"><span>{item.name}<small>{state.received} / {item.quantity} {state.unit} received</small></span>{button("+ Receive", () => { setReceivedEditor(item); setReceiveQty(String(Math.max(1, Number(item.quantity || 0) - state.received))); }, state.received >= Number(item.quantity || 0))}</div>{state.events.length > 0 && <details><summary>History</summary>{(() => { try { return readRequirementReceiptHistory(item.description, Number(item.quantity)).events.map((event, index) => <small key={index}>{new Date(event.at).toLocaleDateString()} · {event.quantity} {state.unit}{event.note ? ` · ${event.note}` : ""}</small>); } catch { return <small>Receipt history needs review.</small>; } })()}</details>}</React.Fragment>)}{!receivedByStudent.get(trackingStudentId)?.entries.length && <div className="ef-muted">Issue student records to enable item tracking.</div>}</section></div>}
    {payPickerOpen && <div className="ef-overlay"><section className="ef-sheet" role="dialog" aria-modal="true" aria-label="Record a student payment"><header><strong>Select Student</strong><button type="button" onClick={() => setPayPickerOpen(false)}>×</button></header>
      {field("Student", <select value={payPickerStudentId} onChange={e => setPayPickerStudentId(e.target.value)}><option value="">Choose student</option>{studentRows.filter(r => r.ledger && r.balance > 0).map(r => <option key={r.student.id} value={r.student.id}>{titleCase(r.student.fullName)}</option>)}</select>)}
      <div className="ef-actions">{button("Record Payment", () => {const row = studentRows.find(r => r.student.id === payPickerStudentId); if (!row?.ledger || row.balance<=0) return; setPaymentStudent(row.student);setPayAmount(String(row.balance));setPayPickerStudentId("");setPayPickerOpen(false);})}{button("Cancel", () => setPayPickerOpen(false))}</div>
    </section></div>}
    {editorOpen && <div className="ef-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setEditorOpen(false); }}><div role="dialog" aria-modal="true" aria-label="Edit term notice" className="ef-sheet large"><header><strong>Term Fees & Requirements</strong><button onClick={() => setEditorOpen(false)}>×</button></header><div className="ef-editor-context ef-selection">
          {field("Academic Structure", <select value={structureId} onChange={e => chooseEditorStructure(e.target.value)}><option value="">Select structure</option>{structures.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
          {field("Academic Period", <select value={periodId} onChange={e => chooseEditorPeriod(e.target.value)}><option value="">Select period</option>{visiblePeriods.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
          {field("Class", <select value={classId} onChange={e => chooseEditorClass(e.target.value)}><option value="">Select class</option>{classes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
          {field("Currency", <select value={currencyCode} onChange={e => setCurrencyCode(e.target.value)}>{FINANCE_CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}{!FINANCE_CURRENCIES.some(c=>c.code===currencyCode)&&<option value={currencyCode}>{currencyCode}</option>}</select>)}
        </div>
        <fieldset className="ef-target-scope"><legend>Apply Notice To</legend>
          <div className="ef-batch-choices">
            {([ ["single", "One class"], ["student", "Individual student"], ["students", "Selected students"], ["selected", "Selected classes"], ["organization", "Entire organization"] ] as const).map(([value, label]) =>
              <label key={value}><input type="radio" name="term-notice-target" value={value} checked={batchMode === value} onChange={() => {
                setBatchMode(value);
                setSelectedNoticeStudentIds([]);
                loadEditorDraft(structureId, periodId, classId, value === "student" ? selectedNoticeStudentId : "");
              }} />{label}</label>
            )}
          </div>
          {batchMode === "student" && field("Individual student", <select value={selectedNoticeStudentId} onChange={e => {
            const studentId = e.target.value;
            setSelectedNoticeStudentId(studentId);
            loadEditorDraft(structureId, periodId, classId, studentId);
          }}><option value="">Choose a student in {classLabel(classId)}</option>
            {targetStudents.map(student => <option key={student.id} value={student.id}>
              {titleCase(student.fullName)} · {student.admissionNumber || "No admission number"}
            </option>)}
          </select>)}
          {batchMode === "students" && <div className="ef-batch-class-grid" role="group" aria-label="Select students in class">
            {targetStudents.map(student => <label key={student.id}>
              <input type="checkbox" checked={selectedNoticeStudentIds.includes(student.id)} onChange={event => setSelectedNoticeStudentIds(previous => event.target.checked ? [...new Set([...previous, student.id])] : previous.filter(value => value !== student.id))}/>
              {titleCase(student.fullName)} · {student.admissionNumber || "—"}
            </label>)}
          </div>}
          {batchMode === "selected" && <div className="ef-batch-class-grid" role="group" aria-label="Select classes to receive notice">
            {eligibleClasses.map(row => <label key={row.id}>
              <input type="checkbox" checked={selectedClassIds.includes(row.id)} onChange={event => setSelectedClassIds(previous => event.target.checked ? [...new Set([...previous, row.id])] : previous.filter(value => value !== row.id))}/>
              {row.name}
            </label>)}
          </div>}
          {batchMode === "organization" && field("Organization", <select value={selectedOrganizationId} onChange={e => setSelectedOrganizationId(e.target.value)}>
            <option value="">Choose organization</option>{organizations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select>)}
          <p className="ef-help">{batchMode === "student" || batchMode === "students"
            ? `${batchMode === "student" ? Number(Boolean(selectedNoticeStudentId)) : selectedNoticeStudentIds.length} selected. A class notice is optional.`
            : `${editTargetClassIds.length} selected ${editTargetClassIds.length === 1 ? "class" : "classes"}${editTargetClassIds.length ? `: ${editTargetClassIds.map(classLabel).join(", ")}` : ". Select a class or organization."}. Each class gets its own term notice, and existing invoices are never silently repriced.`}</p>
        </fieldset>
        <h3>Fees Payable — {periods.find(row=>row.id===periodId)?.name || "selected period"}</h3>{feeLines.map((line, i) => <div key={line.key} className="ef-edit-row"><input aria-label="Fee name" placeholder="Tuition, ICT, Examination…" value={line.name} onChange={e => setFeeLines(rows => rows.map(r => r.key === line.key ? { ...r, name: e.target.value } : r))}/><input aria-label="Amount" type="number" min="0" step="0.01" placeholder="Amount" value={line.amount} onChange={e => setFeeLines(rows => rows.map(r => r.key === line.key ? { ...r, amount: Number(e.target.value) } : r))}/><button aria-label={`Remove fee ${i + 1}`} onClick={() => setFeeLines(rows => rows.filter(r => r.key !== line.key))}>×</button></div>)}{button("+ Fee", () => setFeeLines(rows => [...rows, { key: makeKey(), kind: "fee", name: "", amount: 0 }]))}<h3>Items to Bring / Purchase</h3>{requirementLines.map((line, i) => <div key={line.key} className="ef-item-edit"><div className="ef-edit-row"><input aria-label="Item name" placeholder="Exercise books, toiletries…" value={line.name} onChange={e => setRequirementLines(rows => rows.map(r => r.key === line.key ? { ...r, name: e.target.value } : r))}/><input aria-label="Quantity" type="number" min="1" step="1" value={line.quantity || 1} onChange={e => setRequirementLines(rows => rows.map(r => r.key === line.key ? { ...r, quantity: Number(e.target.value) } : r))}/><button aria-label={`Remove item ${i + 1}`} onClick={() => setRequirementLines(rows => rows.filter(r => r.key !== line.key))}>×</button></div><div className="ef-edit-row"><input aria-label="Unit" placeholder="Unit (pcs, rolls…)" value={line.unit || ""} onChange={e => setRequirementLines(rows => rows.map(r => r.key === line.key ? { ...r, unit: e.target.value } : r))}/><input aria-label="Instructions" placeholder="Textbook title or purchase instructions" value={line.instructions || ""} onChange={e => setRequirementLines(rows => rows.map(r => r.key === line.key ? { ...r, instructions: e.target.value } : r))}/></div><label className="ef-option"><input type="checkbox" checked={line.required !== false} onChange={e => setRequirementLines(rows => rows.map(r => r.key === line.key ? { ...r, required: e.target.checked } : r))} /> Required item</label></div>)}{button("+ Item", () => setRequirementLines(rows => [...rows, { key: makeKey(), kind: "requirement", name: "", amount: 0, quantity: 1, unit: "pcs", required: true }]))}
        {button(templatePanelOpen ? "Hide Templates" : "Templates", () => { templateReadSequence.current++; setTemplatePanelOpen(value => !value); setTemplateError(""); })}
        {templatePanelOpen && <fieldset className="ef-target-scope"><legend>Requirements Templates</legend>
          {field("Copy from saved notice", <select value={templateSourceId} onChange={event => setTemplateSourceId(event.target.value)}><option value="">Select notice</option>{reusableNotices.map(row => <option key={row.id} value={row.id}>{classLabel(id(row.classId))} · {periods.find(period => period.id === row.academicPeriodId)?.name || row.academicPeriodId} · {structures.find(structure => structure.id === row.academicStructureId)?.name || row.academicStructureId}</option>)}</select>)}
          {button("Copy Requirements", copySavedRequirements, !templateSourceId)}
          {field("Import template", <input type="file" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void importRequirementTemplate(file); }} />)}
          {field("Template name", <input value={templateName} maxLength={120} onChange={event => setTemplateName(event.target.value)}/>)}
          {button("Export Template", exportRequirementTemplate, !templateName.trim() || !requirementLines.some(line => id(line.name)))}
          {templateError && <p className="ef-help" role="alert">{templateError}</p>}
        </fieldset>}
        {field("Payment / collection instructions", <input value={noticeNote} onChange={e => setNoticeNote(e.target.value)} placeholder="Pay at school office or use account details shown on receipts" />)}
        {field("Due date (optional)", <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />)}
        <div className="ef-actions">{button(busy ? "Saving…" : "Save Notice", saveNotice, busy)}{(batchMode === "student" || batchMode === "students") && button("Delete Student Overrides", () => void deleteNotice(batchMode === "student" ? [selectedNoticeStudentId] : selectedNoticeStudentIds), !notice)}{button("Cancel", () => setEditorOpen(false))}</div><p className="ef-help">Editing an already-issued term notice does not silently change existing invoices. Review and reissue records deliberately.</p></div></div>}
    {receivedEditor && <div className="ef-overlay"><section role="dialog" aria-modal="true" className="ef-sheet"><header><strong>Receive {receivedEditor.name}</strong><button onClick={() => setReceivedEditor(null)}>×</button></header><p>Record an additional quantity received.</p>{field("Quantity", <input type="number" min="1" step="1" value={receiveQty} onChange={e => setReceiveQty(e.target.value)}/>)}{field("Optional note", <input value={receiveNote} onChange={e => setReceiveNote(e.target.value)} placeholder="Received by school office"/>)}<div className="ef-actions">{button("Save Receipt", receiveItem, busy)}{button("Cancel", () => setReceivedEditor(null))}</div></section></div>}
    {paymentHistoryStudentId && <div className="ef-overlay"><section role="dialog" aria-modal="true" className="ef-sheet">
      <header><strong>Payment History</strong><button type="button" onClick={() => setPaymentHistoryStudentId("")}>×</button></header>
      <p>{titleCase(students.find(row => row.id === paymentHistoryStudentId)?.fullName)} · {invoicesByStudent.get(paymentHistoryStudentId)?.invoiceNumber}</p>
      {studentRows.filter(row=>row.student.id===paymentHistoryStudentId && row.ledger && row.ledger.recordedPaid>row.ledger.settledReceiptTotal).map(row=><p key={row.student.id}>Additional recorded paid amount without matching receipt rows: {formatFinanceMoney(row.ledger!.recordedPaid-row.ledger!.settledReceiptTotal,row.currencyCode)}</p>)}
      {payments.filter(row => row.studentId === paymentHistoryStudentId && Boolean(row.invoiceId && invoicesByStudent.get(paymentHistoryStudentId)?.id === row.invoiceId)).map(payment =>
        <div className="ef-line" key={payment.id}>
          <span>{formatFinanceMoney(payment.amount, payment.currencyCode || invoicesByStudent.get(paymentHistoryStudentId)?.currencyCode || noticeCurrency)}<small>{payment.date} · {payment.method} · {[payment.receiptNumber,payment.referenceNumber||payment.status].filter(Boolean).join(" · ")}</small></span>
          {button("Delete", () => void deletePaymentHistoryEntry(payment), busy || !studentRows.some(row=>row.student.id===paymentHistoryStudentId && row.ledger))}
        </div>)}
      {!payments.some(row => row.studentId === paymentHistoryStudentId && Boolean(row.invoiceId && invoicesByStudent.get(paymentHistoryStudentId)?.id === row.invoiceId)) && <p>No payments recorded.</p>}
      <div className="ef-actions">{button("Close", () => setPaymentHistoryStudentId(""))}</div>
    </section></div>}
    {paymentStudent && <div className="ef-overlay"><section role="dialog" aria-modal="true" className="ef-sheet"><header><strong>Record Fee Payment</strong><button onClick={() => setPaymentStudent(null)}>×</button></header><p>{titleCase(paymentStudent.fullName)} · Balance {ledgerAmount(studentRow(paymentStudent),"balance")}</p>{field("Amount", <input type="number" min="0.01" step="0.01" value={payAmount} onChange={e => setPayAmount(e.target.value)}/>)}{field("Method", <select value={payMethod} onChange={e => setPayMethod(e.target.value as PaymentChannel)}><option value="cash">Cash</option><option value="momo">Mobile Money</option><option value="bank">Bank</option><option value="card">Card</option><option value="manual">Manual</option></select>)}{field("Reference (optional)", <input value={payReference} onChange={e => setPayReference(e.target.value)}/>)}<div className="ef-actions">{button("Save Payment", recordPayment, busy)}{button("Cancel", () => setPaymentStudent(null))}</div></section></div>}
    {filterOpen && <div className="ef-overlay"><section role="dialog" aria-modal="true" className="ef-sheet"><header><strong>Filter Students</strong><button onClick={() => setFilterOpen(false)}>×</button></header>{field("Academic Structure", <select value={structureId} onChange={e => { setStructureId(e.target.value);setPeriodId(""); }}><option value="">Choose structure</option>{structures.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
      {field("Academic Period", <select value={periodId} onChange={e => setPeriodId(e.target.value)}><option value="">Choose period</option>{visiblePeriods.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
      {field("Class", section === "notices" && !openedNoticeClass
        ? <select value={noticeListClassId} onChange={e => setNoticeListClassId(e.target.value)}><option value="">All classes</option>{classes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        : <select value={classId} onChange={e => setClassId(e.target.value)}><option value="">Choose class</option>{classes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>)}
      {section === "tracking" && field("Fee status", <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All</option><option value="paid">Paid</option><option value="part">Part paid</option><option value="unpaid">Unpaid</option><option value="not_issued">Not issued</option><option value="review">Needs review</option><option value="items_pending">Items pending</option></select>)}<div className="ef-actions">{button("Apply", () => setFilterOpen(false))}{button("Reset", () => { setStatusFilter("all"); setQuery(""); setNoticeListClassId(""); setFilterOpen(false); })}</div></section></div>}
    {summaryOpen && <div className="ef-overlay"><section role="dialog" aria-modal="true" className="ef-sheet large"><header><strong>Collection Summary</strong><button type="button" onClick={() => setSummaryOpen(false)}>×</button></header>
      <div className="ef-summary">{[
        ["Students", String(targetStudents.length)], ["Fully Paid", String(studentRows.filter(r => r.paidStatus === "paid").length)],
        ["Not issued",String(studentRows.filter(r=>r.paidStatus==="not_issued").length)],
        ["Needs review",String(studentRows.filter(r=>r.paidStatus==="review").length)],
        ["Items Complete", String(studentRows.filter(r => r.items?.total && r.items.received >= r.items.total).length)]
      ].map(([name, value]) => <article key={name}><small>{name}</small><strong>{value}</strong></article>)}</div>
      {Array.from(collectionTotals.entries()).map(([code,totals])=><div key={code} className="ef-panel"><header>{code}</header>
        <div className="ef-line"><span>Configured fees</span><b>{formatFinanceMoney(totals.expected,code)}</b></div>
        <div className="ef-line"><span>Billed (issued)</span><b>{formatFinanceMoney(totals.billed,code)}</b></div>
        <div className="ef-line"><span>Received</span><b>{formatFinanceMoney(totals.paid,code)}</b></div>
        <div className="ef-line total"><span>Outstanding</span><b>{formatFinanceMoney(totals.balance,code)}</b></div>
      </div>)}
      <p className="ef-help">Configured fees are from prepared notices. Issued balances are from invoice totals and linked settled receipts, retaining recorded imported payments. Review and unissued records are excluded from billed totals; currencies are never combined.</p>
    </section></div>}
    {moreOpen && <div className="ef-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setMoreOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-label="Finance actions" className="ef-sheet">
        <header><strong>More Actions</strong><button aria-label="Close menu" onClick={() => setMoreOpen(false)}>×</button></header>
        <div className="ef-more-actions">
          {dedicatedAvailable && button("Requirements",()=>{setMoreOpen(false);setDedicatedOpen(true);},!classId||!periodId||(section === "notices" && !openedNoticeClass))}
          {button("Historical Review", () => { setMoreOpen(false); window.dispatchEvent(new Event("eleeveon:finance-historical-review")); })}
          {section === "notices" ? <>
            {button("Edit / Apply Term Notice", () => { setMoreOpen(false); openEditor(); })}
            {openedNoticeClass && <>
            {button("Delete Class Notice", () => { setMoreOpen(false); void deleteNotice(); }, !hasClassNotice(notice))}
            {button("Delete Student Notice Overrides…", () => { setMoreOpen(false); openGroupAction("delete-overrides"); }, !preparedStudents.length)}
            {button("Delete Issued Records — Class", () => { setMoreOpen(false); void cancelIssuedRecords(); }, !openedNoticeClass || !scopedInvoices.length)}
            {button("Delete Selected Issued Records…", () => { setMoreOpen(false); openGroupAction("cancel"); }, !openedNoticeClass || !scopedInvoices.length)}
            {button("Issue Student Records", () => { setMoreOpen(false); void issueInvoices(); }, !notice)}
            {button("Issue Selected Student Records…", () => { setMoreOpen(false); openGroupAction("issue"); }, !preparedStudents.length)}
            {button("Preview Selected Student Notices…", () => { setMoreOpen(false); openGroupAction("preview"); }, !previewableStudents.length)}
            {button("Issue One Student Record…", () => { setMoreOpen(false); setIndividualIssueStudentId(""); setIndividualIssuePickerOpen(true); }, !preparedStudents.length)}
            {button("Preview Class Notice", () => { setMoreOpen(false); openPreview("class"); }, !canPreviewNotice(classId))}
            {button(`Preview Individual Notices (${previewableStudents.length})`, () => { setMoreOpen(false); openPreview("batch"); }, !previewableStudents.length)}
            {appliedClassIds.length > 1 && button(`Preview Class Batch (${appliedClassIds.length})`, () => { setMoreOpen(false); openPreview("classes"); })}
            {appliedClassIds.length > 1 && button("Preview All Student Notices", () => { setMoreOpen(false); openPreview("all_students"); })}
            {button("Print Class Notice", () => { setMoreOpen(false); if (canPreviewNotice(classId)) printNotice([{ classId }]); }, !canPreviewNotice(classId))}
            {button(`Print Individual Notices — Class (${previewableStudents.length})`, () => { setMoreOpen(false); printNotice(previewableStudents.map(student => ({ classId, studentId: student.id }))); }, !previewableStudents.length)}
            {appliedClassIds.length > 1 && button("Print Class Batch", () => { setMoreOpen(false); printNotice(appliedClassIds.map(cid => ({ classId: cid }))); })}
            {appliedClassIds.length > 1 && button("Print Student Batch — All Selected Classes", () => { setMoreOpen(false); printNotice(appliedClassIds.flatMap(cid => studentsForClass(cid).filter(student=>canPreviewNotice(cid,student.id)).map(student => ({ classId: cid, studentId: student.id })))); })}
            </>}
          </> : <>
            {button("Delete Issued Records — Class", () => { setMoreOpen(false); void cancelIssuedRecords(); }, !openedTrackingClass || !scopedInvoices.length)}
            {button("Delete Selected Issued Records…", () => { setMoreOpen(false); openGroupAction("cancel"); }, !openedTrackingClass || !scopedInvoices.length)}
            {button("Issue Student Records", () => { setMoreOpen(false); void issueInvoices(); }, !openedTrackingClass || !notice)}
            {button("Issue Selected Student Records…", () => { setMoreOpen(false); openGroupAction("issue"); }, !openedTrackingClass || !preparedStudents.length)}
            {button("Preview Selected Student Notices…", () => { setMoreOpen(false); openGroupAction("preview"); }, !openedTrackingClass || !previewableStudents.length)}
            {button(`Print Fee Tracking List (${displayed.length})`, () => { setMoreOpen(false); printTrackingList(); }, !openedTrackingClass || !displayed.length)}
            {button(`Preview All Individual Notices (${previewableStudents.length})`, () => { setMoreOpen(false); openPreview("batch"); }, !openedTrackingClass || !previewableStudents.length)}
            {button(`Print All Individual Notices (${previewableStudents.length})`, () => { setMoreOpen(false); printNotice(previewableStudents.map(student => ({ classId, studentId: student.id }))); }, !openedTrackingClass || !previewableStudents.length)}
            {button("Print Individual Notice…", () => { setMoreOpen(false); setIndividualPrintStudentId(""); setIndividualPrintPickerOpen(true); }, !openedTrackingClass || !previewableStudents.length)}
            {button(view === "table" ? "Card View" : "Table View", () => { setMoreOpen(false); setView(view === "table" ? "cards" : "table"); })}
            {button("Collection Summary", () => { setMoreOpen(false); setSummaryOpen(true); }, !openedTrackingClass)}
          </>}
        </div>
      </section>
    </div>}
    {groupAction && <div className="ef-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setGroupAction(null); }}>
      <section className="ef-sheet" role="dialog" aria-modal="true" aria-label="Select students">
        <header><strong>{groupAction === "issue" ? "Issue Student Records" : groupAction === "cancel" ? "Delete Issued Records" : groupAction === "delete-overrides" ? "Delete Student Notice Overrides" : "Preview Notices"}</strong><button aria-label="Close" onClick={() => setGroupAction(null)}>×</button></header>
        <div className="ef-batch-class-grid" role="group" aria-label="Select students in class">
          {targetStudents.filter(student => groupAction === "cancel" ? scopedInvoices.some(inv => inv.studentId === student.id) : groupAction === "delete-overrides" ? Boolean(readStudentNotice(notice, student.id)) : groupAction==="preview"?canPreviewNotice(classId,student.id):hasStudentNotice(notice,student.id)).map(student => <label key={student.id}>
            <input type="checkbox" checked={groupActionIds.includes(student.id)} onChange={event => setGroupActionIds(previous => event.target.checked ? [...new Set([...previous, student.id])] : previous.filter(value => value !== student.id))}/>
            {titleCase(student.fullName)} · {student.admissionNumber || "—"}
          </label>)}
        </div>
        <div className="ef-actions">{button(`${groupAction === "issue" ? "Issue" : groupAction === "preview" ? "Preview" : "Delete"} (${groupActionIds.length})`, runGroupAction, !groupActionIds.length || groupActionScope !== groupScopeKey)}{button("Cancel", () => setGroupAction(null))}</div>
      </section>
    </div>}
    {individualIssuePickerOpen && <div className="ef-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setIndividualIssuePickerOpen(false); }}>
      <section className="ef-sheet" role="dialog" aria-modal="true" aria-label="Issue one student's fee record">
        <header><strong>Issue One Student Record</strong><button aria-label="Close" onClick={() => setIndividualIssuePickerOpen(false)}>×</button></header>
        {field("Student", <select value={individualIssueStudentId} onChange={e => setIndividualIssueStudentId(e.target.value)}>
          <option value="">Select student</option>
          {preparedStudents.map(student => <option key={student.id} value={student.id}>
            {titleCase(student.fullName)} · {student.admissionNumber || "No admission number"}
          </option>)}
        </select>)}
        <p className="ef-help">Only this student's missing invoice and requirements will be issued. Existing payments and billings remain unchanged.</p>
        <div className="ef-actions">
          {button("Issue Student Record", () => {
            const studentId = individualIssueStudentId;
            if (!studentId || !targetStudents.some(student => student.id === studentId)) return;
            setIndividualIssuePickerOpen(false);
            void issueInvoices(studentId);
          }, !individualIssueStudentId)}
          {button("Cancel", () => setIndividualIssuePickerOpen(false))}
        </div>
      </section>
    </div>}
    {individualPrintPickerOpen && <div className="ef-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setIndividualPrintPickerOpen(false); }}>
      <section className="ef-sheet" role="dialog" aria-modal="true" aria-label="Select a student notice">
        <header><strong>Individual Notice</strong><button aria-label="Close" onClick={() => setIndividualPrintPickerOpen(false)}>×</button></header>
        {field("Student", <select value={individualPrintStudentId} onChange={event => setIndividualPrintStudentId(event.target.value)}>
          <option value="">Select student</option>
          {previewableStudents.map(student => <option key={student.id} value={student.id}>{titleCase(student.fullName)} · {student.admissionNumber || "No admission no."}</option>)}
        </select>)}
        <div className="ef-actions">{button("Preview and Print", printOneFromPicker, !individualPrintStudentId)}{button("Cancel", () => setIndividualPrintPickerOpen(false))}</div>
      </section>
    </div>}

    </div>, document.body
  )}
  {canPortal && previewMode && createPortal(
    <div className="ef-preview-backdrop ef-notice-preview-backdrop" role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) setPreviewMode(null); }}>
      <section className="ef-preview-dialog ef-register-preview-dialog ef-notice-preview-dialog"
        role="dialog" aria-modal="true" aria-label="Vertically scrolling term notice batch preview">
        <BranchReportZoomProvider>
          <header className="ef-preview-toolbar report-no-print">
            <div>
              <strong>{previewMode==="dedicated" ? "Dedicated Term Notice Preview" : previewJobs.length > 1 ? "Term Notice Batch" : "Term Notice Preview"}</strong>
              <small>{previewJobs.length} notice{previewJobs.length === 1 ? "" : "s"} · {academicTitle} · {periodTitle} · Scroll down to see each notice</small>
            </div>
            <div className="ef-preview-controls">
              <BranchReportZoomControls />
              <button type="button" className="ef-preview-print" onClick={() => printNotice(previewJobs)}>
                {previewJobs.length > 1 ? `Print All (${previewJobs.length})` : "Print Notice"}
              </button>
              <button type="button" className="ef-preview-close" aria-label="Close preview" onClick={() => setPreviewMode(null)}>×</button>
            </div>
          </header>
          <div className="ef-register-preview-document ef-notice-preview-document">
            <BranchReportPreview printZoneId="finance-term-notice-preview" naturalWidth={794}>
              <div className="ef-notice-batch-pages">
                {previewJobs.slice(0, previewVisibleCount).map((job, index) => (
                  <div className="ef-notice-preview-paper" key={`preview-${job.classId}-${job.studentId || "class"}-${index}`}>
                    {renderDocument(job, `preview-${job.classId}-${job.studentId || "class"}-${index}`)}
                  </div>
                ))}
                {previewJobs.length > previewVisibleCount && (
                  <div className="ef-preview-loadmore report-no-print">
                    <span>{previewVisibleCount} of {previewJobs.length} notices displayed</span>
                    <button type="button" onClick={() => setPreviewVisibleCount(value => Math.min(value + 8, previewJobs.length))}>
                      Show 8 more notices
                    </button>
                  </div>
                )}
              </div>
            </BranchReportPreview>
          </div>
        </BranchReportZoomProvider>
      </section>
    </div>, document.body
  )}
  {canPortal && trackingPreviewRows && createPortal(
    <div className="ef-preview-backdrop ef-register-preview-backdrop" role="presentation" onMouseDown={event => {
      if (event.target === event.currentTarget) setTrackingPreviewRows(null);
    }}>
      <section className="ef-preview-dialog ef-register-preview-dialog" role="dialog" aria-modal="true" aria-label="Fee Tracking A4 preview">
        <BranchReportZoomProvider>
          <header className="ef-preview-toolbar report-no-print">
            <div><strong>Fee Tracking Report</strong><small>{classTitle} · {periodTitle} · {trackingPreviewRows.length} students</small></div>
            <div className="ef-preview-controls">
              <BranchReportZoomControls />
              <button type="button" className="ef-preview-print" onClick={printTrackingNow}>Print Report</button>
              <button type="button" className="ef-preview-close" aria-label="Close preview" onClick={() => setTrackingPreviewRows(null)}>×</button>
            </div>
          </header>
          <div className="ef-register-preview-document">
            <BranchReportPreview printZoneId="finance-student-tracking-preview" naturalWidth={794}>
              <StudentTrackingPrintTemplate
                schoolName={schoolName} branchName={branchName}
                schoolLogo={resolvedSchoolLogo}
                academicStructure={academicTitle} academicPeriod={periodTitle}
                className={classTitle} rows={trackingPreviewRows} issuedOn={today()}
              />
            </BranchReportPreview>
          </div>
        </BranchReportZoomProvider>
      </section>
    </div>, document.body
  )}
  {canPortal && createPortal(
    <div id="eleeveon-finance-print-root" className="ef-print" aria-hidden="true">
      {trackingPrintRows && <StudentTrackingPrintTemplate
        schoolName={schoolName} branchName={branchName}
        schoolLogo={resolvedSchoolLogo}
        academicStructure={academicTitle} academicPeriod={periodTitle}
        className={classTitle} currencyCode={noticeCurrency}
        rows={trackingPrintRows} issuedOn={today()}
      />}
      {!trackingPrintRows && printJobs.map((job, index) => renderDocument(job, `print-${job.classId}-${job.studentId || 'class'}-${index}`))}
    </div>, document.body
  )}
  </>;

  function setTrackingForStudent(studentId: string) { setTrackingStudentId(studentId); }
}

const styles = `
.ef-preview-loadmore{display:grid;justify-items:center;gap:9px;padding:20px 10px;margin:4px 0 12px;color:var(--muted,#64748b);font-size:12px;border:1px dashed #c7cfda;border-radius:10px;background:#f8fafc;}
.ef-preview-loadmore button{color:#144582!important;background:#fff!important;padding:8px 16px!important;border:1px solid #bac9db!important;border-radius:8px!important;cursor:pointer;}
.ef-issue-progress{display:grid;gap:7px;border:1px solid color-mix(in srgb,var(--primary-color,#2563eb) 35%,var(--border,#d4dae3));border-radius:12px;background:color-mix(in srgb,var(--primary-color,#2563eb) 6%,var(--surface,#fff));padding:12px;color:var(--text,#172033);}
.ef-issue-progress>div{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:12px;}
.ef-issue-progress strong{font-size:12px;}.ef-issue-progress span,.ef-issue-progress small{font-size:11px;color:var(--muted,#64748b);}
.ef-issue-progress progress{width:100%;height:9px;accent-color:var(--primary-color,#2563eb);}
.ef-page.ef-modal-host{position:fixed!important;inset:0!important;z-index:30000!important;min-height:0!important;height:0!important;width:0!important;min-width:0!important;padding:0!important;background:transparent!important;overflow:visible!important;pointer-events:none!important;}
.ef-modal-host .ef-overlay{position:fixed!important;inset:0!important;width:100vw;height:100dvh;max-height:none;z-index:30000!important;pointer-events:auto;overscroll-behavior:contain;padding:max(10px,env(safe-area-inset-top)) 10px max(10px,env(safe-area-inset-bottom));}
.ef-modal-host .ef-sheet{max-height:calc(100dvh - 20px);min-height:0;overflow-y:auto;overscroll-behavior:contain;}
@media(max-width:700px){.ef-modal-host .ef-overlay{padding:0!important;}.ef-modal-host .ef-sheet{border-radius:0!important;max-height:100dvh!important;height:100dvh!important;width:100vw!important;max-width:100vw!important;padding:calc(12px + env(safe-area-inset-top)) 14px calc(16px + env(safe-area-inset-bottom));align-self:stretch;}}
.ef-notice-preview-dialog{height:calc(100dvh - 24px)!important;max-height:calc(100dvh - 24px)!important;width:min(100%,1050px);}
.ef-notice-preview-document{overflow-y:auto!important;overflow-x:hidden!important;min-height:0;flex:1 1 auto;padding:14px;overscroll-behavior:contain;}
.ef-notice-batch-pages{width:794px;display:flex;flex-direction:column;gap:18px;}
.ef-notice-preview-paper{width:794px;min-width:794px;max-width:794px;min-height:1123px;overflow:visible;background:white;box-shadow:0 6px 22px rgba(0,0,0,.2);color:#142238;padding:11mm;box-sizing:border-box;}
.ef-notice-preview-paper .ef-term-notice-a4{width:100%;min-width:0;max-width:none;}
@media(max-width:699px){.ef-notice-preview-backdrop{padding:0!important;}.ef-notice-preview-document{padding:5px!important;}.ef-notice-preview-dialog{height:100dvh!important;max-height:100dvh!important;width:100vw!important;border-radius:0!important;}}

.ef-page{color:var(--text,#142134);width:100%;min-width:0;}
.ef-page *{box-sizing:border-box;}
.ef-no-print{display:grid;gap:9px;min-width:0;}
.ef-selection{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;}
.ef-field{display:grid;gap:4px;min-width:0;font-size:11px;font-weight:700;color:var(--muted,#566475);}
.ef-field select,.ef-field input,.ef-edit-row input{width:100%;min-width:0;background:var(--surface,#fff);color:var(--text,#111827);border:1px solid var(--border,#d5dce5);border-radius:8px;padding:9px 10px;font-size:12px;outline-offset:2px;}
.ef-section-tabs{display:flex;gap:4px;overflow-x:auto;white-space:nowrap;border-bottom:1px solid var(--border,#d9e0e9);padding-bottom:6px;}
.ef-section-tabs button{flex:0 0 auto;border:0;background:transparent;color:var(--muted,#64748b);border-radius:7px;padding:8px 11px;font-weight:750;font-size:12px;cursor:pointer;}
.ef-section-tabs button.active{background:color-mix(in srgb,var(--primary-color,#2563eb) 12%,var(--surface,#fff));color:var(--text,#111827);}
.ef-heading{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;min-width:0;}
.ef-heading>div:first-child{display:grid;gap:3px;min-width:0;}.ef-heading strong{font-size:15px;}.ef-heading span{font-size:11px;color:var(--muted,#64748b);}
.ef-page button{cursor:pointer;font:inherit;font-size:12px;font-weight:750;border-radius:8px;border:1px solid var(--border,#d1d5db);padding:7px 10px;color:var(--text,#111827);background:var(--surface,#fff);}
.ef-page button:disabled{opacity:.45;cursor:not-allowed;}.ef-page .ef-primary{background:var(--primary-color,#2563eb);border-color:var(--primary-color,#2563eb);color:white;}
.ef-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0;}.ef-panel,.ef-student,.ef-summary article{border:1px solid var(--border,#d9e0e9);background:var(--card-bg,var(--surface,#fff));border-radius:12px;padding:12px;min-width:0;}
.ef-panel>header{display:flex;align-items:center;justify-content:space-between;font-size:13px;font-weight:850;margin-bottom:6px;}.ef-panel header span{font-size:10px;color:var(--muted,#64748b);font-weight:600;}
.ef-line{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 1px;font-size:12px;border-bottom:1px solid var(--border,#e5e7eb);min-width:0;}.ef-line>span{min-width:0;overflow-wrap:anywhere;}.ef-line b{font-variant-numeric:tabular-nums;white-space:nowrap;}.ef-line small{display:block;color:var(--muted,#64748b);font-size:10px;margin-top:3px;}.ef-line.total{font-size:13px;border:0;}
.ef-muted,.ef-empty{padding:22px 12px;text-align:center;color:var(--muted,#64748b);font-size:12px;}.ef-help{font-size:11px;color:var(--muted,#64748b);margin:2px 0;line-height:1.5;}
.ef-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center;}.ef-actions.compact{margin:0;}.ef-message{background:color-mix(in srgb,var(--primary-color,#2563eb) 8%,var(--surface,#fff));padding:8px 10px;border:1px solid var(--border,#d1d5db);border-radius:9px;font-size:12px;display:flex;justify-content:space-between;cursor:pointer;}
.ef-table-wrap{width:100%;min-width:0;overflow-x:auto;}.ef-table{width:100%;min-width:700px;border-collapse:collapse;font-size:12px;}.ef-table th,.ef-table td{padding:10px 7px;border-bottom:1px solid var(--border,#e5e7eb);text-align:left;}.ef-table th{background:var(--surface,#fff);color:var(--muted,#64748b);font-size:11px;}.ef-table td small{display:block;color:var(--muted,#64748b);}.ef-table td:last-child{white-space:nowrap;}.ef-table td button{padding:5px 7px;font-size:10px;}
.ef-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}.ef-student{display:grid;gap:8px;}.ef-student-head{display:flex;flex-direction:column;gap:2px;font-size:13px;}.ef-student-head small{color:var(--muted,#64748b);font-size:11px;}.ef-metrics{display:grid;grid-template-columns:1fr 1fr;gap:6px;}.ef-metrics>span{display:grid;gap:3px;font-size:10px;color:var(--muted,#64748b);}.ef-metrics b{font-size:12px;color:var(--text,#142134);}
.ef-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}.ef-summary article{display:grid;gap:8px;}.ef-summary small{font-size:11px;color:var(--muted,#64748b);}.ef-summary strong{font-size:18px;}
.ef-overlay{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(15,23,42,.55);backdrop-filter:blur(5px);z-index:10000;}
.ef-sheet{display:grid;gap:12px;background:var(--surface,#fff);color:var(--text,#111827);border:1px solid var(--border,#d1d5db);border-radius:15px;padding:17px;width:min(100%,470px);max-height:calc(100vh - 32px);overflow-y:auto;box-shadow:0 20px 70px rgba(0,0,0,.25);}
.ef-sheet.large{width:min(100%,740px);}.ef-sheet>header{display:flex;justify-content:space-between;align-items:center;gap:12px;}.ef-sheet>header strong{font-size:16px;}.ef-sheet>header button{width:34px;height:34px;min-width:34px;font-size:22px;display:grid;place-items:center;padding:0;}.ef-sheet h3{margin:0;font-size:13px;}.ef-sheet p{margin:0;font-size:12px;color:var(--muted,#64748b);}
.ef-edit-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,.7fr) 32px;gap:5px;align-items:center;}.ef-edit-row>button{padding:0;height:32px;font-size:20px;}.ef-item-edit{display:grid;gap:5px;border:1px solid var(--border,#e5e7eb);border-radius:9px;padding:7px;}.ef-item-edit .ef-edit-row:nth-child(2){grid-template-columns:minmax(0,1fr) minmax(0,2fr);}.ef-option{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted,#64748b);}.ef-option input{width:15px;height:15px;}
.ef-print{display:none;}
.ef-more-actions{display:grid;gap:7px;max-height:58dvh;overflow-y:auto;padding:2px;}
.ef-more-actions button{min-height:40px;text-align:left;width:100%;padding:9px 12px!important;
 background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 92%,var(--text,#182235) 8%);
 border:1px solid var(--border,#d4dae3);font-size:12px!important;}
.ef-more-actions button:hover{background:color-mix(in srgb,var(--ef-primary,#2563eb) 10%,var(--card-bg,var(--surface,#fff)));}
.ef-more-actions button:disabled{opacity:.5;}
/* Match the texture and density used by the Students module. */
.ef-page{--ef-primary:var(--ba-primary,var(--primary-color,#2563eb));background:radial-gradient(circle at 5% 0%,color-mix(in srgb,var(--ef-primary) 6%,transparent),transparent 25rem),var(--bg,transparent);padding:5px;min-height:120px;font-family:var(--font-family,system-ui,sans-serif);}
.ef-panel,.ef-student,.ef-summary article,.ef-table-wrap{background:var(--card-bg,var(--surface,#fff));border-radius:12px;box-shadow:none;}
.ef-sheet{background:var(--card-bg,var(--surface,#fff));border-radius:16px;}
.ef-page button:focus-visible{outline:2px solid var(--ef-primary);outline-offset:2px;}
.ef-actions button:first-child{background:var(--ef-primary);color:#fff;border-color:var(--ef-primary);}
.ef-editor-context{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}
.ef-summary{margin:4px 0 12px;}

/* Student notice register: desktop table, compact mobile cards. */
.ef-page .ef-notices-mobile{display:none}
.ef-page .ef-notice-register{display:table!important;width:100%!important;max-width:none!important;min-width:660px;table-layout:auto;}
.ef-page .ef-notice-register tbody{display:table-row-group!important;}
.ef-page .ef-notice-register thead{display:table-header-group!important;}
.ef-page .ef-notice-register tr{display:table-row!important;}
.ef-page .ef-notice-register td,.ef-page .ef-notice-register th{display:table-cell!important;}
@media(max-width:759px), (max-width:1100px) and (any-pointer:coarse) and (max-height:600px), (max-width:900px) and (any-pointer:coarse) {
  .ef-page .ef-notices-desktop{display:none}
  .ef-page .ef-notices-mobile{display:grid}
}
/* Consistent Students V2 mixed-surface records. No extra action bar or view buttons. */
.ef-page{background:var(--bg,var(--background,#f2f4f7));padding:5px;min-height:0;}
.ef-panel,.ef-student,.ef-table-card,.ef-summary article{
 background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 93%,var(--text,#182235) 7%);
 border:1px solid color-mix(in srgb,var(--border,#d4dae3) 85%,var(--text,#182235) 15%);
 border-radius:13px;box-shadow:none;
}
.ef-cards{grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-top:2px;}
.ef-table-card{padding:4px;width:100%;min-width:0;overflow:visible;}
.ef-table-wrap{width:100%;max-width:100%;overflow-x:auto;overflow-y:auto;
 -webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;border-radius:10px;}
.ef-table{width:100%;min-width:850px;background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 95%,var(--text,#182235) 5%);}
.ef-table thead th{position:sticky;top:0;z-index:2;
 background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 85%,var(--text,#182235) 15%);
 color:var(--text,#182235);font-weight:800;letter-spacing:.01em;text-transform:none;}
.ef-table tbody tr:nth-child(even){background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 89%,var(--text,#182235) 11%);}
.ef-table th,.ef-table td{background-color:transparent;padding:9px 10px;font-size:12px;}
.ef-table-person{display:flex;align-items:center;gap:9px;min-width:160px;}
.ef-table-person strong{font-size:12px;line-height:1.25;}
.ef-avatar{display:grid;place-items:center;flex:0 0 36px;width:36px;height:36px;
 overflow:hidden;border-radius:11px;color:var(--text,#182235);font-size:13px;font-weight:900;
 background:color-mix(in srgb,var(--ef-primary,#2563eb) 12%,var(--card-bg,var(--surface,#fff)));
 border:1px solid color-mix(in srgb,var(--ef-primary,#2563eb) 28%,var(--border,#d4dae3));}
.ef-avatar img{width:100%;height:100%;object-fit:cover;display:block;}
.ef-student-head{display:flex;flex-direction:row;align-items:center;gap:9px;min-width:0;}
.ef-student-identity{display:flex;flex-direction:column;min-width:0;flex:1 1 0;gap:3px;}
.ef-student-identity b{font-size:12px;line-height:1.2;overflow-wrap:anywhere;}
.ef-student-identity small{font-size:10px;color:var(--muted,#64748b);}
.ef-status{display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:800;
 color:var(--muted,#64748b);white-space:nowrap;}
.ef-status i{display:block;width:8px;height:8px;border-radius:50%;background:#94a3b8;}
.ef-status.paid i{background:#16a34a;}.ef-status.review i{background:#d97706;}.ef-invoice-source{display:block;font-size:10px;color:var(--muted,#64748b);line-height:1.4;white-space:normal;}.ef-status.part i{background:#d97706;}.ef-status.unpaid i{background:#ef4444;}
.ef-row-actions{display:flex;flex-wrap:nowrap;gap:4px;overflow-x:auto;scrollbar-width:thin;}
.ef-row-actions button{flex:0 0 auto;font-size:10px!important;padding:5px 8px!important;}
.ef-preview-backdrop{position:fixed;inset:0;z-index:12000;background:rgba(15,23,42,.72);
 backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:12px;}
.ef-preview-dialog{width:min(100%,980px);height:min(97dvh,1050px);display:flex;flex-direction:column;
 border:1px solid var(--border,#d4dae3);border-radius:14px;overflow:hidden;
 background:var(--card-bg,var(--surface,#fff));color:var(--text,#182235);box-shadow:0 25px 70px #0005;}
.ef-preview-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;
 padding:9px 12px;border-bottom:1px solid var(--border,#d4dae3);}
.ef-preview-toolbar>div:first-child{display:grid;gap:3px;}
.ef-preview-toolbar strong{font-size:14px;}.ef-preview-toolbar small{font-size:11px;color:var(--muted,#64748b);}
.ef-preview-controls{display:flex;gap:5px;flex-wrap:wrap;align-items:center;}
.ef-preview-controls button{border:1px solid var(--border,#d4dae3);border-radius:8px;padding:7px 10px;
 background:var(--surface,#fff);color:var(--text,#182235);font-size:11px;font-weight:750;cursor:pointer;}
.ef-preview-controls button:disabled{opacity:.4;cursor:not-allowed;}
.ef-preview-controls .ef-preview-print{color:#fff;background:var(--primary-color,#2563eb);border-color:var(--primary-color,#2563eb);}
.ef-preview-controls .ef-preview-close{font-size:20px;padding:3px 10px;}
.ef-preview-scroller{flex:1 1 auto;overflow:auto;min-height:0;background:#d8dee6;padding:16px;
 -webkit-overflow-scrolling:touch;}
.ef-preview-page{box-sizing:border-box;width:210mm;min-height:297mm;margin:0 auto;padding:11mm;
 box-shadow:0 4px 26px #0003;background:#fff;color:#142238;}
.ef-target-scope{display:grid;gap:8px;min-width:0;padding:11px;border:1px solid var(--border,#d4dae3);border-radius:10px;}
.ef-target-scope legend{padding:0 4px;font-weight:850;font-size:12px;}
.ef-batch-choices{display:flex;flex-wrap:wrap;gap:8px 14px;}
.ef-batch-choices label,.ef-batch-class-grid label{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:650;cursor:pointer;}
.ef-batch-choices input,.ef-batch-class-grid input{width:16px;height:16px;accent-color:var(--ef-primary,#2563eb);}
.ef-batch-class-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;max-height:200px;overflow:auto;padding:8px;background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 94%,var(--text,#182235));border-radius:9px;}
@media(max-width:620px){.ef-batch-class-grid{grid-template-columns:repeat(2,minmax(0,1fr));}.ef-batch-choices{display:grid;gap:8px;}}
@media(min-width:680px) and (max-width:1023px){.ef-cards{grid-template-columns:repeat(2,minmax(0,1fr));}}
@media(max-width:679px){.ef-page{padding:3px;}.ef-cards{grid-template-columns:minmax(0,1fr);gap:7px;}
 .ef-preview-backdrop{padding:0;}.ef-preview-dialog{height:100dvh;max-height:100dvh;border-radius:0;}
 .ef-preview-toolbar{align-items:stretch;}.ef-preview-controls{justify-content:flex-end;}
 .ef-preview-scroller{padding:8px;}}

@media(max-width:1050px){.ef-cards{grid-template-columns:repeat(2,minmax(0,1fr));}}
@media(max-width:700px){.ef-grid,.ef-cards,.ef-editor-context{grid-template-columns:1fr;}.ef-summary{grid-template-columns:repeat(2,minmax(0,1fr));}.ef-sheet{align-self:flex-end;width:100%;max-height:90dvh;border-radius:16px 16px 0 0;}.ef-overlay{padding:0;}}
@media screen{#eleeveon-finance-print-root{display:none!important;}}
@media print {
 @page{size:A4 portrait;margin:11mm;}
 /* Portal is a direct BODY child: escapes shell transforms, scroll containers and mobile overlays. */
 body > *:not(#eleeveon-finance-print-root){display:none!important;}
 .ef-preview-backdrop{display:none!important;}
 html,body{height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important;background:#fff!important;}
 #eleeveon-finance-print-root{display:block!important;position:static!important;width:100%!important;height:auto!important;overflow:visible!important;background:white!important;color:#111827!important;}
 #eleeveon-finance-print-root *{visibility:visible!important;}
 #eleeveon-finance-print-root .ef-term-notice-a4{display:block!important;width:100%!important;max-width:none!important;padding:0!important;margin:0!important;overflow:visible!important;break-after:page;page-break-after:always;}
 #eleeveon-finance-print-root .ef-term-notice-a4:last-child{break-after:auto;page-break-after:auto;}
 #eleeveon-finance-print-root .ef-doc-section{break-inside:avoid-page;}
}

.ef-register-preview-document{flex:1 1 auto;min-height:0;overflow-x:hidden;overflow-y:auto;
 background:#d9dfe8;padding:12px;overscroll-behavior:contain;}
.ef-register-preview-document .ba-fit-viewport{max-height:none!important;overflow-y:visible!important;}
.ef-register-preview-document .ba-fit-stage{margin:0 auto;}
.ef-register-preview-dialog .ef-preview-toolbar{flex:0 0 auto;}
.ef-register-preview-dialog .ba-global-report-zoom{display:flex;gap:3px;margin-left:0;}
.ef-register-preview-dialog .ba-global-report-zoom button,.ef-register-preview-dialog .ba-global-report-zoom select{
 min-height:31px;min-width:31px;font-size:12px;border:1px solid var(--border,#d4dae3);
 background:var(--surface,#fff);color:var(--text,#182235);border-radius:7px;padding:4px;}
@media(max-width:699px){
     .ef-register-preview-document{padding:5px;}
}

@media(max-width:759px), (max-width:1100px) and (any-pointer:coarse) and (max-height:600px), (max-width:900px) and (any-pointer:coarse){.ef-page .ef-cards{grid-template-columns:minmax(0,1fr)!important}}
`;