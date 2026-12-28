"use client";
import React from "react";
import {DecorationView,useDesignFonts} from "./TemplateArt";
import {templateFontFamily,templateTextStyle} from "../../lib/template-art/fonts";
import RecordBarcode from "../identity/RecordBarcode";
import {recordBarcode,BARCODE_PREVIEW} from "../../lib/identity/record-barcode";
import {certificateQrColors} from "../../lib/identity/credential-qr-colors";
import {QRCodeSVG} from "qrcode.react";
import type {Design} from "./TemplateDesigner";
import type {CertificateRecord} from "../../lib/certificates/certificate-api";
import type {CertificateDesign} from "../../lib/certificates/certificate-design";

export type CertificateVisual={id:string;name:string;school:string;branch?:string;award:string;date:string;design:Design;revoked:boolean;number?:string;verificationUrl?:string;admission?:string;className?:string};
export function recordVisual(record:CertificateRecord,design:CertificateDesign):CertificateVisual{
 return {id:record.id,name:record.recipientName,school:record.batch.schoolName,branch:record.batch.branchName,award:record.batch.award,date:record.batch.awardDate,design,revoked:record.status==="revoked",number:record.certificateNumber,verificationUrl:record.verificationUrl,admission:record.admissionNumber??"",className:record.className??""};
}
function dateText(date:string){return /^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(date+"T12:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}):date;}
function fittedSize(size:number,value:string,field:string,w:number,h:number,width:number,height:number,letterSpacing=0,lineHeight=1.22){
 if(!value||!["Recipient name","School name","Award","Branch name","Certificate number","Class","Admission number"].includes(field))return size;
 // Preserve the selected typeface and shrink exceptionally long text before it crosses the assigned bounds.
 let pt=size;
 const mmW=w/100*width,mmH=h/100*height;
 while(pt>6){const perLine=Math.max(1,Math.floor(mmW/(pt*.3528*(.57+Math.max(0,letterSpacing))))),lines=value.split("\n").reduce((n,line)=>n+Math.max(1,Math.ceil(line.length/perLine)),0);if(lines*pt*.3528*lineHeight<=mmH)break;pt--;}
 return pt;
}
export function CertificatePreview({record:r,sample=false}:{record:CertificateVisual;sample?:boolean}){
 useDesignFonts(r.design.elements.map(e=>e.font));
 const official=!sample&&!!r.verificationUrl&&!r.revoked;
 const fields:Record<string,string>={"Recipient name":r.name,"School name":r.school,"Branch name":r.branch||"","Award":r.award,"Date":dateText(r.date),"Certificate number":r.number||r.id,"Admission number":r.admission||"","Class":r.className||""};
 return <div id={"certificate-"+r.id} className="certificate" style={{position:"relative",overflow:"hidden",containerType:"inline-size",width:"100%",aspectRatio:`${r.design.width}/${r.design.height}`,backgroundColor:"white",backgroundImage:r.design.background?`url("${r.design.background}")`:undefined,backgroundSize:"100% 100%",backgroundRepeat:"no-repeat",color:"#222",boxSizing:"border-box"}}>
  {r.design.elements.map(e=>{
   const value=e.field?fields[e.field]||"":e.text;
   const size=fittedSize(e.size,value,e.field,e.w,e.h,r.design.width,r.design.height,e.letterSpacing,e.lineHeight);
   return <div key={e.id} data-template-font={e.font} data-certificate-layer={e.id} data-certificate-text={e.field!=="Certificate barcode"&&e.field!=="Certificate QR"&&!e.image&&e.kind!=="shape"?"true":undefined} style={{position:"absolute",zIndex:e.field==="Certificate QR"||e.field==="Certificate barcode"?3:undefined,left:e.x+"%",top:e.y+"%",width:e.w+"%",height:e.h+"%",overflow:"hidden",boxSizing:"border-box",whiteSpace:"pre-wrap",overflowWrap:"anywhere",lineHeight:1.18,fontSize:`${size*25.4/72/r.design.width*100}cqw`,color:e.color,background:e.fill||"transparent",border:e.border?`${e.border*25.4/72/r.design.width*100}cqw ${e.strokeStyle||"solid"} ${e.borderColor||e.color}`:undefined,borderRadius:e.cornerRadius?e.cornerRadius/r.design.width*100+"cqw":undefined,fontFamily:templateFontFamily(e.font),fontWeight:e.bold?700:400,fontStyle:e.italic?"italic":"normal",textAlign:e.align||"left",...templateTextStyle(e)}}>
    {e.decoration?<DecorationView decoration={e.decoration} width={r.design.width*e.w/100} height={r.design.height*e.h/100}/>:e.field==="Certificate barcode"?<RecordBarcode value={official?recordBarcode("certificate",r.id):BARCODE_PREVIEW} style={e}/>:e.field==="Certificate QR"?<QRCodeSVG value={official?r.verificationUrl!:"Eleeveon certificate preview only — not valid"} level="M" marginSize={4} fgColor={certificateQrColors(e).qrForegroundColor} bgColor={certificateQrColors(e).qrBackgroundColor} style={{width:"100%",height:"100%",display:"block"}}/>:e.image?<img src={e.image} alt="" draggable={false} style={{width:"100%",height:"100%",objectFit:"contain"}}/>:value}
   </div>;
  })}
  {!official&&<div style={{position:"absolute",zIndex:4,left:"10%",right:"10%",bottom:"1%",textAlign:"center",font:"700 1.1cqw Arial",background:"rgba(255,255,255,.93)",color:"#A1353F"}}>{r.revoked?"REVOKED — NOT VALID":sample?"PREVIEW · NOT ISSUED":"LOCAL LEGACY RECORD · NOT PUBLICLY VERIFIED"}</div>}
 </div>;
}
