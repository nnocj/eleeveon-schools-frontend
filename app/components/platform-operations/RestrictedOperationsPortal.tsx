"use client";
import React,{useEffect,useState} from "react";
import {useAccount} from "../../context/account-context";
import {displayRoleLabel} from "../../lib/auth/roleDisplay";
import {type RestrictedPlatformRole,isRestrictedPlatformRole,getPortalPathByRole} from "../../lib/auth/roleRedirect";
import {apiClient} from "../../lib/api/apiClient";
import BranchWorkspaceNavigation from "../role-portals/shell/BranchWorkspaceNavigation";
import {BranchWorkspaceToolbarProvider} from "../role-portals/shell/BranchWorkspaceToolbar";
import BranchViewportPortal from "../role-portals/shell/BranchViewportPortal";
import PlatformOperationsWorkspace from "./PlatformOperationsWorkspace";
import {HubActivityContext,useHubActivity} from "./HubActivity";
import "./platform-operations.css";

export default function RestrictedOperationsPortal({area}:{area:"outreach"|"customer"}){
 const account=useAccount(),role=account.user?.role as RestrictedPlatformRole|undefined;
 const [tab,setTab]=useState("work"),[online,setOnline]=useState(true),[panel,setPanel]=useState<"status"|"account"|null>(null),[password,setPassword]=useState(""),[nextPassword,setNextPassword]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const matching=role&&(area==="customer"?role==="customer_service":role==="marketing_manager"||role==="marketing_staff");
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);update();window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update)};},[]);
 useEffect(()=>{if(account.authenticated&&role&&isRestrictedPlatformRole(role)&&!matching)window.location.replace(getPortalPathByRole(role));},[account.authenticated,role,matching]);
 const activity=useHubActivity(!!(area==="customer"&&matching&&account.authenticated&&account.user?.id),String(account.accountId||"")+"/"+String(account.user?.id||""));
 const total=activity.data?.totalUnread||0;
 const close=()=>{setPanel(null);setPassword("");setNextPassword("");setError("");};
 const change=async()=>{if(busy)return;setBusy(true);setError("");try{await apiClient("/platform-operations/my-password",{method:"POST",body:{currentPassword:password,newPassword:nextPassword}});await account.logout();window.location.replace("/login");}catch(e){setError(e instanceof Error?e.message:"Unable to change password.");}finally{setBusy(false);}};
 if(account.loading||account.restoring)return <div className="po-state">Opening workspace…</div>;
 if(!account.authenticated||!matching)return <div className="po po-state"><b>Sign in to your assigned portal.</b> <a href="/login">Sign in</a></div>;
 const title=displayRoleLabel(role);
 return <HubActivityContext.Provider value={activity}><BranchWorkspaceToolbarProvider><div className="restricted-platform-workspace">
  <BranchWorkspaceNavigation restrictedTitle={title} items={[{key:"work",label:area==="customer"?"Customer service":"Outreach",icon:area==="customer"?"🎧":"📣"},...(area==="customer"?[{key:"hub",label:total?"Hub ("+(total>999?"999+":total)+")":"Hub",icon:"💬"}]:[]),{key:"reminders",label:"Reminders",icon:"🔔"},{key:"performance",label:"Performance",icon:"📊"}]} activeKey={tab} onNavigate={setTab} branchName={title} online={online} memberName={account.user?.fullName} onOpenStatus={()=>setPanel("status")} onOpenAccount={()=>setPanel("account")}/>
  <main className="restricted-platform-content">{!online&&<div className="po po-state" role="status">Offline. Reconnect before saving. Unsaved work remains open while you stay here.</div>}<PlatformOperationsWorkspace key={tab} routeKey={tab} initialSection={tab==="performance"?"performance":area} initialView={tab==="hub"?"hubCases":tab==="reminders"?"reminders":undefined} onBack={tab==="reminders"?()=>setTab("work"):undefined}/></main>
  {panel&&<BranchViewportPortal><div className="ba-modal-backdrop"><div className="ba-modal po-dialog po"><header><b>{panel==="status"?"Connection":"Account"}</b><button aria-label="Close" onClick={close}>×</button></header><div className="po-dialog-body">{panel==="status"?<dl className="po-details"><dt>Connection</dt><dd>{online?"Online":"Offline"}</dd><dt>Record storage</dt><dd>Server-confirmed</dd><dt>School sync</dt><dd>Not used in this portal</dd></dl>:<><dl className="po-details"><dt>Name</dt><dd>{account.user?.fullName}</dd><dt>Email</dt><dd>{account.user?.email}</dd><dt>Role</dt><dd>{title}</dd></dl><form onSubmit={e=>{e.preventDefault();void change()}} className="po-form-grid"><label>Current password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={nextPassword} onChange={e=>setNextPassword(e.target.value)}/></label>{error&&<div className="po-error po-span">{error}</div>}<button type="submit" disabled={busy||!online}>Change password</button></form></>}</div><footer><button onClick={close}>Close</button><span className="po-spacer"/>{panel==="account"&&<button className="po-primary" onClick={async()=>{await account.logout();window.location.replace("/login")}}>Sign out</button>}</footer></div></div></BranchViewportPortal>}
 </div></BranchWorkspaceToolbarProvider></HubActivityContext.Provider>;
}
