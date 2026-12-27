import {sectionFits,sectionWidths,optionColumns,type SectionLayout} from "./question-layout";
import {artworkSize,type ExamArtwork} from "./exam-publication-render";
import {makePaginatedPrint,PAGINATED_PRINT_CSS} from "./paginated-print";
import {legacyPageLayout,validatePageLayout,pageDimensions,columnsFit,DEFAULT_NUMBERING,type PageLayout,type ColumnCount} from "./page-layout";
import { TEST_TYPES } from "./document-model";
import { materialSummary, type MaterialInfo } from "./material-model";
import { lessonExportParts, lessonPlanPlainText, validateLessonPlan, type LessonPlan } from "./lesson-plan";
import {DEFAULT_EXAM_LAYOUT,candidateFields,examAccent,examDimensions,formatExamDate,validateExamLayout,type ExamLayout} from "./exam-layout";
import {examWatermark,validatedExamLogo,type ExamBranding} from "./exam-branding";
import { questionExportGroups, questionExportParts, type QuestionSet, type QuestionAudience } from "./question-set";
import {mathOfficeXml,createMathElement} from "./math-render";
import {drawingPaths,drawingSvgDataUrl,imageLayoutDataUrl,imageDisplayDimensions} from "./drawing-render";
import { type DrawingObject,type RichDrawingBlock,jpegBytes, richPlainText, validateRichDocument, type RichDocument, type RichMark, type RichRun, type RichRunFormat, type RichParagraphFormat, type RichLayoutBreak } from "./rich-document";
/** Offline, dependency-free basic document exports.
 * Word is a real OOXML document in a ZIP container, not an HTML file renamed
 * .docx. Print/PDF uses the browser's native print engine for Unicode fonts.
 * Structured formatting, editable tables/equations and embedded images; premium templates follow.
 */
export type DocumentExportContent={
 documentId?:string;title:string;body:string;school:string;branch:string;className:string;subjectName:string;
 period:string;documentType:string;url?:string;richContent?:RichDocument;questionSet?:QuestionSet;questionAudience?:QuestionAudience;lessonPlan?:LessonPlan;materialInfo?:MaterialInfo;examBranding?:ExamBranding;pageLayout?:PageLayout;publicationArtwork?:ExamArtwork;footerArtwork?:ExamArtwork;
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
function firstPageHeading(source:DocumentExportContent){
 if(source.publicationArtwork)return false;
 return !!(source.questionSet||source.lessonPlan||source.materialInfo)||source.pageLayout?.firstPageHeading!==false;
}
function paperLayout(source:DocumentExportContent):ExamLayout|undefined{
 // Explicit freeform page settings do not turn a blank sheet into an exam form.
 if(!source.questionSet&&!source.lessonPlan&&!source.materialInfo&&source.pageLayout?.firstPageHeading!==undefined)return undefined;
 if(source.lessonPlan||source.documentType==="Lesson Note"||source.documentType==="Learning Material"||source.documentType==="Handover Register"||source.documentType==="Question collection")return {...DEFAULT_EXAM_LAYOUT,template:"modern_clean",showCandidateName:false,showCandidateNumber:false,showCandidateClass:false,showContact:true};
 if(source.questionSet?.layout)return validateExamLayout(source.questionSet.layout);
 if(TEST_TYPES.some(type=>type===source.documentType))return {...DEFAULT_EXAM_LAYOUT};
 return undefined;
}
export function effectivePageLayout(source:DocumentExportContent):PageLayout{
 return source.pageLayout?validatePageLayout(source.pageLayout):legacyPageLayout(paperLayout(source));
}
function activePageLayout(source:DocumentExportContent){
 const breaks=[source.richContent,...(source.questionSet?.sections.flatMap(s=>s.questions.map(q=>q.prompt))??[]),...(source.lessonPlan?.sections.map(s=>s.content)??[])].flatMap(d=>d?.blocks.filter((b):b is RichLayoutBreak=>b.type==="layout_break")??[]);
 const page=effectivePageLayout(source);
 if(source.questionSet?.sections.some(s=>s.bodyLayout&&!sectionFits(pageDimensions(page).contentMm,s.bodyLayout)))throw Error("A question section is too narrow for this paper.");
 if(breaks.some(b=>b.kind==="section"&&!columnsFit(page,b.columns)))throw Error("A section has columns too narrow for this paper.");
 return page;
}
function runningHeader(source:DocumentExportContent,layout:PageLayout){
 const prefix=source.questionAudience==="key"?"CONFIDENTIAL · TEACHER COPY":"";
 return [prefix,source.school,source.branch,layout.header==="school_title"?source.title:""].filter(Boolean).join(" · ").replace(/[\u0000-\u001f\u007f]/g," ").slice(0,160);
}
function paperMetadata(source:DocumentExportContent,layout:ExamLayout){
 return [...materialSummary(source.materialInfo),layout.paperCode.trim()?"Paper: "+layout.paperCode.trim():"",layout.date?"Date: "+formatExamDate(layout.date):""].filter(Boolean);
}
function schoolDetailLines(source:DocumentExportContent,layout:ExamLayout){
 return [layout.showMotto?source.examBranding?.motto:"",layout.showContact?source.examBranding?.contact:""].filter((v):v is string=>!!v);
}
export function documentPlainText(source:DocumentExportContent):string{
 const layout=paperLayout(source);
 return [...(source.publicationArtwork?[...source.publicationArtwork.text,""]:[]),...(firstPageHeading(source)?[...documentHeaderLines(source),...(layout?schoolDetailLines(source,layout):[]),source.title,...(layout?[...paperMetadata(source,layout),...(source.questionAudience==="key"?[]:candidateFields(layout).map(v=>v+": __________________________"))]:[]),""]:[]),source.lessonPlan?lessonPlanPlainText(validateLessonPlan(source.lessonPlan)):source.questionSet?questionExportParts(source.questionSet,source.questionAudience).map(richPlainText).join("\n"):source.richContent?richPlainText(validateRichDocument(source.richContent)):source.body,...(source.url?["","Resource: "+source.url]:[])].join("\n");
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
type ParagraphOptions={bold?:boolean;size?:number;center?:boolean;after?:number;align?:string;color?:string;fill?:string;border?:string;keepNext?:boolean;compact?:boolean;paragraph?:RichParagraphFormat;numId?:number};
function wordRun(text:string,marks:readonly RichMark[]=[],size=22,color?:string,format?:RichRunFormat):string{
 const font=escapeDocumentXml(format?.font??"Arial"),halfPoints=format?.size!==undefined?Math.round(format.size*2):size;
 const ink=format?.color?.slice(1)??color;
 const props='<w:rPr><w:rFonts w:ascii="'+font+'" w:hAnsi="'+font+'" w:eastAsia="'+font+'" w:cs="'+font+'"/>'+
 (marks.includes("bold")?"<w:b/>":"")+(marks.includes("italic")?"<w:i/>":"")+(marks.includes("strike")?"<w:strike/>":"")+
 (ink?'<w:color w:val="'+ink+'"/>':"")+
 '<w:sz w:val="'+halfPoints+'"/><w:szCs w:val="'+halfPoints+'"/>'+(marks.includes("underline")?'<w:u w:val="single"/>':"")+
 (format?.highlight?'<w:shd w:val="clear" w:color="auto" w:fill="'+format.highlight.slice(1)+'"/>':"")+
 (marks.includes("sup")?'<w:vertAlign w:val="superscript"/>':marks.includes("sub")?'<w:vertAlign w:val="subscript"/>':"")+'</w:rPr>';
 const content=text.replace(/\r\n?/g,"\n").split(/(\t|\n)/).map(v=>v==="\t"?"<w:tab/>":v==="\n"?"<w:br/>":'<w:t xml:space="preserve">'+escapeDocumentXml(v)+"</w:t>").join("");
 return "<w:r>"+props+content+"</w:r>";
}
function wordParagraph(runs:readonly RichRun[],options:ParagraphOptions={}):string{
 const align=options.center?"center":options.align==="justify"?"both":options.align;
 const f=options.paragraph,indent=!!options.numId||f?.indent!==undefined||f?.firstLine!==undefined;
 const pPr='<w:pPr>'+(options.keepNext?'<w:keepNext/>':"")+(options.numId?'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="'+options.numId+'"/></w:numPr>':"")+(options.border?'<w:pBdr><w:bottom w:val="single" w:sz="10" w:space="4" w:color="'+options.border+'"/></w:pBdr>':"")+(options.fill?'<w:shd w:fill="'+options.fill+'"/>':"")+(options.numId?'<w:tabs><w:tab w:val="num" w:pos="'+((f?.indent??0)*20+360)+'"/></w:tabs>':"")+'<w:spacing'+(f?.before!==undefined?' w:before="'+f.before*20+'"':"")+' w:after="'+(f?.after!==undefined?f.after*20:options.after??90)+'" w:line="'+(f?.line!==undefined?Math.round(f.line*240):options.compact?240:276)+'" w:lineRule="auto"/>'+(indent?'<w:ind w:left="'+((f?.indent??0)*20+(options.numId?360:0))+'"'+(options.numId?' w:hanging="360"':f?.firstLine!==undefined?' w:firstLine="'+f.firstLine*20+'"':"")+'/>':"")+(align?'<w:jc w:val="'+align+'"/>':"")+'</w:pPr>';
 return "<w:p>"+pPr+runs.map(r=>wordRun(r.text,options.bold?[...r.marks,"bold"]:r.marks,options.size??22,options.color,r.format)).join("")+"</w:p>";
}
function paragraph(text:string,options:ParagraphOptions={}):string{return wordParagraph([{text,marks:[]}],options);}
type BinaryPart={name:string;content:string|Uint8Array};
type WordLists={next:number;instances:{id:number;kind:"bullet"|"numbered"}[]};
function wordNumbering(lists:WordLists):string{
 const abstract=(id:number,kind:"bullet"|"numbered")=>'<w:abstractNum w:abstractNumId="'+id+'"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="'+(kind==="bullet"?"bullet":"decimal")+'"/><w:lvlText w:val="'+(kind==="bullet"?"•":"%1.")+'"/><w:lvlJc w:val="left"/><w:pPr><w:tabs><w:tab w:val="num" w:pos="360"/></w:tabs><w:ind w:left="360" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>';
 return declaration+'<w:numbering xmlns:w="'+mainNamespace+'">'+abstract(1,"bullet")+abstract(2,"numbered")+lists.instances.map(n=>'<w:num w:numId="'+n.id+'"><w:abstractNumId w:val="'+(n.kind==="bullet"?1:2)+'"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>').join("")+'</w:numbering>';
}
type WordFormat={flow?:WordPageFlow;drawingIds?:{next:number};lists?:WordLists;bodySize?:number;width?:number;color?:string;compact?:boolean;keepNext?:boolean;logo?:boolean};
function wordDrawingShape(o:DrawingObject,index:number,scale:number,addImage:(data:string)=>{n:number;relId:string;filename:string}):string{
 const u=9525,x=o.x*u,y=o.y*u,w=o.width*u,h=o.height*u;
 const xfrm='<a:xfrm'+(o.rotation?' rot="'+o.rotation*60000+'"':"")+'><a:off x="'+x+'" y="'+y+'"/><a:ext cx="'+w+'" cy="'+h+'"/></a:xfrm>';
 if(o.kind==="image"){
  const {n,relId,filename}=addImage(o.data);
  return '<pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="'+filename+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+relId+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr>'+xfrm+'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>';
 }
 const linear=o.kind==="line"||o.kind==="arrow"||o.kind==="pen";
 const geom=linear?'<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="1000" h="1000" fill="none">'+drawingPaths(o).map(path=>path.map((p,i)=>'<a:'+(i?'lnTo':'moveTo')+'><a:pt x="'+Math.round(p.x)+'" y="'+Math.round(p.y)+'"/></a:'+(i?'lnTo':'moveTo')+'>').join("")).join("")+'</a:path></a:pathLst></a:custGeom>':'<a:prstGeom prst="'+(o.kind==="text"?"rect":o.kind)+'"><a:avLst/></a:prstGeom>';
 const fill=(v:string)=>v==="none"?'<a:noFill/>':'<a:solidFill><a:srgbClr val="'+v.slice(1)+'"/></a:solidFill>';
 const label=o.kind==="text"?'<wps:txbx><w:txbxContent>'+o.text.split(/\r?\n/).map(line=>paragraph(line,{size:Math.max(2,Math.round(o.fontSize*1.5*scale/9525)),bold:o.bold,color:o.stroke==="none"?"FFFFFF":o.stroke.slice(1),after:0,compact:true})).join("")+'</w:txbxContent></wps:txbx>':"";
 return '<wps:wsp><wps:cNvPr id="'+index+'" name="Drawing object '+index+'"/><wps:cNvSpPr'+(o.kind==="text"?' txBox="1"':"")+'/><wps:spPr>'+xfrm+geom+fill(linear?"none":o.fill)+'<a:ln w="'+o.strokeWidth*u+'" cap="rnd">'+fill(o.kind==="text"||o.strokeWidth===0?"none":o.stroke)+'<a:round/></a:ln></wps:spPr>'+label+'<wps:bodyPr lIns="28575" rIns="0" tIns="28575" bIns="0" wrap="none" anchor="t"/></wps:wsp>';
}
function wordDrawingGroup(b:RichDrawingBlock,id:number,format:WordFormat,addImage:(data:string)=>{n:number;relId:string;filename:string}):string{
 const scale=Math.min(9525,(format.width??9300)*635/b.width,Math.min(5400000,Math.max(720000,(format.flow?.height()??13000)*635-540000))/b.height),cx=Math.round(b.width*scale),cy=Math.round(b.height*scale),w=b.width*9525,h=b.height*9525;
 const group='<wpg:wgp><wpg:cNvGrpSpPr/><wpg:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/><a:chOff x="0" y="0"/><a:chExt cx="'+w+'" cy="'+h+'"/></a:xfrm></wpg:grpSpPr>'+b.objects.map((o,i)=>wordDrawingShape(o,id*1000+i+100,scale,addImage)).join("")+'</wpg:wgp>';
 return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+id+'" name="Drawing '+id+'" descr="'+escapeDocumentXml(b.caption||"Editable drawing")+'"/><a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup">'+group+'</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'+(b.caption?paragraph(b.caption,{center:true,size:20}):"");
}
function richWordBody(content:RichDocument,startImageNo=0,format:WordFormat={}):{xml:string;parts:BinaryPart[];imageRels:string}{
 const doc=validateRichDocument(content),parts:BinaryPart[]=[],rels:string[]=[];let imageNo=startImageNo,numId:number|undefined,listKind:string|undefined;
 const drawingIds=format.drawingIds??{next:startImageNo};
 const addImage=(data:string)=>{const n=++imageNo,relId="rIdImage"+n,filename="image"+n+".jpeg";parts.push({name:"word/media/"+filename,content:jpegBytes(data)});rels.push('<Relationship Id="'+relId+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/'+filename+'"/>');return {n,relId,filename};};
 const xml=doc.blocks.map(b=>{
  if(b.type==="text"){
   const kind=b.style==="bullet"||b.style==="numbered"?b.style:undefined;
   if(kind&&format.lists&&kind!==listKind){numId=++format.lists.next;format.lists.instances.push({id:numId,kind});}
   if(!kind)numId=undefined;
   listKind=kind;
   const base=format.bodySize??22,size=b.style==="heading1"?base+10:b.style==="heading2"?base+6:b.style==="heading3"?base+2:base;
   return wordParagraph(b.runs,{size,bold:b.style.startsWith("heading"),align:b.align,after:b.style.startsWith("heading")?120:format.compact?40:90,color:b.style.startsWith("heading")?format.color:undefined,compact:format.compact,keepNext:b.style.startsWith("heading")||format.keepNext,paragraph:b.paragraph,numId});
  }
  numId=undefined;listKind=undefined;
  if(b.type==="layout_break")return format.flow?.breakFor(b)??PAGE_BREAK;
  const currentWidth=format.flow?.width()??format.width;
  if(b.type==="table"){
   const tableWidth=currentWidth??9300,count=b.rows[0].length;
   const widths=b.rows[0].map((_,i)=>Math.floor(tableWidth/count)+(i<tableWidth%count?1:0));
   const grid=widths.map(width=>'<w:gridCol w:w="'+width+'"/>').join("");
   const rows=b.rows.map((row,i)=>'<w:tr><w:trPr><w:trHeight w:val="400" w:hRule="atLeast"/>'+(b.header&&i===0?'<w:tblHeader/>':"")+'</w:trPr>'+row.map((cell,j)=>'<w:tc><w:tcPr><w:tcW w:w="'+widths[j]+'" w:type="dxa"/>'+(b.header&&i===0?'<w:shd w:fill="E9EDF3"/>':"")+'<w:vAlign w:val="top"/></w:tcPr>'+paragraph(cell,{bold:b.header&&i===0,after:30,size:format.bodySize,compact:format.compact})+'</w:tc>').join("")+'</w:tr>').join("");
   return '<w:tbl><w:tblPr><w:tblW w:w="'+tableWidth+'" w:type="dxa"/><w:tblBorders>'+["top","left","bottom","right","insideH","insideV"].map(side=>'<w:'+side+' w:val="single" w:sz="4" w:color="AAB3BE"/>').join("")+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>'+["top","left","bottom","right"].map(side=>'<w:'+side+' w:w="70" w:type="dxa"/>').join("")+'</w:tblCellMar></w:tblPr><w:tblGrid>'+grid+'</w:tblGrid>'+rows+'</w:tbl>'+paragraph("");
  }
  if(b.type==="equation"){
   const mathRun=(v:string)=>'<m:r><m:t xml:space="preserve">'+escapeDocumentXml(v)+'</m:t></m:r>';
   const formula=b.mode==="fraction"?'<m:f><m:num>'+mathRun(b.numerator)+'</m:num><m:den>'+mathRun(b.denominator)+'</m:den></m:f>':mathRun(b.expression);
   return '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><m:oMath>'+formula+'</m:oMath></w:p>';
  }
  if(b.type==="math")return '<w:p><w:pPr><w:spacing w:after="80"/><w:jc w:val="center"/></w:pPr><m:oMath>'+mathOfficeXml(b.formula,escapeDocumentXml)+'</m:oMath></w:p>';
  if(b.type==="drawing")return wordDrawingGroup(b,++drawingIds.next,{...format,width:currentWidth},addImage);
  const {n,relId,filename}=addImage(b.data),docId=++drawingIds.next;
  const display=imageDisplayDimensions(b),widthLimit=format.logo?840000:(currentWidth??9300)*635;
  const scale=Math.min(b.layout?Infinity:9525,widthLimit*(b.layout?.widthPercent??100)/100/display.width,(format.logo?840000:Math.min(5400000,Math.max(720000,(format.flow?.height()??13000)*635-540000)))/display.height),cx=Math.round(display.width*scale),cy=Math.round(display.height*scale);
  const iw=Math.round(b.width*scale),ih=Math.round(b.height*scale),rotation=b.layout?.rotation??0,align=b.layout?.align??"center";
  const desc=escapeDocumentXml(b.caption||"Document illustration");
  return '<w:p><w:pPr><w:jc w:val="'+align+'"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+docId+'" name="Picture '+n+'" descr="'+desc+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="'+filename+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="'+relId+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm'+(rotation?' rot="'+rotation*60000+'"':"")+'><a:off x="'+Math.round((cx-iw)/2)+'" y="'+Math.round((cy-ih)/2)+'"/><a:ext cx="'+iw+'" cy="'+ih+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'+(b.caption?paragraph(b.caption,{center:true,size:20}):"");
 }).join("");
 return {xml,parts,imageRels:rels.join("")};
}
function answerRule():string{
 return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="9CA3AF"/><w:between w:val="single" w:sz="4" w:space="1" w:color="9CA3AF"/></w:pBdr><w:spacing w:after="0" w:line="400" w:lineRule="atLeast"/></w:pPr><w:r><w:t xml:space="preserve"> </w:t></w:r></w:p>';
}
const PAGE_BREAK='<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
const COLUMN_BREAK='<w:p><w:r><w:br w:type="column"/></w:r></w:p>';
type WordPageFlow={width:()=>number;height:()=>number;section:(columns:ColumnCount,start:"continuous"|"next_page",style?:SectionLayout)=>string;breakFor:(b:RichLayoutBreak)=>string;finish:()=>string};
function wordPageFlow(layout:PageLayout,header:boolean,footer:boolean,excludeCover=false):WordPageFlow{
 const d=pageDimensions(layout);let sequence=0,columns:ColumnCount=1,start:"continuous"|"next_page"="next_page",bodyStyle:SectionLayout|undefined;
 const numbering=layout.numbering??DEFAULT_NUMBERING;const format=numbering.style==="roman_upper"?"upperRoman":numbering.style==="roman_lower"?"lowerRoman":"decimal";
 const finish=()=>'<w:sectPr>'+(header?'<w:headerReference w:type="default" r:id="rIdHeader"/>':"")+(footer?'<w:footerReference w:type="default" r:id="rIdFooter"/>':"")+(footer&&sequence===0&&(numbering.hideFirst||excludeCover)?'<w:footerReference w:type="first" r:id="rIdFirstFooter"/>'+(header?'<w:headerReference w:type="first" r:id="rIdHeader"/>':""):"")+'<w:type w:val="'+(start==="next_page"?"nextPage":"continuous")+'"/><w:pgSz w:w="'+d.width+'" w:h="'+d.height+'"'+(layout.orientation==="landscape"?' w:orient="landscape"':"")+'/><w:pgMar w:top="'+d.top+'" w:right="'+d.right+'" w:bottom="'+d.bottom+'" w:left="'+d.left+'" w:header="'+d.runningDistance+'" w:footer="'+d.runningDistance+'" w:gutter="0"/><w:pgNumType w:fmt="'+format+'"'+((sequence===0||excludeCover&&sequence===1)?' w:start="'+numbering.start+'"':"")+'/>'+(bodyStyle?'<w:cols w:num="'+columns+'" w:space="'+Math.round(bodyStyle.gap*1440/25.4)+'"'+(bodyStyle.divider!=="none"&&columns>1?' w:sep="1"':"")+' w:equalWidth="0">'+sectionWidths(bodyStyle).map((v,i)=>'<w:col w:w="'+Math.floor((d.contentWidth-(columns-1)*Math.round(bodyStyle!.gap*1440/25.4))*v/100)+'" w:space="'+(i===columns-1?0:Math.round(bodyStyle!.gap*1440/25.4))+'"/>').join("")+'</w:cols>':'<w:cols w:num="'+columns+'" w:space="'+d.gap+'"/>')+(footer&&sequence===0&&(numbering.hideFirst||excludeCover)?"<w:titlePg/>":"")+'</w:sectPr>';
 const section=(next:ColumnCount,nextStart:"continuous"|"next_page",style?:SectionLayout)=>{
  if(!(style?sectionFits(d.contentMm,style):columnsFit(layout,next)))throw Error("A section has columns too narrow for this paper.");
  const end='<w:p><w:pPr>'+finish()+'</w:pPr></w:p>';columns=next;start=nextStart;bodyStyle=style;sequence++;return end;
 };
 return {width:()=>bodyStyle?Math.floor((d.contentWidth-(columns-1)*Math.round(bodyStyle.gap*1440/25.4))*Math.min(...sectionWidths(bodyStyle))/100):pageDimensions(layout,columns).columnWidth,height:()=>d.height-d.top-d.bottom,section,finish,breakFor:b=>b.kind==="section"?section(b.columns,b.start):b.kind==="column"&&columns>1?COLUMN_BREAK:PAGE_BREAK};
}
function groupedWordBody(groups:ReturnType<typeof questionExportGroups>,layout:ExamLayout|undefined,accent:string,startImageNo=0,lists?:WordLists,flow?:WordPageFlow){
 const parts:BinaryPart[]=[],xml:string[]=[],rels:string[]=[];
 const drawingIds={next:startImageNo};
 const format:WordFormat=layout?{flow,drawingIds,lists,bodySize:layout.fontSize*2,width:examDimensions(layout).contentWidth,color:accent,compact:layout.template==="compact_print"}:{flow,drawingIds,lists};
 const custom=groups.some(g=>g.bodyLayout);let current:SectionLayout|undefined;
 for(const group of groups){
  if(custom&&group.kind==="section"){if(current)xml.push(flow!.section(1,group.pageBreakBefore?"next_page":"continuous"));else if(group.pageBreakBefore)xml.push(PAGE_BREAK);current=undefined;}
  else if(group.pageBreakBefore)xml.push(PAGE_BREAK);
  if(group.kind==="question"&&group.bodyLayout&&current!==group.bodyLayout){current=group.bodyLayout;xml.push(flow!.section(current.columns,"continuous",current));}
  const cfg=group.bodyLayout;
  group.parts.forEach((content,i)=>{
   if(group.choices&&i===group.parts.length-1){const cols=optionColumns(cfg!,group.choices.length),w=Math.floor((flow?.width()??9300)/cols);const opts=group.choices.map((v,j)=>String.fromCharCode(65+j)+". "+v);
    if(cols===1)xml.push(opts.map((v,j)=>paragraph(v,{size:cfg!.fontSize*2,after:cfg!.choiceGap*20,keepNext:cfg!.keepTogether&&j<opts.length-1})).join(""));
    else{let rows="";for(let j=0;j<opts.length;j+=cols){rows+='<w:tr><w:trPr><w:cantSplit/></w:trPr>'+Array.from({length:cols},(_,k)=>'<w:tc><w:tcPr><w:tcW w:w="'+w+'" w:type="dxa"/></w:tcPr>'+paragraph(opts[j+k]??"",{size:cfg!.fontSize*2,after:cfg!.choiceGap*20,keepNext:cfg!.keepTogether&&j+cols<opts.length})+'</w:tc>').join("")+'</w:tr>';}xml.push('<w:tbl><w:tblPr><w:tblW w:w="'+w*cols+'" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>'+Array.from({length:cols},()=>'<w:gridCol w:w="'+w+'"/>').join("")+'</w:tblGrid>'+rows+'</w:tbl>');}
    return;
   }

   const segment=richWordBody(content,startImageNo+parts.length,{...format,...(cfg?{bodySize:cfg.fontSize*2}:{}),keepNext:!!layout&&group.kind==="question"&&(i===0||!!cfg?.keepTogether&&i<group.parts.length-1)});
   parts.push(...segment.parts);xml.push(segment.xml);rels.push(segment.imageRels);
  });
  for(let i=0;i<group.answerLines;i++)xml.push(answerRule());
  if(cfg)xml.push(paragraph("",{size:2,after:Math.round(cfg.questionGap*20)}));
 }
 return {xml:xml.join(""),parts,imageRels:rels.join("")};
}
function candidateTable(layout:ExamLayout,width:number){
 const labels=candidateFields(layout);if(!labels.length)return "";
 const cell=(label:string)=>'<w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/></w:tcPr>'+paragraph(label+": "+"_".repeat(Math.min(46,Math.max(8,Math.floor((width-2400)/105)))),{size:20,after:100})+'</w:tc>';
 const rows=labels.map(l=>'<w:tr>'+cell(l)+'</w:tr>').join("");
 return '<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/><w:tblBorders>'+["top","left","bottom","right","insideH"].map(side=>'<w:'+side+' w:val="single" w:sz="4" w:color="9CA3AF"/>').join("")+'</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="'+width+'"/></w:tblGrid>'+rows+'</w:tbl>'+paragraph("",{after:80});
}
function examWordHeader(source:DocumentExportContent,layout:ExamLayout,accent:string,widthOverride?:number){
 const width=widthOverride??examDimensions(layout).contentWidth,classic=layout.template==="classic_formal",compact=layout.template==="compact_print",premium=layout.template==="letterhead_premium",colorful=premium&&!layout.inkSaving;
 const color=accent.slice(1),center=classic,logo=layout.showLogo?validatedExamLogo(source.examBranding?.logo):undefined;
 const image=logo?richWordBody({version:1,blocks:[{id:"school_logo",type:"image",...logo,caption:""}]},0,{logo:true}):undefined;
 const identity=[paragraph(source.school,{bold:true,size:compact?25:34,color,center,after:40}),...(source.branch?[paragraph(source.branch,{size:20,center,after:30})]:[]),...schoolDetailLines(source,layout).map(v=>paragraph(v,{size:18,center,after:30}))].join("");
 const top=image&&!center?'<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="1600"/><w:gridCol w:w="'+(width-1600)+'"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1600" w:type="dxa"/></w:tcPr>'+image.xml+'</w:tc><w:tc><w:tcPr><w:tcW w:w="'+(width-1600)+'" w:type="dxa"/></w:tcPr>'+identity+'</w:tc></w:tr></w:tbl>':(image?.xml??"")+identity;
 const title=paragraph(source.title,{center:classic||premium,bold:true,size:compact?27:32,color:colorful?"FFFFFF":color,fill:colorful?color:undefined,border:colorful?undefined:color,after:120,keepNext:true});
 const context=[source.documentType,[source.className,source.subjectName,source.period].filter(Boolean).join(" · "),paperMetadata(source,layout).join(" · ")].filter(Boolean).map(v=>paragraph(v,{center:classic||premium,size:20,after:50})).join("");
 const candidate=source.questionAudience==="key"?paragraph("CONFIDENTIAL · TEACHER COPY",{bold:true,center:true,color,after:100}):candidateTable(layout,width);
 return {xml:top+title+context+candidate,parts:image?.parts??[],imageRels:image?.imageRels??""};
}
function publicationJpegBytes(data:string){
 if(data.length>12_000_000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error("Invalid examination artwork.");
 const bytes=Uint8Array.from(atob(data.slice(23)),c=>c.charCodeAt(0));
 if(bytes[0]!==255||bytes[1]!==216||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw Error("Invalid examination artwork.");
 return bytes;
}
function publicationWordHeader(art:ExamArtwork,page:PageLayout,footer=false){
 const g=pageDimensions(page),fw=Math.min(g.contentMm,Math.max(3,page.bottom-12)*art.width/art.height);const dim=footer?{widthMm:fw,heightMm:fw*art.height/art.width}:artworkSize(art,page,g),cx=Math.round(dim.widthMm*36000),cy=Math.round(dim.heightMm*36000);
 const xml='<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="900000" name="Examination layout"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="900000" name="Examination layout"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdExamArtwork"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
 return {xml:footer?xml.replaceAll("rIdExamArtwork","rIdFooterArtwork").replaceAll("900000","900001").replaceAll("Examination layout","Footer design"):xml,parts:[{name:footer?"word/media/footer-design.jpeg":"word/media/examination.jpeg",content:publicationJpegBytes(art.data)}],imageRels:'<Relationship Id="rIdExamArtwork" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/examination.jpeg"/>'};
}
export function buildDocumentDocx(source:DocumentExportContent):ArrayBuffer{
 const layout=paperLayout(source),accent=layout?examAccent(layout,source.examBranding?.primaryColor):"#25364C";
 const page=activePageLayout(source),running=!!page&&page.header!=="none",footer=page?!!page.footerText||page.pageNumbers!=="none"||!!source.footerArtwork:!!layout?.pageNumbers;
 const excludeCover=!!source.publicationArtwork?.fullPage&&page.numbering?.excludeCover===true&&page.pageNumbers!=="none";
 const footerArt=source.footerArtwork?publicationWordHeader(source.footerArtwork,page,true):undefined,firstFooter=footer&&(page.numbering?.hideFirst||excludeCover);
 const watermark=examWatermark(source.examBranding,page.showWatermark===true),hasHeader=running||!!watermark;
 const flow=page?wordPageFlow(page,hasHeader,footer,excludeCover):undefined;
 const premium=source.publicationArtwork?publicationWordHeader(source.publicationArtwork,page):firstPageHeading(source)&&layout?examWordHeader(source,layout,accent,page?pageDimensions(page).contentWidth:undefined):undefined;
 const header=source.publicationArtwork?premium!.xml:firstPageHeading(source)?(premium?.xml??([source.school,source.branch].filter(Boolean).map((v,i)=>paragraph(v,{bold:i===0,size:i===0?28:22,center:true,after:45})).join("")+
 paragraph(source.title,{bold:true,size:30,center:true,after:140})+
 [source.documentType,[source.className,source.subjectName,source.period].filter(Boolean).join(" · ")].filter(Boolean).map(v=>paragraph(v,{center:true,size:20,after:90})).join(""))):"";
 const groups=source.lessonPlan?lessonExportParts(validateLessonPlan(source.lessonPlan)):source.questionSet?questionExportGroups(source.questionSet,source.questionAudience):undefined;
 const lists:WordLists={next:0,instances:[]};
 const full=source.publicationArtwork?.fullPage;
 const initialColumns=groups?.some(g=>"bodyLayout" in g&&g.bodyLayout)?1:page.columns;
 const startBody=(full?(initialColumns>1||excludeCover?flow!.section(initialColumns,"next_page"):PAGE_BREAK):flow&&initialColumns>1?flow.section(initialColumns,"continuous"):"")+(source.publicationArtwork?.instructionText?source.publicationArtwork.instructionText.split("\n").map(v=>paragraph(v,{size:22,after:80})).join(""):"");
 const rich=groups?groupedWordBody(groups,layout,accent.slice(1),premium?.parts.length??0,lists,flow):source.richContent?richWordBody(source.richContent,premium?.parts.length??0,layout?{flow,lists,bodySize:layout.fontSize*2,width:examDimensions(layout).contentWidth,color:accent.slice(1),compact:layout.template==="compact_print" }:{flow,lists}):undefined;
 const body=rich?.xml??source.body.replace(/\r\n?/g,"\n").split("\n").map(v=>paragraph(v,{size:layout?layout.fontSize*2:22,compact:layout?.template==="compact_print"})).join("");
 const resource=source.url?paragraph("Resource: "+source.url,{size:20}):"";
 const dimensions=layout?examDimensions(layout):{width:11906,height:16838,margin:1134};
 const namespaces=' xmlns:w="'+mainNamespace+'" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
 const paperColor=page.paperColor?.slice(1),textColor=page.textColor?.slice(1);
 const word=declaration+'<w:document'+namespaces+'>'+(paperColor&&paperColor!=="FFFFFF"?'<w:background w:color="'+paperColor+'"/>':"")+'<w:body>'+header+startBody+body+resource+
 (flow?flow.finish():'<w:sectPr>'+(hasHeader?'<w:headerReference w:type="default" r:id="rIdHeader"/>':"")+(footer?'<w:footerReference w:type="default" r:id="rIdFooter"/>':"")+'<w:pgSz w:w="'+dimensions.width+'" w:h="'+dimensions.height+'"/><w:pgMar w:top="'+dimensions.margin+'" w:right="'+dimensions.margin+'" w:bottom="'+dimensions.margin+'" w:left="'+dimensions.margin+'" w:header="480" w:footer="480" w:gutter="0"/></w:sectPr>')+'</w:body></w:document>';
 const images=[...(premium?.parts??[]),...(rich?.parts??[]),...(footerArt?.parts??[])];
 const types=declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+((images.length||watermark)?'<Default Extension="jpeg" ContentType="image/jpeg"/>':"")+'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'+(textColor?'<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>':"")+(lists.instances.length?'<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>':"")+(hasHeader?'<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>':"")+(footer?'<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>':"")+(firstFooter?'<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>':"")+'</Types>';
 const relationships=declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
 const parts:BinaryPart[]=[{name:"[Content_Types].xml",content:types},{name:"_rels/.rels",content:relationships},{name:"word/document.xml",content:word},{name:"word/settings.xml",content:declaration+'<w:settings xmlns:w="'+mainNamespace+'">'+(paperColor&&paperColor!=="FFFFFF"?'<w:displayBackgroundShape/>':"")+'<w:updateFields w:val="true"/></w:settings>'}];
 parts.push({name:"word/_rels/document.xml.rels",content:declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+'<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>'+(textColor?'<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>':"")+(premium?.imageRels??"")+(rich?.imageRels??"")+(lists.instances.length?'<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>':"")+(hasHeader?'<Relationship Id="rIdHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>':"")+(footer?'<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>':"")+(firstFooter?'<Relationship Id="rIdFirstFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>':"")+'</Relationships>'},...images);
 if(textColor)parts.push({name:"word/styles.xml",content:declaration+'<w:styles xmlns:w="'+mainNamespace+'"><w:docDefaults><w:rPrDefault><w:rPr><w:color w:val="'+textColor+'"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>'});
 if(lists.instances.length)parts.push({name:"word/numbering.xml",content:wordNumbering(lists)});
 if(hasHeader){
  let mark="";
  if(watermark){
   const d=page?pageDimensions(page):dimensions;
   const scale=Math.min(d.width*.56*635/watermark.width,d.height*.56*635/watermark.height);
   const cx=Math.round(watermark.width*scale),cy=Math.round(watermark.height*scale);
   mark='<w:p><w:pPr><w:spacing w:after="0" w:before="0"/></w:pPr><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:align>center</wp:align></wp:positionH><wp:positionV relativeFrom="page"><wp:align>center</wp:align></wp:positionV><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="999999" name="School watermark"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="School watermark"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdWatermark"><a:alphaModFix amt="6500"/></a:blip><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p>';
   parts.push({name:"word/media/watermark.jpeg",content:jpegBytes(watermark.data)},{name:"word/_rels/header1.xml.rels",content:declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdWatermark" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/watermark.jpeg"/></Relationships>'});
  }
  parts.push({name:"word/header1.xml",content:declaration+'<w:hdr'+namespaces+'>'+mark+(running&&page?paragraph(runningHeader(source,page),{size:18,center:true,after:0,color:accent.slice(1)}):"")+'</w:hdr>'});
 }
 if(footer){
  const mode=page.pageNumbers,numbering=page.numbering??DEFAULT_NUMBERING;
  const fieldFormat=numbering.style==="roman_lower"?" \\* roman":numbering.style==="roman_upper"?" \\* ROMAN":"";
  const field=(name:string)=>'<w:fldSimple w:instr="'+name+fieldFormat+'"><w:r><w:t>1</w:t></w:r></w:fldSimple>';
  const totalField=()=>excludeCover?'<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> = </w:instrText></w:r><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:instrText xml:space="preserve"> - 1'+fieldFormat+' </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>':field("NUMPAGES");
  const makeFooter=(hide:boolean)=>{const show=!hide&&mode!=="none";const content=(page.footerText?wordRun(page.footerText+(show?" · ":""),[],18):"")+(show?wordRun("Page ",[],18)+field("PAGE")+(mode==="number_total"?wordRun(" of ",[],18)+totalField():""):"");
   return declaration+'<w:ftr'+namespaces+'>'+(footerArt?.xml??"")+'<w:p><w:pPr><w:jc w:val="'+numbering.align+'"/><w:spacing w:before="0" w:after="0"/></w:pPr>'+content+'</w:p></w:ftr>';};
  parts.push({name:"word/footer1.xml",content:makeFooter(false)});
  if(firstFooter)parts.push({name:"word/footer2.xml",content:makeFooter(true)});
  if(footerArt){const rel=declaration+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdFooterArtwork" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/footer-design.jpeg"/></Relationships>';parts.push({name:"word/_rels/footer1.xml.rels",content:rel});if(firstFooter)parts.push({name:"word/_rels/footer2.xml.rels",content:rel});}
 }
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
const cssText=(value:string)=>'"'+Array.from(value).map(c=>"\\"+c.codePointAt(0)!.toString(16)+" ").join("")+'"';
function printPageRule(source:DocumentExportContent,page:PageLayout){
 const d=pageDimensions(page),header=page.header==="none"?"":'@top-center{content:'+cssText(runningHeader(source,page))+';font:9pt Arial,sans-serif;color:#555}';
 const numbering=page.numbering??DEFAULT_NUMBERING,format=numbering.style==="roman_upper"?"upper-roman":numbering.style==="roman_lower"?"lower-roman":"decimal";
 const footer=[page.footerText?cssText(page.footerText+(page.pageNumbers==="none"?"":" · ")):"",page.pageNumbers!=="none"?' "Page " counter(page,'+format+')'+(page.pageNumbers==="number_total"?' " of " counter(pages,'+format+')':''):""].join(" ").trim();
 return '@page{size:'+d.widthMm+'mm '+d.heightMm+'mm;margin:'+page.top+'mm '+page.right+'mm '+page.bottom+'mm '+page.left+'mm;'+header+(footer?'@bottom-'+numbering.align+'{content:'+footer+';font:9pt Arial,sans-serif;color:#555}':"")+'}'+(numbering.hideFirst?'@page:first{@bottom-'+numbering.align+'{content:'+(page.footerText?cssText(page.footerText):'none')+'}}':'');
}
export function openDocumentPrint(source:DocumentExportContent,autoPrint=true,existingPreview?:Window,onClose?:()=>void){
 const layout=paperLayout(source),dimensions=layout?examDimensions(layout):undefined;
 const page=activePageLayout(source),geometry=page?pageDimensions(page):undefined;
 const content=source.lessonPlan?lessonExportParts(validateLessonPlan(source.lessonPlan)):source.questionSet?questionExportGroups(source.questionSet,source.questionAudience):source.richContent?[{kind:"intro",parts:[validateRichDocument(source.richContent)],pageBreakBefore:false,answerLines:0}]:null;
 const preview=existingPreview??window.open("","_blank");
 if(!preview)throw Error("Allow the document preview to open, then try Print / PDF again.");
 preview.opener=null;
 const doc=preview.document;
 // Only trusted static CSS and text nodes. No document content is interpreted as HTML.
 doc.title=documentFileName(source.title,"pdf").replace(/\.pdf$/,"");
 const viewport=doc.createElement("meta");viewport.name="viewport";viewport.content="width=device-width, initial-scale=1";doc.head.appendChild(viewport);
 const style=doc.createElement("style");
 style.textContent=`
 ${page?printPageRule(source,page):'@page{size:'+(layout?.paperSize??"A4")+';margin:'+(dimensions?.marginMm??18)+'mm;'+(layout?.pageNumbers?'@bottom-center{content:"Page " counter(page) " of " counter(pages);font:9pt Arial,sans-serif;color:#555}':"")+'}'}
 *{box-sizing:border-box}body{margin:0;color:#111827;background:#edf0f4;font-family:Arial,"Noto Sans","DejaVu Sans",sans-serif}
 .toolbar{position:sticky;top:0;background:#fff;border-bottom:1px solid #d8dee7;padding:10px;display:flex;align-items:center;justify-content:flex-end;gap:8px}
 button{font:inherit;border:1px solid #c7cdd6;border-radius:7px;background:#fff;padding:9px 13px;cursor:pointer}
 button.primary{background:#18243a;color:white;border-color:#18243a}
 main{width:${geometry?geometry.widthMm+"mm":'min('+(layout?.paperSize==="Letter"?"216mm":"210mm")+',100%)'};min-height:${geometry?geometry.heightMm+"mm":layout?.paperSize==="Letter"?"279mm":"297mm"};margin:12px auto;background:${page.paperColor??"#FFFFFF"};color:${page.textColor??"#18212D"};print-color-adjust:exact;-webkit-print-color-adjust:exact;padding:${page?[page.top,page.right,page.bottom,page.left].map(n=>n+"mm").join(" "):(dimensions?.marginMm??18)+"mm"};box-shadow:0 2px 12px #0002}
 header{text-align:center;border-bottom:1px solid #9ca3af;padding-bottom:12px;margin-bottom:18px}
 h1{font-size:18pt;line-height:1.25;margin:7px 0;overflow-wrap:anywhere}
 .school{font-size:16pt;font-weight:700;margin:0 0 4px;overflow-wrap:anywhere}
 .context{font-size:10.5pt;margin:5px 0;overflow-wrap:anywhere}
 .body{white-space:pre-wrap;overflow-wrap:anywhere;font-size:11pt;line-height:1.15}
 .rich-print-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.15;margin:0 0 4.5pt;font-size:11pt}
 h2.rich-print-text{font-size:16pt}h3.rich-print-text{font-size:14pt}h4.rich-print-text{font-size:12pt}h2.rich-print-text,h3.rich-print-text,h4.rich-print-text{margin-bottom:6pt;break-after:avoid}
 .rich-print-table{border-collapse:collapse;table-layout:fixed;width:100%;margin:6pt 0;font-size:10pt}.rich-print-table th,.rich-print-table td{border:1px solid #aab3be;padding:4pt;height:20pt;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left}.rich-print-table th{background:#e9edf3}
 .rich-print-math{text-align:center;margin:8pt 0;font-family:"Cambria Math",Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;break-inside:avoid}
 .rich-print-fraction{display:inline-flex;flex-direction:column;max-width:100%;text-align:center}.rich-print-fraction span{padding:1pt 5pt}.rich-print-fraction span:first-child{border-bottom:1px solid currentColor}
 .rich-print-image{text-align:center;margin:8pt 0;break-inside:avoid}.rich-print-image img{display:block;max-width:100%;max-height:150mm;width:auto;height:auto;margin:auto}.rich-print-image figcaption{font-size:10pt}
 .exam-paper{--accent:${layout?examAccent(layout,source.examBranding?.primaryColor):"#25364C"};--body-size:${layout?.fontSize??11}pt}.exam-paper .rich-print-text{font-size:var(--body-size)}.exam-paper h2.rich-print-text{font-size:calc(var(--body-size) + 5pt);color:var(--accent);break-after:avoid}.exam-paper h3.rich-print-text{font-size:calc(var(--body-size) + 3pt);break-after:avoid}.exam-paper h4.rich-print-text{font-size:calc(var(--body-size) + 1pt);break-after:avoid}.exam-paper .body{font-size:var(--body-size)}
 .exam-paper header{border-bottom:0;padding-bottom:0}.exam-paper .exam-heading{display:flex;gap:10pt;align-items:center;justify-content:flex-start}.exam-paper.classic_formal .exam-heading{flex-direction:column;text-align:center}.exam-paper .exam-school{font-size:19pt;color:var(--accent);font-weight:800;margin:0 0 3pt}.exam-paper .exam-details{font-size:9pt;margin:3pt 0}.exam-paper .exam-logo{width:20mm;height:20mm;object-fit:contain;flex-shrink:0}.exam-paper .exam-heading>div{min-width:0}.exam-paper.modern_clean header,.exam-paper.compact_print header,.exam-paper.letterhead_premium header{text-align:left}
 .exam-paper h1{color:var(--accent);border-bottom:2px solid var(--accent);padding:6pt 0 8pt;margin:7pt 0}.exam-paper.letterhead_premium h1{text-align:center}.exam-paper.letterhead_premium.colour h1{background:var(--accent);color:#fff;padding:8pt;border:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}.exam-paper.letterhead_premium .context{text-align:center}
 .exam-paper.compact_print .exam-school{font-size:14pt}.exam-paper.compact_print .exam-logo{width:14mm;height:14mm}.exam-paper.compact_print .rich-print-text{line-height:1;margin-bottom:2pt}
 .exam-candidates{display:grid;gap:7pt;border:1px solid #9ca3af;padding:8pt;margin:8pt 0 12pt;font-size:10pt;text-align:left}.exam-candidates div{display:flex;gap:8pt;align-items:baseline}.exam-candidates span:last-child{flex:1;border-bottom:1px solid #555;min-height:12pt}
 .exam-confidential{font-size:10pt;font-weight:800;text-align:center;color:var(--accent);border:1px solid var(--accent);padding:5pt;margin:8pt 0}
 .exam-answer-line{height:7mm;border-bottom:1px solid #9ca3af;break-inside:avoid}.exam-group{margin-bottom:5pt}.exam-group.question>.rich-print-text:first-child{break-after:avoid}.exam-break{break-before:page;page-break-before:always}
 .resource{font-size:10pt;overflow-wrap:anywhere;white-space:pre-wrap}
 .document-flow{column-fill:balance;min-width:0}.document-column-break{break-before:column;min-height:1px}.document-page-start{break-before:page;page-break-before:always}
 main{position:relative;isolation:isolate}.document-watermark{position:absolute;width:56%;max-height:56%;height:auto;object-fit:contain;left:50%;top:50%;transform:translate(-50%,-50%);opacity:.065;pointer-events:none;z-index:0}main>*:not(.document-watermark){position:relative;z-index:1}
 @media print{.document-watermark{position:fixed;top:50%;left:50%;max-height:56%;print-color-adjust:exact;-webkit-print-color-adjust:exact}}
 .preview-running{display:none}.preview-footer-art{display:block;break-inside:avoid}
 @media screen{.preview-running{display:block;font-size:9pt;color:#555;text-align:center;margin:0 0 8px;overflow-wrap:anywhere}.document-page-start{border-top:1px dashed #9ca3af;margin-top:20px;padding-top:20px}}
 @media screen and (max-width:600px){${page?"":"main{padding:9mm;min-height:0;margin:0}"} .toolbar{left:0;width:100vw;flex-wrap:wrap;justify-content:flex-start}}
 @media print{body{background:#fff;color:#000}.toolbar{display:none}main{width:auto;min-height:0;margin:0;padding:0;box-shadow:none}header{break-inside:avoid}.rich-print-table thead{display:table-header-group}.rich-print-table tr{break-inside:avoid}.rich-print-table{break-inside:auto}}
 `;
 style.textContent+=PAGINATED_PRINT_CSS;
 doc.head.appendChild(style);
 const pageStyle=doc.createElement("style");doc.head.appendChild(pageStyle);
 const toolbar=doc.createElement("div");toolbar.className="toolbar";
 const print=doc.createElement("button");print.type="button";print.className="primary";print.textContent="Print / Save as PDF";print.onclick=()=>preview.print();print.disabled=true;
 const close=doc.createElement("button");close.type="button";close.textContent="Close";close.onclick=()=>onClose?onClose():preview.close();
 const status=doc.createElement("span");status.className="page-status";status.setAttribute("role","status");status.textContent="Preparing print layout…";
 toolbar.append(status,print,close);
 const sheet=doc.createElement("main"),head=doc.createElement("header");
 const watermark=examWatermark(source.examBranding,page.showWatermark===true);
 if(watermark){const img=doc.createElement("img");img.className="document-watermark";img.alt="";img.src=watermark.data;sheet.appendChild(img);}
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
 if(page&&page.header!=="none")add(sheet,"div",runningHeader(source,page),"preview-running");
 if(source.publicationArtwork){
  const art=source.publicationArtwork,size=artworkSize(art,page,geometry!);
  const wrap=doc.createElement("div");wrap.style.cssText="text-align:center;break-inside:avoid;line-height:0;";
  const img=doc.createElement("img");img.alt="Examination layout";img.src=art.data;img.style.cssText="display:block;margin:0 auto;width:"+size.widthMm+"mm;height:"+size.heightMm+"mm;max-width:100%;object-fit:contain;";wrap.appendChild(img);sheet.appendChild(wrap);
 }else if(firstPageHeading(source))sheet.appendChild(head);
 const custom=content?.some(g=>"bodyLayout" in g&&g.bodyLayout)??false;
 let cols:ColumnCount=custom?1:page?.columns??1,flow:HTMLElement=sheet,current:SectionLayout|undefined;
 const newFlow=(count:ColumnCount,nextPage=false,cfg?:SectionLayout)=>{
  if(page&&!(cfg?sectionFits(pageDimensions(page).contentMm,cfg):columnsFit(page,count)))throw Error("A section has columns too narrow for this paper.");
  cols=count;flow=doc.createElement("div");flow.className="document-flow"+(nextPage?" document-page-start":"");
  flow.style.columnCount=String(count);flow.style.columnGap=(cfg?.gap??page?.gapMm??8)+"mm";if(cfg){flow.dataset.sectionLayout=JSON.stringify(cfg);if(cfg.divider!=="none")flow.style.columnRule=cfg.dividerWidth+"pt "+cfg.divider+" "+cfg.dividerColor;}sheet.appendChild(flow);
 };
 if(page)newFlow(cols,!!source.publicationArtwork?.fullPage);
 if(source.publicationArtwork?.instructionText)add(flow,"div",source.publicationArtwork.instructionText,"body");
 if(content){
  for(const group of content){
   const cfg="bodyLayout" in group?group.bodyLayout as SectionLayout|undefined:undefined;
   const choices="choices" in group?group.choices as string[]|undefined:undefined;
   if(custom&&group.kind==="section"){if(current||group.pageBreakBefore)newFlow(1,group.pageBreakBefore);current=undefined;}
   else if(page&&group.pageBreakBefore)newFlow(cols,true);
   if(cfg&&current!==cfg){current=cfg;newFlow(cfg.columns,false,cfg);}
   const newTarget=()=>{const target=doc.createElement("section");target.className="exam-group "+group.kind+(!page&&group.pageBreakBefore?" exam-break":"");if(cfg){target.style.fontSize=cfg.fontSize+"pt";target.style.marginBottom=cfg.questionGap+"pt";target.dataset.keepTogether=String(cfg.keepTogether);if(cfg.keepTogether)target.style.breakInside="avoid";}return target;};
   let target=newTarget();
   for(const [partIndex,rich] of group.parts.entries()){let number=0;
   if(choices&&cfg&&partIndex===group.parts.length-1){const grid=doc.createElement("div");grid.style.cssText="display:grid;grid-template-columns:repeat("+optionColumns(cfg,choices.length)+",minmax(0,1fr));gap:"+cfg.choiceGap+"pt;overflow-wrap:anywhere;font-size:"+cfg.fontSize+"pt";choices.forEach((v,j)=>add(grid,"div",String.fromCharCode(65+j)+". "+v));target.append(grid);continue;}

  for(const block of rich.blocks){
   if(block.type==="text"){
    const p=doc.createElement(block.style==="heading1"?"h2":block.style==="heading2"?"h3":block.style==="heading3"?"h4":"p");p.className="rich-print-text";p.style.textAlign=block.align;if(cfg)p.style.fontSize=cfg.fontSize+"pt";
    const pf=block.paragraph;
    if(pf?.before!==undefined)p.style.marginTop=pf.before+"pt";
    if(pf?.after!==undefined)p.style.marginBottom=pf.after+"pt";
    if(pf?.line!==undefined)p.style.lineHeight=String(pf.line);
    if(pf?.indent!==undefined)p.style.marginLeft=pf.indent+"pt";
    if(pf?.firstLine!==undefined)p.style.textIndent=pf.firstLine+"pt";
    const marker=block.style==="bullet"?"•":block.style==="numbered"?(++number)+".":undefined;
    if(block.style!=="numbered")number=0;
    if(marker){
     // Hanging indent leaves continuation lines aligned with the text, not
     // the marker, and allows normal browser page/column fragmentation.
     p.style.paddingLeft="18pt";p.style.textIndent="-18pt";
     const label=doc.createElement("span");label.style.display="inline-block";label.style.width="18pt";label.style.textIndent="0";label.style.textAlign="left";label.style.whiteSpace="nowrap";
     label.textContent=marker;label.dataset.printListMarker="true";p.appendChild(label);
    }
    for(const run of block.runs){
     const span=doc.createElement("span");span.textContent=run.text;
     if(run.marks.includes("bold"))span.style.fontWeight="bold";
     if(run.marks.includes("italic"))span.style.fontStyle="italic";
     span.style.textDecoration=[run.marks.includes("underline")?"underline":"",run.marks.includes("strike")?"line-through":""].filter(Boolean).join(" ");
     const f=run.format;
     if(f?.font)span.style.fontFamily='"'+f.font+'","Noto Sans","DejaVu Sans",sans-serif';
     if(f?.size!==undefined)span.style.fontSize=f.size+"pt";
     if(f?.color)span.style.color=f.color;
     if(f?.highlight){span.style.backgroundColor=f.highlight;span.style.setProperty?.("print-color-adjust","exact");}
     if(run.marks.includes("sup")||run.marks.includes("sub")){span.style.verticalAlign=run.marks.includes("sup")?"super":"sub";span.style.fontSize=f?.size!==undefined?(f.size*.75)+"pt":".75em";}
     p.appendChild(span);
    }
    if(!block.runs.some(run=>run.text))p.appendChild(doc.createElement("br"));target.appendChild(p);continue;
   }
   number=0;
   if(block.type==="layout_break"){
    if(block.kind==="column"&&cols>1){const marker=doc.createElement("div");marker.className="document-column-break";target.appendChild(marker);}
    else{flow.appendChild(target);newFlow(block.kind==="section"?block.columns:cols,block.kind!=="section"||block.start==="next_page");target=newTarget();}
    continue;
   }
   if(block.type==="table"){
    const table=doc.createElement("table");table.className="rich-print-table";
    const thead=block.header?doc.createElement("thead"):undefined,tbody=doc.createElement("tbody");
    block.rows.forEach((row,i)=>{const tr=doc.createElement("tr");row.forEach(cell=>{const td=doc.createElement(block.header&&i===0?"th":"td");if(block.header&&i===0)td.setAttribute("scope","col");td.textContent=cell;tr.appendChild(td);});if(thead&&i===0)thead.appendChild(tr);else tbody.appendChild(tr);});
    if(thead)table.appendChild(thead);table.appendChild(tbody);target.appendChild(table);continue;
   }
   if(block.type==="equation"){
    const p=doc.createElement("div");p.className="rich-print-math";
    if(block.mode==="fraction"){const fraction=doc.createElement("span");fraction.className="rich-print-fraction";add(fraction,"span",block.numerator);add(fraction,"span",block.denominator);p.appendChild(fraction);}
    else p.textContent=block.expression;
    target.appendChild(p);continue;
   }
   if(block.type==="math"){const math=doc.createElement("div");math.className="rich-print-math";math.appendChild(createMathElement(doc,block.formula));target.appendChild(math);continue;}
   const figure=doc.createElement("figure");figure.className="rich-print-image";const img=doc.createElement("img");img.src=block.type==="drawing"?drawingSvgDataUrl(block):imageLayoutDataUrl(block);img.alt=block.caption||(block.type==="drawing"?"Drawing":"Document illustration");const dims=block.type==="drawing"?block:imageDisplayDimensions(block);img.width=dims.width;img.height=dims.height;
   if(block.type==="drawing"){img.style.width=block.width+"px";img.style.maxWidth="100%";}
   else if(block.layout){img.style.width=block.layout.widthPercent+"%";img.style.marginLeft=block.layout.align==="left"?"0":"auto";img.style.marginRight=block.layout.align==="right"?"0":"auto";}
   figure.appendChild(img);
   if(block.caption)add(figure,"figcaption",block.caption);target.appendChild(figure);
  }
   }
   for(let i=0;i<group.answerLines;i++)add(target,"div","","exam-answer-line");
   flow.appendChild(target);
  }
 }else add(flow,"div",source.body,"body");
 if(source.url)add(flow,"p","Resource: "+source.url,"resource");
 if(source.footerArtwork){const f=doc.createElement("div");f.className="preview-running preview-footer-art";const img=doc.createElement("img");img.src=source.footerArtwork.data;img.alt="Footer design";img.style.cssText="max-width:100%;max-height:"+Math.max(3,page.bottom-12)+"mm;display:block;margin:auto";f.append(img);sheet.append(f);}
 if(page&&(page.footerText||page.pageNumbers!=="none"))add(sheet,"div",[page.footerText,page.pageNumbers!=="none"?"Page numbers in print preview":""].filter(Boolean).join(" · "),"preview-running");
 doc.body.replaceChildren(toolbar,sheet);
 preview.focus();
 // Measure at actual paper width after fonts/images resolve. Both screen
 // and PDF print the same page tree; never mutate the document being edited.
 const images=Array.from(doc.querySelectorAll("img"));
 let timer:ReturnType<typeof setTimeout>|undefined;
 const pending=Promise.all([...(doc.fonts?.ready?[doc.fonts.ready.catch(()=>{})]:[]),...images.map(img=>typeof img.decode==="function"?Promise.resolve().then(()=>img.decode()).catch(()=>{}):Promise.resolve())]);
 const timeout=new Promise<void>(resolve=>{timer=setTimeout(resolve,2500);});
 void Promise.race([pending,timeout]).then(()=>{
  if(timer!==undefined)clearTimeout(timer);
  if(preview.closed)return;
  try{
   const result=makePaginatedPrint(sheet,page,page.header==="none"?"":runningHeader(source,page),source.footerArtwork,!!source.publicationArtwork?.fullPage);
   pageStyle.textContent="@page{size:"+geometry!.widthMm+"mm "+geometry!.heightMm+"mm;margin:0;@top-center{content:none}@bottom-center{content:none}}";
   sheet.remove();result.setZoom(true);
   status.textContent=page.paperSize+" · "+page.orientation+" · "+result.pages.length+" page"+(result.pages.length===1?"":"s");
   const zoom=doc.createElement("button");zoom.type="button";zoom.textContent="Actual size";let fit=true;
   zoom.onclick=()=>{fit=!fit;result.setZoom(fit);zoom.textContent=fit?"Actual size":"Fit width";};
   const nav=doc.createElement("input");nav.type="number";nav.min="1";nav.max=String(result.pages.length);nav.value="1";nav.setAttribute("aria-label","Go to page");
   const go=doc.createElement("button");go.type="button";go.textContent="Go";go.onclick=()=>{const n=Math.max(1,Math.min(result.pages.length,Math.trunc(Number(nav.value))||1));nav.value=String(n);result.goTo(n);};
   nav.onkeydown=e=>{if(e.key==="Enter")go.click();};
   toolbar.insertBefore(zoom,print);toolbar.insertBefore(nav,print);toolbar.insertBefore(go,print);
   preview.addEventListener("pagehide",result.dispose,{once:true});
  }catch{
   // Oversized equations, unbreakable rows, missing fonts or browser
   // geometry quirks use the unchanged native flow. No clipping or loss.
   status.textContent="Continuous preview · use browser print preview for page layout";
   if(source.publicationArtwork?.fullPage&&page.numbering?.excludeCover&&page.pageNumbers!=="none"){
    status.textContent="Page layout could not be measured. Use Word export or adjust the content before printing with a separate cover number sequence.";
    print.disabled=true;return;
   }
  }
  print.disabled=false;
  if(autoPrint)try{preview.print();}catch{/* Visible print button remains available. */}
 });
}
