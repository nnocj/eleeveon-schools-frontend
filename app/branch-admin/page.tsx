"use client";

/**
 * app/branch-admin/page.tsx
 * BRANCH ADMIN — ENTER SCORES + ATTENDANCE WORKSPACE
 * Six direct destinations, Enter Scores as home; Student Attendance in Reports.
 * Other module source files and DB tables are left untouched.
 * Existing branch-scoped sync and workspace settings remain in place.
 */
import React, { useEffect, useRef } from "react";
import BranchFinanceWorkspace from "./modules/finance/BranchFinanceWorkspace";
import Expenses from "./modules/Expenses";
import Incomes from "./modules/Incomes";
import {branchWorkspaceCss} from "./modules/finance/branchWorkspaceCss";
import RolePortalShell, { type RoleNavSection } from "../components/role-portals/RolePortalShell";
import { BRANCH_ADMIN_ROLES } from "../lib/auth/roleRedirect";
import {WorkspacePickerGrid,WorkspacePickerCard,WorkspacePickerTrail} from "../components/role-portals/assessments/WorkspacePickerCards";
import DocumentsWorkspace from "../components/role-portals/documents/DocumentsWorkspace";
import { useDocumentsBackgroundSync } from "../lib/documents/useDocumentScope";
import LocalSettings from "../components/role-portals/LocalSettings";
import { useAccount } from "../context/account-context";
import { useSettings } from "../context/settings-context";
import { useActiveBranch } from "../context/active-branch-context";
import { runSync } from "../lib/sync/syncEngine";

// Main report-focused destinations
import PeopleRecordsWorkspace from "./modules/PeopleRecordsWorkspace";
import Parents from "./modules/Parents";
import Classes from "./modules/Classes";
import Payroll from "./modules/Payroll";
import AssessmentEntries from "./modules/AssessmentEntries";
import StudentReports from "./modules/reports/StudentReports";
import Broadsheets from "./modules/reports/Broadsheets";
import ReportRemarks from "./modules/ReportRemarks";
import StudentAttendance from "./modules/StudentAttendance";
import { BranchReportZoomProvider, BranchReportZoomControls } from "../components/role-portals/shell/BranchReportPreview";

// Existing academic setup editors; included in one Setup workspace.
import AcademicSystems from "./modules/AcademicSystems";
import Organizations from "./modules/Organizations";
import ReportCardSettings from "./modules/ReportCardSettings";
import CurriculumSystems from "./modules/CurriculumSystems";
import TemplateDesigner from "../components/templates/TemplateDesigner";
import CertificatesWorkspace from "./modules/certificates/CertificatesWorkspace";
import SubjectSetup from "./modules/SubjectSetup";
import AssessmentSystems from "./modules/AssessmentSystems";
import Assessmentapplicability from "./modules/Assessmentapplicability";
import AssessmentContexts, { assessmentContextsPreviewEnabled } from "./modules/assessments/AssessmentContexts";
import { useBranchWorkspaceScope } from "../hooks/useBranchWorkspaceScope";
import { prefetchAssessmentEntry } from "../lib/sync/financeAssessmentPreview";
import { IS_INDEPENDENT_RUNTIME, isIndependentPwaRoute } from "../lib/independent/runtimeMode";
import GradingSystems from "./modules/ZRGradingSystems";
import Branchsettings from "./modules/Branchsettings";
import Usersroles from "./modules/Usersroles";

type RouteProps = { navigate: (key: string) => void };

const OPEN_WORKSPACE_KEY = "eleeveon_open_workspace";

type OpenWorkspaceSession = {

  membership?: Record<string, any> | null;

  schoolId?: string | null;

  branchId?: string | null;

  role?: string | null;

};

function safeRead(key: string) {

  if (typeof window === "undefined") return null;

  try {

    return (

      window.localStorage.getItem(key) || window.sessionStorage.getItem(key)

    );

  } catch {

    return null;

  }

}

function safeJson<T>(key: string): T | null {

  const raw = safeRead(key);

  if (!raw) return null;

  try {

    return JSON.parse(raw) as T;

  } catch {

    return null;

  }

}

function toPositiveNumber(value: unknown): number | null {

  if (value === null || value === undefined || value === "") return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;

}

function firstPositiveNumber(...values: unknown[]) {

  for (const value of values) {

    const parsed = toPositiveNumber(value);

    if (parsed) return parsed;

  }

  return null;

}

function readOpenWorkspaceSession() {

  return safeJson<OpenWorkspaceSession>(OPEN_WORKSPACE_KEY);

}

function readStoredActiveMembership() {

  return safeJson<Record<string, any>>("activeMembership");

}

function selectedWorkspaceSchoolId(args: {

  activeSchoolId?: any;

  activeSchool?: any;

  settings?: any;

}) {

  const workspace = readOpenWorkspaceSession();

  const membership = workspace?.membership || readStoredActiveMembership();

  return firstPositiveNumber(

    // Live provider state is authoritative.

    args.activeSchoolId,

    args.activeSchool?.id,

    args.settings?.schoolId,

    // Stored values are recovery fallbacks only.

    workspace?.schoolId,

    membership?.schoolId,

    membership?.school?.id,

    safeRead("activeSchoolId"),

  );

}

function selectedWorkspaceBranchId(args: {

  activeBranchId?: any;

  activeBranch?: any;

  settings?: any;

}) {

  const workspace = readOpenWorkspaceSession();

  const membership = workspace?.membership || readStoredActiveMembership();

  return firstPositiveNumber(

    // Live provider state is authoritative.

    args.activeBranchId,

    args.activeBranch?.id,

    args.settings?.branchId,

    // Stored values are recovery fallbacks only.

    workspace?.branchId,

    membership?.branchId,

    membership?.schoolBranchId,

    membership?.branch?.id,

    safeRead("activeBranchId"),

  );

}

function BranchAdminLocalSettingsPage() {

  const { accountId } = useAccount();

  const { settings } = useSettings();

  const { activeSchoolId, activeBranchId, activeSchool, activeBranch } =

    useActiveBranch();

  return (

    <LocalSettings

      portalName="Branch Admin Portal"

      roleKey="branch-admin"

      accountId={accountId}

      schoolId={selectedWorkspaceSchoolId({

        activeSchoolId,

        activeSchool,

        settings,

      })}

      branchId={selectedWorkspaceBranchId({

        activeBranchId,

        activeBranch,

        settings,

      })}

      primaryColor={settings?.primaryColor || "var(--primary-color, #2563eb)"}

      branchFontSize={(settings as any)?.fontSize}

      inline={true}

    />

  );

}

// REPORTS — ONE WORKSPACE, CONTEXTUAL ACTIONS
// ======================================================

type ReportsView = "reports" | "broadsheets" | "remarks" | "attendance";

function BranchReportsWorkspace(props: RouteProps) {
  const [view, setView] = React.useState<ReportsView>("reports");
  // Normalize mixed component prop signatures for the shared route contract.
  // A module that does not use `navigate` can safely ignore this prop.
  const CurrentView: React.ComponentType<RouteProps> =
    view === "broadsheets"
      ? Broadsheets
      : view === "remarks"
        ? ReportRemarks
        : view === "attendance"
          ? StudentAttendance
          : StudentReports;

  return (
    <BranchReportZoomProvider>
      <div className="ba-workspace-wrapper ba-reports-workspace">
        <style>{branchWorkspaceCss}</style>
        <div className="ba-contextual-actions ba-report-subtabs report-no-print" aria-label="Report views">
          <div className="ba-report-subtab-list" role="group" aria-label="Select report view">
            {([
              ["reports", "Report Cards"],
              ["broadsheets", "Broadsheets"],
              ["remarks", "Remarks"],
              ["attendance", "Attendance"],
            ] as const).map(([key, label]) => (
              <button
                type="button"
                key={key}
                className={view === key ? "is-active" : ""}
                aria-pressed={view === key}
                onClick={() => {
                  setView(key);
                  // Switch report categories at the top without disturbing
                  // the persistent portal navigation or browser scroll.
                  const pane = document.querySelector<HTMLElement>(
                    ".role-shell.workspace-locked-scroll .app-content",
                  );
                  if (pane) pane.scrollTop = 0;
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {(view === "reports" || view === "broadsheets") && <BranchReportZoomControls />}
        </div>
        <CurrentView {...props} />
      </div>
    </BranchReportZoomProvider>
  );
}

// ======================================================
// FINANCE — TERM NOTICES / FEE TRACKING / INCOMES / EXPENSES
// Mount only the selected module so shared portal toolbar registration stays scoped.
// ======================================================

// ======================================================
// SETUP — FIRST-PASS UNIFIED WORKSPACE
// Existing editors remain functional until their fields are
// progressively merged into independent-save form sections.
// ======================================================

type SetupEditor = {
  key: string;
  label: string;
  Component: React.ComponentType<any>;
};

type SetupSection = {
  title: string;
  description: string;
  editors: SetupEditor[];
};

const SETUP_SECTIONS: SetupSection[] = [
  { title: "Templates", description: "Design document templates", editors: [{key:"templateDesigner",label:"Templates",Component:TemplateDesigner}] },
  {
    title: "Organizations",
    description: "Set up the organizations and academic divisions of this branch",
    editors: [
      { key: "organizations", label: "Organizations", Component: Organizations },
    ],
  },
  {
    title: "Academic System",
    description: "Configure academic years, terms and periods",
    editors: [
      { key: "academicSystems", label: "Academic systems", Component: AcademicSystems },
    ],
  },
  {
    title: "Classes",
    description: "Create and manage classes in this branch",
    editors: [
      { key: "classes", label: "Classes", Component: Classes },
    ],
  },
  {
    title: "Curriculum and Subjects",
    description: "Configure curricula and their available subjects",
    editors: [
      { key: "curriculumSystems", label: "Curriculum", Component: CurriculumSystems },
      { key: "subjectSetup", label: "Subjects", Component: SubjectSetup },
    ],
  },
  {
    title: "Assessment System",
    description: "Set up assessment structures, items and applicability",
    editors: [
      { key: "assessmentSystems", label: "Assessment structure", Component: AssessmentSystems },
      { key: "assessmentApplicability", label: "Applicability", Component: Assessmentapplicability },
      ...(assessmentContextsPreviewEnabled ? [{ key: "assessmentContexts", label: "Assessments", Component: AssessmentContexts }] : []),
    ],
  },
  {
    title: "Grading System",
    description: "Manage grading structures, grades and rules",
    editors: [
      { key: "gradingSystems", label: "Grading rules", Component: GradingSystems },
    ],
  },
  {
    title: "Report Configuration",
    description: "Configure report cards and reporting preferences",
    editors: [
      { key: "reportCardSettings", label: "Report card settings", Component: ReportCardSettings },
    ],
  },
  {
    title: "Branch Preferences",
    description: "Manage branch identity, branding and operational preferences",
    editors: [
      { key: "branchSettings", label: "Branch settings", Component: Branchsettings },
    ],
  },
  {
    title: "Access",
    description: "Manage users, roles and access permissions",
    editors: [
      { key: "usersRoles", label: "Users & roles", Component: Usersroles },
    ],
  },
];

function BranchSetupWorkspace(props: RouteProps) {
  // Open an editor only after a deliberate tap on its navigation card.
  const [openSection, setOpenSection] = React.useState<string | null>(null);
  const [openedEditor, setOpenedEditor] = React.useState<string | null>(null);
  const [allowContextEditor, setAllowContextEditor] = React.useState(false);
  React.useEffect(() => { setAllowContextEditor(assessmentContextsPreviewEnabled && !isIndependentPwaRoute()); }, []);
  // Warm the same catalogue used by Enter Scores while the Setup cards are visible.
  const workspace = useBranchWorkspaceScope();
  const {accountId,schoolId,branchId,authenticated,role}=workspace;
  const membershipId=String(workspace.membership?.id||"");
  React.useEffect(()=>{
    if(!allowContextEditor||!authenticated||role!=="branch_admin"||!accountId||!schoolId||!branchId||!membershipId)return;
    const scope={accountId,schoolId,branchId,membershipId,role};
    void prefetchAssessmentEntry(scope).catch(()=>{/* Never block opening Setup. */});
  },[allowContextEditor,authenticated,role,accountId,schoolId,branchId,membershipId]);
  const sections=SETUP_SECTIONS.map(section=>({...section,editors:section.editors.filter(editor=>editor.key!=="assessmentContexts"||allowContextEditor)}));
  const activeSection=sections.find(section=>section.title===openSection);
  const activeEditor=activeSection?.editors.find(editor=>editor.key===openedEditor);
  const ActiveEditor=activeEditor?.Component;
  // Card navigation has one visible level, rather than an expanded accordion
  // above an editor. Only the selected editor mounts and registers its toolbar.
  function scrollToTop(){
    const pane=document.querySelector<HTMLElement>(".role-shell.workspace-locked-scroll .app-content");
    if(pane)pane.scrollTop=0;
  }
  function open(section:SetupSection){
    setOpenSection(section.title);setOpenedEditor(section.editors[0]?.key??null);scrollToTop();
  }
  function back(){
    setOpenSection(null);setOpenedEditor(null);scrollToTop();
  }
  const setupIcons=["📄","🏫","📅","🏫","📚","📝","📊","📄","⚙️","👥"];
  return <div className="ba-setup-page">
    <style>{branchWorkspaceCss}</style>
    {!activeSection?<WorkspacePickerGrid label="Setup">
      {sections.map((section,index)=><WorkspacePickerCard key={section.title} kind="setup" icon={setupIcons[index]}
        title={section.title} detail={section.editors.length>1?section.editors.map(editor=>editor.label).join(" · "):undefined}
        onOpen={()=>open(section)}/>)}
    </WorkspacePickerGrid>:openedEditor==="templateDesigner"?<TemplateDesigner onBack={back}/>:<>
      <WorkspacePickerTrail label="Setup navigation" back={{label:"Setup",onClick:back}} context={activeSection.title}>
        {activeSection.editors.length>1&&activeSection.editors.map(editor=><button type="button" key={editor.key} className="workspace-picker-pill" aria-pressed={openedEditor===editor.key} onClick={()=>{setOpenedEditor(editor.key);scrollToTop();}}>{editor.label}</button>)}
      </WorkspacePickerTrail>
      {ActiveEditor?<div className="ba-inline-editor" key={openedEditor}><ActiveEditor {...props}/></div>:<div className="ba-setup-empty-section"><button type="button" onClick={()=>props.navigate("reportsWorkspace")}>Open Reports</button></div>}
    </>}
  </div>;
}



export const NAV_SECTIONS: RoleNavSection[] = [
  {
    title: "Workspaces",
    defaultOpen: true,
    items: [
      { key: "assessmentEntries", label: "Enter Scores", icon: "📝" },
      { key: "reportsWorkspace", label: "Reports", icon: "📄" },
      { key: "students", label: "Students", icon: "👥" },
      { key: "teachers", label: "Teachers", icon: "👩‍🏫" },
      { key: "financeWorkspace", label: "Finance", icon: "💰" },
      { key: "documentsWorkspace", label: "Documents", icon: "📁" },
      { key: "certificatesWorkspace", label: "Certificates", icon: "🎓" },
      { key: "setupWorkspace", label: "Setup", icon: "⚙️" },
    ],
  },
];

// ======================================================

// Main routes + legacy contextual routes used by existing modules.
// Finance now has its own contextual workspace; transport, teacher attendance
// and communication modules remain outside this compact Branch Admin layout.
// Student Attendance lives in Reports.
const ROUTES: Record<string, React.ComponentType<RouteProps>> = {
  assessmentEntries: AssessmentEntries,
  reportsWorkspace: BranchReportsWorkspace,
  students: () => <PeopleRecordsWorkspace area="students" />,
  classes: Classes, // Legacy/contextual route; class setup stays under Setup.
  financeWorkspace: BranchFinanceWorkspace,
  teachers: () => <PeopleRecordsWorkspace area="teachers" />,
  setupWorkspace: BranchSetupWorkspace,
  documentsWorkspace: DocumentsWorkspace,
  certificatesWorkspace: CertificatesWorkspace,

  // Kept for any existing contextual calls to navigate("...").
  parents: Parents,
  expenses: Expenses,
  incomes: Incomes,
  payroll: Payroll,
  fees: BranchFinanceWorkspace,
  studentReports: StudentReports,
  broadsheets: Broadsheets,
  reportRemarks: ReportRemarks,
  studentAttendance: StudentAttendance,
  academicSystems: AcademicSystems,
  organizations: Organizations,
  reportCardSettings: ReportCardSettings,
  curriculumSystems: CurriculumSystems,
  subjectSetup: SubjectSetup,
  assessmentSystems: AssessmentSystems,
  assessmentApplicability: Assessmentapplicability,
  gradingSystems: GradingSystems,
  branchSettings: Branchsettings,
  usersRoles: () => <Usersroles />,
  localSettings: BranchAdminLocalSettingsPage,
};

export default function BranchAdminPage() {
  useDocumentsBackgroundSync();

  const { authenticated, accountId, loading: accountLoading } = useAccount();

  const { activeSchoolId, activeBranchId } = useActiveBranch();

  const lastRoleEntrySyncKeyRef = useRef<string | null>(null);

  /**

   * Request fresh branch data when this selected workspace opens.

   *

   * This does not create a competing operation. Phase 5 runSync() returns the

   * currently active shared Promise when startup, focus, visibility, online,

   * timer, or another role-entry trigger is already synchronizing.

   */

  useEffect(() => {

    if (

      accountLoading ||

      !authenticated ||

      !accountId ||

      !activeSchoolId ||

      !activeBranchId

    ) {

      return;

    }

    const syncKey = [accountId, activeSchoolId, activeBranchId].join(":");

    if (lastRoleEntrySyncKeyRef.current === syncKey) {

      return;

    }

    lastRoleEntrySyncKeyRef.current = syncKey;

    void runSync({

      includePlatformCache: true,

      trigger: "role-selection",

    }).catch((error) => {

      console.error("[branch-admin] role-entry sync failed", error);

    });

  }, [

    accountLoading,

    authenticated,

    accountId,

    activeSchoolId,

    activeBranchId,

  ]);

  return (

    <RolePortalShell

      portalTitle="Branch Admin Portal"

      portalSubtitle="Enter scores, student attendance and reports"

      homeKey="assessmentEntries"

      allowedRoles={BRANCH_ADMIN_ROLES}

      navSections={IS_INDEPENDENT_RUNTIME || isIndependentPwaRoute() ? NAV_SECTIONS.map(section => ({...section, items: section.items.filter(item => item.key !== "documentsWorkspace" && item.key !== "certificatesWorkspace")})) : NAV_SECTIONS}
      navigationMode="branch-workspace"

      routes={ROUTES}

      lockedContext={true}

      requireSchool={true}

      requireBranch={true}

    />

  );

}
