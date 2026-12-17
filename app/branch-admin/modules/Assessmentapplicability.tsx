"use client";

/**
 * app/branch-admin/modules/Assessmentapplicability.tsx
 * Eleeveon Assessment Applicability V2.
 * Branch-scoped, offline-first, mobile-first, syncUtils powered.
 *
 * Workspace-session aligned:
 * - reads the selected workspace session written by /select-role first
 * - falls back to ActiveMembershipProvider, then ActiveBranchContext/settings
 * - prevents this branch-admin assessment/grading module from accidentally using stale
 *   school/branch context left behind by another role or portal
 * - all reads and writes now use the resolved workspace schoolId and branchId
 *
 * Upgraded to the Students.tsx golden standard:
 * - no duplicate module hero/header block
 * - compact search + inline add + slider filter + more menu
 * - filters and advanced views moved into sheets
 * - compact card/list rows by default, with multi-column layout on wider screens
 * - table header carries the count instead of a separate summary strip
 * - createLocal/updateLocal/softDeleteLocal/listActiveLocal used where appropriate
 * - theme-safe ba-* CSS with dark-mode friendly variables
 *
 * Correct responsibility:
 * - activate a chosen AssessmentStructure for a specific ClassSubject
 * - optionally attach a GradingStructure
 * - classSubjectId remains the ONLY source of truth for where assessment applies
 *
 * Class-first workflow upgrade:
 * - the main view first asks the branch admin to select a class
 * - after a class is selected, cards/table/analytics only show applicability for that class
 * - when creating a new applicability, the modal first selects a class, then intelligently
 *   filters class subjects to only those that belong to the selected class
 * - no database structure was changed; ClassSubject and AssessmentApplicability remain atomic
 *
 * V36 Setup workspace: shared actions, mobile cards / desktop tables,
 *     Students-style surfaces and viewport dialogs. Existing class-first,
 *     gradingStructures and assessment links remain unchanged.
 *
 * Golden close/action fix:
 * - card/sheet/modal close buttons now reuse the same theme-safe pattern as the More modal
 * - no input, modal layout, CRUD, sync or data behavior was changed
 */

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useRegisterBranchWorkspaceToolbar } from "../../components/role-portals/shell/BranchWorkspaceToolbar";
import BranchViewportPortal from "../../components/role-portals/shell/BranchViewportPortal";


import { useAccount } from "../../context/account-context";
import { useSettings } from "../../context/settings-context";
import { useActiveBranch } from "../../context/active-branch-context";
import { useActiveMembership } from "../../context/active-membership-context";

import {
  db,
  type AcademicPeriod,
  type AcademicStructure,
  type AssessmentApplicability,
  type AssessmentEntry,
  type AssessmentStructure,
  type Class,
  type ClassSubject,
  type Curriculum,
  type CurriculumPathway,
  type CurriculumSubject,
  type GradeRule,
  type GradingStructure,
  type Organization,
  type Subject,
  type Teacher,
} from "../../lib/db/db";

import {
  createLocal,
  updateLocal,
  softDeleteLocal,
  listActiveLocal,
} from "../../lib/sync/syncUtils";

import { useDataRevision } from "../../hooks/useDataRevision";
import { useBackgroundLoader } from "../../hooks/useBackgroundLoader";
type ViewMode = "cards" | "table" | "summary";
type ToastTone = "success" | "error" | "info";
type StatusFilter = "all" | "active" | "inactive";

type TenantRow = {
  accountId?: string | null;
  schoolId?: string | null;
  branchId?: string | null;
  isDeleted?: boolean;
  active?: boolean;
  status?: string;
};

type ApplicabilityForm = {
  id?: string;
  classSubjectId: string;
  assessmentStructureId: string;
  gradingStructureId: string;
  organizationId: string;
  groupCode: string;
  isElective: boolean;
  active: boolean;
  locked: boolean;
};

type ClassSubjectOption = {
  id: string;
  row: ClassSubject;
  display: string;
  className: string;
  subjectName: string;
  teacherName: string;
  periodName: string;
  academicStructureName: string;
  organizationId?: string;
};

type ApplicabilityViewRow = {
  id: string;
  row: AssessmentApplicability;
  classSubjectId: string;
  className: string;
  subjectName: string;
  teacherName: string;
  periodName: string;
  academicStructureName: string;
  assessmentName: string;
  gradingName: string;
  organizationName: string;
  gradeRuleCount: number;
  groupCode: string;
  isElective: boolean;
  active: boolean;
  locked: boolean;
  entryCount: number;
};

type ClassApplicabilityView = {
  id: string;
  row: Class;
  name: string;
  code: string;
  subjectCount: number;
  applicabilityCount: number;
  missingCount: number;
  activeCount: number;
};

const emptyForm = (): ApplicabilityForm => ({
  classSubjectId: "",
  assessmentStructureId: "",
  gradingStructureId: "",
  organizationId: "",
  groupCode: "",
  isElective: false,
  active: true,
  locked: false,
});

const idOf = (value: any): string => {
  if (value === undefined || value === null) return "";
  return String(value).trim();
};

const OPEN_WORKSPACE_KEY = "eleeveon_open_workspace";

type OpenWorkspaceSession = {
  membership?: Record<string, any> | null;
  membershipId?: string | null;
  role?: string | null;
  schoolId?: string | null;
  branchId?: string | null;
  teacherId?: string | null;
  studentId?: string | null;
  parentId?: string | null;
  memberName?: string | null;
  fullName?: string | null;
  userName?: string | null;
  openedAt?: number;
};

function safeStorageRead(key: string) {
  if (typeof window === "undefined") return null;

  try {
    return (
      window.localStorage.getItem(key) || window.sessionStorage.getItem(key)
    );
  } catch {
    return null;
  }
}

function safeJsonRead<T>(key: string): T | null {
  const raw = safeStorageRead(key);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function readOpenWorkspaceSession() {
  return safeJsonRead<OpenWorkspaceSession>(OPEN_WORKSPACE_KEY);
}

function readStoredActiveMembership() {
  return safeJsonRead<Record<string, any>>("activeMembership");
}

function firstPermanentId(...values: unknown[]): string {
  for (const value of values) {
    const parsed = idOf(value);
    if (parsed) return parsed;
  }

  return "";
}

function selectedWorkspaceSchoolId(args: {
  openWorkspace?: OpenWorkspaceSession | null;
  activeMembership?: Record<string, any> | null;
  activeSchoolId?: unknown;
  activeSchool?: Record<string, any> | null;
  settings?: Record<string, any> | null;
}) {
  const storedMembership = readStoredActiveMembership();
  const membership =
    args.openWorkspace?.membership ||
    args.activeMembership ||
    storedMembership ||
    null;

  return firstPermanentId(
    args.openWorkspace?.schoolId,
    membership?.schoolId,
    membership?.school?.id,
    args.activeSchoolId,
    args.activeSchool?.id,
    args.settings?.schoolId,
    safeStorageRead("activeSchoolId"),
  );
}

function selectedWorkspaceBranchId(args: {
  openWorkspace?: OpenWorkspaceSession | null;
  activeMembership?: Record<string, any> | null;
  activeBranchId?: unknown;
  activeBranch?: Record<string, any> | null;
  settings?: Record<string, any> | null;
}) {
  const storedMembership = readStoredActiveMembership();
  const membership =
    args.openWorkspace?.membership ||
    args.activeMembership ||
    storedMembership ||
    null;

  return firstPermanentId(
    args.openWorkspace?.branchId,
    membership?.branchId,
    membership?.schoolBranchId,
    membership?.branch?.id,
    args.activeBranchId,
    args.activeBranch?.id,
    args.settings?.branchId,
    safeStorageRead("activeBranchId"),
  );
}

const sameId = (a: any, b: any) => String(a ?? "") === String(b ?? "");
const safeLower = (value: any) =>
  String(value || "")
    .toLowerCase()
    .trim();
const tableSafe = (name: string) => (db as any)[name];

const isActiveRow = (row: any) => {
  const status = safeLower(row?.status);
  if (!row || row.isDeleted) return false;
  if (row.active === false) return false;
  return !["inactive", "deleted", "archived", "suspended"].includes(status);
};

const timeText = (value?: string | number | null) => {
  if (!value) return "Not set";
  const time = typeof value === "number" ? value : new Date(value).getTime();
  if (!Number.isFinite(time)) return String(value);

  try {
    return new Intl.DateTimeFormat("en-GH", {
      month: "short",
      day: "2-digit",
      year: "numeric",
    }).format(new Date(time));
  } catch {
    return String(value);
  }
};

function Chip({
  children,
  tone = "gray",
}: {
  children: React.ReactNode;
  tone?: "green" | "red" | "blue" | "gray" | "orange" | "purple";
}) {
  return <span className={`ba-chip ${tone}`}>{children}</span>;
}

function Empty({
  icon,
  title,
  text,
}: {
  icon: string;
  title: string;
  text: string;
}) {
  return (
    <section className="ba-empty">
      <div className="ba-empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{text}</p>
    </section>
  );
}

export default function Assessmentapplicability() {
  const dataRevision = useDataRevision();

  const router = useRouter();
  const {
    accountId,
    authenticated,
    loading: accountLoading,
  } = useAccount() as any;
  const { settings, loading: settingsLoading } = useSettings();
  const {
    activeSchool,
    activeSchoolId,
    activeBranch,
    activeBranchId,
    loading: contextLoading,
  } = useActiveBranch();
  const { activeMembership } = useActiveMembership();

  const openWorkspace = useMemo(() => readOpenWorkspaceSession(), []);

  const schoolId = selectedWorkspaceSchoolId({
    openWorkspace,
    activeMembership: activeMembership as any,
    activeSchoolId,
    activeSchool: activeSchool as any,
    settings: settings as any,
  });

  const branchId = selectedWorkspaceBranchId({
    openWorkspace,
    activeMembership: activeMembership as any,
    activeBranchId,
    activeBranch: activeBranch as any,
    settings: settings as any,
  });

  const primary = settings?.primaryColor || "var(--primary-color, #2563eb)";

  const { loading, setLoading } = useBackgroundLoader();
  const [saving, setSaving] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>("cards");
  // Match Students: tablet/phone cards, laptop/desktop table; More may override.
  useEffect(() => { if (typeof window !== "undefined") setViewMode(window.matchMedia("(min-width: 900px)").matches ? "table" : "cards"); }, []);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [structureFilter, setStructureFilter] = useState("all");
  const [selectedClassId, setSelectedClassId] = useState<string>("");
  const [modalClassId, setModalClassId] = useState<string>("");

  // Match Assessment Entries: when moving between Classes and a selected class,
  // bring this module's navigation into view. Setup embeds this page inside a
  // longer workspace, so scroll to this module rather than the portal's top.
  const applicabilityMainRef = React.useRef<HTMLElement>(null);
  const previousClassSelection = React.useRef(selectedClassId);
  React.useLayoutEffect(() => {
    if (previousClassSelection.current === selectedClassId) return;
    previousClassSelection.current = selectedClassId;

    const target = applicabilityMainRef.current;
    if (!target) return;

    const scrollPane = document.querySelector<HTMLElement>(
      ".role-shell.workspace-locked-scroll .app-content",
    ) || document.querySelector<HTMLElement>(
      ".role-shell.branch-workspace-layout .app-content",
    );

    if (scrollPane) {
      const top = scrollPane.scrollTop + target.getBoundingClientRect().top
        - scrollPane.getBoundingClientRect().top - 8;
      scrollPane.scrollTop = Math.max(0, top);
    } else {
      target.scrollIntoView({ block: "start", behavior: "auto" });
    }
  }, [selectedClassId]);

  const [applicabilities, setApplicabilities] = useState<
    AssessmentApplicability[]
  >([]);
  const [classSubjects, setClassSubjects] = useState<ClassSubject[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [academicStructures, setAcademicStructures] = useState<
    AcademicStructure[]
  >([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [curriculumSubjects, setCurriculumSubjects] = useState<
    CurriculumSubject[]
  >([]);
  const [curriculums, setCurriculums] = useState<Curriculum[]>([]);
  const [pathways, setPathways] = useState<CurriculumPathway[]>([]);
  const [assessmentStructures, setAssessmentStructures] = useState<
    AssessmentStructure[]
  >([]);
  const [gradingStructures, setGradingStructures] = useState<GradingStructure[]>([]);
  const [gradeRules, setGradeRules] = useState<GradeRule[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [entries, setEntries] = useState<AssessmentEntry[]>([]);

  const [filterOpen, setFilterOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<ApplicabilityViewRow | null>(
    null,
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<ApplicabilityForm>(emptyForm());
  const [toast, setToast] = useState<{
    tone: ToastTone;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (accountLoading || contextLoading) return;
    if (!authenticated || !accountId) router.replace("/login");
    // Missing branch workspace is handled locally so the selected-role flow is not broken.
  }, [
    accountLoading,
    contextLoading,
    authenticated,
    accountId,
    schoolId,
    branchId,
    router,
  ]);

  const sameTenant = (row: TenantRow) =>
    (!row.accountId || row.accountId === accountId) &&
    (!row.schoolId || sameId(row.schoolId, schoolId)) &&
    (!row.branchId || sameId(row.branchId, branchId)) &&
    !row.isDeleted;

  const showToast = (tone: ToastTone, message: string) => {
    setToast({ tone, message });
    window.setTimeout(
      () =>
        setToast((current) => (current?.message === message ? null : current)),
      4200,
    );
  };

  const clearData = () => {
    setApplicabilities([]);
    setClassSubjects([]);
    setClasses([]);
    setSubjects([]);
    setTeachers([]);
    setAcademicStructures([]);
    setPeriods([]);
    setCurriculumSubjects([]);
    setCurriculums([]);
    setPathways([]);
    setAssessmentStructures([]);
    setGradingStructures([]);
    setGradeRules([]);
    setOrganizations([]);
    setEntries([]);
  };

  const load = async () => {
    if (!authenticated || !accountId || !schoolId || !branchId) {
      clearData();
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      const [
        applicabilityRows,
        classSubjectRows,
        classRows,
        subjectRows,
        teacherRows,
        academicStructureRows,
        periodRows,
        curriculumSubjectRows,
        curriculumRows,
        pathwayRows,
        assessmentStructureRows,
        gradingStructureRows,
        gradeRuleRows,
        organizationRows,
        entryRows,
      ] = await Promise.all([
        tableSafe("assessmentApplicabilities")?.toArray?.() || [],
        tableSafe("classSubjects")?.toArray?.() || [],
        tableSafe("classes")?.toArray?.() || [],
        tableSafe("subjects")?.toArray?.() || [],
        tableSafe("teachers")?.toArray?.() || [],
        tableSafe("academicStructures")?.toArray?.() || [],
        tableSafe("academicPeriods")?.toArray?.() || [],
        tableSafe("curriculumSubjects")?.toArray?.() || [],
        tableSafe("curriculums")?.toArray?.() || [],
        tableSafe("curriculumPathways")?.toArray?.() || [],
        listActiveLocal("assessmentStructures", {
          accountId,
          schoolId: schoolId,
          branchId: branchId,
        } as any),
        listActiveLocal("gradingStructures", {
          accountId,
          schoolId: schoolId,
          branchId: branchId,
        } as any),
        tableSafe("gradeRules")?.toArray?.() || [],
        listActiveLocal("organizations", {
          accountId,
          schoolId: schoolId,
          branchId: branchId,
        } as any),
        tableSafe("assessmentEntries")?.toArray?.() || [],
      ]);

      setApplicabilities(
        (applicabilityRows as AssessmentApplicability[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setClassSubjects(
        (classSubjectRows as ClassSubject[])
          .filter((row) => sameTenant(row as TenantRow))
          .filter(isActiveRow),
      );
      setClasses(
        (classRows as Class[]).filter((row) => sameTenant(row as TenantRow)),
      );
      setSubjects(
        (subjectRows as Subject[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setTeachers(
        (teacherRows as Teacher[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setAcademicStructures(
        (academicStructureRows as AcademicStructure[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setPeriods(
        (periodRows as AcademicPeriod[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setCurriculumSubjects(
        (curriculumSubjectRows as CurriculumSubject[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setCurriculums(
        (curriculumRows as Curriculum[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setPathways(
        (pathwayRows as CurriculumPathway[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
      setAssessmentStructures(assessmentStructureRows as AssessmentStructure[]);
      setGradingStructures(gradingStructureRows as GradingStructure[]);
      setGradeRules(
        (gradeRuleRows as GradeRule[])
          .filter((row) => sameTenant(row as TenantRow))
          .filter(isActiveRow),
      );
      setOrganizations(organizationRows as Organization[]);
      setEntries(
        (entryRows as AssessmentEntry[]).filter((row) =>
          sameTenant(row as TenantRow),
        ),
      );
    } catch (error) {
      console.error("Failed to load assessment applicability:", error);
      clearData();
      showToast("error", "Failed to load assessment applicability.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accountLoading || settingsLoading || contextLoading) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authenticated,
    accountId,
    schoolId,
    branchId,
    accountLoading,
    settingsLoading,
    contextLoading,
    dataRevision,
  ]);

  const classMap = useMemo(
    () => new Map(classes.map((row: any) => [idOf(row.id), row])),
    [classes],
  );
  const subjectMap = useMemo(
    () => new Map(subjects.map((row: any) => [idOf(row.id), row])),
    [subjects],
  );
  const teacherMap = useMemo(
    () => new Map(teachers.map((row: any) => [idOf(row.id), row])),
    [teachers],
  );
  const academicStructureMap = useMemo(
    () => new Map(academicStructures.map((row: any) => [idOf(row.id), row])),
    [academicStructures],
  );
  const periodMap = useMemo(
    () => new Map(periods.map((row: any) => [idOf(row.id), row])),
    [periods],
  );
  const curriculumSubjectMap = useMemo(
    () => new Map(curriculumSubjects.map((row: any) => [idOf(row.id), row])),
    [curriculumSubjects],
  );
  const curriculumMap = useMemo(
    () => new Map(curriculums.map((row: any) => [idOf(row.id), row])),
    [curriculums],
  );
  const pathwayMap = useMemo(
    () => new Map(pathways.map((row: any) => [idOf(row.id), row])),
    [pathways],
  );
  const assessmentStructureMap = useMemo(
    () => new Map(assessmentStructures.map((row: any) => [idOf(row.id), row])),
    [assessmentStructures],
  );
  const gradingStructureMap = useMemo(
    () => new Map(gradingStructures.map((row: any) => [idOf(row.id), row])),
    [gradingStructures],
  );
  const organizationMap = useMemo(
    () => new Map(organizations.map((row: any) => [idOf(row.id), row])),
    [organizations],
  );

  const classSubjectOptions = useMemo<ClassSubjectOption[]>(() => {
    return classSubjects
      .map((row: any) => {
        const classRow = classMap.get(idOf(row.classId)) as any;
        const subject = subjectMap.get(idOf(row.subjectId)) as any;
        const teacher = teacherMap.get(idOf(row.teacherId)) as any;
        const academicStructure = academicStructureMap.get(
          idOf(row.academicStructureId),
        ) as any;
        const period = periodMap.get(idOf(row.academicPeriodId)) as any;
        const curriculumSubject = curriculumSubjectMap.get(
          idOf(row.curriculumSubjectId),
        ) as any;
        const curriculum = curriculumSubject
          ? (curriculumMap.get(idOf(curriculumSubject.curriculumId)) as any)
          : undefined;
        const pathway = curriculumSubject?.pathwayId
          ? (pathwayMap.get(idOf(curriculumSubject.pathwayId)) as any)
          : undefined;

        const className = classRow?.name || `Class ${row.classId || ""}`;
        const subjectName =
          row.name || subject?.name || `Subject ${row.subjectId || ""}`;
        const subjectCode = row.code || subject?.code;
        const periodName = period?.name || "All periods";
        const teacherName = teacher?.fullName || teacher?.name || "No teacher";
        const academicStructureName =
          academicStructure?.name || "No academic structure";
        const curriculumText = curriculum?.name ? ` • ${curriculum.name}` : "";
        const pathwayText = pathway?.name ? ` • ${pathway.name}` : "";

        return {
          id: idOf(row.id),
          row,
          className,
          subjectName,
          teacherName,
          periodName,
          academicStructureName,
          organizationId: curriculumSubject?.organizationId,
          display: `${className} • ${subjectName}${subjectCode ? ` (${subjectCode})` : ""} • ${periodName} • ${teacherName}${curriculumText}${pathwayText}`,
        };
      })
      .sort((a, b) => a.display.localeCompare(b.display));
  }, [
    classSubjects,
    classMap,
    subjectMap,
    teacherMap,
    academicStructureMap,
    periodMap,
    curriculumSubjectMap,
    curriculumMap,
    pathwayMap,
  ]);

  const optionMap = useMemo(
    () => new Map(classSubjectOptions.map((row) => [row.id, row])),
    [classSubjectOptions],
  );

  const gradeRuleCount = useMemo(() => {
    const map = new Map<string, number>();
    gradeRules.forEach((rule: any) => {
      const id = idOf(rule.gradingStructureId);
      if (!id) return;
      map.set(id, (map.get(id) || 0) + 1);
    });
    return map;
  }, [gradeRules]);

  const entryCountByClassSubject = useMemo(() => {
    const map = new Map<string, number>();
    entries.forEach((entry: any) => {
      const id = idOf(entry.classSubjectId);
      if (!id) return;
      map.set(id, (map.get(id) || 0) + 1);
    });
    return map;
  }, [entries]);

  const activeApplicabilityClassSubjectIds = useMemo(() => {
    return new Set(
      applicabilities
        .filter(isActiveRow)
        .map((row: any) => idOf(row.classSubjectId)),
    );
  }, [applicabilities]);

  const viewRows = useMemo<ApplicabilityViewRow[]>(() => {
    return applicabilities.map((row: any) => {
      const id = idOf(row.id);
      const classSubjectId = idOf(row.classSubjectId);
      const option = optionMap.get(classSubjectId);
      const structure = assessmentStructureMap.get(
        idOf(row.assessmentStructureId),
      ) as any;
      const grading = gradingStructureMap.get(idOf(row.gradingStructureId)) as any;
      const organization = organizationMap.get(idOf(row.organizationId)) as any;

      return {
        id,
        row,
        classSubjectId,
        className: option?.className || "Unknown class",
        subjectName: option?.subjectName || "Unknown subject",
        teacherName: option?.teacherName || "No teacher",
        periodName: option?.periodName || "No period",
        academicStructureName:
          option?.academicStructureName || "No academic structure",
        assessmentName: structure?.name || "Unknown assessment",
        gradingName: grading?.name || "No grading",
        organizationName: organization?.name || "No organization",
        gradeRuleCount: gradeRuleCount.get(idOf(row.gradingStructureId)) || 0,
        groupCode: row.groupCode || "",
        isElective: !!row.isElective,
        active: isActiveRow(row),
        locked: !!row.locked,
        entryCount: entryCountByClassSubject.get(classSubjectId) || 0,
      };
    });
  }, [
    applicabilities,
    assessmentStructureMap,
    entryCountByClassSubject,
    gradeRuleCount,
    gradingStructureMap,
    optionMap,
    organizationMap,
  ]);

  const selectedClass = useMemo(
    () =>
      selectedClassId ? (classMap.get(idOf(selectedClassId)) as any) : null,
    [classMap, selectedClassId],
  );

  const selectedClassSubjectOptions = useMemo(() => {
    if (!selectedClassId) return [];
    return classSubjectOptions.filter((option) =>
      sameId((option.row as any).classId, selectedClassId),
    );
  }, [classSubjectOptions, selectedClassId]);

  const classCards = useMemo<ClassApplicabilityView[]>(() => {
    const term = search.trim().toLowerCase();

    return classes
      .filter(isActiveRow)
      .map((classRow: any) => {
        const id = idOf(classRow.id);
        const options = classSubjectOptions.filter((option) =>
          sameId((option.row as any).classId, id),
        );
        const optionIds = new Set(options.map((option) => option.id));
        const applicabilityRows = viewRows.filter((row) =>
          optionIds.has(row.classSubjectId),
        );
        const activeRows = applicabilityRows.filter((row) => row.active);

        return {
          id,
          row: classRow,
          name: classRow.name || `Class ${id}`,
          code: classRow.code || "",
          subjectCount: options.length,
          applicabilityCount: applicabilityRows.length,
          missingCount: Math.max(0, options.length - activeRows.length),
          activeCount: activeRows.length,
        };
      })
      .filter((item) => {
        if (!term) return true;
        return `${item.name} ${item.code} ${item.subjectCount} subjects`
          .toLowerCase()
          .includes(term);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [classSubjectOptions, classes, search, viewRows]);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();

    return viewRows.filter((row) => {
      if (!selectedClassId) return false;
      const option = optionMap.get(row.classSubjectId);
      if (!sameId((option?.row as any)?.classId, selectedClassId)) return false;

      const haystack = [
        row.className,
        row.subjectName,
        row.teacherName,
        row.periodName,
        row.academicStructureName,
        row.assessmentName,
        row.gradingName,
        row.organizationName,
        row.groupCode,
      ]
        .join(" ")
        .toLowerCase();

      const searchOk = !term || haystack.includes(term);
      const statusOk =
        statusFilter === "all" ||
        (statusFilter === "active" ? row.active : !row.active);
      const structureOk =
        structureFilter === "all" ||
        sameId((row.row as any).assessmentStructureId, structureFilter);

      return searchOk && statusOk && structureOk;
    });
  }, [
    optionMap,
    search,
    selectedClassId,
    statusFilter,
    structureFilter,
    viewRows,
  ]);

  const missingClassSubjects = selectedClassSubjectOptions.filter(
    (option) => !activeApplicabilityClassSubjectIds.has(option.id),
  );

  const scopedViewRows = selectedClassId
    ? viewRows.filter((row) =>
        sameId(
          (optionMap.get(row.classSubjectId)?.row as any)?.classId,
          selectedClassId,
        ),
      )
    : [];
  const activeCount = scopedViewRows.filter((row) => row.active).length;
  const archivedCount = scopedViewRows.length - activeCount;
  const coverage = selectedClassSubjectOptions.length
    ? Math.round(
        ((selectedClassSubjectOptions.length - missingClassSubjects.length) /
          selectedClassSubjectOptions.length) *
          100,
      )
    : 0;

  const activeFilterCount = useMemo(
    () =>
      [structureFilter, statusFilter].filter((value) => value !== "all").length,
    [structureFilter, statusFilter],
  );

  const countsByAssessment = useMemo(
    () => groupedCounts(scopedViewRows, (row) => row.assessmentName),
    [scopedViewRows],
  );
  const countsByStatus = useMemo(
    () =>
      groupedCounts(scopedViewRows, (row) =>
        row.active ? "Active" : "Inactive",
      ),
    [scopedViewRows],
  );
  const countsByAcademic = useMemo(
    () => groupedCounts(scopedViewRows, (row) => row.academicStructureName),
    [scopedViewRows],
  );

  const requireTenant = () => {
    if (!authenticated || !accountId || !schoolId || !branchId) {
      showToast("error", "Sign in and select a school branch first.");
      return false;
    }
    return true;
  };

  const clearFilters = () => {
    setStructureFilter("all");
    setStatusFilter("all");
  };

  const updateForm = (patch: Partial<ApplicabilityForm>) =>
    setForm((current) => ({ ...current, ...patch }));

  const openCreate = () => {
    if (!requireTenant()) return;
    if (!selectedClassId) {
      showToast(
        "info",
        "Select a class first, then add applicability for its class subjects.",
      );
      return;
    }

    setSelectedItem(null);
    setModalClassId(String(selectedClassId));
    setForm({
      ...emptyForm(),
      assessmentStructureId: structureFilter !== "all" ? structureFilter : "",
    });
    setModalOpen(true);
  };

  const openCreateForClassSubject = (classSubjectId: string) => {
    if (!requireTenant()) return;

    setSelectedItem(null);
    setModalClassId(
      String(
        (optionMap.get(classSubjectId)?.row as any)?.classId ||
          selectedClassId ||
          "",
      ),
    );
    setForm({
      ...emptyForm(),
      classSubjectId: String(classSubjectId),
      assessmentStructureId: structureFilter !== "all" ? structureFilter : "",
      organizationId: String(
        optionMap.get(classSubjectId)?.organizationId || "",
      ),
    });
    setModalOpen(true);
  };

  const openEdit = (item: ApplicabilityViewRow | AssessmentApplicability) => {
    const row: any = "row" in item ? item.row : item;

    setSelectedItem(null);
    setModalClassId(
      String(
        (optionMap.get(idOf(row.classSubjectId))?.row as any)?.classId ||
          selectedClassId ||
          "",
      ),
    );
    setForm({
      id: idOf(row.id),
      classSubjectId: String(row.classSubjectId || ""),
      assessmentStructureId: String(row.assessmentStructureId || ""),
      gradingStructureId: String(row.gradingStructureId || ""),
      organizationId: String(row.organizationId || ""),
      groupCode: row.groupCode || "",
      isElective: !!row.isElective,
      active: isActiveRow(row),
      locked: !!row.locked,
    });
    setModalOpen(true);
  };

  const validate = () => {
    if (!form.classSubjectId) return "Select class subject.";
    if (!form.assessmentStructureId) return "Select assessment structure.";

    const duplicate = applicabilities.find((row: any) => {
      if (form.id && sameId(row.id, form.id)) return false;
      return (
        sameId(row.classSubjectId, form.classSubjectId) && isActiveRow(row)
      );
    });

    if (duplicate && form.active) {
      return "This class subject already has an active applicability. Edit or archive the existing one first.";
    }

    return "";
  };

  const save = async (event?: React.FormEvent) => {
    event?.preventDefault();

    if (!requireTenant()) return;

    const error = validate();
    if (error) {
      showToast("error", error);
      return;
    }

    try {
      setSaving(true);

      const selectedOption = optionMap.get(idOf(form.classSubjectId));
      const existing = form.id
        ? applicabilities.find((row: any) => sameId(row.id, form.id))
        : undefined;

      const payload: Partial<AssessmentApplicability> = {
        accountId,
        schoolId: schoolId,
        branchId: branchId,
        classSubjectId: idOf(form.classSubjectId),
        assessmentStructureId: idOf(form.assessmentStructureId),
        gradingStructureId: idOf(form.gradingStructureId) || undefined,
        organizationId:
          idOf(form.organizationId) ||
          selectedOption?.organizationId ||
          undefined,
        groupCode: form.groupCode.trim() || undefined,
        isElective: form.isElective,
        active: form.active,
        locked: form.locked,
        isDeleted: false,
      } as Partial<AssessmentApplicability>;

      if (form.id && existing) {
        await updateLocal(
          "assessmentApplicabilities",
          String(form.id),
          payload,
        );
      } else {
        await createLocal(
          "assessmentApplicabilities",
          payload as AssessmentApplicability,
        );
      }

      setModalOpen(false);
      showToast("success", "Assessment applicability saved.");
      await load();
    } catch (error) {
      console.error("Failed to save assessment applicability:", error);
      showToast("error", "Could not save applicability.");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (row: ApplicabilityViewRow) => {
    const entryCount = row.entryCount;

    const confirmed = window.confirm(
      entryCount
        ? `This class subject already has ${entryCount} score record(s). Archive anyway?`
        : "Archive this applicability?",
    );

    if (!confirmed) return;

    await softDeleteLocal("assessmentApplicabilities", row.id);
    setSelectedItem(null);
    showToast("success", "Applicability archived.");
    await load();
  };

  // Shared Branch Admin actions; these replace this module's former toolbar.
  // The Setup route is the active RolePortalShell destination.
  useRegisterBranchWorkspaceToolbar("setupWorkspace", {
    add: () => openCreate(),
    search: setSearch,
    filter: () => setFilterOpen(true),
    more: () => setMoreOpen(true),
  });
  useRegisterBranchWorkspaceToolbar("assessmentApplicability", {
    add: () => openCreate(),
    search: setSearch,
    filter: () => setFilterOpen(true),
    more: () => setMoreOpen(true),
  });

  if (loading || accountLoading || settingsLoading || contextLoading) {
    return (
      <State
        primary={primary}
        title="Opening Assessment Applicability..."
        text="Checking class subjects, assessment structures and grading structures."
      />
    );
  }

  if (!authenticated || !accountId) {
    return (
      <State
        primary={primary}
        title="Redirecting to login..."
        text="You must sign in before managing assessment applicability."
      />
    );
  }

  if (!schoolId || !branchId) {
    return (
      <main
        className="ba-page"
        style={{ "--ba-primary": primary } as React.CSSProperties}
      >
        <style>{assessmentApplicabilityCss}</style>
        <section className="ba-state">
          <h2>Select a branch first</h2>
          <p>Assessment applicability belongs to one active school branch.</p>
          <button
            type="button"
            className="ba-state-button"
            onClick={() => router.push("/account")}
          >
            Go to Account Setup
          </button>
        </section>
      </main>
    );
  }

  return (
    <main
      ref={applicabilityMainRef}
      className="ba-page assessment-applicability-page"
      style={{ "--ba-primary": primary } as React.CSSProperties}
    >
      <style>{assessmentApplicabilityCss}</style>

      {toast && (
        <section className={`ba-toast ${toast.tone}`}>
          {toast.message}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Close notification"
          >
            ✕
          </button>
        </section>
      )}

      

      {!assessmentStructures.length && (
        <section className="ba-warning">
          Create at least one assessment structure before assigning
          applicability.
        </section>
      )}

      {!gradingStructures.length && (
        <section className="ba-warning">
          No grading structure found. Applicability can save without grading, but
          reports need grading rules.
        </section>
      )}

      {!selectedClassId ? (
        <section className="ba-list applicability-list">
          {classCards.map((item) => (
            <ClassPickerRow
              key={String(item.id)}
              item={item}
              onOpen={() => {
                setSelectedClassId(String(item.id));
                setSearch("");
              }}
            />
          ))}

          {!classCards.length && (
            <Empty
              icon="🏫"
              title="No classes found"
              text="Select or create a class first, then manage the assessment applicability for its class subjects."
            />
          )}
        </section>
      ) : (
        <>
          <section
            className="ba-applicability-class-nav"
            aria-label="Selected class navigation"
          >
            <button
              type="button"
              className="ba-applicability-class-back"
              aria-label="Back to classes"
              title="Back to classes"
              onClick={() => {
                setSelectedClassId("");
                setSelectedItem(null);
                setSearch("");
              }}
            >
              <span className="ba-applicability-back-arrow" aria-hidden="true">←</span>
              <span className="ba-applicability-back-label">Classes</span>
            </button>
            <strong
              className="ba-applicability-class-name"
              title={(selectedClass as any)?.name || "Selected class"}
            >
              {(selectedClass as any)?.name || "Selected class"}
            </strong>
            <span className="ba-applicability-class-count">
              {selectedClassSubjectOptions.length} subject(s)
            </span>
            <button
              type="button"
              className="ba-applicability-class-filter"
              aria-label="Filter class applicability"
              title="Filter applicability"
              onClick={() => setFilterOpen(true)}
            >
              Filter
            </button>
          </section>

          {activeFilterCount > 0 && (
            <></>
          )}

          {viewMode === "summary" && (
            <section className="ba-analysis-grid">
              <AnalysisCard
                title="By Assessment"
                rows={countsByAssessment}
                total={scopedViewRows.length}
              />
              <AnalysisCard
                title="By Academic Structure"
                rows={countsByAcademic}
                total={scopedViewRows.length}
              />
              <AnalysisCard
                title="By Status"
                rows={countsByStatus}
                total={scopedViewRows.length}
              />
              <article className="ba-analysis ba-current-filter">
                <span>Coverage</span>
                <strong>{coverage}%</strong>
                <p>
                  {activeCount} active · {archivedCount} archived ·{" "}
                  {missingClassSubjects.length} missing · {entries.length} score
                  records.
                </p>
              </article>
            </section>
          )}

          {viewMode === "table" && (
            <TableView
              rows={filteredRows}
              openEdit={openEdit}
              archive={archive}
            />
          )}

          {viewMode === "cards" && (
            <section className="ba-list applicability-list">
              {filteredRows.map((row) => (
                <ApplicabilityListRow
                  key={String(row.id)}
                  item={row}
                  onOpen={() => setSelectedItem(row)}
                />
              ))}

              {!!missingClassSubjects.length && (
                <button
                  type="button"
                  className="student-row missing-row"
                  onClick={() =>
                    openCreateForClassSubject(missingClassSubjects[0].id)
                  }
                >
                  <span className="app-icon warning">⚠️</span>
                  <span className="student-main">
                    <strong>
                      {missingClassSubjects.length} class subject(s) need setup
                    </strong>
                    <small>
                      Tap to start with {missingClassSubjects[0]?.className} ·{" "}
                      {missingClassSubjects[0]?.subjectName}
                    </small>
                    <em>Missing applicability prevents clean score entry.</em>
                  </span>
                  <span className="student-side">
                    <span className="status-dot-mini orange" />
                    <i>⋯</i>
                  </span>
                </button>
              )}

              {!filteredRows.length && (
                <Empty
                  icon="🔗"
                  title="No assessment applicability"
                  text="Connect a class subject to an assessment structure and grading structure."
                />
              )}
            </section>
          )}
        </>
      )}

      {filterOpen && (
        <BranchViewportPortal themeSourceClass=".assessment-applicability-page"><FilterSheet
          search={search}
          setSearch={setSearch}
          assessmentStructures={assessmentStructures}
          structureFilter={structureFilter}
          statusFilter={statusFilter}
          setStructureFilter={setStructureFilter}
          setStatusFilter={setStatusFilter}
          clearFilters={clearFilters}
          onClose={() => setFilterOpen(false)}
        /></BranchViewportPortal>
      )}

      {moreOpen && (
        <BranchViewportPortal themeSourceClass=".assessment-applicability-page"><MoreSheet
          viewMode={viewMode}
          setViewMode={(mode) => {
            setViewMode(mode);
            setMoreOpen(false);
          }}
          onRefresh={async () => {
            setMoreOpen(false);
            await load();
          }}
          onClose={() => setMoreOpen(false)}
        /></BranchViewportPortal>
      )}

      {selectedItem && (
        <BranchViewportPortal themeSourceClass=".assessment-applicability-page"><ActionSheet
          item={selectedItem}
          openEdit={openEdit}
          archive={archive}
          onClose={() => setSelectedItem(null)}
        /></BranchViewportPortal>
      )}

      {modalOpen && (
        <BranchViewportPortal themeSourceClass=".assessment-applicability-page"><ApplicabilityModal
          form={form}
          saving={saving}
          classSubjectOptions={classSubjectOptions}
          classes={classes}
          modalClassId={modalClassId}
          setModalClassId={setModalClassId}
          assessmentStructures={assessmentStructures}
          gradingStructures={gradingStructures}
          organizations={organizations}
          gradeRuleCount={gradeRuleCount}
          optionMap={optionMap}
          updateForm={updateForm}
          setModalOpen={setModalOpen}
          save={save}
        /></BranchViewportPortal>
      )}
    </main>
  );
}

function State({
  primary,
  title,
  text,
}: {
  primary: string;
  title: string;
  text: string;
}) {
  return (
    <main
      className="ba-page"
      style={{ "--ba-primary": primary } as React.CSSProperties}
    >
      <style>{assessmentApplicabilityCss}</style>
      <section className="ba-state">
        <div className="ba-spinner" />
        <h2>{title}</h2>
        <p>{text}</p>
      </section>
    </main>
  );
}

function ClassPickerRow({
  item,
  onOpen,
}: {
  item: ClassApplicabilityView;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="student-row applicability-row"
      onClick={onOpen}
    >
      <span className="app-icon">🏫</span>

      <span className="student-main">
        <strong>{item.name}</strong>
        <small>
          {item.subjectCount} class subject(s) · {item.activeCount} active
          setup(s)
        </small>
        <em>
          {item.missingCount
            ? `${item.missingCount} missing applicability`
            : "Applicability complete"}
        </em>
      </span>

      <span className="student-side">
        <span
          className={`status-dot-mini ${item.missingCount ? "orange" : "green"}`}
        />
        <i>›</i>
      </span>
    </button>
  );
}

function ApplicabilityListRow({
  item,
  onOpen,
}: {
  item: ApplicabilityViewRow;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className="student-row applicability-row"
      onClick={onOpen}
    >
      <span className="app-icon">🔗</span>

      <span className="student-main">
        <strong>
          {item.className} · {item.subjectName}
        </strong>
        <small>
          {item.assessmentName} · {item.gradingName}
        </small>
        <em>
          {item.teacherName} · {item.periodName} · {item.entryCount} records
        </em>
      </span>

      <span className="student-side">
        <span
          className={`status-dot-mini ${item.active ? "green" : "gray"}`}
          title={item.active ? "Active" : "Inactive"}
        />
        <i>⋯</i>
      </span>
    </button>
  );
}

function FilterSheet({
  search,
  setSearch,
  assessmentStructures,
  structureFilter,
  statusFilter,
  setStructureFilter,
  setStatusFilter,
  clearFilters,
  onClose,
}: {
  search: string;
  setSearch: (value: string) => void;
  assessmentStructures: AssessmentStructure[];
  structureFilter: string;
  statusFilter: StatusFilter;
  setStructureFilter: (value: string) => void;
  setStatusFilter: (value: StatusFilter) => void;
  clearFilters: () => void;
  onClose: () => void;
}) {
  return (
    <div className="ba-sheet-backdrop" role="dialog" aria-modal="true">
      <section className="ba-sheet">
        <div className="ba-sheet-head">
          <div>
            <h2>Filters</h2>
            <p>Filter by assessment structure and status.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close filters">
            ✕
          </button>
        </div>

        <div className="ba-form compact">
        <div className="ba-record-search-in-filter"><span>Search</span><input
          type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder="Search records" aria-label="Search records" /></div>
          <label>
            <span>Assessment Structure</span>
            <select
              value={structureFilter}
              onChange={(event) => setStructureFilter(event.target.value)}
            >
              <option value="all">All assessment structures</option>
              {assessmentStructures.map((row: any) => (
                <option key={String(row.id)} value={String(row.id)}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Status</span>
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as StatusFilter)
              }
            >
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive / Archived</option>
            </select>
          </label>
        </div>

        <div className="ba-sheet-actions">
          <button type="button" onClick={clearFilters}>
            Clear
          </button>
          <button type="button" className="primary" onClick={onClose}>
            Apply
          </button>
        </div>
      </section>
    </div>
  );
}

function MoreSheet({
  viewMode,
  setViewMode,
  onRefresh,
  onClose,
}: {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  onRefresh: () => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <div className="ba-sheet-backdrop" role="dialog" aria-modal="true">
      <section className="ba-sheet small">
        <div className="ba-sheet-head">
          <div>
            <h2>More</h2>
            <p>Advanced views are here so the main page stays simple.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close menu">
            ✕
          </button>
        </div>

        <div className="ba-menu-list">
          <button
            type="button"
            className={viewMode === "cards" ? "active" : ""}
            onClick={() => setViewMode("cards")}
          >
            <span>☰</span>
            <b>List view</b>
            <small>Compact applicability cards</small>
          </button>

          <button
            type="button"
            className={viewMode === "table" ? "active" : ""}
            onClick={() => setViewMode("table")}
          >
            <span>☷</span>
            <b>Table view</b>
            <small>Dense records for laptop work</small>
          </button>

          <button
            type="button"
            className={viewMode === "summary" ? "active" : ""}
            onClick={() => setViewMode("summary")}
          >
            <span>◔</span>
            <b>Analytics</b>
            <small>Coverage and setup summaries</small>
          </button>

          <button type="button" onClick={onRefresh}>
            <span>↻</span>
            <b>Refresh</b>
            <small>Reload local branch records</small>
          </button>
        </div>
      </section>
    </div>
  );
}

function ActionSheet({
  item,
  openEdit,
  archive,
  onClose,
}: {
  item: ApplicabilityViewRow;
  openEdit: (row: ApplicabilityViewRow | AssessmentApplicability) => void;
  archive: (row: ApplicabilityViewRow) => void | Promise<void>;
  onClose: () => void;
}) {
  return (
    <div className="ba-sheet-backdrop" role="dialog" aria-modal="true">
      <section className="ba-sheet small">
        <div className="ba-sheet-profile">
          <div>
            <h2>
              {item.className} · {item.subjectName}
            </h2>
            <p>
              {item.assessmentName} · {item.active ? "Active" : "Inactive"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close applicability actions"
          >
            ✕
          </button>
        </div>

        <div className="student-detail-strip">
          <span>
            <b>Teacher</b>
            {item.teacherName}
          </span>
          <span>
            <b>Entries</b>
            {item.entryCount}
          </span>
          <span>
            <b>Rules</b>
            {item.gradeRuleCount}
          </span>
        </div>

        <div className="ba-menu-list">
          <button type="button" onClick={() => openEdit(item)}>
            <span>✎</span>
            <b>Edit applicability</b>
            <small>Update assessment, grading, group, status and lock</small>
          </button>

          <button
            type="button"
            className="danger"
            onClick={() => archive(item)}
          >
            <span>⌫</span>
            <b>Archive</b>
            <small>Soft delete this applicability locally</small>
          </button>
        </div>
      </section>
    </div>
  );
}

function TableView({
  rows,
  openEdit,
  archive,
}: {
  rows: ApplicabilityViewRow[];
  openEdit: (row: ApplicabilityViewRow | AssessmentApplicability) => void;
  archive: (row: ApplicabilityViewRow) => void | Promise<void>;
}) {
  return (
    <section className="ba-table-card">
      <div className="ba-table-scroll">
        <table>
          <thead>
            <tr>
              <th>Applicabilities ({rows.length})</th>
              <th>Assessment</th>
              <th>Grading</th>
              <th>Organization</th>
              <th>Group</th>
              <th>Entries</th>
              <th>Status</th>
              <th>Updated</th>
              <th>Actions</th>
            </tr>
          </thead>

          <tbody>
            {rows.map((row) => (
              <tr key={String(row.id)}>
                <td>
                  <strong>
                    {row.className} · {row.subjectName}
                  </strong>
                  <span>
                    {row.teacherName} · {row.periodName}
                  </span>
                </td>
                <td>{row.assessmentName}</td>
                <td>
                  {row.gradingName}
                  {row.gradingName !== "No grading" ? (
                    <span>{row.gradeRuleCount} rule(s)</span>
                  ) : null}
                </td>
                <td>{row.organizationName}</td>
                <td>
                  {row.groupCode || "—"}
                  {row.isElective ? <span>Elective</span> : null}
                </td>
                <td>{row.entryCount}</td>
                <td>
                  <div className="ba-chip-row">
                    <Chip tone={row.active ? "green" : "gray"}>
                      {row.active ? "Active" : "Inactive"}
                    </Chip>
                    {row.locked && <Chip tone="purple">Locked</Chip>}
                  </div>
                </td>
                <td>
                  {timeText(
                    (row.row as any).updatedAt || (row.row as any).createdAt,
                  )}
                </td>
                <td>
                  <div className="ba-table-actions">
                    <button type="button" onClick={() => openEdit(row)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="ba-delete"
                      onClick={() => archive(row)}
                    >
                      Archive
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {!rows.length && (
          <div className="ba-empty-table">
            No applicability matches your filters.
          </div>
        )}
      </div>
    </section>
  );
}

function ApplicabilityModal({
  form,
  saving,
  classSubjectOptions,
  classes,
  modalClassId,
  setModalClassId,
  assessmentStructures,
  gradingStructures,
  organizations,
  gradeRuleCount,
  optionMap,
  updateForm,
  setModalOpen,
  save,
}: {
  form: ApplicabilityForm;
  saving: boolean;
  classSubjectOptions: ClassSubjectOption[];
  classes: Class[];
  modalClassId: string;
  setModalClassId: (value: string) => void;
  assessmentStructures: AssessmentStructure[];
  gradingStructures: GradingStructure[];
  organizations: Organization[];
  gradeRuleCount: Map<string, number>;
  optionMap: Map<string, ClassSubjectOption>;
  updateForm: (patch: Partial<ApplicabilityForm>) => void;
  setModalOpen: (open: boolean) => void;
  save: (event?: React.FormEvent) => void;
}) {
  const visibleClassSubjectOptions = classSubjectOptions.filter(
    (option) =>
      !modalClassId || sameId((option.row as any).classId, modalClassId),
  );

  return (
    <BranchViewportPortal themeSourceClass=".assessment-applicability-page"><div className="ba-modal-backdrop">
      <form className="ba-modal" onSubmit={save}>
        <div className="ba-modal-head">
          <div>
            <h2>
              {form.id
                ? "Edit Assessment Applicability"
                : "New Assessment Applicability"}
            </h2>
            <p>
              Activate assessment entry for one class subject. This is the
              source of truth for score entry.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label="Close applicability form"
          >
            ✕
          </button>
        </div>

        <section className="ba-form-section">
          <h3>Applicability Details</h3>
          <div className="ba-form">
            <label className="wide">
              <span>Class</span>
              <select
                value={modalClassId}
                onChange={(event) => {
                  setModalClassId(event.target.value);
                  updateForm({ classSubjectId: "", organizationId: "" });
                }}
              >
                <option value="">Select class first</option>
                {classes.map((row: any) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="wide">
              <span>Class Subject</span>
              <select
                value={form.classSubjectId}
                onChange={(event) => {
                  const id = idOf(event.target.value);
                  const option = optionMap.get(id);
                  updateForm({
                    classSubjectId: event.target.value,
                    organizationId: String(option?.organizationId || ""),
                  });
                }}
              >
                <option value="">Select class subject</option>
                {visibleClassSubjectOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.subjectName} · {option.teacherName} ·{" "}
                    {option.periodName}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Assessment Structure</span>
              <select
                value={form.assessmentStructureId}
                onChange={(event) =>
                  updateForm({ assessmentStructureId: event.target.value })
                }
              >
                <option value="">Select assessment</option>
                {assessmentStructures.map((row: any) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Grading System</span>
              <select
                value={form.gradingStructureId}
                onChange={(event) =>
                  updateForm({ gradingStructureId: event.target.value })
                }
              >
                <option value="">No grading structure</option>
                {gradingStructures.map((row: any) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {row.name} ({gradeRuleCount.get(idOf(row.id)) || 0} rules)
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Organization</span>
              <select
                value={form.organizationId}
                onChange={(event) =>
                  updateForm({ organizationId: event.target.value })
                }
              >
                <option value="">No organization</option>
                {organizations.map((row: any) => (
                  <option key={String(row.id)} value={String(row.id)}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Group Code</span>
              <input
                value={form.groupCode}
                onChange={(event) =>
                  updateForm({ groupCode: event.target.value })
                }
                placeholder="Core, Elective, Group A..."
              />
            </label>

            <label>
              <span>Elective</span>
              <select
                value={form.isElective ? "yes" : "no"}
                onChange={(event) =>
                  updateForm({ isElective: event.target.value === "yes" })
                }
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </label>

            <label>
              <span>Status</span>
              <select
                value={form.active ? "active" : "inactive"}
                onChange={(event) =>
                  updateForm({ active: event.target.value === "active" })
                }
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>

            <label>
              <span>Lock</span>
              <select
                value={form.locked ? "locked" : "open"}
                onChange={(event) =>
                  updateForm({ locked: event.target.value === "locked" })
                }
              >
                <option value="open">Open</option>
                <option value="locked">Locked</option>
              </select>
            </label>
          </div>
        </section>

        <section className="ba-note">
          <strong>Rule:</strong> One active applicability per class subject.
          Archive the old one before assigning another active setup.
        </section>

        <div className="ba-modal-actions">
          <button type="button" onClick={() => setModalOpen(false)}>
            Cancel
          </button>
          <button type="submit" disabled={saving}>
            {saving
              ? "Saving..."
              : form.id
                ? "Save Changes"
                : "Create Applicability"}
          </button>
        </div>
      </form>
    </div></BranchViewportPortal>
  );
}

function groupedCounts(
  rows: ApplicabilityViewRow[],
  keyFn: (item: ApplicabilityViewRow) => string,
) {
  const map = new Map<string, number>();
  rows.forEach((row) => {
    const key = keyFn(row) || "Unknown";
    map.set(key, (map.get(key) || 0) + 1);
  });

  return Array.from(map.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

function AnalysisCard({
  title,
  rows,
  total,
}: {
  title: string;
  rows: { label: string; value: number }[];
  total: number;
}) {
  return (
    <article className="ba-analysis">
      <span>{title}</span>
      <strong>{rows.reduce((sum, row) => sum + row.value, 0)}</strong>
      <div className="ba-analysis-list">
        {rows.slice(0, 8).map((row) => {
          const share = total ? Math.round((row.value / total) * 100) : 0;
          return (
            <section key={row.label}>
              <div>
                <b>{row.label}</b>
                <small>
                  {row.value} · {share}%
                </small>
              </div>
              <div className="ba-progress">
                <i style={{ width: `${Math.max(4, share)}%` }} />
              </div>
            </section>
          );
        })}
        {!rows.length && <p>No data available.</p>}
      </div>
    </article>
  );
}

export const assessmentApplicabilityCss = `
@keyframes spin { to { transform: rotate(360deg); } }
.ba-page{--ease:cubic-bezier(.2,.8,.2,1);min-height:100dvh;width:100%;max-width:100%;min-width:0;padding:calc(8px * var(--local-density-scale,1));padding-bottom:max(40px,env(safe-area-inset-bottom));background:radial-gradient(circle at top left,color-mix(in srgb,var(--ba-primary) 9%,transparent),transparent 30rem),var(--bg,#f7f8fb);color:var(--text,#111827);font-family:var(--font-family,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif);font-size:var(--font-size,14px);overflow-x:hidden}
.ba-page *,.ba-page *::before,.ba-page *::after{box-sizing:border-box;min-width:0}
.ba-page button,.ba-page input,.ba-page select,.ba-page textarea{font:inherit;max-width:100%}
.ba-page button{-webkit-tap-highlight-color:transparent}
.ba-page input,.ba-page select,.ba-page textarea{width:100%;min-height:44px;border:1px solid var(--input-border,var(--border,rgba(0,0,0,.10)));border-radius:16px;padding:0 12px;background:var(--input-bg,var(--surface,#fff));color:var(--input-text,var(--text,#111827));outline:none;font-weight:750}
.ba-page input:focus,.ba-page select:focus,.ba-page textarea:focus{border-color:color-mix(in srgb,var(--ba-primary) 52%,var(--border,rgba(0,0,0,.10)));box-shadow:0 0 0 4px color-mix(in srgb,var(--ba-primary) 12%,transparent)}

.ba-state,.ba-search-card,.ba-card,.ba-table-card,.ba-analysis,.ba-empty,.ba-sheet,.ba-modal,.student-row,.ba-warning,.ba-note{background:var(--card-bg,var(--surface,#fff));border:1px solid var(--border,rgba(0,0,0,.10));box-shadow:0 12px 28px rgba(15,23,42,.045)}
.ba-state{min-height:min(420px,calc(100dvh - 32px));width:min(520px,100%);margin:0 auto;display:grid;place-items:center;align-content:center;gap:10px;padding:22px;border-radius:28px;text-align:center}
.ba-spinner{width:38px;height:38px;border-radius:999px;border:4px solid color-mix(in srgb,var(--ba-primary) 18%,transparent);border-top-color:var(--ba-primary);animation:spin .8s linear infinite}
.ba-state h2{margin:0;color:var(--text,#111827);font-size:22px;font-weight:1000;letter-spacing:-.04em}
.ba-state p{max-width:34rem;margin:0;color:var(--muted,#64748b);font-size:13px;line-height:1.6}
.ba-state-button{min-height:42px;border:0;border-radius:999px;padding:0 16px;background:var(--ba-primary);color:#fff;font-weight:950;cursor:pointer}

.ba-toast{position:sticky;top:8px;z-index:40;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;padding:12px 14px;border-radius:18px;font-size:13px;font-weight:850;box-shadow:0 18px 40px rgba(15,23,42,.12)}
.ba-toast.success{background:rgba(34,197,94,.14);color:#166534}.ba-toast.error{background:rgba(239,68,68,.12);color:#991b1b}.ba-toast.info{background:rgba(59,130,246,.13);color:#1d4ed8}
.ba-toast button{border:0;background:transparent;color:currentColor;font-weight:1000;cursor:pointer}

.ba-icon-button,.ba-filter-button,.ba-add-inline{width:42px;height:42px;border:1px solid var(--border,rgba(0,0,0,.10));border-radius:999px;display:grid;place-items:center;background:var(--card-bg,var(--surface,#fff));color:var(--text,#111827);font-size:18px;font-weight:1000;cursor:pointer;box-shadow:0 10px 22px rgba(15,23,42,.045)}
.ba-add-inline{flex:0 0 42px;border-color:var(--ba-primary);background:var(--ba-primary);color:#fff;font-size:25px;line-height:1;box-shadow:0 12px 28px color-mix(in srgb,var(--ba-primary) 22%,transparent)}
.ba-search-card{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:8px;align-items:center;margin-top:2px;padding:8px;border-radius:24px}
.ba-search{min-width:0;display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:8px;min-height:44px;padding:0 11px;border-radius:18px;background:color-mix(in srgb,var(--muted,#64748b) 7%,transparent)}
.ba-search span{color:var(--muted,#64748b);font-size:17px;font-weight:1000}
.ba-search input{min-height:42px;border:0;padding:0;border-radius:0;background:transparent;box-shadow:none;font-size:14px}
.ba-slider-icon{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.ba-filter-button{position:relative;background:color-mix(in srgb,var(--ba-primary) 8%,var(--card-bg,#fff));color:var(--ba-primary)}
.ba-filter-button.active{background:var(--ba-primary);color:#fff;border-color:var(--ba-primary)}
.ba-filter-button b{position:absolute;top:-4px;right:-4px;min-width:19px;height:19px;display:grid;place-items:center;border-radius:999px;background:#ef4444;color:#fff;font-size:10px;border:2px solid var(--card-bg,#fff)}
.ba-filter-chips{display:flex;gap:7px;overflow-x:auto;padding:8px 1px 0;scrollbar-width:none;-ms-overflow-style:none}
.ba-filter-chips::-webkit-scrollbar{display:none}
.ba-filter-chips button{flex:0 0 auto;min-height:31px;border:0;border-radius:999px;padding:0 10px;background:color-mix(in srgb,var(--ba-primary) 11%,transparent);color:var(--ba-primary);font-size:11px;font-weight:950;white-space:nowrap;cursor:pointer}
.class-breadcrumb{padding-top:10px}
.class-breadcrumb button:first-child{background:color-mix(in srgb,var(--muted,#64748b) 10%,transparent);color:var(--text,#111827)}
.ba-warning{margin-top:8px;padding:11px 12px;border-radius:20px;color:#92400e;background:rgba(245,158,11,.08);border-color:rgba(245,158,11,.22);font-size:12px;font-weight:850;line-height:1.5}

.ba-list{display:grid;gap:7px;margin-top:10px}
.applicability-list{grid-template-columns:minmax(0,1fr)}
.student-row{width:100%;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px;border-radius:22px;text-align:left;cursor:pointer;transition:transform .16s var(--ease),box-shadow .16s var(--ease),border-color .16s var(--ease)}
.student-row:hover{transform:translateY(-1px);border-color:color-mix(in srgb,var(--ba-primary) 28%,var(--border,rgba(0,0,0,.10)));box-shadow:0 16px 32px rgba(15,23,42,.075)}
.app-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:16px;background:color-mix(in srgb,var(--ba-primary) 11%,transparent);font-size:18px;color:var(--ba-primary)}
.app-icon.warning{background:rgba(245,158,11,.12);color:#b45309}
.student-main{display:grid;gap:2px;min-width:0}
.student-main strong,.student-main small,.student-main em{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.student-main strong{color:var(--text,#111827);font-size:14px;font-weight:1000;letter-spacing:-.025em}
.student-main small{color:var(--muted,#64748b);font-size:12px;font-weight:850}
.student-main em{color:var(--muted,#64748b);font-size:11px;font-style:normal;font-weight:700}
.student-side{display:inline-flex;align-items:center;gap:10px;color:var(--muted,#64748b)}
.student-side i{font-style:normal;font-weight:1000}
.status-dot-mini{width:10px;height:10px;display:inline-block;border-radius:999px;box-shadow:0 0 0 3px color-mix(in srgb,currentColor 14%,transparent)}
.status-dot-mini.green{background:#22c55e;color:#22c55e}.status-dot-mini.red{background:#ef4444;color:#ef4444}.status-dot-mini.blue{background:#3b82f6;color:#3b82f6}.status-dot-mini.gray{background:#94a3b8;color:#94a3b8}.status-dot-mini.orange{background:#f59e0b;color:#f59e0b}.status-dot-mini.purple{background:#8b5cf6;color:#8b5cf6}

.ba-chip-row{display:flex;flex-wrap:wrap;gap:7px}
.ba-chip{max-width:100%;display:inline-flex;align-items:center;min-height:25px;padding:4px 9px;border-radius:999px;font-size:11px;font-weight:950;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ba-chip.green{background:rgba(34,197,94,.12);color:#16a34a}.ba-chip.red{background:rgba(239,68,68,.12);color:#dc2626}.ba-chip.blue{background:rgba(59,130,246,.12);color:#2563eb}.ba-chip.gray{background:rgba(107,114,128,.12);color:var(--muted,#64748b)}.ba-chip.orange{background:rgba(245,158,11,.14);color:#b45309}.ba-chip.purple{background:rgba(147,51,234,.12);color:#7e22ce}

.ba-table-card{margin-top:10px;border-radius:24px;overflow:hidden}
.ba-table-scroll{width:100%;max-width:100%;overflow-x:auto;border-radius:18px;border:1px solid var(--border,rgba(0,0,0,.10))}
.ba-table-scroll table{width:100%;min-width:1120px;border-collapse:collapse;background:var(--card-bg,var(--surface,#fff))}
.ba-table-scroll th,.ba-table-scroll td{padding:10px;border-bottom:1px solid var(--border,rgba(0,0,0,.08));vertical-align:top;text-align:left;font-size:13px}
.ba-table-scroll th{background:color-mix(in srgb,var(--muted,#64748b) 8%,transparent);color:var(--muted,#64748b);font-size:11px;font-weight:1000;text-transform:uppercase;letter-spacing:.07em}
.ba-table-scroll td strong,.ba-table-scroll td span{display:block}
.ba-table-scroll td strong{font-weight:1000;color:var(--text,#111827)}
.ba-table-scroll td span{margin-top:3px;color:var(--muted,#64748b);font-size:11px}
.ba-table-actions{display:flex;flex-wrap:nowrap;gap:7px;align-items:center}
.ba-table-actions button,.ba-modal-actions button{min-height:34px;border:0;border-radius:999px;padding:0 10px;background:color-mix(in srgb,var(--ba-primary) 10%,var(--card-bg,#fff));color:var(--ba-primary);font-size:11px;font-weight:950;cursor:pointer;white-space:nowrap}
.ba-table-actions button:first-child,.ba-modal-actions button:last-child{background:var(--ba-primary);color:#fff}
.ba-table-actions .ba-delete{color:var(--muted,#64748b);background:color-mix(in srgb,var(--muted,#64748b) 8%,var(--card-bg,#fff))}
.ba-empty-table{padding:22px;text-align:center;color:var(--muted,#64748b);font-weight:850}

.ba-analysis-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin-top:10px}
.ba-analysis{padding:13px;border-radius:22px}
.ba-analysis span{color:var(--muted,#64748b);font-size:11px;font-weight:950;text-transform:uppercase;letter-spacing:.08em}
.ba-analysis strong{display:block;margin-top:8px;color:var(--text,#111827);font-size:clamp(22px,7vw,30px);line-height:1;font-weight:1000;letter-spacing:-.06em;overflow-wrap:anywhere}
.ba-analysis p{margin:8px 0 0;color:var(--muted,#64748b);font-size:12px;line-height:1.5}
.ba-analysis-list{display:grid;gap:10px;margin-top:12px}
.ba-analysis-list section{display:grid;gap:6px;padding:10px;border-radius:16px;background:color-mix(in srgb,var(--muted,#64748b) 8%,transparent)}
.ba-analysis-list section>div:first-child{display:flex;justify-content:space-between;gap:10px}
.ba-analysis-list b,.ba-analysis-list small{font-size:12px}
.ba-analysis-list b{color:var(--text,#111827)}
.ba-analysis-list small{color:var(--muted,#64748b);font-weight:850}
.ba-progress{height:8px;border-radius:999px;background:color-mix(in srgb,var(--muted,#64748b) 18%,transparent);overflow:hidden}
.ba-progress i{display:block;height:100%;border-radius:inherit;background:var(--ba-primary)}
.ba-empty{display:grid;place-items:center;align-content:center;gap:8px;min-height:220px;text-align:center;border-style:dashed;border-radius:22px;padding:13px}
.ba-empty-icon{width:56px;height:56px;display:grid;place-items:center;border-radius:22px;background:color-mix(in srgb,var(--ba-primary) 12%,transparent);font-size:28px}
.ba-empty h3{margin:0;color:var(--text,#111827);font-size:18px;font-weight:1000}
.ba-empty p{margin:0;color:var(--muted,#64748b);font-size:13px;line-height:1.6}

.ba-sheet-backdrop,.ba-modal-backdrop{position:fixed;inset:0;z-index:80;display:grid;place-items:end center;padding:10px;background:rgba(15,23,42,.58);backdrop-filter:blur(12px)}
.ba-sheet{width:min(620px,100%);max-height:min(88dvh,760px);overflow-y:auto;border-radius:28px;padding:14px;box-shadow:0 30px 90px rgba(15,23,42,.32)}
.ba-sheet.small{width:min(460px,100%)}
.ba-sheet-head,.ba-sheet-profile,.ba-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:4px 2px 14px}
.ba-sheet-head h2,.ba-sheet-profile h2,.ba-modal-head h2{margin:0;color:var(--text,#111827);font-size:20px;font-weight:1000;letter-spacing:-.05em}
.ba-sheet-head p,.ba-sheet-profile p,.ba-modal-head p{margin:5px 0 0;color:var(--muted,#64748b);font-size:12px;line-height:1.5}
.ba-sheet-head button,.ba-sheet-profile button,.ba-modal-head button{width:38px;height:38px;border:0;border-radius:999px;background:color-mix(in srgb,var(--muted,#64748b) 8%,var(--card-bg,#fff));color:var(--text,#111827);font-weight:1000;cursor:pointer}
.ba-form{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.ba-form.compact{grid-template-columns:minmax(0,1fr)}
.ba-form label{display:grid;gap:6px}
.ba-form span{color:var(--muted,#64748b);font-size:11px;font-weight:900;text-transform:uppercase;letter-spacing:.06em}
.ba-form .wide{grid-column:1/-1}
.ba-sheet-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}
.ba-sheet-actions button{min-height:38px;border:0;border-radius:999px;padding:0 14px;background:color-mix(in srgb,var(--muted,#64748b) 8%,var(--card-bg,#fff));color:var(--text,#111827);font-size:12px;font-weight:950;cursor:pointer}
.ba-sheet-actions button.primary{background:var(--ba-primary);color:#fff}
.ba-menu-list{display:grid;gap:8px}
.ba-menu-list button{width:100%;display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-areas:"icon title" "icon text";gap:2px 10px;align-items:center;text-align:left;border:1px solid var(--border,rgba(0,0,0,.10));border-radius:18px;padding:11px;background:var(--card-bg,var(--surface,#fff));color:var(--text,#111827);cursor:pointer}
.ba-menu-list button span{grid-area:icon;width:34px;height:34px;display:grid;place-items:center;border-radius:14px;background:color-mix(in srgb,var(--ba-primary) 10%,transparent);color:var(--ba-primary);font-weight:1000}
.ba-menu-list button b{grid-area:title;font-size:13px;font-weight:1000}
.ba-menu-list button small{grid-area:text;color:var(--muted,#64748b);font-size:11px;font-weight:750}
.ba-menu-list button.active{border-color:color-mix(in srgb,var(--ba-primary) 32%,var(--border,rgba(0,0,0,.10)));background:color-mix(in srgb,var(--ba-primary) 7%,var(--card-bg,#fff))}
.ba-menu-list button.danger span{background:rgba(239,68,68,.10);color:#dc2626}

.student-detail-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:10px}
.student-detail-strip span{display:grid;gap:3px;padding:9px;border-radius:16px;background:color-mix(in srgb,var(--muted,#64748b) 8%,transparent);color:var(--muted,#64748b);font-size:11px;font-weight:800}
.student-detail-strip b{color:var(--text,#111827);font-size:11px;font-weight:1000}
.ba-note{margin-top:12px;padding:12px;border-radius:18px;background:color-mix(in srgb,var(--ba-primary) 8%,var(--card-bg,#fff));color:var(--ba-primary);font-size:12px;line-height:1.5}
.ba-modal{width:min(980px,100%);max-height:min(92dvh,900px);overflow-y:auto;padding:14px;border-radius:28px;box-shadow:0 30px 90px rgba(15,23,42,.35)}
.ba-form-section{display:grid;gap:10px;margin-top:4px}
.ba-form-section h3{margin:0;color:var(--text,#111827);font-size:13px;font-weight:1000}
.ba-modal-actions{position:sticky;bottom:-14px;display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:14px;padding:12px 0 2px;background:linear-gradient(to top,var(--card-bg,#fff) 70%,transparent)}
.ba-modal-actions button:first-child{background:color-mix(in srgb,var(--muted,#64748b) 8%,var(--card-bg,#fff));color:var(--text,#111827)}
.ba-modal-actions button:disabled{opacity:.55;cursor:not-allowed}

@media(min-width:680px){.ba-page{padding:12px}.applicability-list{grid-template-columns:repeat(2,minmax(0,1fr))}.ba-analysis-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ba-form{grid-template-columns:repeat(2,minmax(0,1fr))}.ba-sheet-backdrop,.ba-modal-backdrop{place-items:center;padding:18px}.ba-modal{padding:18px}}
@media(min-width:1040px){.ba-page{padding:16px}.applicability-list{grid-template-columns:repeat(3,minmax(0,1fr))}.ba-analysis-grid{grid-template-columns:repeat(4,minmax(0,1fr))}.ba-form{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(min-width:1320px){.applicability-list{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:520px){.ba-page{padding:6px}.ba-search-card{gap:6px;padding:7px;border-radius:22px}.ba-icon-button,.ba-filter-button,.ba-add-inline{width:39px;height:39px}.student-row{border-radius:20px;padding:9px}.app-icon{width:38px;height:38px}.student-detail-strip{grid-template-columns:minmax(0,1fr)}.ba-modal,.ba-sheet,.ba-empty,.ba-analysis{border-radius:20px;padding:11px}.ba-sheet-actions,.ba-modal-actions{display:grid;grid-template-columns:1fr}.ba-sheet-actions button,.ba-modal-actions button{width:100%}}


/* ======================================================
   GOLDEN THEME MODAL VISIBILITY FIX
   ------------------------------------------------------
   Keeps the More/List/Table/Summary modal readable in
   dark mode, light mode, and custom branch themes.
====================================================== */

.ba-sheet,
.ba-modal,
.ba-drawer,
.ba-panel {
  color: var(--text, #111827);
  background:
    radial-gradient(circle at top left, color-mix(in srgb, var(--primary-color, #2563eb) 8%, transparent), transparent 20rem),
    var(--card-bg, var(--surface, #ffffff));
  border-color: var(--border, rgba(0,0,0,.12));
}

.ba-sheet-head,
.ba-modal-head,
.ba-drawer-head,
.ba-panel-head {
  color: var(--text, #111827);
}

.ba-sheet-head h2,
.ba-modal-head h2,
.ba-drawer-head h2,
.ba-panel-head h2 {
  color: var(--text, #111827);
}

.ba-sheet-head p,
.ba-modal-head p,
.ba-drawer-head p,
.ba-panel-head p {
  color: var(--muted, #64748b);
}

.ba-sheet-head button,
.ba-modal-head button,
.ba-drawer-head button,
.ba-panel-head button,
.ba-close,
.ba-close-button {
  color: var(--text, #111827) !important;
  background: color-mix(in srgb, var(--card-bg, var(--surface, #ffffff)) 92%, var(--primary-color, #2563eb) 8%) !important;
  border: 1px solid var(--border, rgba(0,0,0,.14)) !important;
  box-shadow: 0 10px 24px rgba(15,23,42,.08);
}

.ba-sheet-head button:hover,
.ba-modal-head button:hover,
.ba-drawer-head button:hover,
.ba-panel-head button:hover,
.ba-close:hover,
.ba-close-button:hover {
  color: #ffffff !important;
  background: var(--primary-color, #2563eb) !important;
  border-color: var(--primary-color, #2563eb) !important;
}

.ba-menu-list,
.ba-view-list,
.ba-more-list {
  color: var(--text, #111827);
}

.ba-menu-list button,
.ba-view-list button,
.ba-more-list button {
  color: var(--text, #111827) !important;
  background:
    linear-gradient(180deg,
      color-mix(in srgb, var(--card-bg, var(--surface, #ffffff)) 96%, var(--primary-color, #2563eb) 4%),
      var(--card-bg, var(--surface, #ffffff))
    ) !important;
  border: 1px solid var(--border, rgba(0,0,0,.12)) !important;
  box-shadow: 0 10px 24px rgba(15,23,42,.05);
}

.ba-menu-list button:hover,
.ba-view-list button:hover,
.ba-more-list button:hover {
  background: color-mix(in srgb, var(--primary-color, #2563eb) 9%, var(--card-bg, var(--surface, #ffffff))) !important;
  border-color: color-mix(in srgb, var(--primary-color, #2563eb) 32%, var(--border, rgba(0,0,0,.12))) !important;
}

.ba-menu-list button.active,
.ba-view-list button.active,
.ba-more-list button.active,
.ba-menu-list button[aria-pressed="true"],
.ba-view-list button[aria-pressed="true"],
.ba-more-list button[aria-pressed="true"] {
  color: var(--text, #111827) !important;
  background: color-mix(in srgb, var(--primary-color, #2563eb) 13%, var(--card-bg, var(--surface, #ffffff))) !important;
  border-color: color-mix(in srgb, var(--primary-color, #2563eb) 42%, var(--border, rgba(0,0,0,.12))) !important;
}

.ba-menu-list button span,
.ba-view-list button span,
.ba-more-list button span {
  color: var(--primary-color, #2563eb) !important;
  background: color-mix(in srgb, var(--primary-color, #2563eb) 12%, transparent) !important;
}

.ba-menu-list button b,
.ba-view-list button b,
.ba-more-list button b,
.ba-menu-list button strong,
.ba-view-list button strong,
.ba-more-list button strong {
  color: var(--text, #111827) !important;
}

.ba-menu-list button small,
.ba-view-list button small,
.ba-more-list button small,
.ba-menu-list button em,
.ba-view-list button em,
.ba-more-list button em {
  color: var(--muted, #64748b) !important;
}

.ba-sheet-actions button,
.ba-modal-actions button,
.ba-drawer-actions button {
  color: var(--text, #111827);
  background: color-mix(in srgb, var(--muted, #64748b) 8%, var(--card-bg, var(--surface, #ffffff)));
  border-color: var(--border, rgba(0,0,0,.12));
}

.ba-sheet-actions button.primary,
.ba-modal-actions button.primary,
.ba-drawer-actions button.primary {
  color: #ffffff;
  background: var(--primary-color, #2563eb);
  border-color: var(--primary-color, #2563eb);
}



/* ======================================================
   GOLDEN THEME CLOSE + INLINE ACTION FIX
   ------------------------------------------------------
   Narrow visual fix only:
   - assessment structure/card close buttons now match the More modal close button
   - assessment item inline edit buttons now follow the same golden theme
   - no form, modal, CRUD, sync, table or layout logic was changed
====================================================== */

.ba-sheet-head button,
.ba-sheet-profile button,
.ba-modal-head button,
.ba-structure-card button[aria-label*="Close"],
.ba-structure-card button[title*="Close"],
.ba-assessment-card button[aria-label*="Close"],
.ba-assessment-card button[title*="Close"],
.ba-item-card button[aria-label*="Close"],
.ba-item-card button[title*="Close"],
.ba-close,
.ba-close-button,
.ba-card-close,
.ba-modal-close,
.ba-sheet-close {
  width: 38px;
  height: 38px;
  min-width: 38px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 999px;
  cursor: pointer;
  color: var(--text, #111827);
  background: color-mix(
    in srgb,
    var(--card-bg, var(--surface, #ffffff)) 92%,
    var(--primary-color, #2563eb) 8%
  );
  border: 1px solid var(--border, rgba(0,0,0,.14));
  box-shadow: 0 10px 24px rgba(15,23,42,.08);
  font-weight: 1000;
  transition:
    background .18s ease,
    color .18s ease,
    border-color .18s ease,
    transform .18s ease;
}

.ba-sheet-head button:hover,
.ba-sheet-profile button:hover,
.ba-modal-head button:hover,
.ba-structure-card button[aria-label*="Close"]:hover,
.ba-structure-card button[title*="Close"]:hover,
.ba-assessment-card button[aria-label*="Close"]:hover,
.ba-assessment-card button[title*="Close"]:hover,
.ba-item-card button[aria-label*="Close"]:hover,
.ba-item-card button[title*="Close"]:hover,
.ba-close:hover,
.ba-close-button:hover,
.ba-card-close:hover,
.ba-modal-close:hover,
.ba-sheet-close:hover {
  color: #ffffff;
  background: var(--primary-color, #2563eb);
  border-color: var(--primary-color, #2563eb);
  transform: translateY(-1px);
}

.ba-sheet-head button:focus-visible,
.ba-sheet-profile button:focus-visible,
.ba-modal-head button:focus-visible,
.ba-structure-card button[aria-label*="Close"]:focus-visible,
.ba-structure-card button[title*="Close"]:focus-visible,
.ba-assessment-card button[aria-label*="Close"]:focus-visible,
.ba-assessment-card button[title*="Close"]:focus-visible,
.ba-item-card button[aria-label*="Close"]:focus-visible,
.ba-item-card button[title*="Close"]:focus-visible,
.ba-close:focus-visible,
.ba-close-button:focus-visible,
.ba-card-close:focus-visible,
.ba-modal-close:focus-visible,
.ba-sheet-close:focus-visible {
  outline: none;
  box-shadow:
    0 0 0 4px color-mix(
      in srgb,
      var(--primary-color, #2563eb) 20%,
      transparent
    ),
    0 10px 24px rgba(15,23,42,.08);
}
@media (min-width:980px){
  .ba-modal-backdrop,
  .ba-sheet-backdrop{
    top:var(--eds-shell-top-offset,0px);
    right:0;
    bottom:0;
    left:var(--portal-content-left,0px);
    width:auto;
    max-width:calc(100vw - var(--portal-content-left,0px));
    min-width:0;
    overflow-x:hidden;
  }
  .ba-modal,
  .ba-sheet{
    min-width:0;
    max-width:calc(100vw - var(--portal-content-left,0px) - 20px);
  }
}



/* V36 SETUP: Students visual standard; source CRUD, relationships and offline sync remain unchanged. */
.assessment-applicability-page {
  width:100%;min-width:0;max-width:none;min-height:0;margin:0;
  padding:4px 4px max(20px,env(safe-area-inset-bottom));
  background:var(--bg,var(--background,#f2f4f7));overflow-x:clip;
}
.assessment-applicability-page .ba-search-card,.assessment-applicability-page .ba-filter-chips,.assessment-applicability-page .ba-hero {display:none!important;}

/* Like Assessment Entries: visible class name next to a true back arrow.
   Don't reuse .ba-filter-chips: Setup deliberately hides those legacy chips. */
.assessment-applicability-page .ba-applicability-class-nav {
  display:flex; align-items:center; gap:8px; min-width:0; min-height:38px;
  margin:0 0 8px; padding:2px 0; white-space:nowrap;
}
.assessment-applicability-page .ba-applicability-class-nav button {
  flex:0 0 auto; display:inline-flex; align-items:center; justify-content:center;
  gap:6px; min-height:32px; width:auto; padding:5px 10px;
  border-radius:9px; border:1px solid var(--border,#d4dae3);
  background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 90%,var(--text,#182235) 10%);
  color:var(--text,#182235); font-size:12px; font-weight:750;
  line-height:1.2; cursor:pointer;
}
.assessment-applicability-page .ba-applicability-class-nav button:hover {
  border-color:color-mix(in srgb,var(--ba-primary,#2563eb) 45%,var(--border,#d4dae3));
}
.assessment-applicability-page .ba-applicability-class-nav button:focus-visible {
  outline:2px solid var(--ba-primary,#2563eb); outline-offset:2px;
}
.assessment-applicability-page .ba-applicability-back-arrow {
  font-size:18px; font-weight:800; line-height:1;
}
.assessment-applicability-page .ba-applicability-class-name {
  flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis;
  font-size:14px; line-height:1.35; font-weight:800; color:var(--text,#182235);
}
.assessment-applicability-page .ba-applicability-class-count {
  flex:0 0 auto; font-size:11px; font-weight:650; color:var(--muted,#64748b);
}
.assessment-applicability-page .ba-applicability-class-filter {
  color:var(--ba-primary,#2563eb)!important;
}
@media(max-width:599px) {
  .assessment-applicability-page .ba-applicability-class-nav {gap:6px;}
  .assessment-applicability-page .ba-applicability-class-back {width:34px!important; padding:5px!important;}
  .assessment-applicability-page .ba-applicability-back-label {display:none;}
  .assessment-applicability-page .ba-applicability-class-name {font-size:13px;}
  .assessment-applicability-page .ba-applicability-class-count {font-size:10px;}
  .assessment-applicability-page .ba-applicability-class-filter {padding:5px 7px!important; font-size:11px!important;}
}

.assessment-applicability-page .ba-list{width:100%;min-width:0;max-width:none;margin:2px 0 0;gap:9px;align-items:stretch;}
.assessment-applicability-page .ba-list > .student-row,.assessment-applicability-page .ba-list > .curriculum-row,
.assessment-applicability-page .ba-list > .pathway-row,.assessment-applicability-page .ba-list > .organization-row{width:100%;min-width:0;margin:0;padding:9px 10px;}
.assessment-applicability-page .student-row,.assessment-applicability-page .organization-row,.assessment-applicability-page .curriculum-row,
.assessment-applicability-page .pathway-row,.assessment-applicability-page .ba-card,.assessment-applicability-page .ba-table-card,.assessment-applicability-page .ba-analysis{
 background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 93%,var(--text,#182235) 7%);
 border:1px solid color-mix(in srgb,var(--border,#d4dae3) 85%,var(--text,#182235) 15%);
 border-radius:13px;box-shadow:none;transform:none;
}
.assessment-applicability-page .student-row:hover,.assessment-applicability-page .curriculum-row:hover,.assessment-applicability-page .pathway-row:hover,
.assessment-applicability-page .organization-row:hover{transform:none;box-shadow:none;}
.assessment-applicability-page .ba-avatar{box-shadow:none;border-radius:12px;}
.assessment-applicability-page .ba-table-card{display:block;width:100%;max-width:none;min-width:0;margin:2px 0 0;padding:4px;overflow:visible;}
.assessment-applicability-page .ba-table-scroll{width:100%;max-width:100%;min-width:0;overflow-x:auto;overflow-y:auto;
 overscroll-behavior-x:contain;-webkit-overflow-scrolling:touch;border-radius:10px;}
.assessment-applicability-page .ba-table-scroll table{width:100%;margin:0;background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 95%,var(--text,#182235) 5%);}
.assessment-applicability-page .ba-table-scroll thead th{position:sticky;top:0;z-index:2;background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 85%,var(--text,#182235) 15%);}
.assessment-applicability-page .ba-table-scroll tbody tr:nth-child(even){background:color-mix(in srgb,var(--card-bg,var(--surface,#fff)) 89%,var(--text,#182235) 11%);}
.assessment-applicability-page .ba-table-scroll td{background:transparent;}
.assessment-applicability-page .ba-table-scroll th,.assessment-applicability-page .ba-table-scroll td{padding:9px 10px;}
.assessment-applicability-page .ba-analysis-grid{width:100%;max-width:none;min-width:0;margin:2px 0 0;gap:9px;}
.ba-record-search-in-filter{display:grid;gap:6px;margin:0 0 10px;}
.ba-record-search-in-filter span{font-size:11px;font-weight:750;color:var(--muted,#64748b);}
.ba-record-search-in-filter input{min-height:40px;width:100%;border:1px solid var(--border,#d4dae3);
 border-radius:9px;padding:0 11px;background:var(--input-bg,var(--surface,#fff));color:var(--text,#182235);}
.ba-modal-head button,.ba-sheet-head button{opacity:1;visibility:visible;flex:0 0 auto;color:var(--text,#182235);}
@media(min-width:680px) and (max-width:1023px){.assessment-applicability-page .ba-list{grid-template-columns:repeat(2,minmax(0,1fr));}}
@media(min-width:1024px){.assessment-applicability-page .ba-list{grid-template-columns:repeat(4,minmax(0,1fr));}}
@media(max-width:679px){.assessment-applicability-page .ba-list{grid-template-columns:minmax(0,1fr);}}
@media(max-width:639px){.assessment-applicability-page {padding:2px 2px 14px;} .assessment-applicability-page .ba-list{gap:7px;}}
@media(prefers-reduced-motion:reduce){.assessment-applicability-page .student-row,.assessment-applicability-page .curriculum-row{transition:none;}}

`;
