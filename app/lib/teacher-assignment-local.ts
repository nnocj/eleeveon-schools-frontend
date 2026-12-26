"use client";
import {db} from "./db/db";
import {createLocal, updateLocal, softDeleteLocal} from "./sync/syncUtils";
import {assignmentTables, inAssignmentScope, assignmentActive, canAssignSubject, planTeacherAssignments, targetRevision,
  type AssignmentData, type AssignmentScope, type AssignmentRow, type AssignmentChange, type Selection} from "./teacher-assignment-plan";

export async function readTeacherAssignments(scope: AssignmentScope): Promise<AssignmentData> {
  // Read the existing local branch tables only, without pulling or polling.
  const entries = await Promise.all(assignmentTables.map(async table => [
    table, await db.table(table).where("accountId").equals(scope.accountId).filter((row: AssignmentRow) => inAssignmentScope(row,scope)).toArray(),
  ] as const));
  return Object.fromEntries(entries) as AssignmentData;
}
function expected(row: AssignmentRow) {
  return {accountId:row.accountId,schoolId:row.schoolId,branchId:row.branchId,teacherId:row.teacherId,
    classId:row.classId,version:row.version,updatedAt:row.updatedAt,isDeleted:row.isDeleted,active:row.active};
}
/** Save through normal local sync helpers, never direct DB writes. Profile and
 * individual links are separate records; stale/partial edits fail explicitly. */
export async function applyTeacherAssignments(scope: AssignmentScope, teacherId: string,
  original: AssignmentData, before: Selection, after: Selection,
  confirmed: AssignmentChange[], current: () => boolean) {
  if (!current()) throw Error("The selected school branch has changed.");
  const fresh = await readTeacherAssignments(scope);
  const teacher = fresh.teachers.find(t=>t.id===teacherId);
  if (!teacher) throw Error("The saved teacher is not available in this branch.");
  const plan = planTeacherAssignments(original,fresh,before,after,teacherId,assignmentActive(teacher));
  // A transfer approved before saving the profile must match the final plan.
  const key=(c:AssignmentChange)=>JSON.stringify([c.kind,c.id,c.add,[...c.replacing].sort()]);
  if (JSON.stringify(plan.map(key))!==JSON.stringify(confirmed.map(key))) throw Error("Assignments changed. Review them before applying.");
  for (const change of plan) {
    if (!current()) throw Error("The selected school branch has changed.");
    const latest = await readTeacherAssignments(scope);
    if (!current() || targetRevision(fresh,change.kind,change.id)!==targetRevision(latest,change.kind,change.id))
      throw Error("An assignment changed during saving. Reopen the teacher to review the saved changes.");
    if (change.add && (!assignmentActive(latest.teachers.find(t=>t.id===teacherId)) || (change.kind==="subjects" && !canAssignSubject(latest,change.target))))
      throw Error("The teacher is no longer active.");
    const verify = (result: unknown) => {if (!result || !current()) throw Error("Assignment save could not be confirmed in this workspace.");};
    if (change.kind==="subjects") {
      const row=change.target;
      if (change.add && row.teacherId===teacherId) continue;
      verify(await updateLocal("classSubjects",row.id,{teacherId:change.add?teacherId:null} as any,expected(row)));
    } else {
      const own=change.links.filter(r=>r.teacherId===teacherId);
      if (!change.add) {
        for (const link of own) {if (!current()) throw Error("Workspace changed.");verify(await softDeleteLocal("classTeachers",link.id,expected(link)));}
        continue;
      }
      // Match existing Classes and Subjects workflows: one active teacher per
      // class. Reuse a matching link, otherwise create one.
      const retained=own.find(assignmentActive)||own[0];
      for (const link of change.links.filter(r=>r.id!==retained?.id)) {
        if (!current()) throw Error("Workspace changed.");
        verify(await softDeleteLocal("classTeachers",link.id,expected(link)));
      }
      if (!current()) throw Error("Workspace changed.");
      if (retained) {
        if (!assignmentActive(retained)) verify(await updateLocal("classTeachers",retained.id,{active:true,status:"active"} as any,expected(retained)));
      } else {
        verify(await createLocal("classTeachers",{...scope,classId:change.id,teacherId,active:true,isDeleted:false} as any));
      }
    }
  }
}
