/**
 * Verify an offline, account-and-installation-bound ECDSA P-256 licence.
 * Do not use localStorage flags, unsigned JSON, or a shipped HMAC secret for authorization.
 * The public key must be pinned in the packaged application's trusted assets.
 */
export type IndependentEdition = 'independent_essentials' | 'independent_multi_device';
export type OfflineFeatureKey = 'reports' | 'attendance' | 'communications';
export type OfflineFeaturePolicy = {v:1;flags:Record<OfflineFeatureKey,boolean>;validUntil:number|null};
export interface OfflineLicenseClaims {
  v: 1;
  licenseId: string;
  accountId: string;
  installationId: string;
  edition: IndependentEdition;
  issuedAt: number;       // UTC seconds
  notBefore: number;      // UTC seconds
  expiresAt: number | null; // null only for paid perpetual rights
  acquisition?: 'flex_conditional' | 'independent_trial' | 'independent_subscription';
  subscriptionId?: string;
  periodId?: string;
  paidThrough?: number;
  agreementId?: string;
  entitledMajorVersion: number;
  /** Optional signed commercial version bounds; older certificates are major-only. */
  versionPolicy?: {minimumAppVersion:string|null;maximumAppVersion:string|null;validUntil:number|null};
  /** Explicit major/range grants for renewed multi-version licenses. */
  versionGrants?: Array<{majorVersion:number;minimumAppVersion:string|null;maximumAppVersion:string|null;validUntil:number|null}>;
  featurePolicy?: OfflineFeaturePolicy;
  limits: { schools: number|null; branches: number|null; users: number|null; students: number|null; teachers: number|null; devices: number|null };
}
export interface OfflineLicenseEnvelope { alg: 'ES256'; kid: string; payload: string; signature: string; }
function bytesFromB64url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error('Malformed base64url field');
  const chars = atob(text.replace(/-/g,'+').replace(/_/g,'/') + '='.repeat((4-text.length%4)%4));
  return Uint8Array.from(chars, x=>x.charCodeAt(0));
}
function toBuffer(bytes: Uint8Array): ArrayBuffer {
  const b=new Uint8Array(bytes.byteLength); b.set(bytes); return b.buffer;
}
function pemToDer(pem:string):ArrayBuffer {
  const body=pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g,'');
  return toBuffer(Uint8Array.from(atob(body),x=>x.charCodeAt(0)));
}
function commercialVersionParts(value:unknown):number[] {
  if(typeof value!=='string'||!/^v?\d+(?:\.\d+){0,2}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/i.test(value.trim()))throw Error('Invalid commercial application version');
  const p=value.trim().replace(/^v/i,'').split(/[-+]/)[0].split('.').map(Number);
  if(p.some(x=>!Number.isSafeInteger(x)))throw Error('Invalid commercial application version');
  return [p[0],p[1]??0,p[2]??0];
}
function compareCommercialVersions(a:string,b:string):number {
  const x=commercialVersionParts(a),y=commercialVersionParts(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1;return 0;
}
/** Commercial release number is separate from the technical 0.x build metadata. */
export function commercialBrowserVersion():{appVersion:string;appMajorVersion:number} {
  const appVersion=process.env.NEXT_PUBLIC_ELEEVEON_LICENSE_APP_VERSION??'1.0.0';
  const appMajorVersion=commercialVersionParts(appVersion)[0];
  if(appMajorVersion<1)throw Error('Invalid commercial application version');
  return {appVersion,appMajorVersion};
}
const limitKeys = ['schools','branches','users','students','teachers','devices'] as const;
/** Caller must obtain installationId from a protected native installation identity, not a mutable UI field. */
export async function verifyOfflineLicense(args: {
  envelope: OfflineLicenseEnvelope;
  publicKeys: Record<string,string>;
  expectedAccountId: string;
  expectedInstallationId: string;
  expectedEdition: IndependentEdition;
  appMajorVersion: number;
  appVersion?: string;
  nowSeconds?: number;
  /** F8.2B isolated verification only; normal portal callers leave this unset. */
  allowRenewableSubscription?: boolean;
}): Promise<OfflineLicenseClaims> {
  const {envelope}=args;
  if (envelope.alg!=='ES256' || !envelope.kid || !args.publicKeys[envelope.kid]) throw new Error('Untrusted license signing key');
  const key = await crypto.subtle.importKey('spki', pemToDer(args.publicKeys[envelope.kid]), { name:'ECDSA', namedCurve:'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,toBuffer(bytesFromB64url(envelope.signature)),new TextEncoder().encode(envelope.payload));
  if (!ok) throw new Error('License signature invalid');
  let claims:OfflineLicenseClaims;
  try {claims=JSON.parse(envelope.payload) as OfflineLicenseClaims;} catch {throw new Error('Malformed license claims');}
  if (claims.v!==1 || !claims.licenseId || !claims.accountId || !claims.installationId) throw new Error('Unsupported license claims');
  if (claims.accountId!==args.expectedAccountId || claims.installationId!==args.expectedInstallationId || claims.edition!==args.expectedEdition) throw new Error('License belongs to another account, installation, or edition');
  const now=args.nowSeconds??Math.floor(Date.now()/1000);
  if (!Number.isSafeInteger(claims.issuedAt) || !Number.isSafeInteger(claims.notBefore) || claims.issuedAt>now+300 || claims.notBefore>now+300) throw new Error('License not yet valid');
  if (claims.expiresAt!==null && (!Number.isSafeInteger(claims.expiresAt) || claims.expiresAt<=now)) throw new Error('License expired');
  if (claims.acquisition!==undefined && claims.acquisition!=='flex_conditional' && claims.acquisition!=='independent_trial' && claims.acquisition!=='independent_subscription') throw new Error('Invalid license acquisition');
  if (claims.acquisition==='independent_subscription') {
    if(args.allowRenewableSubscription!==true)throw Error('Renewable subscription runtime not enabled');
    if(!Number.isSafeInteger(now)||claims.expiresAt===null||claims.expiresAt<=claims.issuedAt||claims.expiresAt-claims.issuedAt>7*86400||!Number.isSafeInteger(claims.paidThrough)||claims.paidThrough!<claims.expiresAt||claims.agreementId!==undefined||typeof claims.subscriptionId!=='string'||!claims.subscriptionId||claims.subscriptionId.length>128||typeof claims.periodId!=='string'||!claims.periodId||claims.periodId.length>128||claims.versionPolicy===undefined||claims.notBefore!==claims.issuedAt)throw Error('Invalid renewable subscription license');
  } else if(claims.subscriptionId!==undefined||claims.periodId!==undefined||claims.paidThrough!==undefined)throw Error('Unexpected subscription claims');
  if (claims.acquisition==='independent_trial' && (claims.expiresAt===null || claims.agreementId!==undefined || claims.expiresAt<=claims.issuedAt || claims.expiresAt-claims.issuedAt>7*86400)) throw new Error('Invalid trial license');
  if (claims.acquisition==='flex_conditional' && (claims.expiresAt===null || !claims.agreementId || claims.expiresAt<=claims.issuedAt || claims.expiresAt-claims.issuedAt>7*86400)) throw new Error('Invalid conditional license');
  if (!Number.isSafeInteger(args.appMajorVersion)||args.appMajorVersion<1||!Number.isSafeInteger(claims.entitledMajorVersion)||claims.entitledMajorVersion<args.appMajorVersion) throw new Error('Application version not licensed');
  if(args.appVersion!==undefined&&commercialVersionParts(args.appVersion)[0]!==args.appMajorVersion)throw Error('Commercial application version mismatch');
  if(claims.versionGrants!==undefined){
    const grants=claims.versionGrants;
    if(claims.acquisition!==undefined||!Array.isArray(grants)||!grants.length||args.appVersion===undefined)throw Error('Invalid signed version grants');
    let permitted=false,current=false;
    for(const g of grants){
      if(!g||typeof g!=='object'||Array.isArray(g)||!Number.isSafeInteger(g.majorVersion)||g.majorVersion<1||g.majorVersion>claims.entitledMajorVersion||!Object.prototype.hasOwnProperty.call(g,'minimumAppVersion')||!Object.prototype.hasOwnProperty.call(g,'maximumAppVersion')||!Object.prototype.hasOwnProperty.call(g,'validUntil'))throw Error('Invalid signed version grants');
      if(g.validUntil!==null&&!Number.isSafeInteger(g.validUntil))throw Error('Invalid signed version grants');
      if(g.minimumAppVersion!==null)commercialVersionParts(g.minimumAppVersion);
      if(g.maximumAppVersion!==null)commercialVersionParts(g.maximumAppVersion);
      if(g.minimumAppVersion!==null&&g.maximumAppVersion!==null&&compareCommercialVersions(g.minimumAppVersion,g.maximumAppVersion)>0)throw Error('Invalid signed version grants');
      if(g.majorVersion===claims.entitledMajorVersion){
        const p=claims.versionPolicy;
        if(!p||g.minimumAppVersion!==p.minimumAppVersion||g.maximumAppVersion!==p.maximumAppVersion||g.validUntil!==p.validUntil||current)throw Error('Invalid current version grant');
        current=true;
      }
      if(g.majorVersion===args.appMajorVersion&&(g.validUntil===null||g.validUntil>now)&&(g.minimumAppVersion===null||compareCommercialVersions(args.appVersion,g.minimumAppVersion)>=0)&&(g.maximumAppVersion===null||compareCommercialVersions(args.appVersion,g.maximumAppVersion)<=0))permitted=true;
    }
    if(!current||!permitted)throw Error('Application version not licensed');
  } else if(claims.versionPolicy!==undefined){
    const p=claims.versionPolicy;
    if(!p||typeof p!=='object'||Array.isArray(p)||!Object.prototype.hasOwnProperty.call(p,'minimumAppVersion')||!Object.prototype.hasOwnProperty.call(p,'maximumAppVersion')||!Object.prototype.hasOwnProperty.call(p,'validUntil'))throw Error('Invalid signed version policy');
    if(p.validUntil!==null&&(!Number.isSafeInteger(p.validUntil)||p.validUntil<=now))throw Error('Version entitlement expired');
    if(p.minimumAppVersion!==null)commercialVersionParts(p.minimumAppVersion);
    if(p.maximumAppVersion!==null)commercialVersionParts(p.maximumAppVersion);
    if(p.minimumAppVersion!==null&&p.maximumAppVersion!==null&&compareCommercialVersions(p.minimumAppVersion,p.maximumAppVersion)>0)throw Error('Invalid signed version policy');
    if(p.minimumAppVersion!==null||p.maximumAppVersion!==null){
      if(args.appVersion===undefined)throw Error('Commercial application version required');
      if((p.minimumAppVersion!==null&&compareCommercialVersions(args.appVersion,p.minimumAppVersion)<0)||(p.maximumAppVersion!==null&&compareCommercialVersions(args.appVersion,p.maximumAppVersion)>0))throw Error('Application version not licensed');
    }
  }
  if(claims.featurePolicy!==undefined){
    const p=claims.featurePolicy;
    if(!p||typeof p!=='object'||Array.isArray(p)||p.v!==1||!p.flags||typeof p.flags!=='object'||Array.isArray(p.flags)||
      !Object.prototype.hasOwnProperty.call(p,'validUntil')||
      (p.validUntil!==null&&(!Number.isSafeInteger(p.validUntil)||p.validUntil<=claims.issuedAt))||
      (['reports','attendance','communications'] as const).some(k=>!Object.prototype.hasOwnProperty.call(p.flags,k)||typeof p.flags[k]!=='boolean'))throw Error('Invalid signed feature policy');
  }
  if (!claims.limits || limitKeys.some(k=>claims.limits[k]!==null && (!Number.isSafeInteger(claims.limits[k]) || claims.limits[k]<0))) throw new Error('Invalid license limits');
  if(claims.acquisition==='independent_subscription' && (claims.entitledMajorVersion!==args.appMajorVersion||!Number.isSafeInteger(claims.limits.devices)||claims.limits.devices!<1||(claims.edition==='independent_essentials'&&claims.limits.devices!==1)||Object.values(claims.limits).some(v=>v!==null&&v<=0)))throw Error('Invalid renewable subscription limits or version');
  return claims;
}

/** Only call with cryptographically verified claims. Legacy certificates carry
 * no feature policy and keep their prior rights. Expired feature snapshots do
 * not revoke ownership or prevent reading/exporting existing school records. */
export function permitsOfflineFeatureWrite(claims:OfflineLicenseClaims,feature:OfflineFeatureKey,now=Math.floor(Date.now()/1000)):boolean {
  const policy=claims.featurePolicy;
  if(claims.acquisition==='independent_subscription'&&(!Number.isSafeInteger(now)||now<claims.notBefore||claims.expiresAt===null||claims.expiresAt<=now||!Number.isSafeInteger(claims.paidThrough)||claims.paidThrough!<=now||!policy||policy.validUntil===null||policy.validUntil>claims.paidThrough!))return false;
  if(policy===undefined)return true;
  return Number.isSafeInteger(now)&&(policy.validUntil===null||policy.validUntil>now)&&policy.flags[feature]===true;
}
