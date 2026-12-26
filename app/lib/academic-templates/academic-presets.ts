import type {AcademicDesign,AcademicElement,AcademicKind} from "./academic-design";
export function academicPreset(kind:AcademicKind,accent="#245B9B"):AcademicDesign{
 const portrait=kind==="Student report",width=portrait?210:297,height=portrait?297:210;
 const primary=/^#[0-9a-f]{6}$/i.test(accent)?accent:"#245B9B",ink="#243345",muted="#526274";
 const E=(id:string,field:string,text:string,x:number,y:number,w:number,h:number,size:number,extras:Partial<AcademicElement>={}):AcademicElement=>({id,field,text,x,y,w,h,size,bold:false,color:ink,font:"Arial",align:"left",...extras});
 const field=(id:string,name:string,x:number,y:number,w:number,h:number,size:number,extras:Partial<AcademicElement>={})=>E(id,name,"",x,y,w,h,size,extras);
 const rule=(id:string,y:number)=>E(id,"","",4,y,92,.4,8,{kind:"shape",fill:primary,locked:true});
 const base:AcademicElement[]=[
  E("outer","","",2,2,96,96,9,{kind:"shape",border:1.2,borderColor:primary,locked:true}),
  field("crest","School logo",5,4,13,11,10),
  field("school","School name",19,4,72,7,portrait?19:23,{bold:true,color:primary,align:"center"}),
  field("motto","School motto",20,11,70,3,10,{italic:true,align:"center",color:muted}),
  field("branch","Branch name",20,14,70,3,10,{align:"center"}),
  rule("header-rule",18),
  field("title","Report title",5,19,90,5,portrait?16:18,{bold:true,align:"center",color:primary}),
  field("period","Academic period",5,24,90,3,11,{align:"center",bold:true}),
  field("status","Assessment status",5,27,90,3,9,{align:"center",color:muted}),
 ];
 if(portrait)base.push(
  field("photo","Student photo",82,32,13,12,10),
  E("name-label","","STUDENT NAME",5,32,30,2,8,{bold:true,color:muted}),
  field("name","Recipient name",5,34,74,4,14,{bold:true}),
  E("admission-label","","ADMISSION NO.",5,39,19,2,8,{bold:true,color:muted}),
  field("admission","Admission number",5,41,30,3,11),
  E("class-label","","CLASS",39,39,12,2,8,{bold:true,color:muted}),
  field("class","Class",39,41,38,3,11),
  E("results","","",5,46,90,27,10,{kind:"table",columns:"Subject, Score, Grade, Remark, Position",border:.6,borderColor:primary}),
  E("summary-panel","","",5,74.5,90,6.5,8,{kind:"shape",fill:"#EEF3F8",locked:true}),
  E("total-label","","TOTAL",7,75,17,2.2,8,{bold:true,color:muted,labelFor:"Total"}),
  E("average-label","","AVERAGE",24,75,15,2.2,8,{bold:true,color:muted,labelFor:"Average"}),
  E("gpa-label","","GPA",42,75,15,2.2,8,{bold:true,color:muted,labelFor:"GPA"}),
  field("gpa","GPA",40,77.5,19,3,11,{bold:true}),
  E("position-label","","POSITION",59,75,15,2.2,8,{bold:true,color:muted,labelFor:"Position"}),
  field("total","Total",7,77.5,18,3,12,{bold:true}),
  field("average","Average",24,77.5,16,3,12,{bold:true}),
  field("position","Position",59,77.5,14,3,12,{bold:true}),
  E("attendance-label","","ATTENDANCE",76,75,19,2.2,8,{bold:true,color:muted,labelFor:"Attendance"}),
  field("attendance","Attendance",76,77.5,19,3,11,{bold:true}),
  field("aggregate","Assessment summary",5,81,90,3,9),
  E("teacher-label","","CLASS TEACHER REMARK",5,84,44,2,8,{bold:true,color:muted}),
  E("head-label","","HEADTEACHER REMARK",51,84,44,2,8,{bold:true,color:muted}),
  field("teacher-remark","Teacher remark",5,86,44,4.5,10),
  field("head-remark","Headteacher remark",51,86,44,4.5,10),
  E("reopen-label","","NEXT PERIOD BEGINS",5,91,43,2,8,{bold:true,color:muted,labelFor:"Next period begins"}),
  field("next","Next period begins",5,93,45,2.5,9),
  field("signature","School signature",55,91,22,3,9),
  E("parent-signature-label","","PARENT SIGNATURE",55,92,22,2,8,{bold:true,color:muted,labelFor:"Parent signature"}),
  field("parent-signature","Parent signature",55,94,22,2,8),
  field("page","Page",80,94,15,2.5,9,{align:"right",color:muted}),
 );
 else base.push(
  E("class-label","","CLASS",5,31,15,3,10,{bold:true,color:muted}),
  field("class","Class",18,31,28,4,13,{bold:true}),
  ...(kind==="Subject broadsheet"?[E("subject-label","","SUBJECT",49,31,14,3,10,{bold:true,color:muted}),field("subject","Subject",62,31,33,4,13,{bold:true})]:[]),
  E("results","","",5,37,90,49,9,{kind:"table",columns:kind==="Class broadsheet"?"Student, Admission number, Subjects, Total, Average, Position, Aggregate":"Student, Admission number, Score, Grade, Remark, Position",border:.6,borderColor:primary}),
  E("avg-label","","CLASS AVERAGE",5,89,21,3,10,{bold:true,color:muted,labelFor:"Average"}),
  field("average","Average",27,89,20,4,14,{bold:true}),
  E("roll-label","","NUMBER ON ROLL",50,89,26,3,10,{bold:true,color:muted,labelFor:"Number on roll"}),
  field("roll","Number on roll",78,89,17,4,14,{bold:true}),
  field("page","Page",80,95,15,2,9,{align:"right",color:muted}),
 );
 return {id:"academic-"+kind.toLowerCase().replaceAll(" ","-"),name:kind+" · Formal",kind,width,height,background:"",elements:base};
}
