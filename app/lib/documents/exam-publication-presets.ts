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
 }else if(external){
  return practicePreset(preset);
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

/** Original school practice stationery. The functional form conventions differ
 * by examination family; no examination-board logos or official paper content. */
function practicePreset(preset:ExamPreset):ExamDesign{
 const compact=preset.endsWith("_compact"),intl=preset.startsWith("international"),edexcel=preset==="international_edexcel",bece=preset.startsWith("bece"),combined=preset.endsWith("_combined"),objective=preset.endsWith("_objective");
 const height=compact?112:297,ink="#171717",elements:ExamElement[]=[];
 const add=(field:string,text:string,x:number,y:number,w:number,h:number,size=10,extra:Partial<ExamElement>={})=>elements.push({id:"layer-"+elements.length,field,text,x,y,w,h,size,color:ink,bold:false,kind:"text",font:"Arial",align:"left",...extra});
 const box=(x:number,y:number,w:number,h:number,rounded=false)=>add("","",x,y,w,h,8,{kind:"shape",border:.9,borderColor:ink,cornerRadius:rounded?3:0});
 const line=(x:number,y:number,w:number)=>add("","",x,y,w,.4,8,{kind:"line",border:.8,borderColor:ink});
 const txt=(text:string,x:number,y:number,w:number,h:number,size=10,bold=false,align:ExamElement["align"]="left")=>add("",text,x,y,w,h,size,{bold,align});
 const field=(key:string,x:number,y:number,w:number,h:number,size=10,bold=false,align:ExamElement["align"]="left")=>add(key,"",x,y,w,h,size,{bold,align});
 const entry=(key:string,label:string,x:number,y:number,w:number,h:number,count=0,dotted=false)=>add(key,"",x,y,w,h,9,{inputStyle:count?"boxes":dotted?"dots":"line",inputLabel:label,digitCount:count||10,border:.7,borderColor:ink});
 const grid=(x:number,y:number,w:number,h:number,cells:string[][],weights?:number[],mode:ExamElement["tableMode"]="manual")=>add("","",x,y,w,h,9,{kind:"table",border:.7,borderColor:ink,cells,columnWeights:weights,tableMode:mode});
 const examName=intl?(edexcel?"INTERNATIONAL SECONDARY PRACTICE":"INTERNATIONAL EXAMINATION PRACTICE"):bece?"BASIC EDUCATION MOCK EXAMINATION":"SENIOR SECONDARY MOCK EXAMINATION";
 if(compact){
  box(1,1,98,98);
  field("School logo",3,4,11,20,10);field("School name",16,4,80,9,15,true,"center");
  txt(examName,16,15,80,9,10,true,"center");line(3,26,94);
  field("Paper title",3,29,48,10,18,true);field("Paper code",54,29,43,8,10,true,"right");
  field("Paper number",54,39,43,8,11,true,"right");field("Duration",3,40,47,8,10);
  field("Exam date",3,49,47,7,10);field("Total marks",54,49,43,7,10,true,"right");
  entry("Candidate name","Candidate name",3,58,94,12,0,true);
  entry("Candidate number",intl?"Candidate number":"Index number",3,72,55,15,intl?4:10);entry("Centre number","Centre number",61,72,36,15,5);
  grid(3,89,45,9,[["A","B","Total"],["","",""]]);field("Instructions",51,89,46,9,9);
 }else if(!intl){
  // Ghanaian practice papers: large paper identifier, candidate panel, tall
  // examiner grid and a separate space to record attempted question numbers.
  box(3,3,24,16);txt(combined?"2 & 1":objective?"1":"2",4,4,22,9,38,true,"center");
  field("Paper number",4,13,22,4,10,true,"center");
  entry("Candidate name","Candidate's full name",31,3,66,6,0,true);
  entry("Candidate signature","Signature",31,10,35,7,0,true);entry("Candidate class","Class",68,10,29,7);
  line(3,21,94);
  field("School logo",3,23,11,10);field("School name",17,23,80,5,17,true,"center");
  txt(examName,17,29,80,5,13,true,"center");
  field("Academic period",17,34,80,3,10,false,"center");
  field("Paper title",3,39,94,6,23,true,"center");
  txt(combined?"Combined objective and written paper":objective?"Objective test":"Written / essay paper",3,45,94,4,12,true,"center");
  field("Exam date",3,50,40,4,11,true);field("Duration",49,50,48,4,11,true,"right");
  field("Paper code",3,54,44,4,11);field("Total marks",51,54,46,4,11,true,"right");
  entry("Candidate number","Index number",3,59,57,8,10);entry("Centre number","Centre number",63,59,34,8,5);
  line(3,68,94);
  txt("INSTRUCTIONS TO CANDIDATES",3,70,59,4,10,true);
  txt(objective?"Choose one answer for each question. Follow your teacher’s instructions for recording responses.":combined?"Complete each paper as directed. Check the section instructions before answering.":"Write your answers in the space or answer booklet specified by your teacher.",3,74,59,8,10);
  field("Instructions",3,83,59,8,10);
  txt("FOR EXAMINER'S USE",65,70,32,3,9,true,"center");
  grid(65,74,32,20,objective?[["Part","Mark"],["Objective",""],["Total",""]]:combined?[["Paper / section","Mark"],["Objective",""],["Written",""],["Total",""]]:[["Question","Mark"],["1",""],["2",""],["3",""],["4",""],["Total",""]],[3,2]);
  box(3,93,59,4);txt(objective?"Answer sheet reference: __________________":"Question numbers attempted: __________________",4,93.6,57,3,9);
  txt("School-prepared practice paper",65,96,32,2.6,8,false,"right");
 }else if(edexcel){
  box(3,3,94,28,true);
  txt("Candidate details",5,4,90,3,10,true);
  entry("Candidate name","Surname and other names",5,8,90,6);
  entry("Centre number","Centre number",5,16,42,8,5);entry("Candidate number","Candidate number",51,16,44,8,4);
  field("Paper code",5,25,43,4,10,true);field("Exam date",51,25,44,4,10,true,"right");
  field("School logo",4,33,10,8);field("School name",17,33,79,4,16,true,"center");
  txt(examName,17,38,79,4,11,true,"center");
  box(3,44,94,16,true);field("Paper title",5,45,90,6,23,true);field("Paper number",5,52,50,4,12,true);field("Duration",58,52,37,4,11,true,"right");
  txt("Materials required",5,62,52,4,11,true);txt("As instructed by the school",5,66,52,4,10);
  box(65,62,32,9,true);field("Total marks",67,63,28,6,16,true,"center");
  line(3,73,94);txt("Instructions",3,75,94,4,13,true);field("Instructions",3,80,94,7,11);
  txt("Information and advice",3,88,55,4,11,true);txt("Check your work and write clearly.",3,92,55,4,10);
  grid(63,88,34,9,[["Section","Mark"],["A",""],["B",""],["Total",""]],[3,2]);
  txt("School-prepared practice paper",3,97,94,2.5,8,false,"center");
 }else{
  entry("Candidate name","Candidate name",3,3,94,6);
  entry("Centre number","Centre number",3,10,44,8,5);entry("Candidate number","Candidate number",51,10,46,8,4);
  line(3,20,94);
  field("School logo",3,22,11,9);field("School name",17,22,80,5,17,true,"center");txt(examName,17,28,80,4,12,true,"center");
  field("Paper title",3,35,59,7,22,true);field("Paper code",65,35,32,5,14,true,"right");
  field("Paper number",3,43,59,4,12,true);field("Duration",65,42,32,5,12,true,"right");
  field("Exam date",3,48,59,4,11);field("Total marks",65,48,32,4,11,true,"right");
  line(3,55,94);txt("READ THESE INSTRUCTIONS BEFORE STARTING",3,57,94,4,11,true);
  txt("Enter your candidate details above. Follow the directions for each question. Use the permitted materials only.",3,62,94,8,11);
  field("Instructions",3,71,94,10,11);
  txt("Examiner record",3,83,94,4,11,true);
  grid(3,88,53,9,[["Section","Mark"],["A",""],["B",""],["Total",""]],[3,2]);
  txt("School-prepared practice paper",59,93,38,4,9,false,"right");
 }
 return {id:preset,name:EXAM_PRESET_LABELS[preset],kind:EXAM_DESIGN_KIND,width:210,height,background:"",purpose:"exam",placement:compact?"compact":"cover",elements};
}
