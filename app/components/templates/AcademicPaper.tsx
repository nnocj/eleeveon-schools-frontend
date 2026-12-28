"use client";
import {DecorationView,useDesignFonts} from "./TemplateArt";
import {templateFontFamily,templateTextStyle} from "../../lib/template-art/fonts";
import RecordBarcode from "../identity/RecordBarcode";
import React from "react";
import type {AcademicDesign,AcademicElement} from "../../lib/academic-templates/academic-design";
import type {AcademicData} from "../../lib/academic-templates/academic-data";
import type {AcademicPage} from "../../lib/academic-templates/academic-pages";
const mm=(mm:number,design:AcademicDesign)=>mm/design.width*100+"cqw";
const pt=(pt:number,design:AcademicDesign)=>mm(pt*25.4/72,design);
const contrast=(hex:string)=>{const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?"#172333":"#FFFFFF";};
const clipValue=(raw:unknown)=>raw===undefined||raw===""?"":String(raw);
function fitted(e:AcademicElement,value:string,d:AcademicDesign){
 if(!value||!e.field)return e.size;
 let size=e.size;
 const width=e.w*d.width/100,height=e.h*d.height/100;
 while(size>7){const count=Math.max(1,Math.floor(width/(size*.3528*(.62+Math.max(0,e.letterSpacing??0)))));const lines=value.split("\n").reduce((n,v)=>n+Math.max(1,Math.ceil(v.length/count)),0);if(lines*size*.3528*(e.lineHeight??1.23)<=height)break;size--;}
 return size;
}
export default function AcademicPaper({design,data,page,preview=false}:{design:AcademicDesign;data:AcademicData;page:AcademicPage;preview?:boolean}){
 useDesignFonts(design.elements.map(e=>e.font));
 const dimensions=preview?{width:"100%",aspectRatio:design.width+"/"+design.height}:{width:design.width+"mm",height:design.height+"mm"};
 return <article className="academic-custom-paper" data-academic-report-page="true" data-report-page="true" data-academic-width={design.width} data-academic-height={design.height} style={{...dimensions,position:"relative",boxSizing:"border-box",overflow:"hidden",containerType:"inline-size",backgroundColor:"#fff",backgroundImage:design.background?'url("'+design.background+'")':undefined,"--academic-background":design.background?'url("'+design.background+'")':"none",backgroundRepeat:"no-repeat",backgroundSize:"100% 100%",color:"#243345",margin:"0 auto",breakInside:"avoid",printColorAdjust:"exact",WebkitPrintColorAdjust:"exact"} as React.CSSProperties & {"--academic-background":string}}>
  {data.watermark&&<img alt="" src={data.watermark} style={{position:"absolute",width:"48%",height:"48%",top:"26%",left:"26%",opacity:.08,objectFit:"contain",pointerEvents:"none"}}/>}
  {design.elements.map(e=>{
   const legacyLabels:Record<string,string>={"TOTAL":"Total","AVERAGE":"Average","CLASS AVERAGE":"Average","GPA":"GPA","POSITION":"Position","ATTENDANCE":"Attendance","NEXT PERIOD BEGINS":"Next period begins","NUMBER ON ROLL":"Number on roll"};
   const labelFor=e.labelFor||(!e.field?legacyLabels[e.text.trim().toUpperCase()]:undefined);
   if(data.hiddenFields?.includes(e.field)||(labelFor&&data.hiddenFields?.includes(labelFor)))return null;
   const value=e.field==="Page"?page.page+" / "+page.total:e.field==="GPA"?(clipValue(data.fields.GPA)||"—"):e.field?clipValue(data.fields[e.field]):e.text;
   const image=e.field?data.images?.[e.field]:e.image;
   const z=e.kind==="table"||e.field?2:undefined;
   return <div key={e.id} data-template-font={e.font} data-academic-layer={e.id} data-academic-content={e.kind==="table"||(!image&&e.kind!=="shape")?"true":undefined} style={{position:"absolute",left:e.x+"%",top:e.y+"%",width:e.w+"%",height:e.h+"%",boxSizing:"border-box",overflow:"hidden",fontSize:pt(fitted(e,value,design),design),lineHeight:1.23,fontFamily:templateFontFamily(e.font),borderRadius:e.cornerRadius?mm(e.cornerRadius,design):undefined,fontStyle:e.italic?"italic":"normal",fontWeight:e.bold?700:400,color:e.color,backgroundColor:e.fill||"transparent",border:e.border&&e.kind!=="table"?pt(e.border,design)+" "+(e.strokeStyle||"solid")+" "+(e.borderColor||e.color):undefined,textAlign:e.align||"left",whiteSpace:"pre-wrap",overflowWrap:"anywhere",zIndex:z,...templateTextStyle(e)}}>
    {e.decoration?<DecorationView decoration={e.decoration} width={design.width*e.w/100} height={design.height*e.h/100}/>:e.kind==="table"?<table aria-label="Report results" style={{width:"100%",borderCollapse:"collapse",tableLayout:"fixed",fontSize:"inherit",lineHeight:1.23,textAlign:"left",color:e.color}}><colgroup>{page.columns.map(c=><col key={c.key} style={{width:c.percent+"%"}}/>)}</colgroup><thead><tr style={{height:mm(page.headHeight,design)}}>{page.columns.map(c=><th key={c.key} style={{padding:mm(.8,design),border:pt(.45,design)+" solid "+(e.borderColor||"#CBD5E1"),background:e.borderColor||"#245B9B",color:contrast(e.borderColor||"#245B9B"),fontWeight:700,verticalAlign:"middle",overflowWrap:"anywhere"}}>{c.label}</th>)}</tr></thead><tbody>{page.rows.map((row,i)=><tr key={i} style={{height:mm(page.rowHeights[i],design),backgroundColor:data.watermark?(i%2?"rgba(245,247,250,.55)":"rgba(255,255,255,.55)"):(i%2?"#F5F7FA":"#FFFFFF")}}>{page.columns.map(c=><td key={c.key} style={{padding:mm(.65,design),border:pt(.45,design)+" solid "+(e.borderColor||"#CBD5E1"),verticalAlign:"middle",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row[c.key]===undefined||row[c.key]===""?"—":row[c.key]}</td>)}</tr>)}</tbody></table>:e.field==="Student barcode"?<RecordBarcode value={String(value||"")} style={e}/>:image?<img alt={e.field||""} src={image} style={{display:"block",width:"100%",height:"100%",objectFit:e.field==="Student photo"?"cover":"contain"}}/>:value}
   </div>;
  })}
 </article>;
}
