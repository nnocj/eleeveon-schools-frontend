"use client";
import React, {useState} from "react";
import {
  assignmentActive, assignmentName, canAssignSubject, classLinks, subjectLabel,
  type AssignmentData, type AssignmentRow, type Selection, type AssignmentKind,
} from "../../lib/teacher-assignment-plan";

type Props = {
  data: AssignmentData;
  value: Selection;
  teacherId?: string;
  active: boolean;
  saving: boolean;
  onChange: (value: Selection) => void;
};
/** Uses the existing teacher form section/grid; no separate dialog or save. */
export default function TeacherAssignmentFields({data,value,teacherId,active,saving,onChange}: Props) {
  const [classFilter,setClassFilter] = useState("");
  const sorted = (rows: AssignmentRow[]) => [...rows].sort((a,b)=>(a.name||"").localeCompare(b.name||"",undefined,{numeric:true}));
  const classes = sorted(data.classes.filter(assignmentActive));
  const selectClass = (id:string) => {
    if (!id || value.classes.includes(id)) return;
    onChange({...value,classes:[...value.classes,id]});
  };
  const selectSubject = (id:string) => {
    if (!id || value.subjects.includes(id)) return;
    onChange({...value,subjects:[...value.subjects,id]});
  };
  const remove = (kind:AssignmentKind,id:string) => onChange({...value,[kind]:value[kind].filter(x=>x!==id)});
  const otherTeachers = (kind:AssignmentKind,id:string) => {
    const ids = kind==="classes"
      ? classLinks(data,id).filter(r=>r.teacherId&&r.teacherId!==teacherId).map(r=>r.teacherId!)
      : data.classSubjects.filter(r=>r.id===id&&r.teacherId&&r.teacherId!==teacherId).map(r=>r.teacherId!);
    return [...new Set(ids)].map(id=>assignmentName(data,"teachers",id)).join(", ");
  };
  const suffix = (kind:AssignmentKind,id:string) => {const names=otherTeachers(kind,id); return names?" — "+names:"";};
  const label = (kind:AssignmentKind,id:string) => {
    const row=data[kind==="classes"?"classes":"classSubjects"].find(r=>r.id===id);
    if (!row) return kind==="classes"?"Unavailable class":"Unavailable class subject";
    return (kind==="classes"?row.name||"Class":subjectLabel(data,row)) + (assignmentActive(row)?"":" (Inactive)");
  };
  const selected = (kind:AssignmentKind) => value[kind].map(id => (
    <div className="ba-teacher-assignment-row" key={id}>
      <div className="ba-teacher-assignment-name">
        <strong>{label(kind,id)}</strong>
        {otherTeachers(kind,id) && <small>Replaces {otherTeachers(kind,id)}</small>}
      </div>
      <button type="button" className="ba-media-button secondary" aria-label={"Remove "+label(kind,id)}
        disabled={saving} onClick={()=>remove(kind,id)}>Remove</button>
    </div>
  ));
  const availableSubjects=data.classSubjects.filter(r=>r.classId===classFilter&&canAssignSubject(data,r)&&!value.subjects.includes(r.id))
    .sort((a,b)=>subjectLabel(data,a,false).localeCompare(subjectLabel(data,b,false)));
  return <div className="ba-form two">
    <div className="ba-teacher-assignment-column">
      <label>
        <span>Class Teacher</span>
        <select aria-label="Assign class teacher" disabled={!active||saving} value="" onChange={e=>selectClass(e.target.value)}>
          <option value="">{value.classes.length?"Add another class":"Not assigned · Select class"}</option>
          {classes.filter(row=>!value.classes.includes(row.id)).map(row=><option key={row.id} value={row.id}>{row.name}{suffix("classes",row.id)}</option>)}
        </select>
      </label>
      {selected("classes")}
    </div>
    <div className="ba-teacher-assignment-column">
      <label>
        <span>Class Subject Teacher</span>
        <select aria-label="Choose class for subject assignment" disabled={!active||saving} value={classFilter} onChange={e=>setClassFilter(e.target.value)}>
          <option value="">Select class</option>
          {classes.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>
      {classFilter&&<label>
        <span>Subject</span>
        <select aria-label="Assign subject" value="" disabled={!active||saving||!availableSubjects.length} onChange={e=>selectSubject(e.target.value)}>
          <option value="">{availableSubjects.length?"Select subject":"No available subjects"}</option>
          {availableSubjects.map(row=><option key={row.id} value={row.id}>{subjectLabel(data,row,false)}{suffix("subjects",row.id)}</option>)}
        </select>
      </label>}
      {selected("subjects")}
    </div>
    {!active&&<small className="ba-teacher-assignment-hint wide">Activate the teacher to add assignments. Existing assignments can still be removed.</small>}
  </div>;
}
