import {quoteMatches,type Quote,type QuoteRequest,type CatalogueEntry,type Option} from './publicCatalogue';
import {sameMigrationIdentity,validateMigrationIdentity,type SourceIdentity,type Deployment} from './packageMigration';
export type TransitionReview={kind:'package_transition_commercial_review_v1';source:SourceIdentity;destination:Deployment;sourcePlanId:string|null;sourceAcquisition:string;destinationName:string;quote:Quote;softwareTotal:number;initialSoftwarePayment:number;remainingSoftwareBalance:number;hosting:Quote['cloudService']|null;obligations:Record<string,number>;activeDevices:number|null;cloudStudentRows:number|null;restrictedFeatures:string[];permanentRights:boolean;credit:null;tax:null;issues:string[];reviewedAt:string;checkoutEnabled:false;activationAllowed:false};
export function transitionSelection(plan:CatalogueEntry,option:Option,capacity:string):QuoteRequest{
 const students=option.capacity.kind==='unlimited'?null:Number(capacity);
 if(option.capacity.kind==='limited'&&(!/^\d+$/.test(capacity)||!Number.isSafeInteger(students)||students===null||students<option.capacity.min||students>option.capacity.max))throw Error('Select capacity within the published range');
 return {planId:plan.planId,version:plan.version,acquisition:option.acquisition,period:option.period,...(option.durationDays===undefined?{}:{durationDays:option.durationDays}),students};
}
export function validateTransitionReview(raw:TransitionReview,source:SourceIdentity,request:QuoteRequest):TransitionReview{
 if(!raw||raw.kind!=='package_transition_commercial_review_v1'||raw.checkoutEnabled!==false||raw.activationAllowed!==false||raw.credit!==null||raw.tax!==null||!sameMigrationIdentity(validateMigrationIdentity(raw.source),source)||!raw.quote||raw.quote.checkoutEnabled!==false||!quoteMatches(raw.quote,request)||raw.quote.currency!=='GHS'||!raw.quote.wholeGhs||!Number.isSafeInteger(raw.quote.amount)||raw.quote.amount<=0)throw Error('Commercial review identity or quotation changed');
 const f=raw.quote.flex;
 if(request.acquisition==='installments'&&!f||request.acquisition!=='installments'&&f)throw Error('Invalid installment review');
 if(f&&(!Array.isArray(f.installments)||!f.installments.length||f.installments.some(n=>!Number.isSafeInteger(n)||n<=0)||!Number.isSafeInteger(f.depositAmount)||f.depositAmount<0||f.cashPrice!==raw.quote.amount||f.balanceRemaining!==f.installments.reduce((a,b)=>a+b,0)||f.agreementPrice!==f.balanceRemaining+f.depositAmount))throw Error('Invalid installment totals');
 if(raw.softwareTotal!==(f?.agreementPrice??raw.quote.amount)||raw.initialSoftwarePayment!==(f?.depositAmount??raw.quote.amount)||raw.remainingSoftwareBalance!==(f?.balanceRemaining??0))throw Error('Commercial totals mismatch');
 const h=raw.hosting,qh=raw.quote.cloudService;
 if((h?.mode??null)!==(qh?.mode??null)||h?.mode==='separate_subscription'&&(qh?.mode!=='separate_subscription'||h.amount!==qh.amount||h.period!==qh.period||!Number.isSafeInteger(h.amount)||h.amount<=0))throw Error('Hosting terms mismatch');
 if(!['cloud','essential','multi'].includes(raw.destination)||!Array.isArray(raw.issues)||!raw.issues.length||raw.issues.some(x=>typeof x!=='string')||!raw.obligations||Object.values(raw.obligations).some(x=>!Number.isSafeInteger(x)||x<0))throw Error('Invalid review evidence');
 return raw;
}
