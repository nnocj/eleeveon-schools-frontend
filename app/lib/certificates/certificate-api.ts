"use client";
import {apiRequest} from "../platformApi";
import type {CertificateDesign} from "./certificate-design";
export type CertificateScope={schoolId:string;branchId:string};
export type CertificateRecord={id:string;batchId:string;recipientName:string;recipientType:"student"|"teacher"|"guest";recipientId?:string|null;admissionNumber?:string|null;className?:string|null;certificateNumber:string;status:"active"|"revoked";issuedAt:string;revokedAt?:string|null;verificationUrl:string;batch:{award:string;awardDate:string;templateName:string;schoolName:string;branchName:string}};
export type CertificateRecipient={type:"student"|"teacher";id:string}|{type:"guest";name:string};
export type CertificateTemplateMeta={id:string;name:string;updatedAt:string};
export type CertificatePrint={records:CertificateRecord[];designs:{id:string;design:CertificateDesign}[]};
const q=(scope:CertificateScope)=>new URLSearchParams(scope).toString();
export const certificateApi={
 templates:(scope:CertificateScope)=>apiRequest<CertificateTemplateMeta[]>("/certificates/templates?"+q(scope)),
 template:(scope:CertificateScope,id:string)=>apiRequest<CertificateTemplateMeta&{design:CertificateDesign}>("/certificates/templates/"+encodeURIComponent(id)+"?"+q(scope)),
 saveTemplate:(scope:CertificateScope,design:CertificateDesign,templateId?:string)=>apiRequest<{id:string;name:string}>("/certificates/templates",{method:"POST",body:JSON.stringify({...scope,design,templateId})}),
 list:(scope:CertificateScope,search="",status="all",page=0)=>apiRequest<{records:CertificateRecord[];hasMore:boolean}>("/certificates?"+q(scope)+"&"+new URLSearchParams({search,status,page:String(page)}).toString()),
 issue:(scope:CertificateScope,body:{requestId:string;design:CertificateDesign;recipients:CertificateRecipient[];award:string;awardDate:string;showNamePublicly:boolean})=>apiRequest<{records:CertificateRecord[]}>("/certificates/issue",{method:"POST",body:JSON.stringify({...scope,...body})}),
 print:(scope:CertificateScope,ids:string[])=>apiRequest<CertificatePrint>("/certificates/print",{method:"POST",body:JSON.stringify({...scope,ids})}),
 revoke:(scope:CertificateScope,id:string,reason:string)=>apiRequest<{status:"revoked"}>("/certificates/revoke",{method:"POST",body:JSON.stringify({...scope,id,reason})}),
};
export const certificateDraftKey=(accountId:string,schoolId:string,branchId:string)=>`eleeveon:design-drafts:${accountId}:${schoolId}:${branchId}`;
