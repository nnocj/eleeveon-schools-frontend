import {validateTemplateStyle} from "../../lib/template-art/design-style";
import {EXAM_DESIGN_KIND,validateExamDesign} from "../../lib/documents/exam-publication-design";
import {isAcademicKind,validateAcademicDesign} from "../../lib/academic-templates/academic-design";
import {validateCertificateDesign} from "../../lib/certificates/certificate-design";
import type {Design} from './TemplateDesigner';
const kinds=['Certificate','Student report','Class broadsheet','Subject broadsheet',EXAM_DESIGN_KIND,'Student ID','Staff ID','Fee notice','Receipt','Letterhead'];
const image=(v:unknown)=>typeof v==='string'&&(v===''||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v));
const num=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
export function parseTemplate(raw:string):Design {
 if(raw.length>12_000_000)throw new Error('Template file is too large.');
 const d=JSON.parse(raw);if(!d||d.version!==1||!d.design)throw new Error('Unsupported template file.');
 const a=d.design;if(a.kind===EXAM_DESIGN_KIND){const safe=validateExamDesign(a,false);return {...safe,id:crypto.randomUUID(),elements:safe.elements.map(e=>({...e,id:crypto.randomUUID()}))};}if(typeof a.name!=='string'||!a.name.trim()||a.name.length>200||!kinds.includes(a.kind)||!num(a.width,40,500)||!num(a.height,40,500)||!image(a.background)||!Array.isArray(a.elements)||a.elements.length>500)throw new Error('Invalid template layout.');
 for(const e of a.elements){if(!e||typeof e.text!=='string'||typeof e.field!=='string'||typeof e.color!=='string'||typeof e.bold!=='boolean'||!num(e.x,0,100)||!num(e.y,0,100)||!num(e.w,e.kind==="shape"?0.3:1,100)||!num(e.h,e.kind==="shape"?0.3:1,100)||e.x+e.w>100.001||e.y+e.h>100.001||!num(e.size,6,100)||(e.image!==undefined&&!image(e.image))||(e.kind!==undefined&&!['text','shape','table'].includes(e.kind))||(e.columns!==undefined&&typeof e.columns!=='string'))throw new Error('Invalid template element.');}
 const layout={...a,id:crypto.randomUUID(),elements:a.elements.map((e:Design['elements'][number])=>({...e,...validateTemplateStyle(e as unknown as Record<string,unknown>,e.kind??"text",e.field),id:crypto.randomUUID()}))};
 return a.kind===EXAM_DESIGN_KIND?validateExamDesign(layout,false):a.kind==="Certificate"?validateCertificateDesign(layout,false):isAcademicKind(a.kind)?validateAcademicDesign(layout,false):layout;
}
export function downloadTemplate(design:Design){const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,design})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='eleeveon-template.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
