/** F8.2C3A: pilot activation response boundary. No portal grant or persistence.
 * Caller supplies trusted account/installation and settled entitlement identity,
 * plus pinned issuer keys. Never infer the expected license from the response. */
import { verifyOfflineLicense, type IndependentEdition, type OfflineLicenseEnvelope } from './offlineLicense';
import { renewableLeaseState } from './renewableLeaseLifecycle';
export async function verifyRenewableActivation(args:{envelope:OfflineLicenseEnvelope;publicKeys:Record<string,string>;accountId:string;installationId:string;licenseId:string;subscriptionId:string;edition:IndependentEdition;appMajorVersion:number;appVersion:string;nowSeconds:number}){
  if(!args.licenseId||!args.subscriptionId||!Number.isSafeInteger(args.nowSeconds)||args.nowSeconds<0)throw Error('Missing expected renewable activation identity');
  const claims=await verifyOfflineLicense({envelope:args.envelope,publicKeys:args.publicKeys,expectedAccountId:args.accountId,expectedInstallationId:args.installationId,expectedEdition:args.edition,appMajorVersion:args.appMajorVersion,appVersion:args.appVersion,nowSeconds:args.nowSeconds,allowRenewableSubscription:true});
  if(claims.acquisition!=='independent_subscription'||claims.licenseId!==args.licenseId||claims.subscriptionId!==args.subscriptionId)throw Error('Unexpected renewable activation identity');
  const state=renewableLeaseState(claims,args.nowSeconds);
  if(state!=='valid'&&state!=='renewal-due')throw Error('Renewable activation unavailable');
  return {claims,state};
}
