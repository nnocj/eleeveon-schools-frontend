"use client";
import React,{type ReactNode} from "react";
type CardStatus="green"|"orange"|"red"|"gray";
export function WorkspacePickerGrid({children,label}:{children:ReactNode;label?:string}){
 return <section className="workspace-picker-grid" aria-label={label}><style>{css}</style>{children}</section>;
}
export function WorkspacePickerCard({title,detail,note,kind,status,onOpen,icon,arrow,disabled,statusLabel}:{title:ReactNode;detail?:ReactNode;note?:ReactNode;kind:"class"|"subject"|"assessment"|"setup";status?:CardStatus;onOpen:()=>void;icon?:ReactNode;arrow?:ReactNode;disabled?:boolean;statusLabel?:string}){
 return <button type="button" className="workspace-picker-card" onClick={onOpen} disabled={disabled}>
  <span className="workspace-picker-icon" aria-hidden="true">{icon??(kind==="class"?"🏫":kind==="setup"?"⚙️":kind==="assessment"?"📋":"📝")}</span>
  <span className="workspace-picker-main"><strong>{title}</strong>{detail!=null&&<small>{detail}</small>}{note!=null&&<em>{note}</em>}</span>
  <span className="workspace-picker-side">{status&&<span className={"workspace-picker-dot "+status} aria-hidden={!statusLabel} role={statusLabel?"img":undefined} aria-label={statusLabel} title={statusLabel}/>}<i aria-hidden="true">{arrow??"›"}</i></span>
 </button>;
}
/**
 * The selected-class row from Enter Scores. The back pill uses the branch
 * accent; passive context stays neutral, and filter context remains clickable.
 * A single back action per level keeps the mobile trail short and predictable.
 */
export function WorkspacePickerTrail({back,context,onContext,children,label="Workspace navigation"}:{
 back?:{label:string;onClick:()=>void};context?:ReactNode;onContext?:()=>void;
 children?:ReactNode;label?:string;
}){
 if(!back&&context==null&&!children)return null;
 return <nav className="workspace-picker-trail report-no-print" aria-label={label}>
  <style>{css}</style>
  {back&&<button type="button" className="workspace-picker-pill workspace-picker-back" onClick={back.onClick}>← {back.label}</button>}
  {context!=null&&(onContext?<button type="button" className="workspace-picker-pill" onClick={onContext}>{context}</button>:<span className="workspace-picker-pill">{context}</span>)}
  {children}
 </nav>;
}
export function WorkspacePickerEmpty({children}:{children:ReactNode}){
 return <div className="workspace-picker-empty" role="status"><style>{css}</style>{children}</div>;
}
// Shared reference: Enter Scores / AssessmentEntries V6 picker geometry.
const css=`
.workspace-picker-grid,.workspace-picker-trail,.workspace-picker-empty{--pick-text:var(--ae-text,var(--text,var(--foreground,#182235)));--pick-muted:var(--ae-muted,var(--muted,var(--muted-foreground,#64748b)));--pick-bg:var(--bg,var(--background,#f2f4f7));--pick-card:var(--ae-card,var(--card-bg,var(--surface,#fff)));--pick-primary:var(--ae-primary,var(--ef-primary,var(--ba-primary,var(--primary-color,#2563eb))));--pick-border:var(--ae-border,color-mix(in srgb,var(--border,#d4dae3) 85%,var(--pick-text) 15%))}
.workspace-picker-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:stretch;width:100%;max-width:none;margin:0 auto}
.workspace-picker-trail{box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:7px;width:100%;max-width:1180px;margin:0 auto;padding:1px 0 8px}
.workspace-picker-trail>.workspace-picker-pill{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-width:0;max-width:100%;min-height:34px;white-space:normal;overflow-wrap:anywhere;text-align:left;border:1px solid var(--pick-border);background:var(--pick-card);color:var(--pick-text);border-radius:999px;padding:7px 10px;font-family:inherit;font-size:12px;font-weight:850;line-height:1.35;box-shadow:none}
.workspace-picker-trail>button.workspace-picker-pill{cursor:pointer}
.workspace-picker-trail>.workspace-picker-back,.workspace-picker-trail>button.workspace-picker-pill[aria-pressed="true"]{background:color-mix(in srgb,var(--pick-primary) 10%,var(--pick-card));color:var(--pick-primary);border-color:color-mix(in srgb,var(--pick-primary) 22%,var(--pick-border))}
.workspace-picker-trail>button.workspace-picker-pill:focus-visible,.workspace-picker-trail>button.workspace-picker-pill:hover{border-color:var(--pick-primary)}
.workspace-picker-trail>button.workspace-picker-pill:focus-visible{outline:2px solid var(--pick-primary);outline-offset:2px}
.workspace-picker-empty{box-sizing:border-box;grid-column:1/-1;display:grid;place-items:center;text-align:center;min-height:130px;padding:18px 16px;border:1px solid var(--pick-border);border-radius:13px;background:color-mix(in srgb,var(--pick-card) 93%,var(--pick-text) 7%);color:var(--pick-muted);font-family:inherit;font-size:12px;overflow-wrap:anywhere}
@media print{.workspace-picker-trail{display:none!important}}
.workspace-picker-grid>.workspace-picker-card{box-sizing:border-box;width:100%;min-width:0;min-height:130px;border-radius:13px;padding:18px 16px;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;text-align:left;color:var(--pick-text);background:color-mix(in srgb,var(--pick-card) 93%,var(--pick-text) 7%);border:1px solid var(--pick-border);box-shadow:none;transform:none;transition:border-color .12s ease;cursor:pointer;font-family:inherit}
.workspace-picker-grid>.workspace-picker-card:hover,.workspace-picker-grid>.workspace-picker-card:focus-visible{border-color:var(--pick-primary)}
.workspace-picker-grid>.workspace-picker-card:disabled{opacity:.55;cursor:not-allowed}
.workspace-picker-grid>.workspace-picker-card:focus-visible{outline:2px solid var(--pick-primary);outline-offset:2px}
.workspace-picker-icon{overflow:hidden;width:36px;height:36px;border-radius:14px;display:grid;place-items:center;background:var(--pick-bg);color:var(--pick-text);font-size:18px;box-shadow:none}
.workspace-picker-icon img{width:100%;height:100%;object-fit:cover;border-radius:inherit}
.workspace-picker-main{display:grid;gap:1px;min-width:0;overflow-wrap:anywhere}
.workspace-picker-main strong{font-size:13.5px;line-height:1.2}
.workspace-picker-main small,.workspace-picker-main em{font-size:11.5px;color:var(--pick-muted);font-style:normal;font-weight:normal;line-height:1.25}
.workspace-picker-side{display:grid;justify-items:end;gap:3px;color:var(--pick-muted);font-weight:950}
.workspace-picker-dot{width:9px;height:9px;border-radius:99px;background:var(--pick-muted);box-shadow:0 0 0 3px color-mix(in srgb,currentColor 12%,transparent)}
.workspace-picker-dot.green{background:#16a34a}.workspace-picker-dot.orange{background:#f97316}.workspace-picker-dot.red{background:#dc2626}.workspace-picker-dot.gray{background:#94a3b8}
/* Every phone gets one full-width card, including landscape and wide phones.
   Coarse pointers alone would incorrectly classify large touch-enabled tablets. */
@media(max-width:759px), (max-width:1100px) and (any-pointer:coarse) and (max-height:600px), (max-width:900px) and (any-pointer:coarse){
 .workspace-picker-grid{grid-template-columns:minmax(0,1fr);gap:8px}
 .workspace-picker-grid>.workspace-picker-card{padding:13px 10px;min-height:130px}
}
@media(prefers-reduced-motion:reduce){.workspace-picker-grid>.workspace-picker-card{transition:none}}
`;
