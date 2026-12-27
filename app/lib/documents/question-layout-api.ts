"use client";
import {apiRequest} from "../platformApi";
import {QUESTION_LAYOUT_KIND,validateQuestionLayoutDesign,type QuestionLayoutDesign} from "./question-layout";
export type LayoutScope={schoolId:string;branchId:string;accountId:string};
export type LayoutMeta={id:string;name:string;kind:string;updatedAt:string};
const params=(scope:LayoutScope)=>new URLSearchParams({schoolId:scope.schoolId,branchId:scope.branchId,kind:QUESTION_LAYOUT_KIND}).toString();
const cacheKey=(scope:LayoutScope)=>"eleeveon:question-layouts:"+JSON.stringify([scope.accountId,scope.schoolId,scope.branchId]);
export function readLayoutCache(scope:LayoutScope):QuestionLayoutDesign[]{try{return (JSON.parse(localStorage.getItem(cacheKey(scope))??"[]") as unknown[]).map(validateQuestionLayoutDesign);}catch{return [];}}
export function saveLayoutCache(scope:LayoutScope,design:QuestionLayoutDesign){const safe=validateQuestionLayoutDesign(design);localStorage.setItem(cacheKey(scope),JSON.stringify([safe,...readLayoutCache(scope).filter(d=>d.id!==safe.id)].slice(0,100)));}
export const questionLayoutApi={
 list:(scope:LayoutScope)=>apiRequest<LayoutMeta[]>("/academic-templates?"+params(scope)),
 get:async(scope:LayoutScope,id:string)=>{const row=await apiRequest<{design:unknown}>("/academic-templates/"+encodeURIComponent(id)+"?"+params(scope));const design=validateQuestionLayoutDesign(row.design);saveLayoutCache(scope,design);return design;},
 publish:async(scope:LayoutScope,design:QuestionLayoutDesign)=>{const row=await apiRequest<LayoutMeta>("/academic-templates",{method:"POST",body:JSON.stringify({schoolId:scope.schoolId,branchId:scope.branchId,design:validateQuestionLayoutDesign(design)})});saveLayoutCache(scope,design);return row;},
};
