"use client";
import {apiRequest} from "../platformApi";
import type {AcademicDesign,AcademicKind} from "./academic-design";
export type AcademicScope={schoolId:string;branchId:string};
export type AcademicTemplateMeta={id:string;name:string;kind:AcademicKind;updatedAt:string};
export type AcademicAssignment={classId:string;templateId:string;template:AcademicTemplateMeta};
const query=(s:AcademicScope,kind?:AcademicKind)=>new URLSearchParams({...s,...(kind?{kind}:{})}).toString();
export const academicApi={
 assignments:(s:AcademicScope,kind:AcademicKind)=>apiRequest<AcademicAssignment[]>("/academic-templates/assignments?"+query(s,kind)),
 assign:(s:AcademicScope,kind:AcademicKind,classIds:string[],templateId:string|null)=>apiRequest<AcademicAssignment[]>("/academic-templates/assignments",{method:"POST",body:JSON.stringify({...s,kind,classIds,templateId})}),
 list:(s:AcademicScope,kind:AcademicKind)=>apiRequest<AcademicTemplateMeta[]>("/academic-templates?"+query(s,kind)),
 get:(s:AcademicScope,id:string)=>apiRequest<AcademicTemplateMeta&{design:AcademicDesign}>("/academic-templates/"+encodeURIComponent(id)+"?"+query(s)),
 publish:(s:AcademicScope,design:AcademicDesign)=>apiRequest<AcademicTemplateMeta>("/academic-templates",{method:"POST",body:JSON.stringify({...s,design})}),
 archive:(s:AcademicScope,id:string)=>apiRequest<{archived:boolean}>("/academic-templates/archive",{method:"POST",body:JSON.stringify({...s,id})}),
};
