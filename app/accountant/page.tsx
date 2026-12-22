"use client";
import React from "react";
import RolePortalShell, { type RoleNavSection } from "../components/role-portals/RolePortalShell";
import { ACCOUNTANT_ROLES } from "../lib/auth/roleRedirect";
import BranchFinanceWorkspace from "../branch-admin/modules/finance/BranchFinanceWorkspace";
export const NAV_SECTIONS: RoleNavSection[] = [{title:"Workspaces",defaultOpen:true,items:[{key:"financeWorkspace",label:"Finance",icon:"💰"}]}];
const ROUTES = {financeWorkspace:BranchFinanceWorkspace};
export default function AccountantPage(){return <RolePortalShell portalTitle="Accountant Portal" portalSubtitle="Finance workspace" homeKey="financeWorkspace" allowedRoles={ACCOUNTANT_ROLES} navSections={NAV_SECTIONS} navigationMode="branch-workspace" routes={ROUTES} lockedContext={true} requireSchool={true} requireBranch={true}/>;}
