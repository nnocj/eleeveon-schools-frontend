import {newDrawing,penDrawingObject,validateRichDocument,type DrawingObject,type DrawingPoint,type RichDrawingBlock} from "./rich-document";
export const EDUCATIONAL_PRESETS=["coordinates","number_line","circuit","flowchart","right_triangle","bar_chart","line_chart","clock","angle","fraction_strip","venn","cuboid","grid","food_chain","water_cycle"] as const;
export type EducationalPreset=typeof EDUCATIONAL_PRESETS[number];
export const EDUCATIONAL_LABELS:Record<EducationalPreset,string>={coordinates:"Coordinate plane",number_line:"Number line (−5 to 5)",circuit:"Simple series circuit",flowchart:"Decision flowchart",right_triangle:"Right-angled triangle",bar_chart:"Bar chart",line_chart:"Line chart",clock:"Clock face",angle:"Angle diagram",fraction_strip:"Fraction strip",venn:"Venn diagram",cuboid:"Cuboid",grid:"Graph / drawing grid",food_chain:"Food chain",water_cycle:"Water cycle"};
export const EDUCATIONAL_GROUPS=[
 {label:"Mathematics",presets:["coordinates","number_line","right_triangle","clock","angle","fraction_strip","venn","cuboid","grid","bar_chart","line_chart"]},
 {label:"Science",presets:["circuit","food_chain","water_cycle"]},
 {label:"Computing",presets:["flowchart"]}
] as const satisfies readonly {label:string;presets:readonly EducationalPreset[]}[];
export type EducationalOptions={
 chart?:readonly ChartValue[];points?:readonly DrawingPoint[];showValues?:boolean;
 clock?:{hour:number;minute:number;hands:boolean;digital:boolean};
 angle?:{degrees:number;showDegrees:boolean};
 fraction?:{parts:number;shaded:number;showFraction:boolean};
 venn?:{sets:2|3;labels:readonly string[]};
 grid?:{columns:number;rows:number};
};
export type ChartValue={label:string;value:number};
export const DEFAULT_CHART_DATA="Mon, 3\nTue, 5\nWed, 4\nThu, 7\nFri, 6";
const finite=(v:number,min:number,max:number)=>Number.isFinite(v)&&v>=min&&v<=max;
export function parseChartData(raw:string):ChartValue[]{
 if(raw.length>500)throw Error("Use up to six short chart labels and values.");
 const rows=raw.split(/\r?\n/).filter(s=>s.trim()).map((line,i)=>{
  const p=line.split(",");if(p.length!==2||!p[0].trim()||p[0].trim().length>14||!p[1].trim()||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(p[1].trim()))throw Error("Line "+(i+1)+": enter label, number.");
  const value=Number(p[1]);if(!finite(value,-10000,10000)||Math.abs(value)>0&&Math.abs(value)<.001)throw Error("Use values from −10000 to 10000, with nonzero magnitude at least 0.001.");
  return {label:p[0].trim(),value};
 });
 if(rows.length<2||rows.length>6)throw Error("Enter two to six chart values.");
 return rows;
}
export function parseCoordinateData(raw:string):DrawingPoint[]{
 if(raw.length>150)throw Error("Use up to four coordinate pairs.");
 const rows=raw.split(/\r?\n/).filter(s=>s.trim()).map((line,i)=>{
  const p=line.split(",");if(p.length!==2||p.some(v=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim())))throw Error("Line "+(i+1)+": enter x, y.");
  const [x,y]=p.map(Number);if(!finite(x,-5,5)||!finite(y,-3,3))throw Error("Points must be between −5 and 5 on x, and −3 and 3 on y.");
  return {x,y};
 });if(rows.length>4)throw Error("Use up to four coordinate pairs.");return rows;
}
export function chartScale(values:readonly number[]):{min:number;max:number;step:number;ticks:number[]}{
 if(!values.length||values.some(v=>!finite(v,-10000,10000)||Math.abs(v)>0&&Math.abs(v)<.001))throw Error("Invalid chart values.");
 const lo=Math.min(0,...values),hi=Math.max(0,...values),range=hi-lo||1,rough=range/5;
 const base=10**Math.floor(Math.log10(rough)),step=([1,2,5,10].find(n=>n*base>=rough-1e-12)??10)*base;
 const first=Math.floor(lo/step+1e-9),last=hi===lo?Math.ceil(1/step):Math.ceil(hi/step-1e-9);
 const round=(v:number)=>Number(v.toPrecision(10));
 const ticks=Array.from({length:last-first+1},(_,i)=>round((first+i)*step));
 return {min:ticks[0],max:ticks[ticks.length-1],step:round(step),ticks};
}
const INK="#283548",PURPLE="#6D28D9",BLUE="#2563EB",PALE="#DBEAFE",GRID="#D6DCE6";
export function createEducationalDrawing(id:string,preset:EducationalPreset,options:EducationalOptions={}):RichDrawingBlock{
 if(!EDUCATIONAL_PRESETS.includes(preset))throw Error("Unknown educational diagram.");
 const scene=newDrawing(id),objects:DrawingObject[]=[],next=()=>"obj-"+(objects.length+1);
 const shape=(kind:"rect"|"ellipse"|"triangle",x:number,y:number,width:number,height:number,fill="none",stroke=INK,rotation=0)=>{
  objects.push({id:next(),kind,x:Math.round(x),y:Math.round(y),width:Math.max(4,Math.round(width)),height:Math.max(4,Math.round(height)),rotation,fill,stroke,strokeWidth:2});
 };
 const label=(value:string,x:number,y:number,width=100,height=24,fontSize=15,bold=false,color=INK)=>{
  objects.push({id:next(),kind:"text",x:Math.round(x),y:Math.round(y),width:Math.round(width),height:Math.round(height),rotation:0,fill:"none",stroke:color,strokeWidth:0,text:value,fontSize,bold});
 };
 const centeredLabel=(value:string,cx:number,y:number,maxWidth:number,fontSize=16,bold=false,color=INK)=>{
  const fs=Math.max(10,Math.min(fontSize,Math.floor((maxWidth-10)/Math.max(1,value.length)*1.55))),w=Math.min(maxWidth,Math.max(18,Math.ceil(value.length*fs*.64+10)));
  label(value,Math.round(cx-w/2),y,w,Math.max(24,fs+7),fs,bold,color);
 };
 const path=(points:readonly DrawingPoint[],stroke=INK,width=2)=>{
  const p=penDrawingObject(next(),points,scene,stroke,width);if(p)objects.push(p);
 };
 const line=(x1:number,y1:number,x2:number,y2:number,stroke=INK,width=2)=>path([{x:x1,y:y1},{x:x2,y:y2}],stroke,width);
 const arrow=(x1:number,y1:number,x2:number,y2:number,color=INK)=>{
  const a=Math.atan2(y2-y1,x2-x1),len=12;line(x1,y1,x2,y2,color,2);path([{x:x2-len*Math.cos(a-.48),y:y2-len*Math.sin(a-.48)},{x:x2,y:y2},{x:x2-len*Math.cos(a+.48),y:y2-len*Math.sin(a+.48)}],color,2);
 };
 if(preset==="coordinates"){
  const cx=400,cy=230,scale=58;
  for(let x=-5;x<=5;x++)if(x)line(cx+x*scale,cy-3*scale,cx+x*scale,cy+3*scale,GRID,1);
  for(let y=-3;y<=3;y++)if(y)line(cx-5*scale,cy-y*scale,cx+5*scale,cy-y*scale,GRID,1);
  arrow(75,cy,731,cy);arrow(cx,423,cx,29);
  for(const x of [-4,-2,0,2,4])label(String(x),cx+x*scale-10,cy+5,30,22,13);
  for(const y of [-2,-1,1,2])label(String(y),cx-30,cy-y*scale-8,28,22,13);
  label("x",738,218,30,25,17,true);label("y",412,12,30,25,17,true);
  const points=options.points??[];
  if(points.length>4||points.some(p=>!finite(p.x,-5,5)||!finite(p.y,-3,3)))throw Error("Use up to four points on this coordinate plane.");
  for(const p of points){
   const x=cx+p.x*scale,y=cy-p.y*scale;shape("ellipse",x-5,y-5,10,10,PURPLE,PURPLE);
   label("("+p.x+", "+p.y+")",Math.min(690,x+8),Math.max(4,y-24),105,22,13,false,PURPLE);
  }
 }else if(preset==="number_line"){
  arrow(70,230,735,230);path([{x:83,y:224},{x:69,y:230},{x:83,y:236}]);
  for(let i=-5;i<=5;i++){const x=400+i*56;line(x,217,x,243);label(String(i),x-12,247,35,26,17);}
 }else if(preset==="circuit"){
  // Open switch and a resistor in a series loop. One cell, not mains.
  path([{x:155,y:340},{x:155,y:120},{x:260,y:120}]);
  shape("ellipse",257,116,8,8,INK);shape("ellipse",337,116,8,8,INK);
  line(261,120,322,83);line(341,120,445,120);
  shape("rect",445,100,100,40,"none");path([{x:545,y:120},{x:645,y:120},{x:645,y:340},{x:416,y:340}]);
  line(405,310,405,370);line(382,324,382,356);line(405,340,416,340);line(382,340,155,340);
  label("Open switch",242,45,145,28,18,true);label("Resistor",448,61,140,28,18,true);
  label("Cell",370,382,75,29,18,true);label("+",416,306,28,24,18);label("−",351,320,28,24,18);
 }else if(preset==="flowchart"){
  shape("ellipse",300,22,200,56,PALE);label("Start",374,37,80,30,18,true);
  arrow(400,78,400,111);
  shape("rect",298,112,204,55,PALE);label("Process",365,126,110,30,18,true);
  arrow(400,167,400,191);
  shape("rect",351,211,98,98,"#F3E8FF",PURPLE,45);label("Decision?",365,247,100,30,16,true);
  arrow(400,330,400,374);label("Yes",415,338,70,25,15);
  shape("ellipse",300,375,200,58,PALE);label("End",380,391,70,29,18,true);
  arrow(469,260,567,260);label("No",505,228,50,25,15);
  shape("rect",568,230,175,60,PALE);label("Another step",583,248,155,28,15,true);
 }else if(preset==="right_triangle"){
  path([{x:210,y:90},{x:210,y:350},{x:590,y:350},{x:210,y:90}],INK,3);
  path([{x:210,y:324},{x:236,y:324},{x:236,y:350}],INK,2);
  label("A",181,57,40,32,20,true);label("B",178,357,40,32,20,true);label("C",598,349,40,32,20,true);
  label("a",390,358,55,30,19);label("b",403,185,55,30,19);label("c",177,205,45,30,19);
 }else if(preset==="clock"){
  const {hour=10,minute=10,hands=true,digital=false}=options.clock??{};
  if(hands&&(!Number.isInteger(hour)||hour<1||hour>12||!Number.isInteger(minute)||minute<0||minute>59))throw Error("Choose an hour from 1 to 12 and minutes from 0 to 59.");
  const cx=400,cy=210,r=180,polar=(a:number,d:number)=>({x:cx+Math.sin(a)*d,y:cy-Math.cos(a)*d});
  shape("ellipse",cx-r,cy-r,r*2,r*2,"none");
  // Two connected vector paths trace the outer rim and all minute ticks.
  // Keeping the tiny ticks in two editable objects respects the scene limit.
  for(let half=0;half<2;half++){
   const ticks:DrawingPoint[]=[];
   for(let i=half*30;i<=(half+1)*30;i++){const a=i*Math.PI/30;const outside=polar(a,r);ticks.push(outside);if(i%5!==0)ticks.push(polar(a,r-8),outside);}
   path(ticks,INK,1);
  }
  for(let n=1;n<=12;n++){const a=n*Math.PI/6,p=polar(a,r-8),q=polar(a,r-22),t=polar(a,r-45);line(p.x,p.y,q.x,q.y,INK,2);centeredLabel(String(n),t.x,t.y-15,48,22,true);}
  if(hands){
   const h=polar((hour%12+minute/60)*Math.PI/6,94),m=polar(minute*Math.PI/30,132);
   line(cx,cy,h.x,h.y,INK,5);line(cx,cy,m.x,m.y,INK,3);shape("ellipse",395,205,10,10,INK);
  }
  if(digital&&hands)centeredLabel(hour+":"+String(minute).padStart(2,"0"),cx,404,160,25,true);
 }else if(preset==="angle"){
  const {degrees=60,showDegrees=false}=options.angle??{};
  if(!Number.isInteger(degrees)||degrees<5||degrees>175)throw Error("Enter an angle from 5 to 175 degrees.");
  const cx=400,cy=344,r=260,a=degrees*Math.PI/180,tip={x:cx+r*Math.cos(a),y:cy-r*Math.sin(a)};
  line(cx,cy,cx+r,cy,INK,3);line(cx,cy,tip.x,tip.y,INK,3);
  // Polyline arc, measured about vertex. Its points are real editable vectors.
  path(Array.from({length:Math.ceil(degrees/5)+1},(_,i)=>{const t=a*i/Math.ceil(degrees/5);return {x:cx+69*Math.cos(t),y:cy-69*Math.sin(t)};}),BLUE,2);
  label("O",cx-22,cy+7,39,34,23,true);label("A",cx+r+8,cy-13,40,33,23,true);label("B",Math.max(4,Math.min(756,tip.x+(degrees<90?10:-36))),Math.max(4,tip.y-36),40,33,23,true);
  if(showDegrees)centeredLabel(degrees+"°",cx+108*Math.cos(a/2),cy-108*Math.sin(a/2)-18,85,22,true,BLUE);
 }else if(preset==="fraction_strip"){
  const {parts=8,shaded=3,showFraction=false}=options.fraction??{};
  if(!Number.isInteger(parts)||parts<2||parts>12||!Number.isInteger(shaded)||shaded<0||shaded>parts)throw Error("Choose 2–12 equal parts and a shaded count no larger than the total.");
  const left=70,total=660,y=170,h=105;
  for(let i=0;i<parts;i++){const start=Math.round(left+i*total/parts),end=Math.round(left+(i+1)*total/parts);shape("rect",start,y,end-start,h,i<shaded?PALE:"none",INK);}
  if(showFraction)centeredLabel(shaded+" / "+parts,400,304,180,28,true);
 }else if(preset==="venn"){
  const {sets=2,labels=["A","B","C"]}=options.venn??{};
  if(![2,3].includes(sets)||labels.length<sets||labels.slice(0,sets).some(v=>typeof v!=="string"||!v.trim()||v.length>18))throw Error("Use two or three set names of up to 18 characters.");
  shape("rect",65,22,670,416,"none",INK);
  const regions=sets===2?[{x:145,y:80,cx:244,ly:52},{x:355,y:80,cx:557,ly:52}]:[{x:175,y:60,cx:210,ly:34},{x:375,y:60,cx:590,ly:34},{x:275,y:177,cx:400,ly:399}];
  regions.forEach((r,i)=>{const d=sets===2?300:230;shape("ellipse",r.x,r.y,d,d,"none",INK);centeredLabel(labels[i],r.cx,r.ly,170,18,true);});
 }else if(preset==="cuboid"){
  const front=[{x:205,y:145},{x:500,y:145},{x:500,y:353},{x:205,y:353},{x:205,y:145}];
  const back=front.map(p=>({x:p.x+105,y:p.y-80}));
  path(front,INK,3);path([back[0],back[1],back[2]],INK,3);
  for(const i of [0,1,2])line(front[i].x,front[i].y,back[i].x,back[i].y,INK,3);
  // Hidden edges are deliberately dashed with separate editable segments.
  const dashed=(a:DrawingPoint,b:DrawingPoint)=>{const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/30);for(let i=0;i<n;i++){const f=i/n,g=(i+.58)/n;line(a.x+(b.x-a.x)*f,a.y+(b.y-a.y)*f,a.x+(b.x-a.x)*g,a.y+(b.y-a.y)*g,INK,1);}};
  dashed(back[0],back[3]);dashed(back[3],back[2]);dashed(front[3],back[3]);
 }else if(preset==="grid"){
  const {columns=12,rows=8}=options.grid??{};
  if(!Number.isInteger(columns)||!Number.isInteger(rows)||columns<2||columns>20||rows<2||rows>16||columns+rows>36)throw Error("Use 2–20 columns and 2–16 rows, up to 36 combined.");
  const unit=Math.min(700/columns,380/rows),w=unit*columns,h=unit*rows,left=(800-w)/2,top=(460-h)/2;
  for(let i=0;i<=columns;i++)line(left+i*unit,top,left+i*unit,top+h,INK,i===0||i===columns?2:1);
  for(let j=0;j<=rows;j++)line(left,top+j*unit,left+w,top+j*unit,INK,j===0||j===rows?2:1);
 }else if(preset==="food_chain"){
  const labels=["Grass","Grasshopper","Frog","Snake"],positions=[35,230,425,620];
  for(let i=0;i<labels.length;i++){shape("rect",positions[i],181,145,76,"none",INK);centeredLabel(labels[i],positions[i]+72.5,206,137,17,true);if(i+1<labels.length)arrow(positions[i]+148,219,positions[i+1]-4,219);}
 }else if(preset==="water_cycle"){
  // Labels and arrows form a simple cyclic diagram, not a landscape picture.
  const items=[{x:300,y:38,label:"Condensation"},{x:545,y:181,label:"Precipitation"},{x:300,y:339,label:"Collection"},{x:55,y:181,label:"Evaporation"}];
  items.forEach(({x,y,label:v})=>{shape("rect",x,y,200,65,"none",INK);centeredLabel(v,x+100,y+20,190,18,true);});
  arrow(500,91,560,179);arrow(560,249,502,350);arrow(298,351,240,249);arrow(240,179,298,91);
 }else{
  const values=options.chart??parseChartData(DEFAULT_CHART_DATA);
  if(values.length<2||values.length>6||values.some(v=>typeof v.label!=="string"||!v.label.trim()||v.label.length>14))throw Error("Use two to six short chart labels.");
  const scale=chartScale(values.map(v=>v.value)),left=100,right=750,top=45,bottom=365,step=(right-left)/values.length;
  const y=(v:number)=>Math.round(bottom-(v-scale.min)/(scale.max-scale.min)*(bottom-top)),zero=y(0);
  for(const tick of scale.ticks){const py=y(tick),v=String(tick),w=Math.min(80,Math.max(20,v.length*9+8));line(left,py,right,py,GRID,1);label(v,left-w-6,Math.max(2,py-11),w,25,15);}
  line(left,top,left,bottom);line(left,zero,right,zero);
  const centers=values.map((_,i)=>Math.round(left+step*(i+.5)));
  if(preset==="line_chart")path(values.map((v,i)=>({x:centers[i],y:y(v.value)})),BLUE,3);
  for(let i=0;i<values.length;i++){
   const v=values[i],cx=centers[i],py=y(v.value);
   if(preset==="bar_chart"){
    if(v.value!==0){if(Math.abs(zero-py)>=4)shape("rect",cx-step*.27,Math.min(zero,py),step*.54,Math.abs(zero-py),PALE,BLUE);else line(cx-step*.27,py,cx+step*.27,py,BLUE,1);}
   }else shape("ellipse",cx-5,py-5,10,10,BLUE,BLUE);
   centeredLabel(v.label,cx,382,Math.floor(step*.94),16,true);
   if(options.showValues!==false)centeredLabel(String(v.value),cx,Math.max(4,v.value<0?(py+32<=bottom?py+6:py-24):py-23),Math.floor(step*.92),15,false,BLUE);
  }
 }
 const checked=validateRichDocument({version:3,blocks:[{...scene,objects,caption:EDUCATIONAL_LABELS[preset]}]}).blocks[0];
 if(checked.type!=="drawing")throw Error("Invalid educational drawing.");
 return checked;
}
