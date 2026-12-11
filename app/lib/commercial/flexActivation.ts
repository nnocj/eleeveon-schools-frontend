/** Refresh an existing verified receipt before renewing conditional authorization.
 * This never initializes checkout or collects a new payment. The caller verifies
 * the session after every await and provisions only the returned account/license.
 */
export type FlexActivationAgreement={accountId:string;agreementId:string;licenseId:string|null;conditionalLicenseId?:string|null;lastPaidPaymentId:string|null};
export async function refreshFlexActivation<T extends FlexActivationAgreement>(agreement:T,verifyExisting:(receiptId:string)=>Promise<T>,assertCurrent:()=>void):Promise<T>{
  assertCurrent();
  if(agreement.licenseId||!agreement.conditionalLicenseId)return agreement;
  if(!agreement.lastPaidPaymentId)throw Error('No verified receipt available. Refresh the agreement.');
  const fresh=await verifyExisting(agreement.lastPaidPaymentId);
  assertCurrent();
  if(fresh.accountId!==agreement.accountId||fresh.agreementId!==agreement.agreementId)throw Error('Agreement changed. Recover the correct account.');
  // An in-place settlement can turn this conditional license into permanent
  // ownership, but a different license must not be installed unexpectedly.
  const target=fresh.licenseId||fresh.conditionalLicenseId;
  if(target&&target!==agreement.conditionalLicenseId)throw Error('License changed. Recover the correct agreement.');
  return fresh;
}
