"use client";

import React, {useState} from "react";
import type {CertificateRecord} from "../../../lib/certificates/certificate-api";
import {certificateDirectoryCss} from "./certificateDirectoryCss";

export type CertificateDirectoryView = "table" | "cards";
export type CertificatePerson = {
  id:string; name:string; type:"student"|"teacher"; classId:string; className:string;
  number:string; status:string; photo?:string; photoMediaId?:string; updatedAt?:number|string;
};
export const certificatePersonKey=(p:CertificatePerson)=>p.type+":"+p.id;

type Tone="green"|"red"|"blue"|"orange"|"gray";
function personTone(p:CertificatePerson):Tone {
  if(p.status==="active")return "green";
  if(p.status==="graduated")return "blue";
  if(p.status==="transferred")return "orange";
  if(p.status==="withdrawn"||p.type==="teacher"&&p.status==="inactive")return "red";
  return "gray";
}
const statusLabel=(status:string)=>status.charAt(0).toUpperCase()+status.slice(1);
function Avatar({name,photo}:{name:string;photo?:string}){
  const [failed,setFailed]=useState<string|null>(null);
  return <span className="ba-avatar" style={{background:"var(--ba-primary, #64748b)"}} aria-hidden="true">
    {photo&&photo!==failed?<img src={photo} alt="" loading="lazy" decoding="async" onError={()=>setFailed(photo)}/>:name.slice(0,1).toUpperCase()}
  </span>;
}
function Chip({label,tone}:{label:string;tone:Tone}){
  return <span className={`ba-chip ${tone}`}>{label}</span>;
}
function Dot({label,tone}:{label:string;tone:Tone}){
  return <span className={`status-dot-mini ${tone}`} title={label} aria-label={label}/>;
}
function Table({label,head,children}:{label:string;head:React.ReactNode;children:React.ReactNode}){
  return <section className="ba-table-card cert-directory-desktop">
    <div className="ba-table-scroll eds-workspace-table-scroll" data-workspace-hscroll="true" role="region" aria-label={label} tabIndex={0}>
      <table><thead><tr>{head}</tr></thead><tbody>{children}</tbody></table>
    </div>
  </section>;
}
function PersonCell({name,detail,photo}:{name:string;detail?:string;photo?:string}){
  return <div className="ba-table-person"><Avatar name={name} photo={photo}/><div className="ba-table-person-details"><strong title={name}>{name}</strong>{detail&&<span title={detail}>{detail}</span>}</div></div>;
}

export function CertificateRecipientsDirectory({viewMode,people,teacherGroup,selected,photoFor,onToggle,resultLabel,resultValues}:{
  viewMode:CertificateDirectoryView;
  people:CertificatePerson[];teacherGroup:boolean;selected:string[];resultLabel?:string;resultValues?:Map<string,number>;
  photoFor:(p:CertificatePerson)=>string|undefined;onToggle:(id:string,checked:boolean)=>void;
}){
  const check=(p:CertificatePerson)=><input type="checkbox" aria-label={"Select "+p.name} checked={selected.includes(certificatePersonKey(p))} onChange={e=>onToggle(certificatePersonKey(p),e.target.checked)}/>;
  return <div className="cert-directory">
    <style>{certificateDirectoryCss}</style>
    {viewMode==="table"?<Table label={teacherGroup?"Teachers table":"Students table"} head={<>
      <th scope="col">Select</th><th scope="col">{teacherGroup?"Teachers":"Students"} ({people.length})</th>
      {!teacherGroup&&<><th scope="col">Admission No.</th><th scope="col">Class</th></>}
      {resultLabel&&<th scope="col">{resultLabel}</th>}<th scope="col">Status</th>
    </>}>
      {people.map(p=><tr key={certificatePersonKey(p)}>
        <td>{check(p)}</td>
        <td><PersonCell name={p.name} photo={photoFor(p)}/></td>
        {!teacherGroup&&<><td>{p.number||"—"}</td><td>{p.className||"—"}</td></>}
        {resultLabel&&<td>{resultValues?.get(p.id)?.toLocaleString(undefined,{maximumFractionDigits:2})??"—"}</td>}<td><Chip label={statusLabel(p.status)} tone={personTone(p)}/></td>
      </tr>)}
    </Table>:<section className="ba-list cert-directory-mobile" aria-label={teacherGroup?"Teachers":"Students"}>
      {people.map(p=><label className="student-row" key={certificatePersonKey(p)}>
        <Avatar name={p.name} photo={photoFor(p)}/>
        <span className="student-main"><strong title={p.name}>{p.name}</strong><small>{teacherGroup?"Teacher":[p.className,p.number].filter(Boolean).join(" · ")}</small><em>{statusLabel(p.status)}{resultLabel?" · "+resultLabel+": "+(resultValues?.get(p.id)?.toLocaleString(undefined,{maximumFractionDigits:2})??"—"):""}</em></span>
        <span className="student-side"><Dot label={statusLabel(p.status)} tone={personTone(p)}/>{check(p)}</span>
      </label>)}
    </section>}
  </div>;
}

export function IssuedCertificatesDirectory({viewMode,records,selected,photoFor,onToggle,onSelectVisible,onPreview,onCopy,onRevoke,busy}:{
  viewMode:CertificateDirectoryView;
  records:CertificateRecord[];selected:string[];photoFor:(r:CertificateRecord)=>string|undefined;
  onToggle:(id:string,checked:boolean)=>void;onSelectVisible:(checked:boolean)=>void;
  onPreview:(r:CertificateRecord)=>void;onCopy:(r:CertificateRecord)=>void;onRevoke:(r:CertificateRecord)=>void;busy:boolean;
}){
  const active=records.filter(r=>r.status==="active").slice(0,25);
  const check=(r:CertificateRecord)=><input type="checkbox" disabled={r.status!=="active"} aria-label={"Select "+r.recipientName} checked={selected.includes(r.id)} onChange={e=>onToggle(r.id,e.target.checked)}/>;
  const date=(v:string)=>new Date(v.length===10?v+"T12:00:00Z":v).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
  const detail=(r:CertificateRecord)=>[r.className,r.admissionNumber].filter(Boolean).join(" · ")||statusLabel(r.recipientType);
  const actions=(r:CertificateRecord)=><div className="ba-table-actions">
    {r.status==="active"&&<><button type="button" disabled={busy} onClick={()=>onPreview(r)}>Preview</button><button type="button" onClick={()=>onCopy(r)}>Copy link</button><button type="button" onClick={()=>onRevoke(r)}>Revoke</button></>}
    <a href={r.verificationUrl} target="_blank" rel="noopener noreferrer">Verify</a>
  </div>;
  const label=(r:CertificateRecord)=>r.status==="active"?"Issued":"Revoked";
  const tone=(r:CertificateRecord):Tone=>r.status==="active"?"green":"red";
  return <div className="cert-directory">
    <style>{certificateDirectoryCss}</style>
    {viewMode==="table"?<Table label="Issued certificates table" head={<>
      <th scope="col"><input type="checkbox" aria-label="Select first 25 active certificates" checked={active.length>0&&active.every(r=>selected.includes(r.id))} onChange={e=>onSelectVisible(e.target.checked)}/></th>
      <th scope="col">Recipients ({records.length})</th><th scope="col">Certificate</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col">Actions</th>
    </>}>
      {records.map(r=><tr key={r.id}>
        <td>{check(r)}</td>
        <td><PersonCell name={r.recipientName} detail={detail(r)} photo={photoFor(r)}/></td>
        <td><strong>{r.batch.templateName}</strong><span>{r.certificateNumber}</span></td>
        <td>{date(r.batch.awardDate)}</td><td><Chip label={label(r)} tone={tone(r)}/></td>
        <td>{actions(r)}</td>
      </tr>)}
    </Table>:<section className="ba-list cert-directory-mobile" aria-label="Issued certificates">
      {records.map(r=><article className="student-row cert-issued-row" key={r.id}>
        <Avatar name={r.recipientName} photo={photoFor(r)}/>
        <span className="student-main"><strong title={r.recipientName}>{r.recipientName}</strong><small>{detail(r)}</small><em>{r.batch.templateName} · {date(r.batch.awardDate)} · {r.certificateNumber} · {label(r)}</em></span>
        <span className="student-side"><Dot label={label(r)} tone={tone(r)}/>{check(r)}</span>
        {actions(r)}
      </article>)}
    </section>}
  </div>;
}
