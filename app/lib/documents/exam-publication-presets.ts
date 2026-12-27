import {EXAM_DESIGN_KIND,EXAM_PRESET_LABELS,type ExamDesign,type ExamElement,type ExamPreset} from "./exam-publication-design";
/** Original school-branded practice paper formats, not official examination board stationery. */
export function examPreset(preset:ExamPreset):ExamDesign{
 const compact=preset==="school_heading"||preset.endsWith("_compact"),international=preset.startsWith("international"),bece=preset.startsWith("bece"),wassce=preset.startsWith("wassce"),external=bece||wassce||international;
 const general=preset==="school_letterhead"||preset==="lesson_heading"||preset==="school_footer",footer=preset==="school_footer",ink="#17202A",blue="#24466B";
 const layers:ExamElement[]=[];
 const add=(field:string,text:string,x:number,y:number,w:number,h:number,size:number,patch:Partial<ExamElement>={})=>layers.push({id:"layer-"+layers.length,field,text,x,y,w,h,size,color:ink,bold:false,kind:"text",font:"Arial",align:"left",...patch});
 const line=(x:number,y:number,w:number,h=.6)=>add("","",x,y,w,h,10,{kind:"line",border:1.2,borderColor:blue,strokeStyle:"solid"});
 const center=(field:string,text:string,y:number,h:number,size:number,bold=false)=>add(field,text,5,y,90,h,size,{align:"center",bold,color:bold?blue:ink});
 const field=(key:string,label:string,x:number,y:number,w:number,h:number,boxes=false,count=10)=>add(key,"",x,y,w,h,10,{inputStyle:boxes?"boxes":"line",inputLabel:label,digitCount:count,border:.8,borderColor:ink});
 if(footer){
  line(2,5,96,5);add("School name","",2,24,56,55,10,{bold:true,color:blue});add("School contact","",60,24,38,55,9,{align:"right"});
 }else if(general){
  add("School logo","",2,6,14,53,11);add("School name","",19,4,79,24,20,{bold:true,color:blue,align:"center"});add("School motto","",19,30,79,17,11,{italic:true,align:"center"});add("School contact","",19,48,79,15,10,{align:"center"});line(2,68,96,2);add("Document title","",3,73,94,24,14,{bold:true,align:"center"});
 }else if(compact){
  add("School logo","",2,3,12,20,10);add("School name","",16,3,82,9,18,{bold:true,align:"center",color:blue});add("Academic period","",16,12,82,7,10,{align:"center"});add("Exam type","",16,20,82,8,12,{align:"center",bold:true});
  line(2,30,96);add("Paper title","",3,32,94,9,15,{bold:true,align:"center"});
  add("Subject","",3,42,41,7,10);add("Class","",46,42,22,7,10);add("Duration","",70,42,28,7,10);
  add("Paper code","",3,49,32,7,10);add("Paper number","",36,49,20,7,10);add("Exam date","",57,49,25,7,10);add("Total marks","",82,49,16,7,9);
  field("Candidate name","Name",3,57,94,8);field("Candidate number",international?"Candidate no.":"Index / admission no.",3,66,57,12,external,international?4:10);field("Centre number","Centre no.",62,66,35,12,external,5);
  if(external){add("","FOR EXAMINER",3,80,45,5.5,9,{bold:true});add("","",3,86,45,13,9,{kind:"table",border:.65,tableMode:"manual",cells:[["A","B","Total"],["","",""]]});add("Instructions","",50,80,47,19,10);}
  else{field("Candidate class","Class",3,80,40,8);field("Candidate signature","Signature",45,80,52,8);add("Instructions","",3,90,94,9,10);}

 }else{
  add("School logo","",5,3,13,11,12);add("School name","",20,3,75,6,19,{bold:true,color:blue,align:"center"});add("School motto","",20,9,75,4,10,{align:"center",italic:true});line(5,15,90,.4);
  center("Exam type","",17,5,15,true);center("",bece?"BECE PRACTICE EXAMINATION":wassce?"WASSCE PRACTICE EXAMINATION":international?"INTERNATIONAL-STYLE PRACTICE PAPER":"SCHOOL EXAMINATION",23,5,13,true);
  center("Paper title","",30,7,21,true);center("Academic period","",37,4,11);
  add("Paper code","",5,43,46,4,11);add("Paper number","",53,43,42,4,11);add("Duration","",5,47,46,4,11);add("Total marks","",53,47,42,4,11);
  field("Candidate name","Candidate name",5,53,90,5);
  field("Candidate number",international?"Candidate number":"Index / admission number",5,59,55,8,external,international?4:10);
  field("Centre number","Centre number",62,59,33,8,external,5);
  field("Candidate signature","Signature",5,68,55,5);add("Exam date","",63,68,32,5,10);
  add("Instructions","",5,75,58,18,11);
  if(external){add("","FOR EXAMINER'S USE",66,75,29,4,10,{bold:true,align:"center"});add("","",66,79,29,17,10,{kind:"table",cells:[["Section","Marks"],["A",""],["B",""],["Total",""]],border:.7,tableMode:"sections",columnWeights:[3,2]});}
  else add("Candidate class","",66,75,29,5,10);
  if(external)center("","School-prepared practice paper",96.5,2.5,8);
 }
 return {id:preset,name:EXAM_PRESET_LABELS[preset],kind:EXAM_DESIGN_KIND,width:210,height:footer?20:general?60:compact?external?108:90:297,background:"",purpose:footer?"footer":general?preset==="lesson_heading"?"lesson":"header":"exam",placement:general||compact?"compact":"cover",elements:layers};
}
export const sampleExamFields:Record<string,string>={"School name":"Eleeveon Demo Complex School","Branch name":"Main Campus","School motto":"Discover Potential, Inspire Greatness","School contact":"Accra, Ghana","Academic period":"2026/2027 · Term 1","Exam type":"Mock examination","Paper title":"MATHEMATICS","Document title":"Mathematics","Subject":"Mathematics","Class":"Class: Basic 9","Paper code":"Paper code: MTH","Paper number":"Paper: 1","Exam date":"Date: 26 Dec 2026","Duration":"Duration: 2 hours","Total marks":"Marks: 100","Candidate name":"Name: __________________________","Candidate number":"Index No.: ______________","Candidate class":"Class: ___________","Centre number":"Centre: __________","Candidate signature":"Signature: __________","Instructions":"Read the instructions carefully."};
