import { TEST_TYPES } from "./document-model";
import { materialSummary, type MaterialInfo } from "./material-model";
import { lessonExportParts, lessonPlanPlainText, validateLessonPlan, type LessonPlan } from "./lesson-plan";
import {DEFAULT_EXAM_LAYOUT,candidateFields,examAccent,examDimensions,formatExamDate,validateExamLayout,type ExamLayout} from "./exam-layout";
import {validatedExamLogo,type ExamBranding} from "./exam-branding";
import { questionExportGroups, questionExportParts, type QuestionSet, type QuestionAudience } from "./question-set";
import { jpegBytes, richPlainText, validateRichDocument, type RichDocument, type RichMark, type RichRun } from "./rich-document";
/** Offline, dependency-free basic document exports.
 * Word is a real OOXML document in a ZIP container, not an HTML file renamed
 * .docx. Print/PDF uses the browser's native print engine for Unicode fonts.
 * Structured formatting, editable tables/equations and embedded images; premium templates follow.
 */
export type DocumentExportContent={
 title:string;body:string;school:string;branch:string;className:string;subjectName:string;
 period:string;documentType:string;url?:string;richContent?:RichDocument;questionSet?:QuestionSet;questionAudience?:QuestionAudience;lessonPlan?:LessonPlan;materialInfo?:MaterialInfo;examBranding?:ExamBranding;
};
export const WORD_MIME="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const encoder=new TextEncoder();
const cleanXml=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,"");
export const escapeDocumentXml=(value:string)=>cleanXml(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]??c));
export function documentFileName(title:string,extension:"docx"|"txt"|"pdf"):string{
 let base=Array.from(title.normalize("NFC").replace(/[\x00-\x1f<>:"/\\|?*]/g," ").replace(/\s+/g," ").trim()).slice(0,100).join("").replace(/[. ]+$/g,"");
 if(!base)base="School document";
 if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(base))base="_"+base;
 return base+"."+extension;
}
export function documentHeaderLines(source:DocumentExportContent):string[]{
 return [source.school,source.branch,source.documentType,[source.className,source.subjectName,source.period].filter(Boolean).join(" · ")].filter(Boolean);
}
function paperLayout(source:DocumentExportContent):ExamLayout|undefined{
 if(source.lessonPlan||source.documentType==="Lesson Note"||source.documentType==="Learning Material"||source.documentType==="Handover Register"||source.documentType==="Question collection")return {...DEFAULT_EXAM_LAYOUT,template:"modern_clean",showCandidateName:false,showCandidateNumber:false,showCandidateClass:false,showContact:true};
 if(source.questionSet?.layout)return validateExamLayout(source.questionSet.layout);
 if(TEST_TYPES.some(type=>type===source.documentType))return {...DEFAULT_EXAM_LAYOUT};
 return undefined;
}
function paperMetadata(source:DocumentExportContent,layout:ExamLayout){
 return [...materialSummary(source.materialInfo),layout.paperCode.trim()?"Paper: "+layout.paperCode.trim():"",layout.date?"Date: "+formatExamDate(layout.date):""].filter(Boolean);
}
function schoolDetailLines(source:DocumentExportContent,layout:ExamLayout){
 return [layout.showMotto?source.examBranding?.motto:"",layout.showContact?source.examBranding?.contact:""].filter((v):v is string=>!!v);
}
export function documentPlainText(source:DocumentExportContent):string{
 const layout=paperLayout(source);
 return [...documentHeaderLines(source),...(layout?schoolDetailLines(source,layout):[]),source.title,...(layout?[...paperMetadata(source,layout),...(source.questionAudience==="key"?[]:candidateFields(layout).map(v=>v+": __________________________"))]:[]),"",source.lessonPlan?lessonPlanPlainText(validateLessonPlan(source.lessonPlan)):source.questionSet?questionExportParts(source.questionSet,source.questionAudience).map(richPlainText).join("\n"):source.richContent?richPlainText(validateRichDocument(source.richContent)):source.body,...(source.url?["","Resource: "+source.url]:[])].join("\n");
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{
 let c=n;for(let bit=0;bit<8;bit++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0;
});
export function crc32(bytes:Uint8Array):number{
 let crc=0xffffffff;for(const b of bytes)crc=(crcTable[(crc^b)&0xff]^(crc>>>8))>>>0;return (crc^0xffffffff)>>>0;
}
/** Small ZIP32 STORE writer for fixed internal document paths.
 * All offsets and lengths use little endian; central directory contains
 * identical names/CRCs and local offsets. UTF-8 file names, DOS date 1980-01-01.
 */
export function storedZip(files:ReadonlyArray<{name:string;content:string|Uint8Array}>):ArrayBuffer{
 if(!files.length||files.length>65535)throw Error("Invalid export entries.");
 const seen=new Set<string>();
 const entries=files.map(f=>{
  if(!f.name||f.name.startsWith("/")||f.name.includes("..")||f.name.includes("\\")||seen.has(f.name))throw Error("Invalid export path.");
  seen.add(f.name);const name=encoder.encode(f.name),data=typeof f.content==="string"?encoder.encode(f.content):f.content;
  if(name.length>65535||data.length>0xffffffff)throw Error("Export entry is too large.");
  return {name,data,crc:crc32(data),offset:0};
 });
 let localSize=0,centralSize=0;
 for(const e of entries){e.offset=localSize;localSize+=30+e.name.length+e.data.length;centralSize+=46+e.name.length;}
 const total=localSize+centralSize+22;if(total>0xffffffff)throw Error("Export is too large.");
 const buffer=new ArrayBuffer(total),bytes=new Uint8Array(buffer),d=new DataView(buffer);
 const u16=(at:number,n:number)=>d.setUint16(at,n,true),u32=(at:number,n:number)=>d.setUint32(at,n,true);
 for(const e of entries){
  const at=e.offset;
  u32(at,0x04034b50);u16(at+4,20);u16(at+6,0x0800);u16(at+8,0);
  u16(at+10,0);u16(at+12,0x21);u32(at+14,e.crc);
  u32(at+18,e.data.length);u32(at+22,e.data.length);u16(at+26,e.name.length);u16(at+28,0);
  bytes.set(e.name,at+30);bytes.set(e.data,at+30+e.name.length);
 }
 let at=localSize;
 for(const e of entries){
  u32(at,0x02014b50);u16(at+4,20);u16(at+6,20);u16(at+8,0x0800);u16(at+10,0);
  u16(at+12,0);u16(at+14,0x21);u32(at+16,e.crc);
  u32(at+20,e.data.length);u32(at+24,e.data.length);u16(at+28,e.name.length);
  u16(at+30,0);u16(at+32,0);u16(at+34,0);u16(at+36,0);u32(at+38,0);u32(at+42,e.offset);
  bytes.set(e.name,at+46);at+=46+e.name.length;
 }
 u32(at,0x06054b50);u16(at+4,0);u16(at+6,0);u16(at+8,entries.length);u16(at+10,entries.length);
 u32(at+12,centralSize);u32(at+16,localSize);u16(at+20,0);
 return buffer;
}
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const mainNamespace="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
type ParagraphOptions={bold?:boolean;size?:number;center?:boolean;after?:number;align?:string;color?:string;fill?:string;border?:string;keepNext?:boolean;compact?:boolean};
function wordRun(text:string,marks:readonly RichMark[]=[],size=22,color?:string):string{
 const props='<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'+
 (marks.includes("bold")?"<w:b/>":"")+(marks.includes("italic")?"<w:i/>":"")+(marks.includes("strike")?"<w:strike/>":"")+
 (color?'<w:color w:val="'+color+'"/>':"")+
 '<w:sz w:val="'+size+'"/><w:szCs w:val="'+size+'"/>'+(marks.includes("underline")?'<w:u w:val="single"/>':"")+
 (marks.includes("sup")?'<w:vertAlign w:val="superscript"/>':marks.includes("sub")?'<w:vertAlign w:val="subscript"/>':"")+'</w:rPr>';
 const content=text.replace(/\r\n?/g,"\n").split(/(\t|\n)/).map(v=>v==="\t"?"<w:tab/>":v==="\n"?"<w:br/>":'<w:t xml:space="preserve">'+escapeDocumentXml(v)+"</w:t>").join("");
 return "<w:r>"+props+content+"</w:r>";
}
function wordParagraph(runs:readonly RichRun[],options:ParagraphOptions={}):string{
 const align=options.center?"center":options.align==="justify"?"both":options.align;
 const pPr='<w:pPr>'+(options.keepNext?'<w:keepNext/>':"")+(options.border?'<w:pBdr><w:bottom w:val="single" w:sz="10" w:space="4" w:color="'+options.border+'"/></w:pBdr>':"")+(options.fill?'<w:shd w:fill="'+options.fill+'"/>':"")+'<w:spacing w:after="'+(options.after??90)+'" w:line="'+(options.compact?240:276)+'" w:lineRule="auto"/>'+(align?'<w:jc w:val="'+align+'"/>':"")+'</w:pPr>';
 return "<w:p>"+pPr+runs.map(r=>wordRun(r.text,options.bold?[...r.marks,"bold"]:r.marks,options.size??22,options.color)).join("")+"</w:p>";
}
function paragraph(text:string,options:ParagraphOptions={}):string{return wordParagraph([{text,marks:[]}],options);}
type BinaryPart={name:string;content:string|Uint8Array};
type WordFormat={bodySize?:number;width?:number;color?:string;compact?:boolean;keepNext?:boolean;logo?:boolean};
function richWordBody(content:RichDocument,startImageNo=0,format:WordFormat={}):{xml:string;parts:BinaryPart[];imageRels:string}{
 const doc=validateRichDocument(content),parts:BinaryPart[]=[],rels:string[]=[];let imageNo=startImageNo,number=0;
 const xml=doc.blocks.map(b=>{
  if(b.type==="text"){
   const prefix=b.style==="bullet"?"• ":b.style==="numbered"?(++number)+". ":"";
   if(b.style!=="numbered")number=0;
   const base=format.bodySize??22,size=b.style==="heading1"?base+10:b.style==="heading2"?base+6:b.style==="heading3"?base+2:base;
   return wordParagraph([...(prefix?[{text:prefix,marks:[] as RichMark[]}]:[]),...b.runs],{size,bold:b.style.startsWith("heading"),align:b.align,after:b.style.startsWith("heading")?120:format.compact?40:90,color:b.style.startsWith("heading")?format.color:undefined,compact:format.compact,keepNext:b.style.startsWith("heading")||format.keepNext});
  }
  number=0;
  if(b.type==="table"){
   const tableWidth=format.width??9300,width=Math.floor(tableWidth/b.rows[0].length);
   const grid=b.rows[0].map(()=>'<w:gridCol w:w="'+width+'"/>').join("");
   const rows=b.rows.map((row,i)=>'<w:tr>'+(b.header&&i===0?'<w:trPr><w:tblHeader/></w:trPr>':"")+row.map(cell=>'<w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/>'+(b.header&&i===0?'<w:shd w:fill="E9EDF3"/>':"")+'</w:tcPr>'+paragraph(cell,{bold:b.header&&i===0,after:30,size:format.bodySize,compact:format.compact})+'</w:tc>').join("")+'</w:tr>').join("");
   return '<w:tbl><w:tblPr><w:tblW w:w="'+tableWidth+'" w:type="dxa"/><w:tblBorders>'+["top","left","bottom","right","insideH","insideV"].map(side=>'<w:'+side+' w:val="single" w:sz="4" w:color="AAB3BE"/>').join("")+'</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'+grid+'</w:tblGrid>'+rows+'</w:tbl>'+paragraph("");
  }
  if(b.type==="equation"){
   const mathRun=(v:string)=>'<m:r><m:t xml:space="preserve">'+escapeDocumentXml(v)+'</m:t></m:r>';
   const formula=b.mode==="fraction"?'<m:f><m:num>'+mathRun(b.numerator)+'</m:num><m:den>'+mathRun(b.denominator)+'</m:den></m:f>':mathRun(b.expression);
   return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><m:oMath>'+formula+'</m:oMath></w:p>';
  }
  const n=++imageNo,relId="rIdImage"+n,filename="image"+n+".jpeg";
  parts.push({name:"word/media/"+filename,content:jpegBytes(b.data)});
  rels.push('<Relationship Id="'+relId+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/'+filename+'"/>');
  const scale=Math.min(9525,(format.logo?840000:Math.min(5500000,(format.width??9300)*635))/b.width,(format.logo?840000:4800000)/b.height),cx=Math.round(b.width*scale),cy=Math.round(b.height*scale);
  const desc=escapeDocumentXml(b.caption||"Document illustration");
  return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+n+'" name="Picture '+n+'" descr="'+desc+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="'+filename+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+relId+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'+(b.caption?paragraph(b.caption,{center:true,size:20}):"");
 }).join("");
 return {xml,parts,imageRels:rels.join("")};
}
function answerRule():string{
 return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="9CA3AF"/><w:between w:val="single" w:sz="4" w:space="1" w:color="9CA3AF"/></w:pBdr><w:spacing w:after="0" w:line="400" w:lineRule="atLeast"/></w:pPr><w:r><w:t xml:space="preserve"> </w:t></w:r></w:p>';
}
const PAGE_BREAK='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
function groupedWordBody(groups:ReturnType<typeof questionExportGroups>,layout:ExamLayout|undefined,accent:string,startImageNo=0){
 const parts:BinaryPart[]=[],xml:string[]=[],rels:string[]=[];
 const format:WordFormat=layout?{bodySize:layout.fontSize*2,width:examDimensions(layout).contentWidth,color:accent,compact:layout.template==="compact_print"}:{};
 for(const group of groups){
  if(group.pageBreakBefore)xml.push(PAGE_BREAK);
  group.parts.forEach((content,i)=>{
   const segment=richWordBody(content,startImageNo+parts.length,{...format,keepNext:!!layout&&group.kind==="question"&&i===0});
   parts.push(...segment.parts);xml.push(segment.xml);rels.push(segment.imageRels);
  });
  for(let i=0;i<group.answerLines;i++)xml.push(answerRule());
 }
 return {xml:xml.join(""),parts,imageRels:rels.join("")};
}
function candidateTable(layout:ExamLayout,width:number){
 const labels=candidateFields(layout);if(!labels.length)return "";
 const cell=(label:string)=>'<w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/></w:tcPr>'+paragraph(label+": ______________________________________________",{size:20,after:100})+'</w:tc>';
 const rows=labels.map(l=>'<w:tr>'+cell(l)+'</w:tr>').join("");
 return '<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/><w:tblBorders>'+["top","left","bottom","right","insideH"].map(side=>'<w:'+side+' w:val="single" w:sz="4" w:color="9CA3AF"/>').join("")+'</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="'+width+'"/></w:tblGrid>'+rows+'</w:tbl>'+paragraph("",{after:80});
}
function examWordHeader(source:DocumentExportContent,layout:ExamLayout,accent:string){
 const width=examDimensions(layout).contentWidth,classic=layout.template==="classic_formal",compact=layout.template==="compact_print",premium=layout.template==="letterhead_premium",colorful=premium&&!layout.inkSaving;
 const color=accent.slice(1),center=classic,logo=layout.showLogo?validatedExamLogo(source.examBranding?.logo):undefined;
 const image=logo?richWordBody({version:1,blocks:[{id:"school_logo",type:"image",...logo,caption:""}]},0,{logo:true}):undefined;
 const identity=[paragraph(source.school,{bold:true,size:compact?25:34,color,center,after:40}),...(source.branch?[paragraph(source.branch,{size:20,center,after:30})]:[]),...schoolDetailLines(source,layout).map(v=>paragraph(v,{size:18,center,after:30}))].join("");
 const top=image&&!center?'<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="1600"/><w:gridCol w:w="'+(width-1600)+'"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1600" w:type="dxa"/></w:tcPr>'+image.xml+'</w:tc><w:tc><w:tcPr><w:tcW w:w="'+(width-1600)+'" w:type="dxa"/></w:tcPr>'+identity+'</w:tc></w:tr></w:tbl>':(image?.xml??"")+identity;
 const title=paragraph(source.title,{center:classic||premium,bold:true,size:compact?27:32,color:colorful?"FFFFFF":color,fill:colorful?color:undefined,border:colorful?undefined:color,after:120,keepNext:true});
 const context=[source.documentType,[source.className,source.subjectName,source.period].filter(Boolean).join(" · "),paperMetadata(source,layout).join(" · ")].filter(Boolean).map(v=>paragraph(v,{center:classic||premium,size:20,after:50})).join("");
 const candidate=source.questionAudience==="key"?paragraph("CONFIDENTIAL · TEACHER COPY",{bold:true,center:true,color,after:100}):candidateTable(layout,width);
 return {xml:top+title+context+candidate,parts:image?.parts??[],imageRels:image?.imageRels??""};
}
export function buildDocumentDocx(source:DocumentExportContent):ArrayBuffer{
 const layout=paperLayout(source),accent=layout?examAccent(layout,source.examBranding?.primaryColor):"#25364C";
 const premium=layout?examWordHeader(source,layout,accent):undefined;
 const header=premium?.xml??([source.school,source.branch].filter(Boolean).map((v,i)=>paragraph(v,{bold:i===0,size:i===0?28:22,center:true,after:45})).join("")+
 paragraph(source.title,{bold:true,size:30,center:true,after:140})+
 [source.documentType,[source.className,source.subjectName,source.period].filter(Boolean).join(" · ")].filter(Boolean).map(v=>paragraph(v,{center:true,size:20,after:90})).join(""));
 const groups=source.lessonPlan?lessonExportParts(validateLessonPlan(source.lessonPlan)):source.questionSet?questionExportGroups(source.questionSet,source.questionAudience):undefined;
 const rich=groups?groupedWordBody(groups,layout,accent.slice(1),premium?.parts.length??0):source.richContent?richWordBody(source.richContent,premium?.parts.length??0,layout?{bodySize:layout.fontSize*2,width:examDimensions(layout).contentWidth,color:accent.slice(1)}:{}):undefined;
 const body=rich?.xml??source.body.replace(/\r\n?/g,"\n").split("\n").map(v=>paragraph(v)).join("");
 const resource=source.url?paragraph("Resource: "+source.url,{size:20}):"";
 const dimensions=layout?examDimensions(layout):{width:11906,height:16838,margin:1134};
 const footer=!!layout?.pageNumbers;
 const namespaces=' xmlns:w="'+mainNamespace+'" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
 const word=declaration+'<w:document'+namespaces+'><w:body>'+header+body+resource+
 '<w:sectPr>'+(footer?'<w:footerReference w:type="default" r:id="rIdFooter"/>':"")+'<w:pgSz w:w="'+dimensions.width+'" w:h="'+dimensions.height+'"/><w:pgMar w:top="'+dimensions.margin+'" w:right="'+dimensions.margin+'" w:bottom="'+dimensions.margin+'" w:left="'+dimensions.margin+'" w:header="480" w:footer="480" w:gutter="0"/></w:sectPr></w:body></w:document>';
 const images=[...(premium?.parts??[]),...(rich?.parts??[])];
 const types=declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+(images.length?'<Default Extension="jpeg" ContentType="image/jpeg"/>':"")+'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'+(footer?'<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>':"")+'</Types>';
 const relationships=declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
 const parts:BinaryPart[]=[{name:"[Content_Types].xml",content:types},{name:"_rels/.rels",content:relationships},{name:"word/document.xml",content:word}];
 if(images.length||footer)parts.push({name:"word/_rels/document.xml.rels",content:declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+(premium?.imageRels??"")+(rich?.imageRels??"")+(footer?'<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>':"")+'</Relationships>'},...images);
 if(footer)parts.push({name:"word/footer1.xml",content:declaration+'<w:ftr xmlns:w="'+mainNamespace+'"><w:p><w:pPr><w:jc w:val="center"/></w:pPr>'+wordRun("Page ",[],18)+'<w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple>'+wordRun(" of ",[],18)+'<w:fldSimple w:instr="NUMPAGES"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>'});
 return storedZip(parts);
}
function downloadBlob(blob:Blob,filename:string){
 const url=URL.createObjectURL(blob),link=document.createElement("a");
 link.href=url;link.download=filename;link.style.display="none";
 document.body.appendChild(link);
 try{link.click();}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
export function downloadWordDocument(source:DocumentExportContent){
 downloadBlob(new Blob([buildDocumentDocx(source)],{type:WORD_MIME}),documentFileName(source.title,"docx"));
}
export function downloadTextDocument(source:DocumentExportContent){
 // BOM lets older Windows editors identify UTF-8, including Ghanaian letters.
 downloadBlob(new Blob(["\ufeff",documentPlainText(source)],{type:"text/plain;charset=utf-8"}),documentFileName(source.title,"txt"));
}
export function openDocumentPrint(source:DocumentExportContent,autoPrint=true){
 const layout=paperLayout(source),dimensions=layout?examDimensions(layout):undefined;
 const content=source.lessonPlan?lessonExportParts(validateLessonPlan(source.lessonPlan)):source.questionSet?questionExportGroups(source.questionSet,source.questionAudience):source.richContent?[{kind:"intro",parts:[validateRichDocument(source.richContent)],pageBreakBefore:false,answerLines:0}]:null;
 const preview=window.open("","_blank");
 if(!preview)throw Error("Allow the document preview to open, then try Print / PDF again.");
 preview.opener=null;
 const doc=preview.document;
 // Only trusted static CSS and text nodes. No document content is interpreted as HTML.
 doc.title=documentFileName(source.title,"pdf").replace(/\.pdf$/,"");
 const style=doc.createElement("style");
 style.textContent=`
 @page{size:${layout?.paperSize??"A4"};margin:${dimensions?.marginMm??18}mm;${layout?.pageNumbers?'@bottom-center{content:"Page " counter(page) " of " counter(pages);font:9pt Arial,sans-serif;color:#555}':""}}
 *{box-sizing:border-box}body{margin:0;color:#111827;background:#edf0f4;font-family:Arial,"Noto Sans","DejaVu Sans",sans-serif}
 .toolbar{position:sticky;top:0;background:#fff;border-bottom:1px solid #d8dee7;padding:10px;display:flex;align-items:center;justify-content:flex-end;gap:8px}
 button{font:inherit;border:1px solid #c7cdd6;border-radius:7px;background:#fff;padding:9px 13px;cursor:pointer}
 button.primary{background:#18243a;color:white;border-color:#18243a}
 main{width:min(${layout?.paperSize==="Letter"?"216mm":"210mm"},100%);min-height:${layout?.paperSize==="Letter"?"279mm":"297mm"};margin:12px auto;background:#fff;padding:${dimensions?.marginMm??18}mm;box-shadow:0 2px 12px #0002}
 header{text-align:center;border-bottom:1px solid #9ca3af;padding-bottom:12px;margin-bottom:18px}
 h1{font-size:18pt;line-height:1.25;margin:7px 0;overflow-wrap:anywhere}
 .school{font-size:16pt;font-weight:700;margin:0 0 4px;overflow-wrap:anywhere}
 .context{font-size:10.5pt;margin:5px 0;overflow-wrap:anywhere}
 .body{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11pt;line-height:1.5}
 .rich-print-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;margin:0 0 6pt;font-size:11pt}
 h2.rich-print-text{font-size:16pt}h3.rich-print-text{font-size:14pt}h4.rich-print-text{font-size:12pt}
 .rich-print-table{border-collapse:collapse;table-layout:fixed;width:100%;margin:6pt 0;font-size:10pt}.rich-print-table th,.rich-print-table td{border:1px solid #aab3be;padding:5pt;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left}.rich-print-table th{background:#e9edf3}
 .rich-print-math{text-align:center;margin:8pt 0;font-family:"Cambria Math",Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;break-inside:avoid}
 .rich-print-fraction{display:inline-flex;flex-direction:column;max-width:100%;text-align:center}.rich-print-fraction span{padding:1pt 5pt}.rich-print-fraction span:first-child{border-bottom:1px solid currentColor}
 .rich-print-image{text-align:center;margin:8pt 0;break-inside:avoid}.rich-print-image img{display:block;max-width:100%;max-height:150mm;width:auto;height:auto;margin:auto}.rich-print-image figcaption{font-size:10pt}
 .exam-paper{--accent:${layout?examAccent(layout,source.examBranding?.primaryColor):"#25364C"};--body-size:${layout?.fontSize??11}pt}.exam-paper .rich-print-text{font-size:var(--body-size)}.exam-paper h2.rich-print-text{font-size:calc(var(--body-size) + 3pt);color:var(--accent);break-after:avoid}.exam-paper h3.rich-print-text,.exam-paper h4.rich-print-text{font-size:calc(var(--body-size) + 1pt);break-after:avoid}
 .exam-paper header{border-bottom:0;padding-bottom:0}.exam-paper .exam-heading{display:flex;gap:10pt;align-items:center;justify-content:flex-start}.exam-paper.classic_formal .exam-heading{flex-direction:column;text-align:center}.exam-paper .exam-school{font-size:19pt;color:var(--accent);font-weight:800;margin:0 0 3pt}.exam-paper .exam-details{font-size:9pt;margin:3pt 0}.exam-paper .exam-logo{width:20mm;height:20mm;object-fit:contain;flex-shrink:0}.exam-paper .exam-heading>div{min-width:0}.exam-paper.modern_clean header,.exam-paper.compact_print header,.exam-paper.letterhead_premium header{text-align:left}
 .exam-paper h1{color:var(--accent);border-bottom:2px solid var(--accent);padding:6pt 0 8pt;margin:7pt 0}.exam-paper.letterhead_premium h1{text-align:center}.exam-paper.letterhead_premium.colour h1{background:var(--accent);color:#fff;padding:8pt;border:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.exam-paper.letterhead_premium .context{text-align:center}
 .exam-paper.compact_print .exam-school{font-size:14pt}.exam-paper.compact_print .exam-logo{width:14mm;height:14mm}.exam-paper.compact_print .rich-print-text{line-height:1.25;margin-bottom:3pt}
 .exam-candidates{display:grid;gap:7pt;border:1px solid #9ca3af;padding:8pt;margin:8pt 0 12pt;font-size:10pt;text-align:left}.exam-candidates div{display:flex;gap:8pt;align-items:baseline}.exam-candidates span:last-child{flex:1;border-bottom:1px solid #555;min-height:12pt}
 .exam-confidential{font-size:10pt;font-weight:800;text-align:center;color:var(--accent);border:1px solid var(--accent);padding:5pt;margin:8pt 0}
 .exam-answer-line{height:7mm;border-bottom:1px solid #9ca3af;break-inside:avoid}.exam-group{margin-bottom:5pt}.exam-group.question>.rich-print-text:first-child{break-after:avoid}.exam-break{break-before:page;page-break-before:always}
 .resource{font-size:10pt;overflow-wrap:anywhere;white-space:pre-wrap}
 @media(max-width:600px){main{padding:9mm;min-height:0;margin:0}.toolbar{flex-wrap:wrap}}
 @media print{body{background:#fff;color:#000}.toolbar{display:none}main{width:auto;min-height:0;margin:0;padding:0;box-shadow:none}header{break-inside:avoid}.rich-print-table thead{display:table-header-group}.rich-print-table tr{break-inside:avoid}.rich-print-table{break-inside:auto}}
 `;
 doc.head.appendChild(style);
 const toolbar=doc.createElement("div");toolbar.className="toolbar";
 const print=doc.createElement("button");print.type="button";print.className="primary";print.textContent="Print / Save as PDF";print.onclick=()=>preview.print();
 const close=doc.createElement("button");close.type="button";close.textContent="Close";close.onclick=()=>preview.close();
 toolbar.append(print,close);
 const sheet=doc.createElement("main"),head=doc.createElement("header");
 const add=(parent:HTMLElement,tag:string,text:string,className="")=>{const el=doc.createElement(tag);el.textContent=text;if(className)el.className=className;parent.appendChild(el);};
 if(layout){
  sheet.className="exam-paper "+layout.template+(layout.inkSaving?"":" colour");
  const heading=doc.createElement("div");heading.className="exam-heading";
  const logo=layout.showLogo?validatedExamLogo(source.examBranding?.logo):undefined;
  if(logo){const img=doc.createElement("img");img.className="exam-logo";img.src=logo.data;img.alt="School logo";heading.appendChild(img);}
  const identity=doc.createElement("div");if(source.school)add(identity,"p",source.school,"exam-school");
  if(source.branch)add(identity,"p",source.branch,"exam-details");
  schoolDetailLines(source,layout).forEach(v=>add(identity,"p",v,"exam-details"));heading.appendChild(identity);head.appendChild(heading);
 }else{
  if(source.school)add(head,"p",source.school,"school");
  if(source.branch)add(head,"p",source.branch,"context");
 }
 add(head,"h1",source.title);
 if(source.documentType)add(head,"p",source.documentType,"context");
 const context=[source.className,source.subjectName,source.period].filter(Boolean).join(" · ");
 if(context)add(head,"p",context,"context");
 if(layout){
  const details=paperMetadata(source,layout).join(" · ");if(details)add(head,"p",details,"context");
  if(source.questionAudience==="key")add(head,"p","CONFIDENTIAL · TEACHER COPY","exam-confidential");
  else if(candidateFields(layout).length){
   const candidate=doc.createElement("div");candidate.className="exam-candidates";
   for(const v of candidateFields(layout)){const row=doc.createElement("div");add(row,"span",v+":");add(row,"span","");candidate.appendChild(row);}head.appendChild(candidate);
  }
 }
 sheet.appendChild(head);
 if(content){
  for(const group of content){
   const target=doc.createElement("section");target.className="exam-group "+group.kind+(group.pageBreakBefore?" exam-break":"");
   for(const rich of group.parts){let number=0;
  for(const block of rich.blocks){
   if(block.type==="text"){
    const p=doc.createElement(block.style==="heading1"?"h2":block.style==="heading2"?"h3":block.style==="heading3"?"h4":"p");p.className="rich-print-text";p.style.textAlign=block.align;
    if(block.style==="bullet")p.appendChild(doc.createTextNode("• "));
    else if(block.style==="numbered")p.appendChild(doc.createTextNode((++number)+". "));
    if(block.style!=="numbered")number=0;
    for(const run of block.runs){
     const span=doc.createElement("span");span.textContent=run.text;
     if(run.marks.includes("bold"))span.style.fontWeight="bold";
     if(run.marks.includes("italic"))span.style.fontStyle="italic";
     span.style.textDecoration=[run.marks.includes("underline")?"underline":"",run.marks.includes("strike")?"line-through":""].filter(Boolean).join(" ");
     if(run.marks.includes("sup")||run.marks.includes("sub")){span.style.verticalAlign=run.marks.includes("sup")?"super":"sub";span.style.fontSize=".75em";}
     p.appendChild(span);
    }
    if(!p.textContent)p.appendChild(doc.createElement("br"));target.appendChild(p);continue;
   }
   number=0;
   if(block.type==="table"){
    const table=doc.createElement("table");table.className="rich-print-table";
    const thead=block.header?doc.createElement("thead"):undefined,tbody=doc.createElement("tbody");
    block.rows.forEach((row,i)=>{const tr=doc.createElement("tr");row.forEach(cell=>{const td=doc.createElement(block.header&&i===0?"th":"td");td.textContent=cell;tr.appendChild(td);});if(thead&&i===0)thead.appendChild(tr);else tbody.appendChild(tr);});
    if(thead)table.appendChild(thead);table.appendChild(tbody);target.appendChild(table);continue;
   }
   if(block.type==="equation"){
    const p=doc.createElement("div");p.className="rich-print-math";
    if(block.mode==="fraction"){const fraction=doc.createElement("span");fraction.className="rich-print-fraction";add(fraction,"span",block.numerator);add(fraction,"span",block.denominator);p.appendChild(fraction);}
    else p.textContent=block.expression;
    target.appendChild(p);continue;
   }
   const figure=doc.createElement("figure");figure.className="rich-print-image";const img=doc.createElement("img");img.src=block.data;img.alt=block.caption||"Document illustration";img.width=block.width;img.height=block.height;figure.appendChild(img);
   if(block.caption)add(figure,"figcaption",block.caption);target.appendChild(figure);
  }
   }
   for(let i=0;i<group.answerLines;i++)add(target,"div","","exam-answer-line");
   sheet.appendChild(target);
  }
 }else add(sheet,"div",source.body,"body");
 if(source.url)add(sheet,"p","Resource: "+source.url,"resource");
 doc.body.replaceChildren(toolbar,sheet);
 preview.focus();
 // Preview remains usable if the browser suppresses an automatic print dialog.
 const images=Array.from(doc.querySelectorAll("img"));
 const printWhenReady=()=>{if(!preview.closed)try{preview.print();}catch{/* Use the visible Print / Save as PDF button. */}};
 if(autoPrint){
  // Some older/mobile engines have no decode() and a damaged image can
  // otherwise block printing indefinitely. A bounded wait keeps the preview useful.
  let timer:ReturnType<typeof setTimeout>|undefined;
  const pending=Promise.all([...(doc.fonts?.ready?[doc.fonts.ready.catch(()=>{})]:[]),...images.map(img=>typeof img.decode==="function"?Promise.resolve().then(()=>img.decode()).catch(()=>{}):Promise.resolve())]);
  const timeout=new Promise<void>(resolve=>{timer=setTimeout(resolve,2500);});
  void Promise.race([pending,timeout]).then(()=>{if(timer!==undefined)clearTimeout(timer);if(!preview.closed)printWhenReady();});
 }
}
