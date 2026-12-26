/** Canonical teacher assignments. Draft edits only touch explicitly changed links. */
export type AssignmentScope = { accountId: string; schoolId: string; branchId: string };
export type AssignmentRow = AssignmentScope & {
  id: string; name?: string; fullName?: string; active?: boolean; status?: string;
  isDeleted?: boolean; version?: number; updatedAt?: number;
  teacherId?: string | null; classId?: string; subjectId?: string;
  academicPeriodId?: string; academicStructureId?: string;
};
export type AssignmentData = {
  classes: AssignmentRow[]; classSubjects: AssignmentRow[]; classTeachers: AssignmentRow[];
  subjects: AssignmentRow[]; teachers: AssignmentRow[]; academicPeriods: AssignmentRow[];
  academicStructures: AssignmentRow[];
};
export type Selection = { classes: string[]; subjects: string[] };
export type AssignmentKind = keyof Selection;
export type AssignmentChange = {
  kind: AssignmentKind; id: string; add: boolean; label: string;
  target: AssignmentRow; links: AssignmentRow[]; replacing: string[];
};
export const EMPTY_SELECTION: Selection = { classes: [], subjects: [] };
export const assignmentTables = ["classes", "classSubjects", "classTeachers", "subjects", "teachers", "academicPeriods", "academicStructures"] as const;
export function inAssignmentScope(row: Partial<AssignmentRow>, scope: AssignmentScope) {
  return row.accountId === scope.accountId && row.schoolId === scope.schoolId &&
    row.branchId === scope.branchId && row.isDeleted !== true;
}
export function assignmentActive(row?: AssignmentRow) {
  return !!row && row.active !== false && !["inactive", "deleted", "archived"].includes(String(row.status || "").toLowerCase()) && !row.isDeleted;
}
export function classLinks(data: AssignmentData, id: string) {
  return data.classTeachers.filter(r => r.classId === id);
}
export function assignmentName(data: AssignmentData, table: keyof AssignmentData, id?: string | null) {
  const row = data[table].find(r => r.id === id);
  return row?.name || row?.fullName || (id ? "Unavailable" : "Unassigned");
}
export function subjectLabel(data: AssignmentData, row: AssignmentRow, includeClass = true) {
  const name = row.name || assignmentName(data, "subjects", row.subjectId);
  const period = row.academicPeriodId && assignmentName(data, "academicPeriods", row.academicPeriodId);
  const structureId = data.academicPeriods.find(p => p.id === row.academicPeriodId)?.academicStructureId || row.academicStructureId;
  const structure = structureId && assignmentName(data, "academicStructures", structureId);
  return [includeClass && assignmentName(data, "classes", row.classId), name, structure, period].filter(Boolean).join(" · ");
}
export function assignedSelection(data: AssignmentData, teacherId?: string): Selection {
  if (!teacherId) return { classes: [], subjects: [] };
  // Include existing inactive/archived subject assignments so they are not lost
  // by an unrelated profile edit. Only active class teacher links grant access.
  return {
    classes: [...new Set(data.classTeachers.filter(r => assignmentActive(r) && r.teacherId === teacherId && r.classId).map(r => r.classId!))],
    subjects: data.classSubjects.filter(r => r.teacherId === teacherId).map(r => r.id),
  };
}
export function assignmentDeltas(before: Selection, after: Selection) {
  return (["classes", "subjects"] as const).flatMap(kind => {
    const old = new Set(before[kind]), next = new Set(after[kind]);
    return [
      ...[...old].filter(id => !next.has(id)).map(id => ({kind, id, add: false})),
      ...[...next].filter(id => !old.has(id)).map(id => ({kind, id, add: true})),
    ];
  });
}
export function targetRows(data: AssignmentData, kind: AssignmentKind, id: string) {
  const target = data[kind === "classes" ? "classes" : "classSubjects"].find(r => r.id === id);
  return {target, links: kind === "classes" ? classLinks(data,id) : []};
}
function rowRevision(row?: AssignmentRow) {
  return row ? [row.id, row.teacherId, row.classId, row.subjectId, row.academicStructureId, row.academicPeriodId,
    row.active, row.status, row.version, row.updatedAt, row.isDeleted] : null;
}
export function targetRevision(data: AssignmentData, kind: AssignmentKind, id: string) {
  const {target, links} = targetRows(data,kind,id);
  return JSON.stringify([rowRevision(target), links.slice().sort((a,b)=>a.id.localeCompare(b.id)).map(rowRevision)]);
}
export function canAssignSubject(data: AssignmentData, row: AssignmentRow) {
  return assignmentActive(row) && assignmentActive(data.classes.find(c=>c.id===row.classId)) &&
    assignmentActive(data.subjects.find(s=>s.id===row.subjectId)) &&
    (!row.academicPeriodId || assignmentActive(data.academicPeriods.find(p=>p.id===row.academicPeriodId)));
}
/** Validate/constrain only draft deltas; later concurrent assignments are never
 * silently removed. Replacing another teacher requires explicit confirmation. */
export function planTeacherAssignments(original: AssignmentData, fresh: AssignmentData,
  before: Selection, after: Selection, teacherId: string, teacherActive: boolean): AssignmentChange[] {
  return assignmentDeltas(before,after).map(change => {
    const {kind,id,add} = change;
    if (targetRevision(original,kind,id) !== targetRevision(fresh,kind,id))
      throw Error("An assignment changed while this form was open. Reload the assignments and try again.");
    const {target,links} = targetRows(fresh,kind,id);
    if (!target) {
      // Orphaned class-teacher links may still be displayed/removed; do not
      // allow their missing class to be assigned or create a phantom class.
      if (kind === "classes" && !add && links.some(l=>teacherId && l.teacherId===teacherId)) {
        return {...change, target: {...links[0],id}, links, label:"Unavailable class", replacing:[]};
      }
      throw Error("An assignment is no longer available.");
    }
    if (add && (!teacherActive || (kind === "classes" ? !assignmentActive(target) : !canAssignSubject(fresh,target))))
      throw Error("New assignments require an active teacher and active class/subject.");
    if (!add && (!teacherId || (kind === "classes" ? !links.some(r=>r.teacherId===teacherId) : target.teacherId!==teacherId)))
      throw Error("This assignment no longer belongs to the teacher.");
    const replacing = !add ? [] : kind === "classes"
      ? [...new Set(links.filter(r=>r.teacherId&&r.teacherId!==teacherId).map(r=>r.teacherId!))]
      : target.teacherId && target.teacherId!==teacherId ? [target.teacherId] : [];
    return {...change,target,links,replacing,label:kind==="classes"?target.name||"Class":subjectLabel(fresh,target)};
  });
}
