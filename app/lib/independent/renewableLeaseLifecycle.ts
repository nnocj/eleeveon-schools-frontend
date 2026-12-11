/** F8.2C1: isolated renewal helper, NOT a normal portal entitlement gate.
 * A checkpoint is a rollback signal only, never proof of identity or payment.
 * Call with previously signature-verified claims; no storage is modified here. */
import {verifyOfflineLicense,type OfflineLicenseClaims,type OfflineLicenseEnvelope} from './offlineLicense';
export type RenewableLeaseState='valid'|'renewal-due'|'online-validation-required'|'paid-period-ended'|'clock-review';
export function renewableLeaseState(claims:OfflineLicenseClaims,nowSeconds:number,lastObservedSeconds:number|null=null):RenewableLeaseState {
  if(claims.acquisition!=='independent_subscription'||claims.expiresAt===null||!Number.isSafeInteger(claims.paidThrough)||!Number.isSafeInteger(claims.expiresAt)||!Number.isSafeInteger(claims.issuedAt)||claims.expiresAt>claims.paidThrough!||claims.expiresAt<=claims.issuedAt)throw Error('Verified renewable claims required');
  if(!Number.isSafeInteger(nowSeconds)||nowSeconds<0||(lastObservedSeconds!==null&&(!Number.isSafeInteger(lastObservedSeconds)||lastObservedSeconds<0||nowSeconds<lastObservedSeconds))||nowSeconds<claims.issuedAt)return 'clock-review';
  if(nowSeconds>=claims.paidThrough!)return 'paid-period-ended';
  if(nowSeconds>=claims.expiresAt)return 'online-validation-required';
  return claims.expiresAt-nowSeconds<=86400?'renewal-due':'valid';
}
/** Network transport and storage are injected by a future guarded pilot host.
 * Verify before replacing a previous envelope. A failed response never deletes
 * records, changes ownership or extends a lease. */
export async function verifyRenewalResponse(args:{envelope:OfflineLicenseEnvelope;previous:OfflineLicenseClaims;publicKeys:Record<string,string>;appMajorVersion:number;appVersion:string;nowSeconds:number;lastObservedSeconds?:number|null;allowPurchasedCapacityChange?:boolean}):Promise<OfflineLicenseClaims> {
  const p=args.previous;
  if(p.acquisition!=='independent_subscription'||renewableLeaseState(p,args.nowSeconds,args.lastObservedSeconds??null)==='clock-review')throw Error('Renewal requires online clock review');
  const next=await verifyOfflineLicense({envelope:args.envelope,publicKeys:args.publicKeys,expectedAccountId:p.accountId,expectedInstallationId:p.installationId,expectedEdition:p.edition,appMajorVersion:args.appMajorVersion,appVersion:args.appVersion,nowSeconds:args.nowSeconds,allowRenewableSubscription:true});
  if(next.acquisition!=='independent_subscription'||next.licenseId!==p.licenseId||next.subscriptionId!==p.subscriptionId||next.issuedAt<p.issuedAt||next.issuedAt>args.nowSeconds||next.paidThrough!<p.paidThrough!|| (next.periodId!==p.periodId&&next.paidThrough!<=p.paidThrough!) || (next.periodId===p.periodId&&next.paidThrough!==p.paidThrough))throw Error('Mismatched or older renewable certificate');
  // Do not silently override capacity or version policy changes. A future
  // reconciliation screen must explicitly handle newly purchased rights.
  const keys=Object.keys(p.limits) as (keyof typeof p.limits)[];
  const changed=keys.some(k=>p.limits[k]!==next.limits[k]);
  if(p.entitledMajorVersion!==next.entitledMajorVersion)throw Error('Subscription entitlement changed; reconcile before applying');
  if(changed&&(!args.allowPurchasedCapacityChange||args.nowSeconds<p.paidThrough!||next.periodId===p.periodId||next.issuedAt<p.paidThrough!||next.paidThrough!<=p.paidThrough!||!keys.every(k=>next.limits[k]===null||(p.limits[k]!==null&&next.limits[k]!>=p.limits[k]!))))throw Error('Subscription entitlement changed; reconcile before applying');
  if(args.allowPurchasedCapacityChange&&(args.nowSeconds<p.paidThrough!||next.periodId===p.periodId||next.issuedAt<p.paidThrough!||next.paidThrough!<=p.paidThrough!||!sameRenewableFeatureRights(p,next)||next.versionPolicy?.minimumAppVersion!==p.versionPolicy?.minimumAppVersion||next.versionPolicy?.maximumAppVersion!==p.versionPolicy?.maximumAppVersion))throw Error('Fresh paid-period authorization required');
  return next;
}

/** Existing policies may renew without changing flags. A longer deadline is valid
 * only when BOTH signed policies match their own paid-period boundaries. Legacy
 * pilot proofs without feature policy require fresh enrollment when upgraded. */
export function sameRenewableFeatureRights(previous:OfflineLicenseClaims,next:OfflineLicenseClaims):boolean {
 const a=previous.featurePolicy,b=next.featurePolicy;
 if(!a||!b)return a===b;
 if(a.v!==b.v||!(['reports','attendance','communications'] as const).every(k=>a.flags[k]===b.flags[k]))return false;
 return a.validUntil===b.validUntil||(a.validUntil===previous.paidThrough&&b.validUntil===next.paidThrough&&next.paidThrough!>previous.paidThrough!);
}
