"use client";
import {useState} from "react";
import {LOCALE_NAMES,usePublicLanguage,preferredLanguage} from "./PublicLanguage";
import {WEST_AFRICA,type RegionCountry} from "../../lib/region/west-africa";
const email="schools@eleeveon.com";
export default function RegionalInterest({country}:{country:RegionCountry}){
 const {locale,t}=usePublicLanguage();
 const target=locale==="en"?preferredLanguage(country):locale;
 const [open,setOpen]=useState(false),[name,setName]=useState(""),[school,setSchool]=useState(""),[contact,setContact]=useState(""),[phone,setPhone]=useState(""),[message,setMessage]=useState<string|null>(null),[consent,setConsent]=useState(false),[status,setStatus]=useState<"idle"|"sending"|"sent"|"email"|"failed">("idle");
 if(target==="en")return null;
 const defaultMessage=t("I would like to be notified when Eleeveon Schools is available in my preferred language.");
 const text=message??defaultMessage;
 const nameLabel=t("Your full name"),emailLabel=t("Email address"),phoneLabel=t("Phone number");
 const subject="Eleeveon Schools — language edition interest";
 const body=[text,"",nameLabel+": "+name,emailLabel+": "+contact,phoneLabel+": "+phone,t("School (optional)")+": "+school,t("Country or region")+": "+WEST_AFRICA[country].name,t("Website language")+": "+LOCALE_NAMES[target]].join("\n");
 const mailto="mailto:"+email+"?subject="+encodeURIComponent(subject)+"&body="+encodeURIComponent(body);
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!consent||status==="sending"||status==="sent")return;
  setStatus("sending");
  try{
   const response=await fetch("/api/public/language-interest",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,school,email:contact,phone,country,locale:target,message:text,consent})});
   if(response.ok){setStatus("sent");return;}
   setStatus(response.status===503?"email":"failed");
  }catch{setStatus("email");}
 }
 return <aside className="ps-wrap ps-language-interest">
  <div className="ps-interest-heading"><p>{t("The school application is currently available in English. Translated editions are planned.")} <strong>{LOCALE_NAMES[target]}</strong></p><button type="button" className="ps-secondary" aria-expanded={open} onClick={()=>{setOpen(v=>!v);if(!open&&status!=="sent")setStatus("idle");}}>{t(open?"Close":"Notify me")}</button></div>
  {open&&<form onSubmit={submit} className="ps-interest-form">
    <h2>{t("Register language edition interest")}</h2>
    <div className="ps-interest-fields"><label>{nameLabel}<input required maxLength={100} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label><label>{t("School (optional)")}<input maxLength={150} autoComplete="organization" value={school} onChange={e=>setSchool(e.target.value)}/></label><label>{emailLabel}<input type="email" required maxLength={200} autoComplete="email" value={contact} onChange={e=>setContact(e.target.value)}/></label><label>{phoneLabel}<input type="tel" required maxLength={40} autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)}/></label></div>
    <label>{t("Message")}<textarea required maxLength={1500} value={text} onChange={e=>setMessage(e.target.value)} rows={3}/></label>
    <label className="ps-interest-consent"><input type="checkbox" required checked={consent} onChange={e=>setConsent(e.target.checked)}/>{t("I agree that Eleeveon may contact me about language availability. My details will be sent to Eleeveon Support.")}</label>
    <div className="ps-interest-actions"><button className="ps-primary" type="submit" disabled={status==="sending"||status==="sent"}>{t(status==="sending"?"Sending…":status==="sent"?"Sent":"Send interest")}</button>{(status==="email"||status==="failed")&&consent&&<a href={mailto} className="ps-secondary">{t("Open email app")}</a>}</div>
    {status!=="idle"&&<p role="status">{t(status==="sent"?"Thank you. Your interest has been sent.":status==="email"?"Direct delivery is unavailable. Open your email app and send the prepared message.":status==="failed"?"The message was not delivered. Try again or send it from your email app.":"Sending…")}</p>}
  </form>}
 </aside>;
}
