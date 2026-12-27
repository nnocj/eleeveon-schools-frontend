"use client";
import RecordBarcode from "../../identity/RecordBarcode";
import {recordBarcode,BARCODE_PREVIEW} from "../../../lib/identity/record-barcode";
import React from "react";
import {answerSheetPages,answerInstructionLines,type AnswerIdentity,type AnswerPerson,type AnswerRow} from "../../../lib/documents/answer-sheet";
import type {AnswerSheetLayout} from "../../../lib/documents/question-layout";
export function AnswerMark({shape,x,y,w,h,stroke,color,letter,fill="none",fontSize=8,letterColor="#222222"}:{shape:AnswerSheetLayout["shape"];x:number;y:number;w:number;h:number;stroke:number;color:string;letter:string;fill?:string;fontSize?:number;letterColor?:string}){
 const size=fontSize*25.4/72,ww=shape==="circle"||shape==="square"?h:w;
 return <g stroke={color} strokeWidth={stroke} fill={fill}>
 {shape==="ellipse"||shape==="circle"?<ellipse cx={x+ww/2} cy={y+h/2} rx={ww/2} ry={h/2}/>:shape==="square"||shape==="rectangle"?<rect x={x} y={y} width={ww} height={h}/>:shape==="brackets"?<path d={`M ${x+1} ${y} H ${x} V ${y+h} H ${x+1} M ${x+ww-1} ${y} H ${x+ww} V ${y+h} H ${x+ww-1}`}/>:<path d={`M ${x} ${y} h ${ww} M ${x} ${y+h} h ${ww}`}/>}
 <text x={x+ww/2} y={y+h/2+size*.33} textAnchor="middle" fontSize={size} fill={fill==="none"?letterColor:"#fff"} stroke="none">{letter}</text>
 </g>;
}
const clipped=(s:string,max:number)=>s.length>max?s.slice(0,max-1)+"…":s;
export default function AnswerSheetPage({rows,layout,identity,person,page=0}:{rows:AnswerRow[];layout:AnswerSheetLayout;identity:AnswerIdentity;person?:AnswerPerson;page?:number}){
 const p=answerSheetPages(rows,layout),l=p.layout,subset=p.pages[page]??[],perCol=Math.min(p.perColumn,Math.ceil(subset.length/l.columns)),w=l.shape==="circle"||l.shape==="square"?l.height:l.width;
 const fields=[...(l.showName?[["Candidate name",person?.name??""]]:[]),...(l.showAdmission?[["Admission no.",person?.admission??""]]:[]),...(l.showClass?[["Class",person?.className??""]]:[])];
 const grids=[...(l.showIndex?[{title:"Candidate / index number",digits:l.indexDigits,value:person?.index??""}]:[]),...(l.showCentre?[{title:"Centre number",digits:l.centreDigits,value:identity.centre??""}]:[]),...(l.showPaper?[{title:"Paper code",digits:l.paperDigits,value:identity.paper??""}]:[])];
 const instructionLines=answerInstructionLines(l.instructions);
 const gridY=52+Math.max(1,instructionLines.length)*4,gridsWidth=186-(grids.length-1)*3,unit=Math.min(6,(gridsWidth-grids.length*4)/Math.max(1,grids.reduce((n,g)=>n+g.digits,0)));
 const title=(x:number,y:number,v:string,size=3,bold=false)=> <text x={x} y={y} fontSize={size} fontWeight={bold?700:400}>{v}</text>;
 let gx=12;
 return <svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label={"Objective answer sheet"+(person?" for "+person.name:"")+", page "+(page+1)} viewBox="0 0 210 297" width="210mm" height="297mm" style={{display:"block",background:"#fff",fontFamily:"Arial, sans-serif",color:l.inkColor}} className="answer-sheet-page">
 <rect width="210" height="297" fill="white"/><g fill={l.inkColor}>
 {l.showLogo&&identity.logo&&<image href={identity.logo} x="12" y="12" width="14" height="14" preserveAspectRatio="xMidYMid meet"/>}
 <text x="105" y="16" textAnchor="middle" fontSize="4.1" fontWeight="700">{clipped(identity.school,67)}</text>
 <text x="105" y="21" textAnchor="middle" fontSize="2.8">{clipped([identity.branch,identity.period].filter(Boolean).join(" · "),100)}</text>
 <text x="105" y="27" fontSize="4" fontWeight="700" textAnchor="middle">{clipped(l.title,70)}</text>
 {title(12,32,clipped([identity.subject,identity.exam].filter(Boolean).join(" · "),95),3.2,true)}
 {identity.version&&title(174,32,"Version "+identity.version,3,true)}
 {fields.map(([label,value],i)=>{const full=i===0&&l.showName,yy=full?38:46,xx=full?12:(i-(l.showName?1:0))%2===0?12:107,ww=full?186:91;return <g key={label}><rect x={xx} y={yy-4} width={ww} height="7" fill="none" stroke={l.borderColor} strokeWidth=".25"/>{title(xx+1.5,yy,label+": "+value,Math.min(2.9,(ww-3)/Math.max(1,(label.length+2+value.length)*.55)))}</g>;})}
 {instructionLines.map((line,i)=><text key={i} x="12" y={54+i*4} fontSize="2.8">{line}</text>)}
 {grids.map(g=>{const x=gx;gx+=g.digits*unit+4+3;const valid=new RegExp("^\\d{"+g.digits+"}$").test(g.value);return <g key={g.title}>
 <rect x={x} y={gridY} width={g.digits*unit+4} height="51" fill="none" stroke={l.borderColor} strokeWidth=".25"/>
 <text x={x+2} y={gridY+3.8} fontSize={Math.min(2.6,(g.digits*unit+2)/(g.title.length*.56))} fontWeight="700">{g.title}</text>
 {Array.from({length:g.digits},(_,i)=><g key={i}><rect x={x+2+i*unit} y={gridY+5} width={unit} height="5" fill="none" stroke={l.borderColor} strokeWidth=".2"/>{valid&&title(x+2+i*unit+unit*.3,gridY+8.7,g.value[i],3,true)}
 {Array.from({length:10},(_,j)=><AnswerMark key={j} shape="rectangle" x={x+2+i*unit+.35} y={gridY+11+j*3.8} w={unit-.7} h={3.2} stroke={.18} color={l.borderColor} fill={valid&&g.value[i]===String(j)?l.inkColor:"none"} letter={String(j)} fontSize={6}/>)}</g>)}</g>;})}
 {l.showSupervisor&&<g><rect x="12" y={p.top-6} width="3.4" height="3.4" fill="none" stroke={l.borderColor} strokeWidth=".25"/>{title(17,p.top-3,"Supervisor only — candidate absent",2.8)}</g>}
 {Array.from({length:l.columns},(_,c)=>{const list=subset.slice(c*perCol,(c+1)*perCol),x=12+c*(p.cellWidth+l.columnGap);return <g key={c}>
 {c>0&&l.divider&&<line x1={x-l.columnGap/2} x2={x-l.columnGap/2} y1={p.top+2} y2={p.top+7+perCol*p.rowHeight} stroke={l.dividerColor} strokeWidth=".3"/>}
 {list.map((row,i)=>{const yy=p.top+7+i*p.rowHeight;return <g key={row.id}><text x={x+9} y={yy+l.height*.7} textAnchor="end" fontSize={Math.min(l.numberSize*25.4/72,9/(row.label.length*.57))}>{row.label}</text>
 {Array.from({length:row.options},(_,j)=><AnswerMark key={j} shape={l.shape} x={x+11+j*(w+l.choiceGap)} y={yy} w={w} h={l.height} stroke={l.stroke} color={l.borderColor} letter={String.fromCharCode(65+j)} fontSize={l.fontSize} letterColor={l.letterColor}/>)}</g>;})}</g>;})}
 {l.showStudentBarcode&&(person?.id||identity.preview)&&<g><text x="12" y="264" fontSize="2.6">Candidate record</text><svg x="12" y="266" width="78" height="12"><RecordBarcode value={identity.preview?BARCODE_PREVIEW:recordBarcode("student",person?.id)}/></svg></g>}
 {l.showDocumentBarcode&&(identity.documentId||identity.preview)&&<g><text x="110" y="264" fontSize="2.6">Paper record</text><svg x="110" y="266" width="78" height="12"><RecordBarcode value={identity.preview?BARCODE_PREVIEW:recordBarcode("document",identity.documentId)}/></svg></g>}
 <line x1="12" x2="198" y1="281" y2="281" stroke={l.borderColor} strokeWidth=".25"/>
 {title(12,286,"School practice answer sheet",2.7)}<text x="198" y="286" textAnchor="end" fontSize="2.7">{page+1} / {p.pages.length}</text>
 </g></svg>;
}
