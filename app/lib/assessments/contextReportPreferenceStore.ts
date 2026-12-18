"use client";
import {useEffect,useState} from "react";
import {liveQuery} from "dexie";
import {db} from "../db/db";
import {createLocal,updateLocal} from "../sync/syncUtils";
import {assertAccountId} from "../sync/syncConfig";
import {readFinancePortalMembership} from "../sync/financePortalMembership";
import {getSessionGeneration,isSessionGenerationCurrent,subscribeToSessionGeneration} from "../auth/sessionGeneration";
import {ASSESSMENT_PREFERENCE_TYPE,exactPreferenceScope,readPreferenceRow,preferenceId,preferencePayload, type PreferenceRow,type PreferenceScope,type PreferenceContext,type PreferenceKind,type DocumentPreference} from "./contextReportPreferences";

function currentMembership(scope:PreferenceScope,admin=false){
 if(assertAccountId()!==scope.accountId)throw Error("Session changed.");
 const member=readFinancePortalMembership(scope.accountId);
 if(member.schoolId!==scope.schoolId||member.branchId!==scope.branchId||
    (admin?member.role!=="branch_admin":!["branch_admin","teacher"].includes(member.role)))throw Error("Session changed.");
 return member;
}
export function useAssessmentPreferenceRows(scope:PreferenceScope,enabled:boolean){
 const workspace=JSON.stringify([scope.accountId,scope.schoolId,scope.branchId]);
 const [sessionGeneration,setSessionGeneration]=useState(getSessionGeneration);
 const [result,setResult]=useState<{workspace:string;generation:ReturnType<typeof getSessionGeneration>;rows:PreferenceRow[];ready:boolean;error?:boolean}>(); 
 useEffect(()=>subscribeToSessionGeneration(g=>{setResult(undefined);setSessionGeneration(g);}),[]);
 useEffect(()=>{
  if(!enabled||!scope.accountId||!scope.schoolId||!scope.branchId)return;
  const generation=sessionGeneration;
  const subscription=liveQuery(async()=>{
   currentMembership(scope);
   const data=await db.reportCardTemplateSettings.where("reportType").equals(ASSESSMENT_PREFERENCE_TYPE).toArray();
   currentMembership(scope);
   return data.filter(r=>exactPreferenceScope(r as unknown as PreferenceRow,scope)) as unknown as PreferenceRow[];
  }).subscribe({next:rows=>{if(isSessionGenerationCurrent(generation))setResult({workspace,generation,rows,ready:true});},
   error:()=>{if(isSessionGenerationCurrent(generation))setResult({workspace,generation,rows:[],ready:false,error:true});}});
  return ()=>{subscription.unsubscribe();};
 },[workspace,enabled,sessionGeneration]);
 return enabled&&result?.workspace===workspace&&isSessionGenerationCurrent(result.generation)?result:{rows:[] as PreferenceRow[],ready:false,error:false};
}
export async function saveAssessmentPreference(scope:PreferenceScope,context:PreferenceContext,kind:PreferenceKind,pref:DocumentPreference,expectedVersion:number|undefined){
 const generation=getSessionGeneration(),member=currentMembership(scope,true);
 const guard=()=>{if(!isSessionGenerationCurrent(generation)||currentMembership(scope,true).membershipId!==member.membershipId)throw Error("Session changed.");};
 const id=await preferenceId(scope,context,kind);guard();
 const existing=await db.reportCardTemplateSettings.get(id);guard();
 const payload=preferencePayload(scope,context,kind,pref);
 if(existing){
  const row=existing as unknown as PreferenceRow;
  if(!readPreferenceRow(row,scope,context,kind)||
     Number(row.version||0)!==expectedVersion)throw Error("These settings changed. Reopen the assessment settings and try again.");
  const saved=await updateLocal("reportCardTemplateSettings",id,payload as any);guard();
  if(!saved)throw Error("Could not save settings.");
  return Number(saved.version||0);
 }else{
  if(expectedVersion!==undefined)throw Error("These settings changed. Reopen the assessment settings and try again.");
  const saved=await createLocal("reportCardTemplateSettings",{...payload,id} as any);guard();
  if(!saved)throw Error("Could not save settings.");
  return Number(saved.version||0);
 }
}
