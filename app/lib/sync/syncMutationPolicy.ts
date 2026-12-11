import Dexie from "dexie";
import { hasStoredBrowserLicenseForAccount, listVerifiedBrowserLicenses, selectedLicenseId } from "../independent/browserLicense";
import { permitsOfflineFeatureWrite, type OfflineFeatureKey } from "../independent/offlineLicense";
import { IS_INDEPENDENT_RUNTIME, isIndependentPwaRoute } from "../independent/runtimeMode";
import { readEntitlementCache } from "../subscription/entitlementCache";
import {
  readCachedSyncPolicy,
} from "./syncPolicyCache";

export class ReadOnlyWorkspaceError extends Error {
  readonly code = "WORKSPACE_READ_ONLY";

  constructor(
    message =
      "This workspace is read-only under its current access policy.",
  ) {
    super(message);
    this.name = "ReadOnlyWorkspaceError";
  }
}

/**
 * Call from createLocal/updateLocal/softDeleteLocal before changing Dexie.
 *
 * Preserve read-only restrictions. Mapped Independent writes also require a
 * verified certificate and respect its optional signed feature policy.
 */
export function assertLocalMutationAllowed(
  accountId: string,
  tableName?: string,
  forceIndependent = false,
): void | Promise<void> {
  // This route is a verification-only renewable preflight. Block ALL shared
  // mutation entry points (including unmapped tables and deletion) until the
  // paired session, scoped data host and recovery authorization are integrated.
  // A query flag is a denial signal only; it never grants any permission.
  if(typeof window!=="undefined"&&window.location?.pathname?.startsWith("/independent/workspace")&&new URLSearchParams(window.location.search).get("renewable")==="1"){
    throw new ReadOnlyWorkspaceError("Renewable workspace data access is not enabled yet.");
  }
  const policy =
    readCachedSyncPolicy(accountId);

  if (
    policy &&
    policy.allowLocalMutations === false
  ) {
    throw new ReadOnlyWorkspaceError(
      policy.reason,
    );
  }

  const feature=tableName?featureForLocalWrite(tableName):null;
  if(!feature)return;
  const route=isIndependentPwaRoute()||IS_INDEPENDENT_RUNTIME;
  const cached=readEntitlementCache(accountId)?.value.snapshot;
  const connected=cached?.deploymentMode==='connected'||policy?.mode==='full';
  const independent=forceIndependent||route||(!connected&&(cached?.deploymentMode==='offline'||policy?.mode==='offline'||hasStoredBrowserLicenseForAccount(accountId)));
  if(!independent)return;
  const verify=async()=>{
    const matches=(await listVerifiedBrowserLicenses(accountId)).filter(x=>x.claims.accountId===accountId);
    const selector=selectedLicenseId();
    const selected=selector?matches.filter(x=>x.selector===selector):matches;
    if(selected.length!==1)throw new Error('Verify the current Independent license before saving this record.');
    if(!permitsOfflineFeatureWrite(selected[0].claims,feature))throw new OfflineFeatureWriteError(feature);
  };
  // WebCrypto is not an IndexedDB request. Keep an existing transaction alive
  // while verifying, rather than letting it auto-commit during verification.
  return Dexie.currentTransaction?Dexie.waitFor(verify()):verify();
}

const TABLE_FEATURES: Readonly<Record<string,OfflineFeatureKey>> = Object.freeze(Object.fromEntries([
  ...["reportCards", "reportCardItems", "reportCardTemplates", "reportCardTemplateSettings", "reportCardTemplateAssignments", "studentReportSnapshots"].map(t=>[t,"reports" as const] as const),
  ...["attendance", "studentAttendanceSummaries", "teacherAttendance"].map(t=>[t,"attendance" as const] as const),
  ...["announcements", "announcementRecipients", "messageThreads", "messages", "notificationTemplates"].map(t=>[t,"communications" as const] as const),
]));
export function featureForLocalWrite(tableName:string):OfflineFeatureKey|null {
  return Object.prototype.hasOwnProperty.call(TABLE_FEATURES,tableName)?TABLE_FEATURES[tableName]:null;
}
export class OfflineFeatureWriteError extends Error {
  readonly code="OFFLINE_FEATURE_UNAVAILABLE";
  constructor(readonly feature:OfflineFeatureKey){super(`Your current Independent license does not authorize ${feature} changes. Verify or renew the license online. Existing records are retained.`);this.name="OfflineFeatureWriteError";}
}
