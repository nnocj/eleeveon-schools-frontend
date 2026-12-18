"use client";
import { useEffect, useMemo } from "react";
import { useBranchWorkspaceScope } from "../../hooks/useBranchWorkspaceScope";
import { useAccount } from "../../context/account-context";
import { IS_INDEPENDENT_RUNTIME, isIndependentPwaRoute } from "../independent/runtimeMode";
import { scopeKey, documentAuthorName, type DocumentScope } from "./document-model";
import { drainDocuments } from "./documentStore";

export function useDocumentScope(){
 const workspace=useBranchWorkspaceScope(), {user}=useAccount();
 const membership=workspace.membership;
 const teacherId=String(membership?.teacherId||membership?.teacherLocalId||membership?.teacher?.id||membership?.staffId||"");
 const scope=useMemo<DocumentScope|null>(()=>{
  if(IS_INDEPENDENT_RUNTIME||isIndependentPwaRoute()||!workspace.ready||!workspace.accountId||!workspace.schoolId||!workspace.branchId||!membership?.id||!user?.id)return null;
  if(workspace.role!=="branch_admin"&&workspace.role!=="teacher")return null;
  if(workspace.role==="teacher"&&!teacherId)return null;
  return {accountId:workspace.accountId,schoolId:workspace.schoolId,branchId:workspace.branchId,membershipId:String(membership.id),role:workspace.role,teacherId:workspace.role==="teacher"?teacherId:""};
 },[workspace.ready,workspace.accountId,workspace.schoolId,workspace.branchId,workspace.role,membership?.id,teacherId,user?.id]);
 return {scope,actorId:user?.id??"",actorName:documentAuthorName((user as {fullName?:unknown}|null|undefined)?.fullName)};
}
export function useDocumentsBackgroundSync(){
 const {scope}=useDocumentScope();
 const key=scope?scopeKey(scope):"";
 useEffect(()=>{
  if(!scope)return;
  let busy=false;
  const run=()=>{if(busy||!navigator.onLine||document.visibilityState==="hidden")return;busy=true;void drainDocuments(scope).catch(()=>{}).finally(()=>{busy=false;});};
  run();
  window.addEventListener("online",run);window.addEventListener("focus",run);document.addEventListener("visibilitychange",run);
  const timer=window.setInterval(run,30000);
  return ()=>{window.clearInterval(timer);window.removeEventListener("online",run);window.removeEventListener("focus",run);document.removeEventListener("visibilitychange",run);};
 },[key]); // stable selected membership; no cross-workspace queue flushing
}
