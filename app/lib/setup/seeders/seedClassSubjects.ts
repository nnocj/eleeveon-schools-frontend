import type { SeedContext, SeedDefinition } from "../types";
import { mustId, upsertSeed } from "../seedUtils";

/** Keep one all-period offering per class and subject, inheriting the
 * curriculum's existing classification. Do not create duplicate term rows. */
export async function seedClassSubjects(ctx:SeedContext,defs:SeedDefinition[],curriculumDefs:SeedDefinition[]){
 const curriculumByKey=new Map(curriculumDefs.map(row=>[row.key,row]));
 for(const d of defs){
  const type=d.type??curriculumByKey.get(String(d.curriculumSubjectKey))?.type??"core";
  await upsertSeed(ctx,"classSubjects",d,{
   ...d,key:undefined,
   classId:mustId(ctx,"classes",d.classKey),
   subjectId:mustId(ctx,"subjects",d.subjectKey),
   curriculumSubjectId:mustId(ctx,"curriculumSubjects",d.curriculumSubjectKey),
   academicStructureId:mustId(ctx,"academicStructures",d.academicStructureKey),
   type,compulsory:d.compulsory??(type!=="elective"),elective:d.elective??(type==="elective"),
   orderIndex:d.orderIndex??0,active:true,locked:d.locked??false,
  });
 }
}
