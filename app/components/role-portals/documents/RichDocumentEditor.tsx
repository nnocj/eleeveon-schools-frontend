"use client";
import React,{useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import DocumentPaperCanvas,{DocumentPaperHeading,DocumentPaperFooter} from "./DocumentPaperCanvas";
import AuthoringDialog from "./AuthoringDialog";
import type {PromptFocus} from "./QuestionPromptPreview";
import {inlineRunStyle,inlineOffsetAtPoint} from "../../../lib/documents/rich-inline-dom";
import {RibbonSlot,useAuthoringRibbon} from "./AuthoringRibbon";
import DocumentReusePanel from "./DocumentReusePanel";
import {insertRichContent,type ReuseContext} from "../../../lib/documents/document-reuse";
import DrawingEditor from "./DrawingEditor";
import MathEditor,{MathPreview} from "./MathEditor";
import EducationalDiagramPicker from "./EducationalDiagramPicker";
import {drawingSvgDataUrl,imageLayoutDataUrl} from "../../../lib/documents/drawing-render";
import WakDocumentEditor from "./WakDocumentEditor";
import TableDesigner from "./TableDesigner";
import {createTable,nextDocumentTableCell,type TableCell} from "../../../lib/documents/table-tools";
import type {RichTableBlock} from "../../../lib/documents/rich-document";
import {newMath,newDrawing,richImageCount,type RichImageLayout,ALIGNMENTS,RICH_FONTS,RICH_LINE_SPACINGS,MAX_RICH_BLOCKS,MAX_RICH_IMAGES,MAX_RICH_TEXT,MAX_TABLE_COLS,MAX_TABLE_ROWS,TEXT_STYLES,formatRichSelection,patchRichSelection,runFormatAt,findRichText,replaceRichMatches,marksAt,moveRichBlock,normalizeMarks,replaceRichRunText,richFromPlain,richRunText,validateRichDocument,type RichAlign,type RichBlock,type RichDocument,type RichMark,type RichRun,type RichRunFormat,type RichFont,type RichParagraphFormat,type RichMatch,type TextStyle} from "../../../lib/documents/rich-document";
import {editRichParagraph,isListParagraph,type ParagraphCommand,type ParagraphRange,type ParagraphTyping} from "../../../lib/documents/rich-paragraph-edit";
import {paragraphFlow,flowPoint,flowLocalRange,flowTextDiff,replaceFlowText,commandFlow,markFlowRange,typographyFlowRange,mapFlowParagraphs} from "../../../lib/documents/rich-paragraph-flow";
import {DEFAULT_PAGE_LAYOUT,columnsFit} from "../../../lib/documents/page-layout";
import {checkSectionBreak,insertDocumentBreak} from "../../../lib/documents/page-break-edit";
import type {RichLayoutBreak} from "../../../lib/documents/rich-document";
import {blockLength,wholeDocumentSelection,objectSelection,selectedDocumentText,replaceDocumentSelection,nativeDocumentSelection,type DocumentSelection} from "../../../lib/documents/rich-document-selection";
import {importRichIllustration} from "../../../lib/documents/rich-image";

type Props={plainPaper?:boolean;title:string;body:string;content?:RichDocument;bodyLabel:string;onTitleChange:(value:string)=>void;onContentChange:(value:RichDocument)=>boolean|void;reuseContext?:ReuseContext;wakEnabled?:boolean;onWakToggle?:(value:boolean)=>void;fragment?:boolean;showDocumentDesign?:boolean;embedded?:boolean;externalTitleHost?:HTMLElement|null;focusRequest?:(PromptFocus & {serial:number})};
type Target={id:string;field?:string;row?:number;col?:number};
type HistorySnapshot={document:RichDocument;target:Target;range:ParagraphRange;typing?:ParagraphTyping;flow?:boolean};
const AUTO_LIST_KEY="eleeveon:document:auto-lists";
const labels:Record<TextStyle,string>={paragraph:"Normal text",heading1:"Heading 1",heading2:"Heading 2",heading3:"Heading 3",bullet:"Bulleted list",numbered:"Numbered list"};
const markButtons:{mark:RichMark;label:string;title:string}[]=[{mark:"bold",label:"B",title:"Bold"},{mark:"italic",label:"I",title:"Italic"},{mark:"underline",label:"U",title:"Underline"},{mark:"strike",label:"S̶",title:"Strikethrough"},{mark:"sup",label:"x²",title:"Superscript"},{mark:"sub",label:"x₂",title:"Subscript"}];
const mathSymbols=["+","−","×","÷","±","=","≠","≤","≥","√","∛","π","θ","α","β","Δ","∑","∞","∠","°","²","³","½","⅓","¼","→"];
const newId=()=>crypto.randomUUID();
const makeText=():RichBlock=>({id:newId(),type:"text",style:"paragraph",align:"left",runs:[{text:"",marks:[]}]});
const initialTarget=(b:RichBlock):Target=>b.type==="table"?{id:b.id,row:0,col:0}:b.type==="equation"?{id:b.id,field:b.mode==="fraction"?"numerator":"expression"}:{id:b.id};
const targetKey=(t:Target)=>[t.id,t.field??"",t.row??"",t.col??""].join(":");
const targetValue=(b:RichBlock,t:Target)=>(b.type==="math"||b.type==="layout_break")?"":b.type==="text"?richRunText(b.runs):(b.type==="image"||b.type==="drawing")?b.caption:b.type==="table"?b.rows[t.row??0]?.[t.col??0]??"":t.field==="numerator"?b.numerator:t.field==="denominator"?b.denominator:b.expression;
function StyledRun({text,marks,format}:RichRun){
 const style=inlineRunStyle({marks,format}) as React.CSSProperties;
 return <span style={style}>{text}</span>;
}
export default function RichDocumentEditor({plainPaper=false,title,body,content,bodyLabel,onTitleChange,onContentChange,wakEnabled,onWakToggle,reuseContext,fragment=false,showDocumentDesign=false,embedded=false,externalTitleHost,focusRequest}:Props){
 const ribbon=useAuthoringRibbon();
 const pageRef=useRef<HTMLDivElement>(null);
 const [pageSelection,setPageSelection]=useState<"all"|string|null>(null);
 const [previewOpen,setPreviewOpen]=useState(false),[standardInput,setStandardInput]=useState(false),[ownTitleHost,setTitleHost]=useState<HTMLDivElement|null>(null);
 const titleHost=embedded?externalTitleHost:ownTitleHost;
 const [localWak,setLocalWak]=useState(false);
 const actualWak=wakEnabled??localWak,actualWakToggle=onWakToggle??setLocalWak;
 const pageMode=!!ribbon;
 const initial=useMemo(()=>content??richFromPlain(body),[content,body]);
 const [target,setTarget]=useState<Target>(()=>initialTarget(initial.blocks[0]));
 const [message,setMessage]=useState(""),[typing,setTyping]=useState<RichMark[]|undefined>(undefined),[selection,setSelectionState]=useState({start:0,end:0});
 const selectionRef=useRef(selection);
 function setSelection(range:ParagraphRange){selectionRef.current=range;setSelectionState(old=>old.start===range.start&&old.end===range.end?old:range);}
 const [automaticLists,setAutomaticLists]=useState(true);
 useEffect(()=>{try{setAutomaticLists(localStorage.getItem(AUTO_LIST_KEY)!=="off");}catch{}},[]);
 function toggleAutomaticLists(){const next=!automaticLists;setAutomaticLists(next);try{localStorage.setItem(AUTO_LIST_KEY,next?"on":"off");}catch{}}
 const [typingFormat,setTypingFormat]=useState<RichRunFormat|undefined>();
 const [breakDialog,setBreakDialog]=useState<{draft:RichLayoutBreak;editing:boolean}|null>(null);
 const [tableDialog,setTableDialog]=useState<{table:RichTableBlock;cell:TableCell;creating:boolean;paste?:string}|null>(null);
 const [breakError,setBreakError]=useState("");
 const [paragraphOpen,setParagraphOpen]=useState(false),[coloursOpen,setColoursOpen]=useState(false),[findOpen,setFindOpen]=useState(false);
 const [query,setQuery]=useState(""),[replacement,setReplacement]=useState(""),[matchCase,setMatchCase]=useState(false);
 const [pick,setPick]=useState<{serial:number;start:number;end:number}|undefined>();
 const [imageBusy,setImageBusy]=useState(false),[insert,setInsert]=useState<{serial:number;text:string}|undefined>();
 const [revision,setRevision]=useState(0),[diagramsOpen,setDiagramsOpen]=useState(false),[reuseOpen,setReuseOpen]=useState(false);
 const history=useRef<{undo:HistorySnapshot[];redo:HistorySnapshot[]}>({undo:[],redo:[]});
 const serial=useRef(0),fileRef=useRef<HTMLInputElement>(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
 const documentRef=useRef(initial);documentRef.current=initial;
 const targetBlock=initial.blocks.find(b=>b.id===target.id)??initial.blocks[0];
 const flow=pageMode&&!standardInput?paragraphFlow(initial,targetBlock.id):undefined;
 const position=flow?flowPoint(flow,selection.start):undefined;
 const block=position?.entry.block??targetBlock;
 const effective:Target=flow?{id:flow.id}:block.id!==target.id?initialTarget(block):block.type==="table"?{id:block.id,row:Math.min(target.row??0,block.rows.length-1),col:Math.min(target.col??0,block.rows[0].length-1)}:block.type==="equation"?{id:block.id,field:block.mode==="linear"?"expression":target.field==="denominator"?"denominator":"numerator"}:target;
 const activeTargetRef=useRef(effective);activeTargetRef.current=effective;
 const value=flow?flow.text:targetValue(block,effective);
 const inlineObjectPreview=block.type==="table"||block.type==="equation"||block.type==="image"||block.type==="layout_break";
 const localOffset=position?.offset??selection.start;
 const currentMarks=block.type==="text"?(typing??marksAt(block.runs,localOffset)):[];
 const currentFormat=block.type==="text"?(typingFormat??runFormatAt(block.runs,localOffset)):{};
 const matches=useMemo(()=>findOpen?findRichText(initial,query,matchCase):[],[initial,query,matchCase,findOpen]);
 function choose(t:Target){
  setPageSelection(null);
  const f=pageMode&&!standardInput?paragraphFlow(documentRef.current,t.id):undefined;
  const range=f?flowLocalRange(f,t.id,{start:0,end:0}):{start:0,end:0};
  setPreviewOpen(false);setTarget(f?{id:f.id}:t);setTyping(undefined);setTypingFormat(undefined);setSelection(range);
  setPick(f?{serial:++serial.current,...range}:undefined);setMessage("");
 }
 function activate(t:Target,b:RichBlock,offset?:number){
  choose(t);
  if(pageMode&&(b.type==="text"||b.type==="table"||b.type==="image"||b.type==="equation")){
   const end=offset??targetValue(b,t).length;
   focusSnapshot(t,{start:end,end});
  }
 }
 useEffect(()=>{if(!focusRequest)return;const b=documentRef.current.blocks.find(b=>b.id===focusRequest.blockId)??documentRef.current.blocks[0];const t=initialTarget(b);if(b.type==="table"){t.row=focusRequest.row??0;t.col=focusRequest.col??0;}activate(t,b,focusRequest.offset);},[focusRequest?.serial]);
 function snapshot(document:RichDocument,range:ParagraphRange=selectionRef.current):HistorySnapshot{
  return {document,target:{...effective},range:{...range},typing:{marks:typing,format:typingFormat},flow:!!flow};
 }
 function focusSnapshot(t:Target,range:ParagraphRange,nextTyping?:ParagraphTyping){
  const f=pageMode&&!standardInput?paragraphFlow(documentRef.current,t.id):undefined;
  focusRaw(f?{id:f.id}:t,f?flowLocalRange(f,t.id,range):range,nextTyping);
 }
 function focusRaw(t:Target,range:ParagraphRange,nextTyping?:ParagraphTyping){
  setPageSelection(null);
  setPreviewOpen(false);setTarget(t);setSelection(range);
  setTyping(nextTyping?.marks?[...nextTyping.marks]:undefined);setTypingFormat(nextTyping?.format);
  setPick({serial:++serial.current,start:range.start,end:range.end});
 }
 function commit(next:RichDocument,remember=true,beforeRange?:ParagraphRange){
  try{
   const normalized=validateRichDocument(next);
   if(JSON.stringify(normalized)===JSON.stringify(documentRef.current))return true;
   const previous=documentRef.current;
   if(onContentChange(normalized)===false){setMessage("This change exceeds the document limits or is not available. Your previous content is unchanged.");return false;}
   if(remember){history.current.undo.push(snapshot(previous,beforeRange));if(history.current.undo.length>50)history.current.undo.shift();history.current.redo=[];}
   documentRef.current=normalized;setRevision(v=>v+1);setMessage("");return true;
  }catch(e){setMessage(e instanceof Error?e.message:"Could not change document.");return false;}
 }
 function pageRange():DocumentSelection|null{
  const doc=documentRef.current;
  if(pageSelection==="all")return wholeDocumentSelection(doc);
  if(pageSelection&&doc.blocks.some(b=>b.id===pageSelection&&b.type!=="text"))return objectSelection(pageSelection);
  return pageRef.current?nativeDocumentSelection(pageRef.current,doc):null;
 }
 function replacePageRange(range:DocumentSelection,text=""){
  try{
   const result=replaceDocumentSelection(documentRef.current,range,text,newId);
   if(!commit(result.document))return false;
   pageRef.current?.ownerDocument.getSelection()?.removeAllRanges();
   setPageSelection(null);focusSnapshot({id:result.caret.id},{start:result.caret.offset,end:result.caret.offset});
   return true;
  }catch(e){setMessage(e instanceof Error?e.message:"Could not edit selected content.");return false;}
 }
 function selectAllPage(){
  setPageSelection("all");pageRef.current?.focus({preventScroll:true});
 }
 function selectObject(id:string){
  setPageSelection(id);pageRef.current?.ownerDocument.getSelection()?.removeAllRanges();pageRef.current?.focus({preventScroll:true});
 }
 function paperKey(e:React.KeyboardEvent<HTMLDivElement>){
  if(e.defaultPrevented||e.nativeEvent.isComposing||e.getModifierState("AltGraph")||previewOpen||e.target instanceof HTMLElement&&e.target.closest("fieldset:disabled"))return;
  const targetElement=e.target as HTMLElement;
  // Title and object cell/caption inputs keep their native local selection.
  const localInput=!!targetElement.closest("input,select,textarea")&&!(block.type==="text"&&targetElement.closest(".wak-paper-body-field"));
  if(localInput&&!pageSelection)return;
  const key=e.key.toLowerCase(),command=(e.ctrlKey||e.metaKey)&&!e.altKey;
  if(command&&key==="a"){
   // A single continuous text surface already handles native Select All.
   if(!pageSelection&&flow&&flow.entries.length===documentRef.current.blocks.length&&targetElement.closest(".wak-rich-body"))return;
   e.preventDefault();e.stopPropagation();selectAllPage();return;
  }
  const range=pageRange();
  if(command&&(key==="z"||key==="y")&&(range||targetElement===pageRef.current)){
   e.preventDefault();e.stopPropagation();setPageSelection(null);undo(key==="y"||e.shiftKey);return;
  }
  if(!range)return;
  if(key==="escape"){e.preventDefault();setPageSelection(null);pageRef.current?.ownerDocument.getSelection()?.removeAllRanges();return;}
  if(key==="backspace"||key==="delete"||(!command&&!e.altKey&&(e.key.length===1||key==="enter"))){
   e.preventDefault();e.stopPropagation();
   replacePageRange(range,key==="backspace"||key==="delete"?"":key==="enter"?"\n":e.key);
  }
 }
 function pageClipboard(e:React.ClipboardEvent<HTMLDivElement>,operation:"copy"|"cut"|"paste"){
  const range=pageRange();if(!range||previewOpen||e.target instanceof HTMLElement&&e.target.closest("fieldset:disabled"))return;
  e.preventDefault();e.stopPropagation();
  if(operation==="paste"){replacePageRange(range,e.clipboardData.getData("text/plain"));return;}
  e.clipboardData.setData("text/plain",selectedDocumentText(documentRef.current,range));
  if(operation==="cut")replacePageRange(range);
 }
 // Mobile keyboards emit beforeinput for Delete/Backspace without a
 // physical keydown. Handle whole-paper/object ranges before WAK's local edit.
 useEffect(()=>{
  const surface=pageRef.current;if(!surface)return;
  const handle=(event:InputEvent)=>{
   if(event.isComposing||previewOpen||surface.closest("fieldset:disabled"))return;
   const range=pageRange();if(!range)return;
   if(event.inputType.startsWith("delete")||event.inputType==="insertText"||event.inputType==="insertParagraph"){
    event.preventDefault();event.stopImmediatePropagation();
    replacePageRange(range,event.inputType.startsWith("delete")?"":event.inputType==="insertParagraph"?"\n":event.data??"");
   }
  };
  surface.addEventListener("beforeinput",handle,true);return()=>surface.removeEventListener("beforeinput",handle,true);
 });
 function updateBlock(id:string,fn:(b:RichBlock)=>RichBlock,beforeRange?:ParagraphRange){const doc=documentRef.current;return commit({...doc,blocks:doc.blocks.map(b=>b.id===id?fn(b):b)},true,beforeRange);}
 function addBlock(b:RichBlock){
  const doc=documentRef.current,index=doc.blocks.findIndex(x=>x.id===block.id),next={...doc,blocks:[...doc.blocks.slice(0,index+1),b,...doc.blocks.slice(index+1)]};
  try{if(commit(next)){if(b.type==="text")focusSnapshot(initialTarget(b),{start:0,end:0});else choose(initialTarget(b));return true;}return false;}catch(e){setMessage(e instanceof Error?e.message:"Could not add block.");return false;}
 }
 function insertBreak(kind:RichLayoutBreak["kind"],draft?:RichLayoutBreak){
  const marker=draft??{id:newId(),type:"layout_break" as const,kind,columns:1 as const,start:"continuous" as const};
  try{
   checkSectionBreak(ribbon?.paperLayout??DEFAULT_PAGE_LAYOUT,marker);
   const doc=documentRef.current,p=flow?flowPoint(flow,selectionRef.current.end):undefined;
   const result=insertDocumentBreak(doc,p?.entry.block.id??block.id,p?.offset??selectionRef.current.end,marker,newId);
   if(commit(result.document)){focusSnapshot({id:result.caret.id},result.caret);setBreakDialog(null);return true;}
   return false;
  }catch(e){setBreakError(e instanceof Error?e.message:"Unable to insert break.");if(!breakDialog)setMessage(e instanceof Error?e.message:"Unable to insert break.");return false;}
 }
 function openBreak(b?:RichLayoutBreak){
  setBreakError("");setBreakDialog({draft:b??{id:newId(),type:"layout_break",kind:"section",columns:(ribbon?.paperLayout?.columns??1)===1?2:1,start:"continuous"},editing:!!b});
 }
 function applyBreak(){
  if(!breakDialog)return;
  const {draft,editing}=breakDialog;
  try{
   checkSectionBreak(ribbon?.paperLayout??DEFAULT_PAGE_LAYOUT,draft);
   if(editing){if(updateBlock(draft.id,b=>b.type==="layout_break"?draft:b))setBreakDialog(null);}
   else insertBreak(draft.kind,draft);
  }catch(e){setBreakError(e instanceof Error?e.message:"Unable to change break.");}
 }
 function removeBlock(){
  const doc=documentRef.current;if(doc.blocks.length===1){const next=makeText();if(commit({...doc,blocks:[next]}))choose(initialTarget(next));return;}
  const index=doc.blocks.findIndex(b=>b.id===block.id),blocks=doc.blocks.filter(b=>b.id!==block.id);if(commit({...doc,blocks}))choose(initialTarget(blocks[Math.max(0,index-1)]));
 }
 function insertSavedContent(fragment:RichDocument,stripLayout=true){
  try{
   const result=insertRichContent(documentRef.current,fragment,block.id,newId,stripLayout);
   if(!commit(result.document))return false;
   const inserted=result.document.blocks.find(b=>b.id===result.firstId);
   if(inserted)choose(initialTarget(inserted));
   setMessage("Inserted "+result.blockCount+" editable block"+(result.blockCount===1?"":"s")+".");
   return true;
  }catch(e){setMessage(e instanceof Error?e.message:"Could not insert content.");return false;}
 }
 function duplicateBlock(){insertSavedContent({version:initial.version,blocks:[block]},false);}
 function changeOrder(step:-1|1){if(commit(moveRichBlock(documentRef.current,block.id,step)))focusSnapshot(initialTarget(block),{start:localOffset,end:localOffset});}
 function undo(redo=false){
  const h=history.current,from=redo?h.redo:h.undo,to=redo?h.undo:h.redo,next=from[from.length-1];if(!next)return;
  const previous=snapshot(documentRef.current);if(!commit(next.document,false))return;
  from.pop();to.push(previous);if(to.length>50)to.shift();
  const restored=next.document.blocks.find(b=>b.id===next.target.id)??next.document.blocks[0];
  const t=restored.id===next.target.id?next.target:initialTarget(restored);
  if(restored.type==="text"&&next.flow&&pageMode&&!standardInput)focusRaw(t,next.range,next.typing);
  else if(restored.type==="text"&&next.flow){const f=paragraphFlow(next.document,t.id);if(f){const p=flowPoint(f,next.range.start);focusSnapshot({id:p.entry.block.id},{start:p.offset,end:p.offset},next.typing);}}
  else if(restored.type==="text"||restored.type==="table"||restored.type==="equation"||restored.type==="image")focusSnapshot(t,next.range,next.typing);
  else choose(t);
  setRevision(v=>v+1);
 }
 function editText(next:string,previousSelection?:{start:number;end:number},nextSelection?:ParagraphRange){
  if(flow){
   try{
    const diff=flowTextDiff(flow.text,next,previousSelection??selectionRef.current,nextSelection);
    const result=replaceFlowText(documentRef.current,flow,diff.range,diff.text,newId,{marks:typing,format:typingFormat});
    if(!commit(result.document,true,previousSelection))return false;
    // WAK restores its own caret after ordinary input; map explicitly when
    // a range edit changed paragraph boundaries or IDs.
    focusSnapshot({id:result.caret.id},result.caret,{marks:typing,format:typingFormat});
    return true;
   }catch(e){setMessage(e instanceof Error?e.message:"Could not edit text.");return false;}
  }
  return updateBlock(effective.id,b=>{
   if(b.type==="text")return {...b,runs:replaceRichRunText(b.runs,next,typing,previousSelection,typingFormat)};
   if(b.type==="image"||b.type==="drawing")return {...b,caption:next};
   if(b.type==="math"||b.type==="layout_break")return b;
   if(b.type==="table")return {...b,rows:b.rows.map((row,i)=>i===(effective.row??0)?row.map((c,j)=>j===(effective.col??0)?next:c):row)};
   const field=effective.field==="numerator"?"numerator":effective.field==="denominator"?"denominator":"expression";
   return {...b,[field]:next};
  },previousSelection);
 }
 async function clipboard(command:"copy"|"cut"|"paste"){
  if(block.type!=="text"||previewOpen)return;
  const original=documentRef.current,t={...effective},range={...selectionRef.current};
  const start=Math.max(0,Math.min(value.length,range.start)),end=Math.max(start,Math.min(value.length,range.end));
  if(command!=="paste"&&start===end)return;
  try{
   if(!navigator.clipboard)throw Error("Clipboard access is unavailable.");
   let inserted="";
   if(command==="paste"){inserted=(await navigator.clipboard.readText()).replace(/\r\n?/g,"\n");if(!inserted)return;}
   else await navigator.clipboard.writeText(value.slice(start,end));
   if(!alive.current)return;
   if(command==="copy"){setMessage("Text copied.");return;}
   // Permissions or an OS clipboard dialog may be asynchronous. Do not
   // overwrite newer typing, a different question, or a moved selection.
   if(documentRef.current!==original||targetKey(activeTargetRef.current)!==targetKey(t)||selectionRef.current.start!==range.start||selectionRef.current.end!==range.end){
    setMessage(command==="cut"?"Text copied; selection changed, so nothing was cut.":"Selection changed. Paste again at the intended position.");return;
   }
   if(flow){
    const result=replaceFlowText(original,flow,{start,end},inserted,newId,{marks:typing,format:typingFormat});
    if(commit(result.document,true,range))focusSnapshot({id:result.caret.id},result.caret,result.typing);
    return;
   }
   const next=value.slice(0,start)+inserted+value.slice(end);
   if(updateBlock(t.id,b=>b.type==="text"?{...b,runs:replaceRichRunText(b.runs,next,typing,{start,end},typingFormat)}:b,range)){
    const caret=start+inserted.length;focusSnapshot(t,{start:caret,end:caret},{marks:typing,format:typingFormat});
   }
  }catch(e){if(alive.current)setMessage((e instanceof Error?e.message:"Clipboard access failed.")+" Use your device’s native cut, copy or paste instead.");}
 }
 function paragraphCommand(command:ParagraphCommand,range:ParagraphRange=selectionRef.current){
  if(block.type!=="text")return false;
  try{
   if(command==="backspace"||command==="delete"){
    const selected=pageRange();if(selected){replacePageRange(selected);return true;}
    if(range.start===range.end){
     const doc=documentRef.current,index=doc.blocks.findIndex(b=>b.id===block.id);
     const first=flow?.firstIndex??index,last=flow?.lastIndex??index;
     const adjacent=command==="backspace"&&range.start===0?doc.blocks[first-1]:
       command==="delete"&&range.end===(flow?.text.length??blockLength(block))?doc.blocks[last+1]:undefined;
     if(adjacent&&adjacent.type!=="text"){replacePageRange(objectSelection(adjacent.id));return true;}
    }
   }
   const opts={automaticLists,typing:{marks:typing,format:typingFormat}};
   const result=flow?commandFlow(documentRef.current,flow,range,command,newId,opts):editRichParagraph(documentRef.current,effective.id,range,command,newId,opts);
   if(!result)return false;
   if(result.document!==documentRef.current&&!commit(result.document,true,range))return true;
   if(flow&&["indent","outdent","list-indent","list-outdent","bullet","numbered"].includes(command))focusRaw({id:flow.id},range,result.typing);
   else focusSnapshot({id:result.caret.id},{start:result.caret.start,end:result.caret.end},result.typing);
   return true;
  }catch(e){setMessage(e instanceof Error?e.message:"Unable to edit this paragraph.");return true;}
 }
 function updateParagraphs(fn:(b:Extract<RichBlock,{type:"text"}>)=>Extract<RichBlock,{type:"text"}>){
  if(block.type!=="text")return false;
  try{return flow?commit(mapFlowParagraphs(documentRef.current,flow,selectionRef.current,fn)):updateBlock(block.id,b=>b.type==="text"?fn(b):b);}
  catch(e){setMessage(e instanceof Error?e.message:"Could not format paragraphs.");return false;}
 }
 function changeParagraphStyle(style:TextStyle){
  if(block.type!=="text")return;
  if(style==="bullet"||style==="numbered"){
   if(style!==block.style||flow&&selection.start!==selection.end)paragraphCommand(style);
   return;
  }
  const range=selectionRef.current;
  if(updateParagraphs(b=>({...b,style,paragraph:(isListParagraph(b)&&style==="paragraph")?{...b.paragraph,indent:undefined,firstLine:undefined}:b.paragraph})))focusRaw(effective,range,{marks:typing,format:typingFormat});
 }
 function format(mark:RichMark,range=selectionRef.current){
  if(block.type!=="text")return;
  const point=flow?flowPoint(flow,range.start):undefined;
  const active=typing??marksAt(point?.entry.block.runs??block.runs,point?.offset??range.start);
  if(range.start===range.end){
   const marks=active.includes(mark)?active.filter(m=>m!==mark):[...active.filter(m=>!(mark==="sup"&&m==="sub")&&!(mark==="sub"&&m==="sup")),mark];
   setTyping(normalizeMarks(marks));return;
  }
  try{
   if(flow)commit(markFlowRange(documentRef.current,flow,range,mark),true,range);
   else updateBlock(block.id,b=>b.type==="text"?{...b,runs:formatRichSelection(b.runs,range.start,range.end,mark)}:b);
   setTyping(undefined);setTypingFormat(undefined);
  }catch(e){setMessage(e instanceof Error?e.message:"Could not format text.");}
 }
 function changeTypography(patch:Partial<RichRunFormat>|null){
  if(block.type!=="text")return;
  if(selection.start===selection.end){
   setTypingFormat(patch===null?{}:{...currentFormat,...patch});return;
  }
  try{
   if(flow)commit(typographyFlowRange(documentRef.current,flow,selectionRef.current,patch));
   else updateBlock(block.id,b=>b.type==="text"?{...b,runs:patchRichSelection(b.runs,selection.start,selection.end,patch)}:b);
   setTypingFormat(undefined);
  }catch(e){setMessage(e instanceof Error?e.message:"Could not format text.");}
 }
 function changeParagraph(patch:Partial<RichParagraphFormat>|null){
  updateParagraphs(b=>({...b,paragraph:patch===null?undefined:{...b.paragraph,...patch}}));
 }
 function showMatch(m:RichMatch){
  focusSnapshot({id:m.id},{start:m.start,end:m.end});
 }
 function nextMatch(includeCurrent:boolean):RichMatch|undefined{
  const doc=documentRef.current,found=findRichText(doc,query,matchCase);
  const point=flow?flowPoint(flow,includeCurrent?selection.start:selection.end):undefined;
  const index=doc.blocks.findIndex(b=>b.id===(point?.entry.block.id??effective.id)),offset=point?.offset??(includeCurrent?selection.start:selection.end);
  return found.find(m=>{const n=doc.blocks.findIndex(b=>b.id===m.id);return n>index||n===index&&m.start>=offset;})??found[0];
 }
 function findNext(){
  const match=nextMatch(false);if(match){setFindOpen(false);requestAnimationFrame(()=>showMatch(match));}else setMessage("No matching text in this document section.");
 }
 function replaceMatch(all=false){
  const doc=documentRef.current,found=findRichText(doc,query,matchCase);
  if(!found.length){setMessage("No matching text in this document section.");return;}
  const selected=found.find(m=>flow?(flow.entries.some(e=>e.block.id===m.id&&e.start+m.start===selection.start&&e.start+m.end===selection.end)):m.id===effective.id&&m.start===selection.start&&m.end===selection.end)??nextMatch(true);
  const targets=all?found:selected?[selected]:[];
  if(!targets.length)return;
  try{
   const next=replaceRichMatches(doc,targets,replacement);
   if(!commit(next))return;
   if(!all&&selected){focusSnapshot({id:selected.id},{start:selected.start+replacement.length,end:selected.start+replacement.length});}
   setMessage(targets.length+" "+(targets.length===1?"match":"matches")+" replaced.");
  }catch(e){setMessage(e instanceof Error?e.message:"Could not replace text.");}
 }
 function openTable(creating=false,paste?:string){
  if(creating){setTableDialog({table:createTable(newId(),3,3),cell:{row:0,col:0},creating:true});return;}
  if(block.type==="table")setTableDialog({table:block,cell:{row:effective.row??0,col:effective.col??0},creating:false,paste});
 }
 function navigateTable(backwards=false){
  if(block.type!=="table")return false;
  const cell=nextDocumentTableCell(block,{row:effective.row??0,col:effective.col??0},backwards);
  if(!cell)return false;
  // Select existing content in the target cell for rapid sequential typing.
  focusSnapshot({id:block.id,...cell},{start:0,end:block.rows[cell.row][cell.col].length});return true;
 }
 function applyTable(table:RichTableBlock,cell:TableCell){
  if(!tableDialog)return false;
  // Verify the original table still exists and has not changed while the draft
  // modal was open. Never overwrite newer synchronized content.
  if(!tableDialog.creating){
   const current=documentRef.current.blocks.find(b=>b.id===tableDialog.table.id);
   if(!current||JSON.stringify(current)!==JSON.stringify(tableDialog.table))return false;
  }
  const ok=tableDialog.creating?addBlock(table):updateBlock(table.id,()=>table);
  if(ok){setTableDialog(null);focusSnapshot({id:table.id,...cell},{start:0,end:table.rows[cell.row][cell.col].length});}
  return !!ok;
 }
 async function importImage(file:File){
  if(imageBusy)return;setImageBusy(true);setMessage("");
  try{
   const image=await importRichIllustration(file);if(!alive.current)return;addBlock({id:newId(),type:"image",...image,caption:""});
  }catch(e){if(alive.current)setMessage(e instanceof Error?e.message:"Could not add image.");}
  finally{if(alive.current)setImageBusy(false);}
 }
 function mathInsert(text:string){setInsert({serial:++serial.current,text});}
 const activeIndex=initial.blocks.findIndex(b=>b.id===block.id);
 const selectedLabel=block.type==="table"?"Cell "+((effective.row??0)+1)+", "+((effective.col??0)+1):block.type==="equation"?(effective.field==="numerator"?"Numerator":effective.field==="denominator"?"Denominator":"Equation"):block.type==="image"?"Image caption":block.type==="drawing"?"Drawing caption":block.type==="math"?"Equation":block.type==="layout_break"?"Layout break":bodyLabel+" · "+labels[block.style];
 const maxLength=(block.type==="image"||block.type==="drawing")?500:block.type==="equation"?1000:block.type==="table"?2000:MAX_RICH_TEXT;
 // Mixed font runs are rendered and edited directly; the container
 // supplies only the paragraph defaults, not a flattened run style.
 const paragraphSize=block.type==="text"?(block.style==="heading1"?"20px":block.style==="heading2"?"17px":block.style==="heading3"?"15px":"13px"):"13px";
 const listMarker=block.type==="text"&&block.style==="bullet"?"•":block.type==="text"&&block.style==="numbered"?(()=>{let n=1;for(let i=activeIndex-1;i>=0;i--){const b=initial.blocks[i];if(b.type!=="text"||b.style!=="numbered")break;n++;}return n+".";})():undefined;
 const writingStyle:React.CSSProperties|undefined=block.type==="text"?{
  textAlign:block.align,lineHeight:block.paragraph?.line??1.45,
  fontSize:paragraphSize,"--wak-paragraph-size":paragraphSize,
  color:"var(--rich-paper-ink,#18212d)",fontWeight:block.style.startsWith("heading")?700:400,
  paddingLeft:block.paragraph?.indent!==undefined?(block.paragraph.indent+4)+"pt":undefined,
  textIndent:block.paragraph?.firstLine!==undefined?block.paragraph.firstLine+"pt":undefined,
  marginTop:block.paragraph?.before!==undefined?block.paragraph.before+"pt":undefined,marginBottom:block.paragraph?.after!==undefined?block.paragraph.after+"pt":undefined
 } as React.CSSProperties:undefined;
 const titleField=<label className={pageMode?"wak-paper-title-field":undefined}><span className={pageMode?"wak-sr-only":undefined}>Title</span><input aria-label="Document title" required value={title} maxLength={160} onChange={e=>onTitleChange(e.target.value)}/></label>;
 let numbering=0;
 const wrapPaper=(children:React.ReactNode)=>embedded?children:<DocumentPaperCanvas fragment={fragment&&!showDocumentDesign}>{children}</DocumentPaperCanvas>;
 return <div className={"rich-editor"+(embedded?" rich-embedded-editor":"")} data-revision={revision}>
  <style>{css}</style>
  <RibbonSlot tab="insert" label="Content"><div className="rich-toolbar" role="group" aria-label="Document tools">
   <button type="button" onClick={()=>addBlock(makeText())} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>+ Text</button>
   <button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>insertBreak("page")} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>Page break</button>
  </div></RibbonSlot>
  <RibbonSlot tab="layout" label="Breaks"><div className="rich-toolbar"><button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>insertBreak("page")} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>Page break</button><button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>insertBreak("column")} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>Column break</button><button type="button" onClick={()=>openBreak()} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>Section break</button>{block.type==="layout_break"&&<button type="button" onClick={()=>openBreak(block)}>Edit break</button>}</div></RibbonSlot>
  {tableDialog&&<AuthoringDialog title={tableDialog.creating?"Insert table":"Edit table"} onClose={()=>setTableDialog(null)}><TableDesigner initial={tableDialog.table} initialCell={tableDialog.cell} creating={tableDialog.creating} initialPaste={tableDialog.paste} onApply={applyTable}/></AuthoringDialog>}
  {breakDialog&&<AuthoringDialog title={breakDialog.editing?"Edit layout break":"Insert layout break"} onClose={()=>setBreakDialog(null)}><div className="rich-paragraph"><label>Break type<select value={breakDialog.draft.kind} onChange={e=>{const kind=e.target.value as RichLayoutBreak["kind"];setBreakDialog(v=>v?{...v,draft:{...v.draft,kind}}:v);setBreakError("");}}><option value="page">Page</option><option value="column">Column</option><option value="section">Section</option></select></label>{breakDialog.draft.kind==="section"&&<><label>Columns<select value={breakDialog.draft.columns} onChange={e=>{const columns=Number(e.target.value) as RichLayoutBreak["columns"];setBreakDialog(v=>v?{...v,draft:{...v.draft,columns}}:v);setBreakError("");}}>{([1,2,3] as const).map(n=><option key={n} value={n} disabled={!columnsFit(ribbon?.paperLayout??DEFAULT_PAGE_LAYOUT,n)}>{n}</option>)}</select></label><label>Start<select value={breakDialog.draft.start} onChange={e=>{const start=e.target.value as RichLayoutBreak["start"];setBreakDialog(v=>v?{...v,draft:{...v.draft,start}}:v);}}><option value="continuous">On same page</option><option value="next_page">Next page</option></select></label></>}{breakError&&<small role="alert">{breakError}</small>}<button type="button" onClick={applyBreak}>{breakDialog.editing?"Apply":"Insert"}</button></div></AuthoringDialog>}
  <RibbonSlot tab="insert" label="Tables"><button type="button" onClick={()=>openTable(true)} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>+ Table</button></RibbonSlot>
  <RibbonSlot tab="insert" label="Equations"><div className="rich-toolbar">
   <button type="button" onClick={()=>addBlock(newMath(newId()))} disabled={initial.blocks.length>=MAX_RICH_BLOCKS}>+ Equation</button>
  </div></RibbonSlot>
  <RibbonSlot tab="insert" label="Illustrations"><div className="rich-toolbar">
   <button type="button" onClick={()=>fileRef.current?.click()} disabled={imageBusy||initial.blocks.length>=MAX_RICH_BLOCKS||richImageCount(initial)>=MAX_RICH_IMAGES}>{imageBusy?"Preparing…":"+ Image"}</button>
   <button type="button" disabled={initial.blocks.length>=MAX_RICH_BLOCKS} onClick={()=>addBlock(newDrawing(newId()))}>+ Drawing</button>
   <button type="button" disabled={initial.blocks.length>=MAX_RICH_BLOCKS} aria-expanded={diagramsOpen} onClick={()=>setDiagramsOpen(v=>!v)}>+ Diagram</button>
   <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{display:"none"}} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void importImage(file);}}/>
  </div></RibbonSlot>
  {reuseContext&&<RibbonSlot tab="insert" label="Reuse"><button type="button" aria-expanded={reuseOpen} onClick={()=>setReuseOpen(v=>!v)}>Insert saved content</button></RibbonSlot>}
  {pageMode&&!previewOpen&&<RibbonSlot tab="home" label="Selection"><button type="button" onPointerDown={e=>e.preventDefault()} onClick={selectAllPage}>Select all</button><button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>{const selected=pageRange();if(selected)replacePageRange(selected);else if(block.type!=="text")replacePageRange(objectSelection(block.id));else if(selectionRef.current.start!==selectionRef.current.end)editText(value.slice(0,selectionRef.current.start)+value.slice(selectionRef.current.end),selectionRef.current);}}>Delete selection</button></RibbonSlot>}
  {block.type==="text"&&!previewOpen&&<RibbonSlot tab="home" label="Clipboard"><button type="button" aria-label="Cut selected text" disabled={selection.start===selection.end} onPointerDown={e=>e.preventDefault()} onClick={()=>void clipboard("cut")}>Cut</button><button type="button" aria-label="Copy selected text" disabled={selection.start===selection.end} onPointerDown={e=>e.preventDefault()} onClick={()=>void clipboard("copy")}>Copy</button><button type="button" aria-label="Paste plain text" onPointerDown={e=>e.preventDefault()} onClick={()=>void clipboard("paste")}>Paste</button></RibbonSlot>}
  <RibbonSlot tab="home" label="Editing"><div className="rich-toolbar">   <button type="button" aria-label="Undo document change" disabled={!history.current.undo.length} onClick={()=>undo()}>↶</button>
   <button type="button" aria-label="Redo document change" disabled={!history.current.redo.length} onClick={()=>undo(true)}>↷</button>
   <button type="button" aria-expanded={findOpen} onClick={()=>setFindOpen(v=>!v)}>Find / Replace</button>
  </div></RibbonSlot>
  <RibbonSlot tab="view" label="Editor view"><button type="button" aria-pressed={previewOpen} onClick={()=>setPreviewOpen(v=>!v)}>{previewOpen?"Return to editing":"Formatted view"}</button>{pageMode&&<button type="button" aria-pressed={standardInput} onClick={()=>{
    if(flow){const p=flowPoint(flow,selectionRef.current.start);setTarget({id:p.entry.block.id});setSelection({start:p.offset,end:p.offset});setPick({serial:++serial.current,start:p.offset,end:p.offset});}
    else if(block.type==="text"){const f=paragraphFlow(documentRef.current,block.id);if(f){const r=flowLocalRange(f,block.id,selectionRef.current);setTarget({id:f.id});setSelection(r);setPick({serial:++serial.current,...r});}}
    setStandardInput(v=>!v);
   }}>{standardInput?"Rich text input":"Standard text input"}</button>}</RibbonSlot>
  {reuseOpen&&reuseContext&&<AuthoringDialog title="Insert saved content" onClose={()=>setReuseOpen(false)}><DocumentReusePanel context={reuseContext} onInsert={insertSavedContent} onClose={()=>setReuseOpen(false)}/></AuthoringDialog>}
  {diagramsOpen&&<AuthoringDialog title="Insert diagram" onClose={()=>setDiagramsOpen(false)}><EducationalDiagramPicker onInsert={b=>{const ok=addBlock(b);if(ok)setDiagramsOpen(false);return ok;}}/></AuthoringDialog>}
  {findOpen&&<AuthoringDialog title="Find and replace" onClose={()=>setFindOpen(false)}><section className="rich-find" aria-label="Find and replace in this document section">
   <input aria-label="Find text" placeholder="Find text" value={query} maxLength={160} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();findNext();}}}/>
   <input aria-label="Replacement text" placeholder="Replace with" value={replacement} maxLength={2000} onChange={e=>setReplacement(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();replaceMatch();}}}/>
   <label className="rich-find-case"><input type="checkbox" checked={matchCase} onChange={e=>setMatchCase(e.target.checked)}/> Match case</label>
   <span role="status">{matches.length} {matches.length===1?"match":"matches"}</span>
   <button type="button" disabled={!matches.length} onClick={findNext}>Find next</button>
   <button type="button" disabled={!matches.length} onClick={()=>replaceMatch()}>Replace</button>
   <button type="button" disabled={!matches.length} onClick={()=>replaceMatch(true)}>Replace all</button>
   {message&&<small role="status">{message}</small>}<button type="button" onClick={()=>setFindOpen(false)}>Close</button>
  </section></AuthoringDialog>}
  {message&&!findOpen&&<div className="rich-status" role="status">{message}</div>}
  {wrapPaper(<div ref={pageRef} tabIndex={pageMode?-1:undefined} data-document-selected={pageSelection==="all"?"true":undefined}
    className={"rich-layout"+(pageMode?" rich-paper-surface"+(fragment?" rich-paper-fragment":"")+(embedded?" rich-embedded":"")+(plainPaper?" rich-plain-paper":""):"")}
    onKeyDownCapture={paperKey} onCopyCapture={e=>pageClipboard(e,"copy")} onCutCapture={e=>pageClipboard(e,"cut")} onPasteCapture={e=>pageClipboard(e,"paste")}
    onPointerDownCapture={e=>{if(!(e.target as HTMLElement).closest("[data-paper-selection-action]"))setPageSelection(null);}}>
   {pageSelection==="all"&&<div className="rich-selection-actions" data-paper-selection-action="true" style={{order:0}}><button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>replacePageRange(wholeDocumentSelection(documentRef.current))}>Delete selected content</button><button type="button" onClick={()=>setPageSelection(null)}>Cancel</button></div>}
   {pageMode&&!embedded&&(!fragment||showDocumentDesign)&&<DocumentPaperHeading/>}{pageMode&&!embedded&&<>{!plainPaper&&!(ribbon?.hasPublication&&(!fragment||showDocumentDesign))&&<div className="rich-paper-title" ref={setTitleHost}/>}{ribbon?.paperWatermark&&<img className="rich-paper-watermark" alt="" aria-hidden="true" src={ribbon.paperWatermark}/>}</>}
   <div data-rich-model-id={pageMode&&block.type==="text"&&!flow?block.id:undefined} className={"rich-controls"+(pageMode?" rich-paper-active":"")+(flow?.lastIndex===initial.blocks.length-1?" rich-flow-end":"")} style={pageMode?{order:((flow?.firstIndex??activeIndex)+1)*2+(inlineObjectPreview?1:0),display:previewOpen?"none":undefined}:undefined}>
    {ribbon&&initial.blocks.length>1&&<RibbonSlot tab="home" label="Go to block"><label className="rich-block-picker">Content block<select value={block.id} onChange={e=>{const next=initial.blocks.find(b=>b.id===e.target.value);if(next)choose(initialTarget(next));}}>{initial.blocks.map((b,i)=><option key={b.id} value={b.id}>{i+1}. {b.type==="text"?richRunText(b.runs).trim().slice(0,44)||"Text":b.type.replace("_"," ")}</option>)}</select></label></RibbonSlot>}
    <RibbonSlot tab="home" label="Content blocks">    <div className="rich-section-head"><strong>Editing {activeIndex+1} of {initial.blocks.length}</strong><div className="rich-order"><button type="button" aria-label="Move block up" disabled={activeIndex===0} onClick={()=>changeOrder(-1)}>↑</button><button type="button" aria-label="Move block down" disabled={activeIndex===initial.blocks.length-1} onClick={()=>changeOrder(1)}>↓</button><button type="button" disabled={initial.blocks.length>=MAX_RICH_BLOCKS} onClick={duplicateBlock}>Duplicate block</button><button type="button" onClick={removeBlock}>Remove</button></div></div></RibbonSlot>
    {block.type==="text"&&<RibbonSlot tab="home" label="Font"><div className="rich-format" role="group" aria-label="Text formatting">
     <select aria-label="Font family" value={currentFormat.font??""} onChange={e=>changeTypography({font:e.target.value?e.target.value as RichFont:undefined})}><option value="">Default font</option>{RICH_FONTS.map(f=><option key={f} value={f}>{f}</option>)}</select>
     <select aria-label="Font size" value={currentFormat.size??""} onChange={e=>changeTypography({size:e.target.value?Number(e.target.value):undefined})}><option value="">Default size</option>{Array.from(new Set([8,9,10,11,12,14,16,18,20,22,24,28,32,36,40,48,56,64,72,...(currentFormat.size?[currentFormat.size]:[])])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n} pt</option>)}</select>
     {markButtons.map(m=><button key={m.mark} type="button" title={m.title} aria-label={m.title} aria-pressed={currentMarks.includes(m.mark)} className={currentMarks.includes(m.mark)?"rich-active":""} onPointerDown={e=>e.preventDefault()} onClick={()=>format(m.mark)}>{m.label}</button>)}
     <button type="button" aria-expanded={coloursOpen} onClick={()=>setColoursOpen(v=>!v)}>Colour</button>
    </div></RibbonSlot>}
    {block.type==="text"&&<RibbonSlot tab="home" label="Paragraph"><div className="rich-format" role="group" aria-label="Paragraph formatting">
     <select aria-label="Paragraph style" value={block.style} onChange={e=>changeParagraphStyle(e.target.value as TextStyle)}>{TEXT_STYLES.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select>
     <select aria-label="Text alignment" value={block.align} onChange={e=>updateParagraphs(b=>({...b,align:e.target.value as RichAlign}))}>{ALIGNMENTS.map(a=><option key={a} value={a}>{a[0].toUpperCase()+a.slice(1)}</option>)}</select>
     <button type="button" aria-expanded={paragraphOpen} onClick={()=>setParagraphOpen(v=>!v)}>Spacing &amp; indent</button>

     <button type="button" title="Bulleted list" aria-label="Bulleted list" aria-pressed={block.style==="bullet"} className={block.style==="bullet"?"rich-active":""} onPointerDown={e=>e.preventDefault()} onClick={()=>paragraphCommand("bullet")}>• List</button>
     <button type="button" title="Numbered list" aria-label="Numbered list" aria-pressed={block.style==="numbered"} className={block.style==="numbered"?"rich-active":""} onPointerDown={e=>e.preventDefault()} onClick={()=>paragraphCommand("numbered")}>1. List</button>
     <button type="button" aria-label="Decrease indent" disabled={!(block.paragraph?.indent??0)} onPointerDown={e=>e.preventDefault()} onClick={()=>paragraphCommand("outdent")}>← Indent</button>
     <button type="button" aria-label="Increase indent" disabled={(block.paragraph?.indent??0)>=144} onPointerDown={e=>e.preventDefault()} onClick={()=>paragraphCommand("indent")}>Indent →</button>
     <button type="button" aria-pressed={automaticLists} className={automaticLists?"rich-active":""} onPointerDown={e=>e.preventDefault()} onClick={toggleAutomaticLists}>Auto lists</button>
    </div></RibbonSlot>}
    {block.type==="text"&&coloursOpen&&<AuthoringDialog title="Font colour and highlighting" onClose={()=>setColoursOpen(false)}><div className="rich-format rich-colours" aria-label="Font colour and highlighting">
     <label className="rich-color" title="Text colour">Text colour <input type="color" aria-label="Text colour" value={currentFormat.color??"#18212D"} onChange={e=>changeTypography({color:e.target.value})}/></label>
     <label className="rich-color" title="Highlight colour">Highlight <input type="color" aria-label="Highlight colour" value={currentFormat.highlight??"#FFFF00"} onChange={e=>changeTypography({highlight:e.target.value})}/></label>
     <button type="button" title="Apply yellow highlight" onPointerDown={e=>e.preventDefault()} onClick={()=>changeTypography({highlight:currentFormat.highlight??"#FFFF00"})}>Highlight</button>
     <button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>changeTypography({highlight:undefined})}>No highlight</button>
     <button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>changeTypography(null)}>Reset font</button>
    </div></AuthoringDialog>}
    {block.type==="text"&&paragraphOpen&&<AuthoringDialog title="Paragraph spacing and indentation" onClose={()=>setParagraphOpen(false)}><div className="rich-paragraph" aria-label="Paragraph spacing and indentation">
     <label>Line spacing<select value={block.paragraph?.line??""} onChange={e=>changeParagraph({line:e.target.value?Number(e.target.value):undefined})}><option value="">Default</option>{RICH_LINE_SPACINGS.map(v=><option value={v} key={v}>{v}</option>)}</select></label>
     {([{key:"before",label:"Before (pt)",max:72},{key:"after",label:"After (pt)",max:72},{key:"indent",label:"Left indent (pt)",max:144},{key:"firstLine",label:"First line (pt)",max:72}] as const).map(f=><label key={f.key}>{f.label}<select value={block.paragraph?.[f.key]??""} onChange={e=>changeParagraph({[f.key]:e.target.value?Number(e.target.value):undefined})}><option value="">Default</option>{Array.from(new Set([0,3,6,9,12,18,24,36,48,72,...(f.max>72?[96,120,144]:[]),...(block.paragraph?.[f.key]!==undefined?[block.paragraph[f.key]!]:[])])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}</option>)}</select></label>)}
     <button type="button" onClick={()=>changeParagraph(null)}>Reset spacing</button>
    </div></AuthoringDialog>}
    {block.type==="table"&&<RibbonSlot tab="home" label="Table tools"><div className="rich-format"><button type="button" onClick={()=>openTable()}>Edit table…</button><button type="button" disabled={(effective.row??0)===0&&(effective.col??0)===0} onClick={()=>navigateTable(true)}>← Cell</button><button type="button" disabled={(effective.row??0)===block.rows.length-1&&(effective.col??0)===block.rows[0].length-1} onClick={()=>navigateTable()}>Cell →</button><button type="button" aria-pressed={block.header} className={block.header?"rich-active":""} onClick={()=>updateBlock(block.id,b=>b.type==="table"?{...b,header:!b.header}:b)}>Header row</button></div></RibbonSlot>}
    {block.type==="equation"&&<RibbonSlot tab="home" label="Equation tools"><div className="rich-format"><button type="button" className={block.mode==="linear"?"rich-active":""} onClick={()=>{updateBlock(block.id,b=>b.type==="equation"?{...b,mode:"linear"}:b);choose({id:block.id,field:"expression"});}}>Linear</button><button type="button" className={block.mode==="fraction"?"rich-active":""} onClick={()=>{updateBlock(block.id,b=>b.type==="equation"?{...b,mode:"fraction"}:b);choose({id:block.id,field:"numerator"});}}>Fraction</button>{block.mode==="fraction"&&<><button type="button" className={effective.field==="numerator"?"rich-active":""} onClick={()=>choose({id:block.id,field:"numerator"})}>Numerator</button><button type="button" className={effective.field==="denominator"?"rich-active":""} onClick={()=>choose({id:block.id,field:"denominator"})}>Denominator</button></>}{mathSymbols.map(s=><button type="button" key={s} onPointerDown={e=>e.preventDefault()} onClick={()=>mathInsert(s)}>{s}</button>)}</div></RibbonSlot>}
    {block.type==="image"&&<RibbonSlot tab="home" label="Picture tools"><div className="rich-format" aria-label="Image positioning"><select aria-label="Image width" value={block.layout?.widthPercent??""} onChange={e=>updateBlock(block.id,b=>b.type==="image"?{...b,layout:{align:"center",rotation:0,...b.layout,widthPercent:Number(e.target.value)}}:b)}><option value="" disabled>Original width</option>{Array.from(new Set([25,40,50,65,75,100,block.layout?.widthPercent??100])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n}% width</option>)}</select><select aria-label="Image alignment" value={block.layout?.align??"center"} onChange={e=>updateBlock(block.id,b=>b.type==="image"?{...b,layout:{widthPercent:100,rotation:0,...b.layout,align:e.target.value as RichImageLayout["align"]}}:b)}>{["left","center","right"].map(a=><option key={a}>{a}</option>)}</select><button type="button" onClick={()=>updateBlock(block.id,b=>b.type==="image"?{...b,layout:{widthPercent:100,align:"center",...b.layout,rotation:(((b.layout?.rotation??0)+90)%360) as RichImageLayout["rotation"]}}:b)}>Rotate 90°</button><button type="button" onClick={()=>updateBlock(block.id,b=>b.type==="image"?{...b,layout:undefined}:b)}>Reset position</button></div></RibbonSlot>}
    {pageMode&&!previewOpen&&(block.type==="math"||block.type==="drawing")&&<div className="rich-object-actions" data-paper-selection-action="true"><button type="button" onClick={()=>replacePageRange(objectSelection(block.id))}>Delete {block.type==="math"?"equation":"drawing"}</button></div>}
    {block.type==="layout_break"?(plainPaper?null:pageMode&&titleHost?createPortal(titleField,titleHost):!pageMode?titleField:null):block.type==="math"?<MathEditor hideTitle={plainPaper} key={block.id} value={block} title={title} onTitleChange={onTitleChange} onChange={v=>updateBlock(block.id,()=>v)} wakEnabled={actualWak} onWakToggle={actualWakToggle} paperTitleHost={pageMode?titleHost:undefined} onUndo={()=>undo()} onRedo={()=>undo(true)}/>:block.type==="drawing"?<DrawingEditor hideTitle={plainPaper} key={block.id} value={block} imageCount={richImageCount(initial)} title={title} onTitleChange={onTitleChange} onChange={v=>updateBlock(block.id,()=>v)} wakEnabled={actualWak} onWakToggle={actualWakToggle} paperTitleHost={pageMode?titleHost:undefined} onUndo={()=>undo()} onRedo={()=>undo(true)}/>:<WakDocumentEditor hideTitle={plainPaper} richRuns={pageMode&&!standardInput&&block.type==="text"?block.runs:undefined} richParagraphs={flow?.entries.map(e=>e.block)} paperListMarker={flow?undefined:listMarker} paperBody={pageMode&&block.type==="text"} paperBodyStyle={flow?undefined:writingStyle} wakEnabled={actualWak} onWakToggle={actualWakToggle} paperTitleHost={pageMode?titleHost:undefined} title={title} body={value} bodyLabel={selectedLabel} bodyIdentity={targetKey(effective)} bodyRows={block.type==="text"?9:4} bodyMaxLength={maxLength} onTitleChange={onTitleChange} onBodyChange={editText} onBodySelection={range=>{if(flow&&(selectionRef.current.start!==range.start||selectionRef.current.end!==range.end)){setTyping(undefined);setTypingFormat(undefined);}setSelection(range);}} onBodyParagraphCommand={block.type==="text"?paragraphCommand:undefined} onBodyTab={block.type==="table"?navigateTable:undefined} onBodyTablePaste={block.type==="table"?text=>{if(!text.includes("\t"))return false;openTable(false,text);return true;}:undefined} onBodyUndo={()=>undo()} onBodyRedo={()=>undo(true)} onBodyFormat={format} bodyInsert={insert} bodySelect={pick}/>}
   </div>
   <div className={"rich-preview"+(pageMode?" rich-paper-flow":"")} aria-label={pageMode?"Document page content":"Document content preview"}>
    {!pageMode&&<div className="rich-preview-title">{title||"Untitled document"}</div>}
    {initial.blocks.map((b,index)=>{
     const selected=flow?flow.entries.some(e=>e.block.id===b.id):b.id===effective.id;
     const rendered=(()=>{
     if(b.type==="text"){
      if(b.style==="numbered")numbering++;else numbering=0;
      const marker=b.style==="bullet"?"•":b.style==="numbered"?numbering+".":undefined;
      return <div key={b.id} className={"rich-preview-block rich-style-"+b.style+(selected?" rich-preview-active":"")+(marker?" rich-preview-list":"")} role="button" tabIndex={0} onClick={e=>{if(pageRef.current&&nativeDocumentSelection(pageRef.current,documentRef.current))return;const content=e.currentTarget.querySelector<HTMLElement>(".rich-run-content");activate({id:b.id},b,content?inlineOffsetAtPoint(content,e.clientX,e.clientY)??undefined:undefined);}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();activate({id:b.id},b);}}} style={{textAlign:b.align,lineHeight:b.paragraph?.line,marginTop:b.paragraph?.before!==undefined?b.paragraph.before+"pt":undefined,marginBottom:b.paragraph?.after!==undefined?b.paragraph.after+"pt":undefined,paddingLeft:b.paragraph?.indent!==undefined?("calc(5px + "+b.paragraph.indent+"pt)"):undefined,textIndent:!marker&&b.paragraph?.firstLine!==undefined?b.paragraph.firstLine+"pt":undefined}}>
       {marker&&<span className="rich-preview-list-marker" aria-hidden="true">{marker}</span>}<span className="rich-run-content" data-empty={!richRunText(b.runs)}>{b.runs.map((r,i)=><StyledRun key={i} {...r}/>)}</span>
      </div>;
     }
     numbering=0;
     if(b.type==="table")return <div key={b.id} className={"rich-preview-block rich-table-wrap"+(selected?" rich-preview-active":"")}><table>{b.header&&<thead><tr>{b.rows[0].map((cell,j)=><th scope="col" key={j}><button type="button" aria-label={`Edit row 1, column ${j+1}`} className={selected&&effective.row===0&&effective.col===j?"rich-cell-active":""} onClick={()=>activate({id:b.id,row:0,col:j},b)}>{cell||" "}</button></th>)}</tr></thead>}<tbody>{b.rows.map((row,i)=>b.header&&i===0?null:<tr key={i}>{row.map((cell,j)=><td key={j}><button type="button" aria-label={`Edit row ${i+1}, column ${j+1}`} className={selected&&effective.row===i&&effective.col===j?"rich-cell-active":""} onClick={()=>activate({id:b.id,row:i,col:j},b)}>{cell||" "}</button></td>)}</tr>)}</tbody></table></div>;
     if(b.type==="equation")return <button type="button" key={b.id} className={"rich-preview-block rich-equation"+(selected?" rich-preview-active":"")} onClick={()=>activate(initialTarget(b),b)}>{b.mode==="fraction"?<span className="rich-fraction"><span>{b.numerator||"□"}</span><span>{b.denominator||"□"}</span></span>:b.expression||"Equation"}</button>;
     if(b.type==="layout_break")return <button type="button" key={b.id} className={"rich-preview-block rich-layout-break"+(selected?" rich-preview-active":"")} onClick={()=>{choose({id:b.id});openBreak(b);}}>{b.kind==="section"?"Section break · "+b.columns+" column(s) · "+(b.start==="next_page"?"next page":"continuous"):b.kind==="column"?"Column break":"Page break"}</button>;
     if(b.type==="math")return <button type="button" key={b.id} className={"rich-preview-block rich-equation"+(selected?" rich-preview-active":"")} onClick={()=>activate({id:b.id},b)}><MathPreview formula={b.formula}/></button>;
     if(b.type==="drawing")return <button type="button" key={b.id} className={"rich-preview-block rich-image"+(selected?" rich-preview-active":"")} onClick={()=>activate({id:b.id},b)}><img src={drawingSvgDataUrl(b)} alt={b.caption||"Drawing"} style={{width:"100%",maxHeight:"none"}}/>{b.caption&&<span>{b.caption}</span>}</button>;
     return <button type="button" key={b.id} className={"rich-preview-block rich-image"+(selected?" rich-preview-active":"")} onClick={()=>activate({id:b.id},b)}><img src={imageLayoutDataUrl(b)} alt={b.caption||"Document illustration"} style={b.layout?{width:b.layout.widthPercent+"%",maxHeight:"none",marginLeft:b.layout.align==="left"?0:"auto",marginRight:b.layout.align==="right"?0:"auto"}:undefined}/>{b.caption&&<span>{b.caption}</span>}</button>;
     })();
     if(pageMode&&!previewOpen&&selected&&!inlineObjectPreview)return null;
     return pageMode?<div key={b.id} data-rich-model-id={b.id} data-object-selected={pageSelection===b.id?"true":undefined} className="rich-paper-block" style={{order:(index+1)*2}}>
      {b.type!=="text"&&!previewOpen&&<div className="rich-object-actions" data-paper-selection-action="true">
       {pageSelection===b.id?<><button type="button" onPointerDown={e=>e.preventDefault()} onClick={()=>replacePageRange(objectSelection(b.id))}>Delete {b.type==="layout_break"?"break":b.type==="math"?"equation":b.type}</button><button type="button" onClick={()=>setPageSelection(null)}>Cancel</button></>:<button type="button" aria-label={"Select "+(b.type==="layout_break"?"break":b.type==="math"?"equation":b.type)} onPointerDown={e=>e.preventDefault()} onClick={()=>selectObject(b.id)}>Select {b.type==="layout_break"?"break":b.type==="math"?"equation":b.type}</button>}
      </div>}{rendered}</div>:rendered;
    })}
   </div>
  {pageMode&&!embedded&&(!fragment||showDocumentDesign)&&<DocumentPaperFooter/>}</div>)}
 </div>;
}
const css=`
.rich-editor{min-width:0}.rich-layout-break{width:100%;border-top:1px dashed currentColor!important;border-bottom:1px dashed currentColor!important;text-align:center;font-size:12px;opacity:.8}
.rich-toolbar,.rich-format,.rich-order{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.rich-toolbar{position:sticky;top:0;z-index:4;background:var(--surface,#fff);padding:5px 0;border-bottom:1px solid var(--border,#d4dae3);margin-bottom:8px}
.rich-toolbar button,.rich-format button,.rich-order button{padding:6px 8px!important;min-height:32px}
.rich-format{margin:8px 0}.rich-format select{width:auto;min-height:32px;padding:5px!important;font-size:12px!important}
.rich-colours{padding:6px;border:1px solid var(--border,#d4dae3);border-radius:7px}.rich-format .rich-color{display:inline-flex!important;flex-direction:row!important;align-items:center;gap:3px;font-size:11px;margin:0!important;padding:4px;border:1px solid var(--border,#d4dae3);border-radius:5px;white-space:nowrap}
.rich-format .rich-color input{width:24px!important;height:24px;padding:1px!important;border:0!important;cursor:pointer}
.rich-find,.rich-paragraph{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:7px;background:var(--surface-2,var(--surface,#fff));border:1px solid var(--border,#d4dae3);border-radius:7px;margin:0 0 8px;font-size:12px}
.rich-find>input{flex:1 1 130px;min-width:0;width:auto!important}.rich-find-case{display:flex!important;flex-direction:row!important;align-items:center;gap:4px;margin:0!important}.rich-find-case input{width:auto!important}
.rich-paragraph label{flex:1 1 100px;min-width:85px;margin:0!important;font-size:11px}.rich-paragraph select{width:100%;font-size:12px!important}.rich-paragraph button{align-self:flex-end}
.rich-format .rich-active{border-color:var(--primary-color,#8a38cb)!important;background:color-mix(in srgb,var(--primary-color,#8a38cb) 15%,var(--surface,#fff))!important}
.rich-layout{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:10px;align-items:start}
.rich-layout.rich-writing-only{grid-template-columns:minmax(0,1fr)}.rich-block-picker{max-width:360px}.rich-controls,.rich-preview{min-width:0}.rich-section-head{display:flex;align-items:center;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:12px}
.rich-preview{border:1px solid #cdd2db;background:#fff;color:#141c26;border-radius:9px;padding:10px;min-height:250px;font-family:Arial,"Noto Sans",sans-serif;line-height:1.5;overflow:hidden}
.rich-preview-title{font-size:18px;font-weight:700;text-align:center;padding:5px 0 10px;border-bottom:1px solid #d4d9df;overflow-wrap:anywhere}
.rich-preview-block{display:block;padding:7px 5px;border:1px solid transparent;border-radius:4px;min-height:28px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.45;cursor:pointer;width:100%;text-align:left;background:#fff!important;color:#18212d!important;font-weight:400!important}
.rich-preview-active{border-color:var(--primary-color,#8a38cb)!important;background:#faf8ff!important}
.rich-style-heading1{font-size:20px;font-weight:700!important}.rich-style-heading2{font-size:17px;font-weight:700!important}.rich-style-heading3{font-size:15px;font-weight:700!important}
.rich-placeholder,.rich-run-content[data-empty="true"]::before{color:#8993a0;font-style:italic}.rich-run-content[data-empty="true"]::before{content:"Type text…";pointer-events:none}.rich-preview-block.rich-preview-list{display:grid;grid-template-columns:minmax(18px,max-content) minmax(0,1fr);gap:4px;align-items:start}.rich-preview-list-marker{text-align:right;white-space:nowrap}.rich-preview-list .rich-run-content{min-width:0}.rich-table-wrap{overflow:auto}
.rich-table-wrap table{border-collapse:collapse;table-layout:fixed;width:100%}
.rich-table-wrap th,.rich-table-wrap td{border:1px solid #aeb5be;min-width:40px}
.rich-table-wrap th{background:#eceff3}
.rich-table-wrap button{width:100%;min-height:34px;background:transparent!important;border:0!important;border-radius:0!important;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--rich-paper-ink,#18212d)!important;text-align:left;font-weight:inherit!important}
.rich-table-wrap .rich-cell-active{outline:2px solid var(--primary-color,#8a38cb);outline-offset:-2px}
.rich-equation{text-align:center;font-family:"Cambria Math","Noto Sans",serif;font-size:16px}
.rich-fraction{display:inline-flex;flex-direction:column;text-align:center;align-items:stretch;min-width:30px;max-width:100%}.rich-fraction span{padding:2px 5px;overflow-wrap:anywhere}.rich-fraction span:first-child{border-bottom:1px solid currentColor}
.rich-image{text-align:center}.rich-image img{display:block;width:auto;max-width:100%;max-height:240px;object-fit:contain;margin:auto}.rich-image span{font-size:11px}
.rich-status{font-size:12px;padding:6px;color:var(--text,#172033);background:var(--surface-2,#eee);border-radius:6px;margin:5px 0}
@media(max-width:720px){.rich-layout{grid-template-columns:1fr}.rich-preview{min-height:140px}.rich-toolbar{position:static}}

/* Adjacent paragraphs share a continuous text surface; objects retain their own editors. */
.rich-layout.rich-paper-surface{position:relative;isolation:isolate;display:flex;flex-direction:column;gap:2px;align-items:stretch;box-sizing:border-box;width:100%;max-width:var(--rich-paper-width,210mm);margin:0 auto;background:var(--rich-paper-color,#fff);color:var(--rich-paper-ink,#18212d);border:1px solid #cdd2db;border-radius:2px;padding:var(--rich-paper-top,8%) var(--rich-paper-right,8%) var(--rich-paper-bottom,8%) var(--rich-paper-left,8%);min-height:540px;box-shadow:0 2px 10px #00000012}
.rich-layout.rich-paper-surface:not(.rich-paper-fragment){min-height:var(--rich-paper-height,297mm)}
.rich-layout.rich-paper-surface.rich-paper-fragment{min-height:300px;padding-top:min(4%,24px);padding-bottom:min(4%,24px)}
.rich-paper-surface .rich-paper-flow{display:contents}
.rich-paper-surface>.rich-paper-title{position:relative;order:0;margin-bottom:12px;z-index:1;min-width:0}
.rich-paper-surface>.rich-paper-active,.rich-paper-block{position:relative;min-width:0;z-index:1;flex:0 0 auto}
.rich-paper-watermark{position:absolute;width:56%;max-height:56%;object-fit:contain;top:50%;left:50%;transform:translate(-50%,-50%);opacity:.065;pointer-events:none;z-index:0}
.rich-paper-surface .rich-preview-block{color:var(--rich-paper-ink,#18212d)!important;background:transparent!important;border-radius:3px;font-size:13px;padding:5px 4px;min-height:25px}
 .rich-paper-surface:focus{outline:none}
.rich-paper-surface[data-document-selected=true] .rich-paper-block,.rich-paper-surface[data-document-selected=true] .rich-paper-active,.rich-paper-block[data-object-selected=true]{outline:2px solid #5883cf;outline-offset:1px;background:#dbeafe66}
.rich-paper-surface .rich-run-content{user-select:text;-webkit-user-select:text}
.rich-object-actions,.rich-selection-actions{display:flex;justify-content:flex-end;gap:4px;align-items:center;margin:0 0 4px;position:relative;z-index:2}
.rich-object-actions button,.rich-selection-actions button{font:inherit!important;font-size:11px!important;min-height:28px!important;padding:4px 8px!important;border:1px solid #cbd5e1!important;border-radius:5px!important;background:#f8fafc!important;color:#24334a!important;cursor:pointer}
.rich-paper-surface .rich-preview-block:hover,.rich-paper-surface .rich-preview-block:focus-visible{border-color:var(--primary-color,#8a38cb)!important;outline:none}
.rich-paper-surface .rich-style-heading1{font-size:20px}.rich-paper-surface .rich-style-heading2{font-size:17px}.rich-paper-surface .rich-style-heading3{font-size:15px}
.rich-paper-title .wak-paper-title-field{display:block;margin:0!important}
.rich-paper-title .wak-paper-title-field>input{box-sizing:border-box;width:100%;font-size:20px!important;font-weight:700;text-align:center;color:var(--rich-paper-ink,#18212d)!important;background:transparent!important;border:0!important;border-radius:0!important;outline:0;border-bottom:1px solid #d4d9df!important;min-height:36px;padding:4px 2px 9px!important}
.rich-paper-title .wak-paper-title-field>input:focus{border-bottom-color:var(--primary-color,#8a38cb)!important;outline:0}
.rich-paper-title .wak-sr-only,.wak-paper-body-field>.wak-sr-only{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.rich-paper-surface .wak-paper-body-field{display:block;margin:0!important}
.rich-paper-surface .wak-paper-body-field textarea{display:block;width:100%;box-sizing:border-box;resize:none;overflow:hidden;background:transparent!important;border:1px solid transparent!important;border-radius:3px!important;padding:5px 4px;min-height:36px;max-height:none;white-space:pre-wrap;font-family:Arial,"Noto Sans",sans-serif}
.rich-paper-surface .wak-paper-body-field :is(textarea,.wak-rich-body):focus{border-color:var(--primary-color,#8a38cb)!important;outline:0}
.rich-paper-surface .rich-controls .wak-guide,.rich-paper-surface .wak-shortcut-settings{color:var(--text,#182235)}
.rich-paper-surface .wak-rich-body{display:block;width:100%;box-sizing:border-box;min-height:36px;padding:5px 4px;border:1px solid transparent;border-radius:3px;background:transparent;color:var(--rich-paper-ink,#18212d);white-space:pre-wrap;overflow-wrap:anywhere;word-break:normal;cursor:text;font-family:Arial,"Noto Sans",sans-serif;font-weight:400;scroll-margin-block-start:105px}
.rich-paper-surface .wak-paper-list{display:grid;grid-template-columns:minmax(18px,max-content) minmax(0,1fr);gap:4px;align-items:start;padding-left:4px;box-sizing:border-box}.rich-paper-surface .wak-paper-marker{padding:6px 0 0;color:var(--rich-paper-ink,#18212d);line-height:inherit;font-size:inherit;text-align:right;white-space:nowrap}
.rich-paper-surface .wak-continuous-body{min-height:40px;padding:5px 4px}.rich-paper-surface .rich-flow-end .wak-continuous-body{min-height:170px}
.rich-paper-surface .wak-flow-paragraph{position:relative;min-height:1.45em;white-space:pre-wrap;overflow-wrap:anywhere;box-sizing:border-box}
.rich-paper-surface .wak-flow-paragraph[data-inline-marker]{padding-inline-start:calc(var(--wak-flow-indent,0pt) + 1.85em)!important}
.rich-paper-surface .wak-flow-paragraph[data-inline-marker]::before{content:attr(data-inline-marker);position:absolute;inset-inline-start:var(--wak-flow-indent,0pt);width:1.45em;text-align:right;pointer-events:none;user-select:none}
.rich-paper-surface [data-inline-separator]{display:none!important}
@media(max-width:759px){.rich-paper-surface .wak-flow-paragraph{font-size:max(16px,var(--wak-flow-size,13px))!important}}
.rich-paper-surface .wak-inline-notice{display:block;color:#92400e;background:#fff7ed;padding:5px 7px;font-size:12px}.rich-paper-surface .wak-rich-body[aria-disabled="true"]{cursor:default}
.rich-paper-surface .wak-rich-body[data-inline-empty="true"]::before{content:"Type text…";color:#8993a0;pointer-events:none}
.rich-plain-paper .wak-rich-body[data-inline-empty="true"]::before{content:none}
.rich-plain-paper .wak-paper-body-field :is(textarea,.wak-rich-body):focus{border-color:transparent!important;outline:none!important;box-shadow:none!important}
.rich-paper-surface.rich-plain-paper>.rich-flow-end{flex:1 0 auto;display:flex;flex-direction:column}
.rich-plain-paper .rich-flow-end .wak-editor,.rich-plain-paper .rich-flow-end .wak-paper-body-field{flex:1 0 auto;display:flex;flex-direction:column}
.rich-plain-paper .rich-flow-end .wak-continuous-body{flex:1 0 auto;min-height:170px;caret-color:var(--rich-paper-ink,#18212d)}
.rich-plain-paper .rich-flow-end .wak-paper-body-field{min-height:170px}

.document-paper-viewport .rich-layout.rich-paper-surface.rich-embedded,.rich-layout.rich-paper-surface.rich-embedded{padding:0!important;min-height:0!important;box-shadow:none;border:0;background:transparent;max-width:none;margin:0}.rich-embedded-editor{min-width:0}
@media(max-width:759px){.rich-paper-surface .wak-paper-body-field textarea,.rich-paper-surface .wak-paper-body-field .wak-rich-body{font-size:max(16px,var(--wak-paragraph-size,13px))!important}.rich-paper-title .wak-paper-title-field>input{font-size:18px!important}}
`;
