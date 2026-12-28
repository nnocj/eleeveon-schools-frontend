"use client";

/**
 * app/platform-team/page.tsx
 * ---------------------------------------------------------
 * ELEEVEON PLATFORM TEAM WORKSPACE
 * ---------------------------------------------------------
 * Safe workspace for people enrolled to help Eleeveon with support,
 * QA, releases, content, billing help, sync assistance and customer success.
 *
 * Workspace-session aligned:
 * - RolePortalShell opens this portal from the selected workspace session
 *   written by /select-role.
 * - Platform Team is platform-scoped, so it does NOT require school/branch.
 * - PlatformTeamDashboard receives NAV_SECTIONS from this page.
 * - Adding/removing/reordering nav items here automatically updates dashboard
 *   cards while preserving RolePortalShell routing.
 *
 * This is not the founder/developer console.
 */

import React from "react";
import PlatformOperationsWorkspace from "../components/platform-operations/PlatformOperationsWorkspace";
import {platformNativeRoute} from "../components/platform-operations/PlatformPortalSkin";
import {WorkspacePickerGrid,WorkspacePickerCard,WorkspacePickerTrail} from "../components/role-portals/assessments/WorkspacePickerCards";

import RolePortalShell, {
  type RoleNavSection,
} from "../components/role-portals/RolePortalShell";
import type { AppRole } from "../lib/auth/roleRedirect";

import PlatformTeamDashboard from "./modules/PlatformTeamDashboard";
import MyWork from "./modules/MyWork";
import SupportDesk from "./modules/SupportDesk";
import ClientAccounts from "./modules/ClientAccounts";
import SyncHelpDesk from "./modules/SyncHelpDesk";
import BillingSupport from "./modules/BillingSupport";
import BugReports from "./modules/BugReports";
import QaTesting from "./modules/QaTesting";
import ReleaseBoard from "./modules/ReleaseBoard";
import KnowledgeBase from "./modules/KnowledgeBase";
import TeamMembers from "./modules/TeamMembers";
import TeamPermissions from "./modules/TeamPermissions";
import ActivityLogs from "./modules/ActivityLogs";
import InternalAnnouncements from "./modules/InternalAnnouncements";
import WorkNotes from "./modules/WorkNotes";
import PlatformTeamSettings from "./modules/PlatformTeamSettings";

type RouteProps = {
  navigate: (key: string) => void;
};

// ======================================================
// NAVIGATION
// ======================================================

const LEGACY_NAV_SECTIONS: RoleNavSection[] = [
  {
    title: "Today",
    defaultOpen: true,
    items: [
      { key: "dashboard", label: "Team Dashboard", icon: "🏠" },
      { key: "myWork", label: "My Work", icon: "✅" },
      { key: "announcements", label: "Team Updates", icon: "📣" },
    ],
  },
  {
    title: "Customer Operations",
    defaultOpen: true,
    items: [
      { key: "supportDesk", label: "Support Desk", icon: "🎫" },
      { key: "clientAccounts", label: "Client Accounts", icon: "🏫" },
      { key: "syncHelp", label: "Sync Help Desk", icon: "🔄" },
      { key: "billingSupport", label: "Billing Support", icon: "🧾" },
    ],
  },
  {
    title: "Build Quality",
    defaultOpen: true,
    items: [
      { key: "bugReports", label: "Bug Reports", icon: "🐞" },
      { key: "qaTesting", label: "QA Testing", icon: "🧪" },
      { key: "releaseBoard", label: "Release Board", icon: "🚀" },
    ],
  },
  {
    title: "Team Knowledge",
    defaultOpen: false,
    items: [
      { key: "knowledgeBase", label: "Knowledge Base", icon: "📚" },
      { key: "workNotes", label: "Work Notes", icon: "📝" },
      { key: "activityLogs", label: "Activity Logs", icon: "📜" },
    ],
  },
  {
    title: "Team Management",
    defaultOpen: false,
    items: [
      { key: "teamMembers", label: "Team Members", icon: "👥" },
      { key: "teamPermissions", label: "Permissions", icon: "🔐" },
      { key: "settings", label: "Team Settings", icon: "⚙️" },
    ],
  },
];

// ======================================================
// DASHBOARD WRAPPER
// ======================================================

function PlatformTeamDashboardRoute(props: RouteProps) {
  return <PlatformTeamDashboard {...props} navSections={LEGACY_NAV_SECTIONS} />;
}

// Compact top-level destinations, native cards for each group. Keep every
// existing legacy route and its real module implementation.
const groups=LEGACY_NAV_SECTIONS.map((group,i)=>({key:"teamGroup"+i,label:group.title,icon:["✅","🏫","🧪","📚","👥"][i],items:group.items}));
export const NAV_SECTIONS:RoleNavSection[]=[{title:"Workspaces",defaultOpen:true,items:[
 ...groups.map(g=>({key:g.key,label:g.label,icon:g.icon})),{key:"teamOperations",label:"Operations",icon:"🏢"}
]}];
function GroupRoute({group,navigate}:{group:typeof groups[number];navigate:(key:string)=>void}){
 return <WorkspacePickerGrid label={group.label}>{group.items.map(item=><WorkspacePickerCard key={item.key} kind="setup" title={item.label} icon={item.icon} onOpen={()=>navigate(item.key)}/>)}</WorkspacePickerGrid>;
}
// ======================================================
// ROUTES
// ======================================================

const ROUTES: Record<string, React.ComponentType<RouteProps>> = {
  ...Object.fromEntries(groups.map(g=>[g.key,(props:RouteProps)=><GroupRoute group={g} navigate={props.navigate}/>])),
  teamOperations: ()=> <PlatformOperationsWorkspace routeKey="teamOperations"/>,
  dashboard: PlatformTeamDashboardRoute,
  myWork: MyWork,
  supportDesk: SupportDesk,
  clientAccounts: ClientAccounts,
  syncHelp: SyncHelpDesk,
  billingSupport: BillingSupport,
  bugReports: BugReports,
  qaTesting: QaTesting,
  releaseBoard: ReleaseBoard,
  knowledgeBase: KnowledgeBase,
  teamMembers: TeamMembers,
  teamPermissions: TeamPermissions,
  activityLogs: ActivityLogs,
  announcements: InternalAnnouncements,
  workNotes: WorkNotes,
  settings: PlatformTeamSettings,
};

const NATIVE_ROUTES=Object.fromEntries(Object.entries(ROUTES).map(([key,Component])=>{
 const group=groups.find(g=>g.items.some(i=>i.key===key));
 const Wrapped=platformNativeRoute(Component);
 return [key,(props:RouteProps)=><>{group&&<WorkspacePickerTrail back={{label:group.label,onClick:()=>props.navigate(group.key)}} context={group.items.find(i=>i.key===key)?.label}/>}<Wrapped {...props}/></>];
}));
export default function PlatformTeamPage() {
  return (
    <RolePortalShell
      portalTitle="Platform Team"
      portalSubtitle="Safe workspace for support, QA, releases, customer success, billing help and platform operations"
      homeKey="teamGroup0"
      allowedRoles={["platform_team", "developer"] as AppRole[]}
      navSections={NAV_SECTIONS}
      routes={NATIVE_ROUTES}
      navigationMode="branch-workspace"
      lockedContext={false}
      requireSchool={false}
      requireBranch={false}
    />
  );
}
