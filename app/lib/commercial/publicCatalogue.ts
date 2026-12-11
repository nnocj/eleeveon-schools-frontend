/** F2 customer-side option selection only; pricing is always calculated by the server. */
export type Acquisition = 'subscription'|'outright'|'installments'|'trial';
export type Period = 'monthly'|'termly'|'yearly'|'custom'|'once'|'none';
export type CloudServiceTerms = {mode:'not_included'}|{mode:'separate_subscription';period:'monthly'|'termly'|'yearly';amount:number};
export type AcquisitionPath = 'cloud_subscription'|'independent_permanent'|'independent_flex'|'independent_subscription_preview'|'cloud_purchase_preview'|'trial_pilot'|'private_assignment'|'unsupported';
export type AcquisitionDetails = {acquisitionPath?:AcquisitionPath;cloudService?:CloudServiceTerms};
export function acquisitionPathFor(deployment:string,acquisition:unknown):AcquisitionPath {
  const cloud=['eleeveon_cloud','connected'].includes(deployment), independent=['independent_essentials','independent_multi_device'].includes(deployment);
  if(!cloud&&!independent)return 'unsupported';
  if(acquisition==='trial')return 'trial_pilot';
  if(acquisition==='complimentary')return 'private_assignment';
  if(acquisition==='subscription')return cloud?'cloud_subscription':'independent_subscription_preview';
  if(acquisition==='outright'||acquisition==='installments')return cloud?'cloud_purchase_preview':acquisition==='outright'?'independent_permanent':'independent_flex';
  return 'unsupported';
}
export function acquisitionPathLabel(path:AcquisitionPath):string {
  switch(path){
    case 'cloud_subscription':return 'Cloud subscription — checkout subject to configuration';
    case 'independent_permanent':return 'Independent software purchase — checkout subject to configuration';
    case 'independent_flex':return 'Independent installment purchase — checkout subject to configuration';
    case 'independent_subscription_preview':return 'Quotation only — time-limited Independent licensing not yet available';
    case 'cloud_purchase_preview':return 'Quotation only — Cloud ownership and recurring service settlement not yet available';
    case 'trial_pilot':return 'Trial — registration subject to pilot eligibility';
    case 'private_assignment':return 'Private assignment only';
    default:return 'Unsupported acquisition';
  }
}
export function cloudServiceLabel(terms:CloudServiceTerms|undefined):string {
  if(!terms)return 'Ongoing Cloud hosting terms have not been specified.';
  if(terms.mode==='not_included')return 'Ongoing Cloud hosting is not included in the purchase price.';
  return `Separate Cloud service: GHS ${terms.amount.toLocaleString('en-GH')} ${terms.period==='yearly'?'annually':terms.period}. Not included in the software purchase or installment total.`;
}
export type Option = AcquisitionDetails & {acquisition:Acquisition;period:Period;durationDays?:number;capacity:{kind:'limited';min:number;max:number}|{kind:'unlimited'}};
export type CatalogueEntry = {planId:string;name:string;code:string;description:string|null;deploymentMode:string;version:string;publishedAt:string;currency:string;deviceLimit:number|null;maxBranches:number|null;maxUsers:number|null;options:Option[];featureFlags?:Record<string,boolean>|null;checkoutEnabled:false};
export type Selection = {deployment:string;acquisition:Acquisition|'';period:Period|'';durationDays?:number;capacity:'limited'|'unlimited';students:string;planId:string};
export type QuoteRequest = {planId:string;version:string;acquisition:Acquisition;period:Period;durationDays?:number;students:number|null};
export type FlexRepaymentPolicy = "through_grace"|"until_due"|"after_settlement";
export function flexRepaymentPolicyLabel(policy:unknown):string {
  if(policy===undefined||policy==="through_grace")return "Conditional access through the payment grace deadline";
  if(policy==="until_due")return "Conditional access only until the next payment due date";
  if(policy==="after_settlement")return "Access only after full verified settlement";
  return "Repayment access policy unavailable; contact support";
}
export type Quote = QuoteRequest & AcquisitionDetails & {currency:string;amount:number;wholeGhs:boolean;featureFlags?:Record<string,boolean>|null;trialDays?:number;flex:null|{cashPrice:number;agreementPrice:number;depositAmount:number;balanceRemaining:number;installments:number[];frequency:string;graceDays:number;repaymentPolicy?:FlexRepaymentPolicy};checkoutEnabled:boolean;trialRegistrationEnabled?:boolean;indicative:true;publishedAt:string};
export function validDuration(period:unknown,days:unknown):boolean {return period==='custom'?typeof days==='number'&&Number.isSafeInteger(days)&&days>=1&&days<=1825:days===undefined;}
export function requestedStudents(s:Selection):number|null|undefined {
  if(s.capacity==='unlimited')return null;
  if(!/^\d+$/.test(s.students))return undefined;
  const n=Number(s.students);return Number.isSafeInteger(n)&&n>=1&&n<=1000000?n:undefined;
}
export function matchingPackages(plans:CatalogueEntry[],s:Selection) {
  const students=requestedStudents(s);if(students===undefined||!s.acquisition||!s.period||!validDuration(s.period,s.durationDays))return [];
  return plans.filter(p=>p.deploymentMode===s.deployment&&p.options.some(o=>o.acquisition===s.acquisition&&o.period===s.period&&o.durationDays===s.durationDays&&(students===null?o.capacity.kind==='unlimited':o.capacity.kind==='limited'&&students>=o.capacity.min&&students<=o.capacity.max)));
}
export function makeQuoteRequest(plans:CatalogueEntry[],s:Selection):QuoteRequest|null {
  const matches=matchingPackages(plans,s), students=requestedStudents(s);
  const plan=matches.find(p=>p.planId===s.planId)??(matches.length===1?matches[0]:undefined);
  if(!plan||students===undefined||!s.acquisition||!s.period)return null;
  return {planId:plan.planId,version:plan.version,acquisition:s.acquisition,period:s.period,...(s.durationDays===undefined?{}:{durationDays:s.durationDays}),students};
}
export function quoteMatches(q:Quote,request:QuoteRequest){return q.planId===request.planId&&q.version===request.version&&q.acquisition===request.acquisition&&q.period===request.period&&q.durationDays===request.durationDays&&validDuration(request.period,request.durationDays)&&q.students===request.students&&(q.checkoutEnabled===false||(q.checkoutEnabled===true&&q.period!=='custom'&&(q.acquisition==='subscription'||q.acquisition==='outright'||(q.acquisition==='installments'&&!!q.flex))&&q.wholeGhs===true&&Number.isSafeInteger(q.amount)&&q.amount>0&&q.currency==='GHS'))&&q.indicative===true;}

/** Untrusted navigation only. The backend always re-resolves the publication and price. */
export function commercialCheckoutPath(request?:QuoteRequest) {return (request?.acquisition==='installments'?'/commercial/flex':request?.acquisition==='outright'?'/commercial/purchase':'/commercial/subscribe')+(request?'?configuration='+encodeURIComponent(JSON.stringify(request)):'');}
export function parseCommercialSelection(raw:string|null):QuoteRequest|null {
  if(!raw||raw.length>1000)return null;
  try{const q=JSON.parse(raw);if(!q||typeof q!== 'object'||Array.isArray(q)||Object.keys(q).length!==5||typeof q.planId!=='string'||!q.planId||q.planId.length>128||typeof q.version!=='string'||!q.version||q.version.length>128||!((q.acquisition==='subscription'&&['monthly','termly','yearly'].includes(q.period))||(['outright','installments'].includes(q.acquisition)&&q.period==='once'))||!(q.students===null||(Number.isSafeInteger(q.students)&&q.students>=1&&q.students<=1000000)))return null;return {planId:q.planId,version:q.version,acquisition:q.acquisition,period:q.period,students:q.students};}catch{return null;}
}
export function safePaystackUrl(raw:unknown):string|null {if(typeof raw!=='string')return null;try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.hostname==='paystack.com'||u.hostname.endsWith('.paystack.com'))?u.href:null;}catch{return null;}}

/** Free trial intent is separate from paid checkout. No prices or dates accepted. */
export function parseCommercialTrialSelection(raw:string|null):QuoteRequest|null {
  if(!raw||raw.length>1000)return null;
  try{const q=JSON.parse(raw);if(!q||typeof q!== 'object'||Array.isArray(q)||Object.keys(q).length!==5||typeof q.planId!=='string'||!q.planId||q.planId.length>128||typeof q.version!=='string'||!q.version||q.version.length>128||q.acquisition!=='trial'||q.period!=='none'||!(q.students===null||(Number.isSafeInteger(q.students)&&q.students>=1&&q.students<=1000000)))return null;return {planId:q.planId,version:q.version,acquisition:'trial',period:'none',students:q.students};}catch{return null;}
}
export function trialRegistrationPath(q:Quote, request:QuoteRequest):string|null {
  if(!quoteMatches(q,request)||q.trialRegistrationEnabled!==true||q.checkoutEnabled!==false||q.acquisition!=='trial'||q.period!=='none'||q.amount!==0||q.currency!=='GHS'||!Number.isInteger(q.trialDays)||Number(q.trialDays)<1||Number(q.trialDays)>365)return null;
  return '/register?commercialTrial='+encodeURIComponent(JSON.stringify(request));
}

/** Customer-facing known features only; unknown keys are never rendered. */
const PUBLIC_FEATURE_LABELS:Record<string,string>={reports:'Reports',attendance:'Attendance',finance:'Finance',identityCards:'Identity cards',communications:'Communications',offlineSync:'Offline synchronization',cloudBackup:'Cloud backup',calendarScheduling:'Calendar scheduling',advancedAnalytics:'Advanced analytics',identitySafety:'Identity safety',transport:'Transport',schoolWebsites:'School websites',parentPortal:'Parent portal',studentPortal:'Student portal',teacherPortal:'Teacher portal',apiAccess:'API access',webhooks:'Webhooks',prioritySupport:'Priority support'};
export function publishedFeatureRows(flags:unknown):{label:string;included:boolean}[]|null {
  if(!flags||typeof flags!=='object'||Array.isArray(flags))return null;
  const values=flags as Record<string,unknown>;
  const entries=Object.entries(PUBLIC_FEATURE_LABELS);
  if(entries.some(([key])=>!Object.prototype.hasOwnProperty.call(values,key)||typeof values[key]!=='boolean'))return null;
  return entries.map(([key,label])=>({label,included:values[key]===true}));
}
export function publishedFeaturesMatch(a:unknown,b:unknown):boolean {
  if(a==null&&b==null)return true; // compatible with pre-F6.17 server responses
  const left=publishedFeatureRows(a),right=publishedFeatureRows(b);
  return !!left&&!!right&&left.every((row,i)=>row.included===right[i].included);
}

/** Check the published option as well as its price request. Never enable a new payment path via client metadata. */
export function acquisitionDetailsMatch(plan:CatalogueEntry|undefined,request:QuoteRequest,q:Quote):boolean {
  if(!plan||plan.planId!==request.planId||plan.version!==request.version)return false;
  const option=plan.options.find(o=>o.acquisition===request.acquisition&&o.period===request.period&&o.durationDays===request.durationDays&&(request.students===null?o.capacity.kind==='unlimited':o.capacity.kind==='limited'&&request.students>=o.capacity.min&&request.students<=o.capacity.max));
  if(!option)return false;
  const path=acquisitionPathFor(plan.deploymentMode,request.acquisition);
  if(path==='unsupported'||(option.acquisitionPath!==undefined&&option.acquisitionPath!==path)||(q.acquisitionPath!==undefined&&q.acquisitionPath!==path)||(option.acquisitionPath!==undefined&&q.acquisitionPath===undefined))return false;
  if(q.checkoutEnabled&&request.period==='custom')return false;
  if(q.checkoutEnabled&&!['cloud_subscription','independent_permanent','independent_flex'].includes(path))return false;
  const left=option.cloudService,right=q.cloudService;
  if(left===undefined&&right===undefined)return true; // older catalogue
  if(path!=='cloud_purchase_preview'||!left||!right||left.mode!==right.mode)return false;
  if(left.mode==='not_included')return Object.keys(left).length===1&&Object.keys(right).length===1;
  return right.mode==='separate_subscription'&&Object.keys(left).length===3&&Object.keys(right).length===3&&['monthly','termly','yearly'].includes(left.period)&&left.period===right.period&&Number.isSafeInteger(left.amount)&&left.amount>0&&left.amount<=2147483647&&left.amount===right.amount;
}
