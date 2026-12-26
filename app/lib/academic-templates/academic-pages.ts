import type {AcademicData,AcademicColumn,AcademicCell} from "./academic-data";
import {validateAcademicDesign,type AcademicDesign,type AcademicElement} from "./academic-design";
export type AcademicPage={columns:(AcademicColumn&{percent:number})[];rows:Record<string,AcademicCell>[];rowHeights:number[];headHeight:number;page:number;total:number};
const key=(v:string)=>v.toLowerCase();
const weight=(n:string)=>({student:3.1,subject:3.1,"admission number":1.65,remark:2.4,"assessment details":3.5,teacher:2.2,outcome:1.5} as Record<string,number>)[key(n)]||1;
const cell=(v:AcademicCell)=>v===undefined||v===""?"—":String(v);
function columnWeights(columns:AcademicColumn[]){const sum=columns.reduce((n,c)=>n+(c.weight||1),0);return columns.map(c=>({...c,percent:(c.weight||1)/sum*100}));}
function lines(text:string,mm:number,pt:number){
 const chars=Math.max(1,Math.floor((mm-1.5)/(pt*.3528*.69)));
 // Estimate actual word wrapping, not just character count; conservative font metric.
 return text.split("\n").reduce((total,line)=>{let used=0,n=1;for(const word of line.split(/\s+/)){const count=Array.from(word).length;if(count>chars){if(used){n++;used=0;}n+=Math.max(0,Math.ceil(count/chars)-1);used=count%chars||chars;}else if(!used)used=count;else if(used+1+count<=chars)used+=1+count;else{n++;used=count;}}return total+n;},0);
}
function fitGroups(table:AcademicElement,data:AcademicData){
 const labels=(table.columns||"").split(",").map(n=>n.trim()).filter(n=>!data.hiddenColumns?.includes(n));
 const fixed=labels.filter(n=>n!=="Subjects"&&n!=="Subject grades").map(n=>({key:key(n),label:data.columnLabels?.[key(n)]||n,weight:weight(n)}));
 const subjects=labels.flatMap(n=>n==="Subjects"?data.subjectColumns||[]:n==="Subject grades"?data.gradeColumns||[]:[]);
 if(!subjects.length)return [fixed];
 // Repeat identification/summary columns across horizontal continuations.
 // At most 12 columns per physical page; never squeeze 20+ subjects into illegibility.
 const count=Math.max(1,Math.min(7,12-fixed.length));
 const groups:AcademicColumn[][]=[];
 for(let i=0;i<subjects.length;i+=count){const expanded=subjects.slice(i,i+count);const first=labels.findIndex(n=>n==="Subjects"||n==="Subject grades");groups.push([...fixed.slice(0,first),...expanded,...fixed.slice(first)]);}
 return groups;
}
export function planAcademicPages(input:AcademicDesign,data:AcademicData):AcademicPage[]{
 const design=validateAcademicDesign(input,true);
 for(const name of data.requiredFields||[])if(!design.elements.some(e=>e.field===name))throw Error("This report needs the "+name+" field. Add it in Setup or select the existing layout.");
 const table=design.elements.find(e=>e.kind==="table")!;
 const chosen=(table.columns||"").split(",").map(c=>c.trim());
 for(const name of data.requiredColumns||[])if(!chosen.includes(name))throw Error("This report needs the "+name+" column. Add it in Setup or select the existing layout.");
 const width=design.width*table.w/100-1,height=design.height*table.h/100-1,pt=table.size,line=pt*.3528*1.26;
 const pages:AcademicPage[]=[];
 for(const group of fitGroups(table,data)){
  if(!group.length)throw Error("No visible table columns are available.");
  const columns=columnWeights(group),heightFor=(values:string[])=>Math.max(...columns.map((c,i)=>lines(values[i],width*c.percent/100,pt)))*line+2.2;
  const headHeight=heightFor(columns.map(c=>c.label)), available=height-headHeight;
  if(available<line+2)throw Error("The table heading does not fit. Increase the results table height.");
  let rows:Record<string,AcademicCell>[]=[],rowHeights:number[]=[],used=0;
  const flush=()=>{pages.push({columns,rows,rowHeights,headHeight,page:0,total:0});rows=[];rowHeights=[];used=0;};
  for(const row of data.rows){const h=heightFor(columns.map(c=>cell(row[c.key])));if(h>available)throw Error("A results row is too tall. Increase the table size or choose fewer details.");if(rows.length&&used+h>available)flush();rows.push(row);rowHeights.push(h);used+=h;}
  if(rows.length||!data.rows.length)flush();
 }
 if(pages.length>500)throw Error("Too many pages. Select a smaller scope or a simpler results table.");
 return pages.map((p,i)=>({...p,page:i+1,total:pages.length}));
}
