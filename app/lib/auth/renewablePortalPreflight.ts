/** Planning only: never opens Dexie, changes account selectors, or grants data access. */
import type {OfflineLicenseClaims,OfflineFeatureKey} from '../independent/offlineLicense';
import type {OfflineGrant} from './verifyOfflineGrant';
import {membershipFromVerifiedIndependentGrant} from './independentMembershipBridge';
import {staffRecoverySuffix} from '../independent/staffRecoveryScope';
import {permitsOfflineFeatureWrite} from '../independent/offlineLicense';
const safeId=(v:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(v);
export function planRenewablePortal(claims:OfflineLicenseClaims,grant:OfflineGrant,now=Math.floor(Date.now()/1000)){
 if(claims.acquisition!=='independent_subscription'||!grant.renewable||grant.renewable.subscriptionId!==claims.subscriptionId||grant.renewable.periodId!==claims.periodId||grant.edition!==claims.edition||!safeId(claims.licenseId)||!safeId(claims.accountId)||!Number.isSafeInteger(now)||claims.expiresAt===null||claims.expiresAt<=now||!grant.expiresAt||!Number.isFinite(Date.parse(grant.expiresAt))||Date.parse(grant.expiresAt)<=now*1000||Date.parse(grant.expiresAt)>claims.expiresAt*1000)throw Error('Renewable portal authorization unavailable');
 const membership=membershipFromVerifiedIndependentGrant(grant,{accountId:claims.accountId,userId:grant.userId,licenseId:claims.licenseId,installationId:claims.installationId});
 // Never propose the shared legacy namespace for staff. Even an unconfigured pilot must not open it.
 const base=`EleeveonIndependentDB_${claims.licenseId}_baseline_v1`;
 const databaseName=membership.role==='super_admin'?base:base+staffRecoverySuffix(membership);
 const features=Object.fromEntries((['reports','attendance','communications'] as OfflineFeatureKey[]).map(f=>[f,permitsOfflineFeatureWrite(claims,f,now)])) as Record<OfflineFeatureKey,boolean>;
 return {membership,userId:grant.userId,installationId:claims.installationId,subscriptionId:claims.subscriptionId!,periodId:claims.periodId!,licenseId:claims.licenseId,databaseName,features,expiresAt:Math.min(claims.expiresAt,Date.parse(grant.expiresAt)/1000),paidThrough:claims.paidThrough!,portalReady:false as const};
}
export function matchesRenewablePortalSelection(plan:ReturnType<typeof planRenewablePortal>,selector:string|null,actualDatabaseName:string){
 return selector===plan.licenseId&&actualDatabaseName===plan.databaseName;
}
