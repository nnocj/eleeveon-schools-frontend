import {choicesFor,type QuestionSet} from "./question-set";
import {validateAnswerSheet,sectionLabel,type AnswerSheetLayout} from "./question-layout";
export type AnswerRow={id:string;label:string;options:number;section:string};
export type AnswerPerson={id:string;name:string;admission:string;className:string;index?:string};
export type AnswerIdentity={documentId?:string;preview?:boolean;school:string;branch:string;subject:string;exam:string;period?:string;logo?:string;centre?:string;paper?:string;version?:string};
export function answerRows(set:QuestionSet):AnswerRow[]{
 const duplicateNumbering=set.sections.some((s,i)=>i>0&&s.bodyLayout?.start!=null);
 let n=0;return set.sections.flatMap((s,i)=>{if(s.bodyLayout?.start!=null)n=s.bodyLayout.start-1;return s.questions.flatMap(q=>{n++;const options=choicesFor(q).length;return options?[{id:q.id,label:(duplicateNumbering?String.fromCharCode(65+i)+"/":"")+sectionLabel(n,s.bodyLayout),options,section:s.title||"Section "+(i+1)}]:[];});});
}
export function sampleRows(count=40,options=4):AnswerRow[]{return Array.from({length:count},(_,i)=>({id:"sample-"+i,label:(i+1)+".",options,section:"Objective test"}));}
export function answerInstructionLines(s:string){const result:string[]=[];for(const para of s.split(/\r?\n/)){let line="";for(const word of para.split(/\s+/)){if(!word)continue;if(word.length>95){if(line){result.push(line);line="";}for(let i=0;i<word.length;i+=95)result.push(word.slice(i,i+95));continue;}if(line.length+word.length+1>95){result.push(line);line=word;}else line+=(line?" ":"")+word;}if(line)result.push(line);}return result;}
export const ANSWER_PAGE={width:210,height:297,margin:12};
export function answerSheetPages(rows:AnswerRow[],raw:AnswerSheetLayout){
 const l=validateAnswerSheet(raw);
 if(!rows.length)throw Error("Add objective questions first.");
 const width=186,cellWidth=(width-(l.columns-1)*l.columnGap)/l.columns;
 const w=l.shape==="square"||l.shape==="circle"?l.height:l.width;
 const maxOptions=Math.max(...rows.map(r=>r.options));
 if(l.fontSize*25.4/72>l.height*1.05||l.fontSize*25.4/72>w*1.05)throw Error("Reduce letter size or increase the answer-space size.");
 if(11+maxOptions*w+(maxOptions-1)*l.choiceGap+2>cellWidth)throw Error("Answer spaces are too wide. Reduce columns, width or choice spacing.");
 // Reserve fixed header and optional machine-readable *practice* digit grids.
 // Every sheet repeats identification on continuation pages.
 const grid=l.showIndex||l.showCentre||l.showPaper;
 const lines=answerInstructionLines(l.instructions).length;
 const top=50+Math.max(1,lines)*4+(grid?52:0)+(l.showSupervisor?7:0);
 const rowHeight=Math.max(l.height,l.numberSize*25.4/72,l.fontSize*25.4/72)+l.rowGap;
 const perColumn=Math.floor((274-top-13-(l.showStudentBarcode||l.showDocumentBarcode?20:0))/rowHeight);
 if(perColumn<1)throw Error("The sheet has no space for answer rows.");
 const capacity=perColumn*l.columns;
 const pages=[];for(let i=0;i<rows.length;i+=capacity)pages.push(rows.slice(i,i+capacity));
 return {layout:l,pages,top,rowHeight,cellWidth,perColumn};
}
