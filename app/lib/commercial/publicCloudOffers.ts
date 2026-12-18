/** Public marketing only. No change to catalogue, entitlements or checkout policy. */
import type { CatalogueEntry } from "./publicCatalogue";

export const PUBLIC_CLOUD_DEPLOYMENT = "eleeveon_cloud";
export function isCloudDeployment(value: unknown): boolean {
  return value === PUBLIC_CLOUD_DEPLOYMENT || value === "connected";
}
export function isPublicCloudPlan(plan: {
  deploymentMode?:string|null; active?:boolean; licenseModel?:string|null;
  availableAcquisitionModes?:string[]|null;
  metadata?:{publicVisible?:boolean;visibility?:string}|null;
}):boolean {
  return plan.active!==false &&
    plan.metadata?.publicVisible!==false && plan.metadata?.visibility!=="private" &&
    isCloudDeployment(plan.deploymentMode) &&
    (plan.licenseModel==="trial"||plan.licenseModel==="subscription") &&
    (!plan.availableAcquisitionModes?.length ||
      plan.availableAcquisitionModes.some(m=>plan.licenseModel==="trial"?(m==="trial"||m==="self_service"):m==="self_service"));
}

/** Display only currently offered Cloud subscription and trial configurations.
 * The connected alias is equivalent to Eleeveon Cloud for UI selection; the
 * original plan ID, version, options, feature flags and server quote are retained. */
export function publicCloudCatalogue(plans:readonly CatalogueEntry[]):CatalogueEntry[] {
  return plans.filter(p=>isCloudDeployment(p.deploymentMode)).flatMap(p=>{
    if (!Array.isArray(p.options)) return [];
    const options=p.options.filter(o=>
      (o.acquisition==="subscription" && ["monthly","termly","yearly","custom"].includes(o.period) &&
        (!o.acquisitionPath||o.acquisitionPath==="cloud_subscription")) ||
      (o.acquisition==="trial" && o.period==="none" && (!o.acquisitionPath||o.acquisitionPath==="trial_pilot"))
    );
    return options.length?[{...p,deploymentMode:PUBLIC_CLOUD_DEPLOYMENT,options}]:[];
  });
}

/** A deliberate public feature allowlist, not a licence entitlement list. */
const PUBLIC_FEATURES:Record<string,string>={
  reports:"Academic reports & broadsheets",finance:"Fees & payment records",
  attendance:"Attendance",identityCards:"School identity cards",
  teacherPortal:"Teacher workspace",offlineSync:"Offline-capable workflows",
  cloudBackup:"Cloud backup",
};
export function publicFeatureLabel(key:string):string|undefined {return PUBLIC_FEATURES[key];}
export function publicFeatureKeys():string[] {return Object.keys(PUBLIC_FEATURES);}
export function publicDisplayName(name:unknown,trial=false):string {
  // Admin-entered descriptions, internal references and non-Cloud product names
  // should never become the public marketing copy. Keep ordinary package names.
  if(typeof name!=="string"||!name.trim()||/independent|private.host|desktop|internal|pilot|test|complimentary|\bsp\d+\b/i.test(name))
    return trial?"Free trial":"Cloud subscription";
  return name.trim();
}
