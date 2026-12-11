/** Dedicated pilot authorization proof. Does not mutate sessions or grant API access. */
import {verifyOfflineGrant,type OfflineGrantBinding} from './verifyOfflineGrant';
import {verifyOfflineLicense,type OfflineLicenseEnvelope,type IndependentEdition} from '../independent/offlineLicense';
import {renewableLeaseState} from '../independent/renewableLeaseLifecycle';
export async function verifyRenewableWorkspace(args:{envelope:OfflineLicenseEnvelope;grant:string;binding:OfflineGrantBinding;membershipId:string;edition:IndependentEdition;subscriptionId:string;certificateKeys:Record<string,string>;grantKeys:Readonly<Record<string,JsonWebKey>>;appVersion:string;appMajorVersion:number;lastObservedSeconds:number|null}){
 const now=Math.floor(Date.now()/1000);
 const c=await verifyOfflineLicense({envelope:args.envelope,publicKeys:args.certificateKeys,expectedAccountId:args.binding.accountId,expectedInstallationId:args.binding.installationId,expectedEdition:args.edition,appVersion:args.appVersion,appMajorVersion:args.appMajorVersion,nowSeconds:now,allowRenewableSubscription:true});
 if(c.acquisition!=='independent_subscription'||c.licenseId!==args.binding.licenseId||c.subscriptionId!==args.subscriptionId)throw Error('Renewable license identity mismatch');
 const g=await verifyOfflineGrant(args.grant,args.binding,args.grantKeys,true);
 if(!g.renewable||g.renewable.subscriptionId!==c.subscriptionId||g.renewable.periodId!==c.periodId||g.membershipId!==args.membershipId||g.edition!==c.edition||!g.expiresAt||Date.parse(g.expiresAt)>c.expiresAt!*1000||Date.parse(g.issuedAt)<c.issuedAt*1000||Date.parse(g.issuedAt)>Date.now())throw Error('Renewable membership does not match certificate');
 const state=renewableLeaseState(c,Math.floor(Date.now()/1000),args.lastObservedSeconds);
 if((state!=='valid'&&state!=='renewal-due')||Date.parse(g.expiresAt)<=Date.now())throw Error('Renewable workspace authorization expired or requires review');
 return {claims:c,grant:g,state};
}
