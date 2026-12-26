"use client";
import Dexie,{type Table} from "dexie";
import {apiRequest} from "../platformApi";
import {EXAM_DESIGN_KIND,validateExamDesign,type ExamDesign} from "./exam-publication-design";
export type ExamScope={schoolId:string;branchId:string};
export type ExamMeta={id:string;name:string;kind:typeof EXAM_DESIGN_KIND;updatedAt:string};
export type SavedExamDesign=ExamMeta&{design:ExamDesign};
const q=(scope:ExamScope)=>new URLSearchParams({...scope,kind:EXAM_DESIGN_KIND}).toString();
export const examPublicationApi={
 list:(scope:ExamScope)=>apiRequest<ExamMeta[]>("/academic-templates?"+q(scope)),
 get:async(scope:ExamScope,id:string)=>{const row=await apiRequest<SavedExamDesign>("/academic-templates/"+encodeURIComponent(id)+"?"+q(scope));return {...row,design:validateExamDesign(row.design,true)};},
 publish:(scope:ExamScope,design:ExamDesign)=>apiRequest<ExamMeta>("/academic-templates",{method:"POST",body:JSON.stringify({...scope,design:validateExamDesign(design,true)})}),
 archive:(scope:ExamScope,id:string)=>apiRequest<{archived:boolean}>("/academic-templates/archive",{method:"POST",body:JSON.stringify({...scope,id})}),
};
type CacheRow={key:string;scope:string;row:SavedExamDesign};
let db:Dexie|undefined;
function table():Table<CacheRow,string>{if(!db){db=new Dexie("eleeveon-examination-design-cache");db.version(1).stores({designs:"key,scope"});}return db.table("designs");}
export async function cacheExamDesign(scope:string,row:SavedExamDesign){
 const safe={...row,design:validateExamDesign(row.design,true)};
 await table().put({key:JSON.stringify([scope,row.id,row.updatedAt]),scope,row:safe});
 return safe;
}
export async function cachedExamDesign(scope:string,id:string,rev:string){const row=await table().get(JSON.stringify([scope,id,rev]));return row?{...row.row,design:validateExamDesign(row.row.design,true)}:undefined;}
export async function cachedExamDesigns(scope:string){return (await table().where("scope").equals(scope).toArray()).map(e=>e.row);}
