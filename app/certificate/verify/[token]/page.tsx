import type {Metadata} from "next";
import "../../../verify/verify.css";
export const dynamic="force-dynamic";
export const revalidate=0;
export const metadata:Metadata={title:"Certificate verification | Eleeveon Schools",robots:{index:false,follow:false,googleBot:{index:false,follow:false}},referrer:"no-referrer"};
type Verification={valid:boolean;status:string;certificateNumber?:string;recipientName?:string;nameHidden?:boolean;schoolName?:string;branchName?:string;award?:string;awardDate?:string;issuedAt?:string};
const apiRoot=()=>String(process.env.IDENTITY_VERIFICATION_API_BASE_URL||process.env.API_BASE_URL||process.env.NEXT_PUBLIC_API_BASE_URL||process.env.NEXT_PUBLIC_API_URL||(process.env.NODE_ENV==="development"?"http://localhost:4000":"https://eleeveon-schools-backend.onrender.com")).trim().replace(/\/+$/,"");
async function check(token:string):Promise<Verification>{
 if(!/^[0-9a-f]{64}$/.test(token))return {valid:false,status:"invalid"};
 try{
  const response=await fetch(apiRoot()+"/certificates/verify/"+encodeURIComponent(token),{cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000)});
  if(!response.ok)return {valid:false,status:"unavailable"};
  const d=await response.json() as Verification;
  if(d.valid===true&&d.status==="active"&&d.certificateNumber&&d.schoolName&&d.recipientName&&d.award&&d.awardDate)return d;
  if(d.valid===false&&["revoked","invalid"].includes(d.status))return d;
  return {valid:false,status:"unavailable"};
 }catch{return {valid:false,status:"unavailable"};}
}
export default async function CertificateVerifyPage({params}:{params:Promise<{token:string}>}){
 const {token}=await params;const result=await check(token);const valid=result.valid&&result.status==="active";const state=valid?"active":result.status==="revoked"?"revoked":result.status==="invalid"?"invalid":"unavailable";
 const label=valid?"Valid school certificate":state==="revoked"?"Certificate revoked":state==="invalid"?"Certificate not found":"Verification unavailable";
 const detail=valid?"This certificate is registered and has not been revoked. Compare the details with the presented document.":state==="revoked"?"The issuing school has revoked this certificate. It should no longer be accepted.":state==="invalid"?"This verification link is not associated with a registered certificate.": "The verification service could not be reached. Try again when connected; this is not evidence that the certificate is invalid.";
 const fields=[["Certificate number",result.certificateNumber],["Recipient",result.recipientName],["School",result.schoolName],["Branch",result.branchName],["Award",result.award],["Award date",result.awardDate]];
 return <main className="ev-verify"><div className="ev-page"><div className="ev-frame"><div className="ev-topbar"><div className="ev-brand-mark">E</div><div className="ev-brand-words"><strong>Eleeveon Schools</strong><span>Certificate verification</span></div></div><section className="ev-card" aria-label="Verification result"><div className={"ev-status-icon ev-status-icon--"+state} aria-hidden="true">{valid?"✓":state==="unavailable"?"?":"×"}</div><h1 className="ev-title">{label}</h1><p className="ev-description">{detail}</p>{valid&&<section className="ev-details-section"><h2>Registered certificate</h2><dl className="ev-detail-list">{fields.filter(([,value])=>value).map(([title,value])=><div className="ev-detail" key={title}><dt>{title}</dt><dd>{value}</dd></div>)}</dl>{result.nameHidden&&<p className="ev-privacy-note">The school has chosen to display recipient initials only.</p>}</section>}<div className="ev-actions"><a className="ev-recheck" href={"/certificate/verify/"+encodeURIComponent(token)}>Check again</a></div></section><footer className="ev-footer">A valid QR confirms the registry record, not that a physical copy cannot be duplicated.</footer></div></div></main>;
}
