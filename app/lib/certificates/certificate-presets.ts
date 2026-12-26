import type {CertificateDesign,CertificateElement} from "./certificate-design";
export const certificatePresetNames=["Achievement","Graduation","Testimonial","Participation","Completion","Appreciation"] as const;
export type CertificatePresetName=typeof certificatePresetNames[number];
const titles:Record<CertificatePresetName,string>={Achievement:"CERTIFICATE OF ACHIEVEMENT",Graduation:"CERTIFICATE OF GRADUATION",Testimonial:"SCHOOL TESTIMONIAL",Participation:"CERTIFICATE OF PARTICIPATION",Completion:"CERTIFICATE OF COMPLETION",Appreciation:"CERTIFICATE OF APPRECIATION"};
const descriptions:Record<CertificatePresetName,string>={Achievement:"In recognition of outstanding achievement and dedication.",Graduation:"In recognition of the successful completion of the school programme.",Testimonial:"For diligent study, commendable conduct and participation in school life.",Participation:"In recognition of active participation and commitment.",Completion:"For successfully completing the course of study.",Appreciation:"In appreciation of valuable service and commitment."};
export const awardExample=(kind:CertificatePresetName)=>descriptions[kind];
const safeColour=(colour:string)=>/^#[0-9a-f]{6}$/i.test(colour)?colour:"#245B9B";
export function certificatePreset(kind:CertificatePresetName,colour="#245B9B"):CertificateDesign{
 const accent=safeColour(colour),ink="#202C3C",gold="#B69451",isFormal=kind==="Testimonial";
 const el=(id:string,field:string,text:string,x:number,y:number,w:number,h:number,size:number,opts:Partial<CertificateElement>={}):CertificateElement=>({id,field,text,x,y,w,h,size,bold:false,color:ink,align:"center",font:"Georgia",...opts});
 const frame=(id:string,x:number,y:number,w:number,h:number,border:number,color:string)=>el(id,"","",x,y,w,h,12,{kind:"shape",border,borderColor:color,locked:true});
 const elements:CertificateElement[]=[
  frame("outer-frame",2.3,3.2,95.4,93.6,2.6,accent),frame("inner-frame",3.3,4.6,93.4,90.8,0.7,gold),
  el("top-rule","","",34,6.5,32,1.2,6,{kind:"shape",fill:accent,locked:true}),
  el("crest","School logo","",45,8.5,10,13,10),
  el("school","School name","",10,22,80,8.4,23,{bold:true,color:accent}),
  el("branch","Branch name","",15,30.2,70,4.9,12,{font:"Arial",color:"#536171"}),
  el("title","",titles[kind],8,36,84,9,30,{bold:true,color:accent,font:isFormal?"Times New Roman":"Georgia"}),
  el("intro","",isFormal?"This testimonial is presented to":"This is to certify that",15,45.6,70,5.8,15,{italic:true}),
  el("recipient","Recipient name","",10,51.5,80,12.5,39,{bold:true,color:ink}),
  el("name-rule","","",25,64,50,0.6,6,{kind:"shape",fill:gold,locked:true}),
  el("award","Award","",12,66.5,76,12.5,17,{color:ink}),
  el("date","Date","",38,80,24,5,12,{font:"Arial"}),
  el("signature-line","","",10,85,24,0.5,6,{kind:"shape",fill:ink}),
  el("sign-label","","Head of School",10,86,24,5,12,{font:"Arial"}),
  el("registrar-line","","",66,85,16,0.5,6,{kind:"shape",fill:ink}),
  el("registrar-label","","Registrar",65,86,18,5,12,{font:"Arial"}),
  el("ref","Certificate number","",36,89.2,28,4.5,9,{font:"Arial",color:"#536171"}),
  el("qr","Certificate QR","",83.5,79,12,17,10),
 ];
 return {id:"preset-"+kind.toLowerCase(),name:kind,kind:"Certificate",width:297,height:210,background:"",elements};
}
