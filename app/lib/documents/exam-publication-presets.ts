import {EXAM_DESIGN_KIND,EXAM_PRESET_LABELS,type ExamDesign,type ExamElement,type ExamPreset} from "./exam-publication-design";
export function examPreset(preset:ExamPreset):ExamDesign{
 const compact=preset==="school_heading",bece=preset==="bece",wassce=preset==="wassce",ink="#17202A",blue="#24466B";
 const layers:ExamElement[]=[];
 const add=(field:string,text:string,x:number,y:number,w:number,h:number,size:number,patch:Partial<ExamElement>={})=>layers.push({id:"layer-"+layers.length,field,text,x,y,w,h,size,color:ink,bold:false,kind:"text",font:"Arial",align:"left",...patch});
 const line=(x:number,y:number,w:number,h=.4)=>add("","",x,y,w,h,7,{kind:"shape",fill:blue});
 const center=(field:string,text:string,y:number,h:number,size:number,bold=false)=>add(field,text,5,y,90,h,size,{align:"center",bold,color:bold?blue:ink});
 if(compact){
  add("School logo","",2,4,13,26,10);
  add("School name","",17,3,81,13,18,{bold:true,align:"center",color:blue});
  add("Academic period","",17,16,81,10,10,{align:"center"});
  add("Exam type","",17,27,81,13,12,{align:"center",bold:true});
  line(2,43,96,.8);
  add("Paper title","",3,46,94,13,15,{bold:true,align:"center"});
  add("Subject","",3,60,42,10,10);add("Class","",47,60,22,10,10);add("Duration","",70,60,28,10,10);
  add("Candidate name","",3,74,58,12,11);add("Candidate number","",63,74,35,12,11);
  add("Paper code","",3,88,45,10,10);add("Exam date","",49,88,30,10,10);add("Total marks","",79,88,19,10,10);
 }else{
  if(wassce){
   add("","",3,2,94,96,9,{kind:"shape",border:1,borderColor:blue});
   add("School logo","",7,6,13,10,12);
   add("School name","",22,6,70,7,19,{bold:true,color:blue});
   add("Branch name","",22,13,70,4,11);add("School motto","",22,17,70,4,10);
   line(7,24,86,.4);
  }else{
   line(5,2,90,.65);add("School logo","",43,5,14,11,12);
   center("School name","",17,6,20,true);center("Branch name","",23,3,11);center("School motto","",26,4,10);
  }
  center("Exam type","",29,5,17,true);
  center("",""+(bece?"BECE-STYLE SCHOOL EXAMINATION":wassce?"WASSCE-STYLE SCHOOL EXAMINATION":"EXAMINATION PAPER"),35,5,12,true);
  line(8,41,84,.3);center("Paper title","",43,6,20,true);
  center("Subject","",49,4,13,true);center("Academic period","",53,4,11);
  add("Class","",8,58,41,4,11);add("Paper code","",53,58,39,4,11);
  add("Paper number","",8,62,41,4,11);add("Exam date","",53,62,39,4,11);
  add("Duration","",8,66,41,4,11);add("Total marks","",53,66,39,4,11);
  if(wassce){
   add("","",7,70,86,13,9,{kind:"shape",border:1,borderColor:blue});
   add("","CANDIDATE INFORMATION",9,71,82,3,10,{bold:true,color:blue});
   add("Candidate name","",9,74,82,3,11);
   add("Candidate number","",9,78,42,4,10);add("Centre number","",52,78,25,4,10);add("Candidate class","",78,78,13,4,9);
   add("Instructions","",8,85,84,8,11);
  }else{
   line(8,70,84,.3);
   add("Candidate name","",8,72,84,4,12);
   add("Candidate number","",8,76,50,4,12);add("Candidate class","",59,76,33,4,12);
   line(8,81,84,.3);add("Instructions","",8,83,84,10,11);
  }
  if(bece||wassce)center("","School-prepared paper · Not an official WAEC examination",94,3,9);
 }
 return {id:preset,name:EXAM_PRESET_LABELS[preset],kind:EXAM_DESIGN_KIND,width:210,height:compact?90:297,background:"",elements:layers};
}
export const sampleExamFields:Record<string,string>={"School name":"Eleeveon Demo Complex School","Branch name":"Main Campus","School motto":"Discover Potential, Inspire Greatness","Academic period":"2026/2027 · Term 1","Exam type":"Mock examination","Paper title":"MATHEMATICS","Subject":"Mathematics","Class":"Class: Basic 9","Paper code":"Paper code: MTH","Paper number":"Paper: 1","Exam date":"Date: 26 Dec 2026","Duration":"Duration: 2 hours","Total marks":"Marks: 100","Candidate name":"Name: __________________________","Candidate number":"Index No.: ______________","Candidate class":"Class: ___________","Centre number":"Centre: __________","Instructions":"Read the instructions carefully."};
