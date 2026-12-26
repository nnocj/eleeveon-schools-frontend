"use client";
import AuthoringDialog from "./AuthoringDialog";
import {RibbonSlot,AuthoringQuickSlot} from "./AuthoringRibbon";
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ACCENTS,composeWakText,deleteWakGrapheme,literalAccents,moveWakCaret,queueWakAccent,replaceWakSelection,wakLetter,wakDockGeometry,wakWorkspaceInsets,type WakAccent,type WakEdit,type WakKey} from "../../../lib/documents/wak1";
import {WAK_PROFILES,WAK_PROFILE_IDS,isWakProfile,readWakProfile,rememberWakProfile,wakProfileStrip,wakTwiGaStrip,wakTwiGaDirectCharacters,WAK_TWI_GA_MODES,WAK_TWI_GA_MODE_LABELS,type WakTwiGaMode,type WakProfileId,type WakProfileKey} from "../../../lib/documents/wak-profiles";
import {configuredWakPhysicalKey,defaultWakShortcuts,readWakShortcuts,saveWakShortcuts,wakShortcutEntries,wakShortcutStorage,type WakShortcutSettings} from "../../../lib/documents/wak-shortcuts";
import WakShortcutSettingsPanel from "./WakShortcutSettingsPanel";
import {inlineText,inlineSelection,setInlineSelection,paintInlineRuns,paintInlineParagraphs} from "../../../lib/documents/rich-inline-dom";
import type {RichRun,RichTextBlock} from "../../../lib/documents/rich-document";
import type {ParagraphCommand,ParagraphRange} from "../../../lib/documents/rich-paragraph-edit";
import {MAX_DOCUMENT_TEXT} from "../../../lib/documents/document-model";

type Field="title"|"body";
type NativeTextElement=HTMLInputElement|HTMLTextAreaElement;
type TextElement=NativeTextElement|HTMLDivElement;
const nativeText=(el:TextElement):el is NativeTextElement=>el.tagName==="INPUT"||el.tagName==="TEXTAREA";
const textValue=(el:TextElement)=>nativeText(el)?el.value:inlineText(el);
const textSelection=(el:TextElement)=>nativeText(el)?{start:el.selectionStart??el.value.length,end:el.selectionEnd??el.selectionStart??el.value.length}:inlineSelection(el);
const disabledText=(el:TextElement)=>el.matches(":disabled")||!!el.closest("fieldset:disabled")||el.getAttribute("aria-disabled")==="true";
type History={undo:WakEdit[];redo:WakEdit[]};
type Props={title:string;body:string;bodyLabel:string;onTitleChange:(value:string)=>void;onBodyChange:(value:string,previousSelection?:{start:number;end:number},nextSelection?:{start:number;end:number})=>boolean|void;
 bodyIdentity?:string;bodyRows?:number;bodyMaxLength?:number;wakEnabled?:boolean;onWakToggle?:(value:boolean)=>void;
 onBodySelection?:(selection:{start:number;end:number})=>void;
 onBodyUndo?:()=>void;onBodyRedo?:()=>void;bodyInsert?:{serial:number;text:string};
 bodySelect?:{serial:number;start:number;end:number};
 paperTitleHost?:HTMLElement|null;hideTitle?:boolean;paperBody?:boolean;paperBodyStyle?:React.CSSProperties;
 /** Present only when the body is an actual rich text block. */
 richRuns?:readonly RichRun[];richParagraphs?:readonly RichTextBlock[];paperListMarker?:string;
 onBodyTab?:(backwards:boolean)=>boolean;
 onBodyTablePaste?:(text:string)=>boolean;
 onBodyParagraphCommand?:(command:ParagraphCommand,range:ParagraphRange)=>boolean;
 onBodyFormat?:(mark:"bold"|"italic"|"underline",selection:{start:number;end:number})=>void;
};
const snapshot=(value:string):WakEdit=>({value,selection:{start:value.length,end:value.length}});
const MAX_HISTORY=80;
const symbols=[["1","2","3","4","5","6","7","8","9","0"],["@", "#", "₵", "$", "%", "&", "(", ")", "-", "+"],["!", "?", "'", '"', ",", ".", ":", ";", "/", "="]];
export default function WakDocumentEditor({title,body,bodyLabel,onTitleChange,onBodyChange,bodyIdentity,bodyRows=12,bodyMaxLength=MAX_DOCUMENT_TEXT,onBodySelection,onBodyUndo,onBodyRedo,bodyInsert,bodySelect,onBodyFormat,wakEnabled,onWakToggle,paperTitleHost,hideTitle=false,paperBody=false,paperBodyStyle,richRuns,richParagraphs,paperListMarker,onBodyParagraphCommand,onBodyTab,onBodyTablePaste}:Props){
 const titleRef=useRef<HTMLInputElement>(null),bodyRef=useRef<HTMLTextAreaElement>(null),inlineRef=useRef<HTMLDivElement>(null),editorRef=useRef<HTMLDivElement>(null),dockRef=useRef<HTMLDivElement>(null);
 const [mobile,setMobile]=useState(false),[dockOpen,setDockOpen]=useState(false);
 const [dockStyle,setDockStyle]=useState<React.CSSProperties>({});
 const [localEnabled,setLocalEnabled]=useState(false),[symbolsOpen,setSymbols]=useState(false),[shift,setShift]=useState(false),[caps,setCaps]=useState(false),[help,setHelp]=useState(false);
 const [profileId,setProfileId]=useState<WakProfileId>("wak1"),[alternate,setAlternate]=useState(false);
 const profile=WAK_PROFILES[profileId];
 const [toneMode,setToneMode]=useState<WakTwiGaMode>("nasal");
 const [shortcutSettings,setShortcutSettings]=useState<WakShortcutSettings>(()=>defaultWakShortcuts("wak1"));
 const [settingsOpen,setSettingsOpen]=useState(false),[settingsDirty,setSettingsDirty]=useState(false);
 const enabled=wakEnabled??localEnabled;
 const setEnabled=(value:boolean)=>{setLocalEnabled(value);onWakToggle?.(value);};
 const [active,setActive]=useState<Field>("body");
 const [accentDisplay,setAccentDisplay]=useState<WakAccent[]>([]);
 const activeRef=useRef<Field>("body"),pending=useRef<WakAccent[]>([]);
 const values=useRef<Record<Field,WakEdit>>({title:snapshot(title),body:snapshot(body)});
 const history=useRef<Record<Field,History>>({title:{undo:[],redo:[]},body:{undo:[],redo:[]}});
 const restore=useRef<{field:Field;edit:WakEdit}|null>(null);
 const identityRef=useRef(bodyIdentity),insertSerial=useRef(bodyInsert?.serial??0),selectionSerial=useRef(0);
 const bodyElement=()=>richRuns?inlineRef.current:bodyRef.current;
 const editor=(field:Field):TextElement|null=>field==="title"?titleRef.current:bodyElement();
 const composing=useRef(false),inlineBefore=useRef<WakEdit|null>(null);
 const [,setInlineRender]=useState(0),[inlineNotice,setInlineNotice]=useState("");
 // Unmanaged text-only DOM: React owns the shell, the validated model owns
 // runs. Do not rewrite the composing DOM until the native IME finishes.
 useLayoutEffect(()=>{composing.current=false;inlineBefore.current=null;setInlineNotice("");},[bodyIdentity,!!richRuns]);
 useLayoutEffect(()=>{
  if(!richRuns||!inlineRef.current||composing.current)return;
  if(richParagraphs)paintInlineParagraphs(inlineRef.current,richParagraphs);else paintInlineRuns(inlineRef.current,richRuns);
 });
 // Contenteditable is not disabled automatically by a fieldset. Observe
 // that existing save/close/review boundary and mirror it on the surface.
 useLayoutEffect(()=>{
  const el=inlineRef.current;if(!el)return;
  const update=()=>{const disabled=!!el.closest("fieldset:disabled");el.contentEditable=disabled?"false":"true";el.tabIndex=disabled?-1:0;el.setAttribute("aria-disabled",String(disabled));if(disabled&&el.ownerDocument.activeElement===el)el.blur();};
  update();const fieldsets:HTMLElement[]=[];for(let p=el.parentElement;p;p=p.parentElement)if(p.tagName==="FIELDSET")fieldsets.push(p);
  const observer=new MutationObserver(update);for(const f of fieldsets)observer.observe(f,{attributes:true,attributeFilter:["disabled"]});
  return()=>observer.disconnect();
 },[!!richRuns]);
 // Native selection handles mouse, touch, arrow navigation and browser
 // selection gestures even when no React onSelect event is dispatched.
 useEffect(()=>{
  if(!richRuns)return;
  const changed=()=>{const el=inlineRef.current;if(el&&document.activeElement===el&&!composing.current&&inlineSelection(el)&&inlineText(el)===body)selectField("body",el);};
  document.addEventListener("selectionchange",changed);return()=>document.removeEventListener("selectionchange",changed);
 },[!!richRuns,body,bodyIdentity]);
 useLayoutEffect(()=>{
  const mq=window.matchMedia("(max-width: 759px), (max-width: 900px) and (any-pointer: coarse), (max-width: 1100px) and (any-pointer: coarse) and (max-height: 600px)");
  const update=()=>setMobile(mq.matches);update();
  if(mq.addEventListener)mq.addEventListener("change",update);else mq.addListener(update);
  return ()=>{if(mq.removeEventListener)mq.removeEventListener("change",update);else mq.removeListener(update);};
 },[]);
 useLayoutEffect(()=>{
  let storage:Storage|undefined;try{storage=window.localStorage;}catch{/* device preference can be unavailable */}
  const savedProfile=readWakProfile(storage);setProfileId(savedProfile);setShortcutSettings(readWakShortcuts(savedProfile,storage));
  // Do not switch a live writing session underneath another tab's cursor.
  // Read the latest saved choice on a new editor mount instead.
 },[]);
 const docked=enabled&&mobile&&dockOpen;
 function hideNativeKeyboard(){
  // Chromium may expose this API. inputMode=none is the portable hint;
  // neither mechanism requires permissions or changes the OS keyboard.
  try{(navigator as Navigator&{virtualKeyboard?:{hide:()=>void}}).virtualKeyboard?.hide();}catch{/* Keyboard hint is best effort. */}
 }
 function revealActive(){
  const el=editor(activeRef.current);if(!el||document.activeElement!==el)return;
  // For a long rich paragraph, revealing the whole element is insufficient.
  // Use the caret against the actual paper viewport and dock-adjusted pane.
  if(!nativeText(el)){
   const selection=document.getSelection();
   if(selection?.rangeCount&&selection.focusNode&&el.contains(selection.focusNode)){
    const caret=document.createRange();caret.setStart(selection.focusNode,selection.focusOffset);caret.collapse(true);
    const rect=caret.getClientRects?.()[0];
    if(rect){
     const paper=el.closest<HTMLElement>(".document-paper-viewport");
     if(paper){const bounds=paper.getBoundingClientRect();if(rect.right>bounds.right-8)paper.scrollLeft+=rect.right-bounds.right+8;else if(rect.left<bounds.left+8)paper.scrollLeft+=rect.left-bounds.left-8;}
     const pane=el.closest<HTMLElement>(".app-content"),bounds=pane?.getBoundingClientRect(),header=el.closest(".docs-editor-page")?.querySelector(".author-ribbon")?.getBoundingClientRect();
     const vv=window.visualViewport,visualBottom=vv?vv.offsetTop+vv.height:window.innerHeight;
     const dockTop=dockRef.current?.getBoundingClientRect().top??visualBottom;
     const top=Math.max(bounds?.top??0,vv?.offsetTop??0,header?.bottom??0)+8;
     const bottom=Math.min(bounds?.bottom??visualBottom,visualBottom,dockTop)-8;
     if(bottom>top){const delta=rect.bottom>bottom?rect.bottom-bottom:rect.top<top?rect.top-top:0;if(delta){if(pane)pane.scrollTop+=delta;else window.scrollBy(0,delta);}return;}
    }
   }
  }
  try{el.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant" as ScrollBehavior});}catch{el.scrollIntoView(false);}
 }
 function dismissDock(){
  restore.current=null;setDockOpen(false);setPending([]);editor(activeRef.current)?.blur();
 }
 useLayoutEffect(()=>{
  if(!docked)return;
  const root=editorRef.current;if(!root)return;
  const modal=root.closest<HTMLElement>(".docs-modal"),backdrop=modal?.closest<HTMLElement>(".ba-modal-backdrop");
  const page=root.closest<HTMLElement>(".docs-editor-page"),pane=page?.closest<HTMLElement>(".app-content");
  const priorPadding=pane?.style.getPropertyValue("scroll-padding-bottom")??"";
  const priorPriority=pane?.style.getPropertyPriority("scroll-padding-bottom")??"";
  const vars=["--surface","--surface-2","--text","--muted","--border","--primary-color","--bg"];
  let frame=0,alive=true;
  const position=()=>{
   if(!alive)return;
   const vv=window.visualViewport;
   const geometry=wakDockGeometry(vv?{width:vv.width,height:vv.height,offsetLeft:vv.offsetLeft,offsetTop:vv.offsetTop}:{width:window.innerWidth,height:window.innerHeight});
   const {left,top,width,height,availableHeight,viewportTop}=geometry;
   const computed=getComputedStyle(root);
   const theme=Object.fromEntries(vars.map(key=>[key,computed.getPropertyValue(key).trim()]).filter(([,value])=>!!value));
   setDockStyle({...theme,colorScheme:computed.colorScheme,left,top,width,height} as React.CSSProperties);
   // Dedicated pages remain inside the role shell. Add room at the bottom
   // of the actual scroll surface rather than resizing or moving the page.
   if(page&&pane){
    const {inset,available}=wakWorkspaceInsets(pane.getBoundingClientRect(),top,viewportTop);
    page.dataset.wakDocked="true";
    page.style.setProperty("--wak-dock-inset",inset+"px");
    page.style.setProperty("--wak-page-available",available+"px");
    pane.style.setProperty("scroll-padding-bottom",(inset+8)+"px");
   }
   // Retain the old utility-dialog fallback for legacy embedding.
   if(modal){modal.dataset.wakDocked="true";modal.style.setProperty("--wak-modal-max",Math.max(64,availableHeight-12)+"px");}
   if(backdrop){backdrop.dataset.wakDocked="true";backdrop.style.setProperty("--wak-visible-top",viewportTop+"px");backdrop.style.setProperty("--wak-visible-height",availableHeight+"px");}
   cancelAnimationFrame(frame);frame=requestAnimationFrame(revealActive);
  };
  // The portal is outside the school shell: copy the current theme again
  // when an ancestor changes appearance or school accent colour.
  const observer=typeof MutationObserver!=="undefined"?new MutationObserver(position):null;
  for(let ancestor:HTMLElement|null=root;ancestor;ancestor=ancestor.parentElement){
   // Avoid observing the style attributes this effect itself writes.
   if(ancestor===page||ancestor===pane||ancestor===modal||ancestor===backdrop)observer?.observe(ancestor,{attributes:true,attributeFilter:["class","data-theme"]});
   else observer?.observe(ancestor,{attributes:true,attributeFilter:["class","style","data-theme","data-appearance"]});
  }
  const appearance=window.matchMedia("(prefers-color-scheme: dark)");
  appearance.addEventListener?.("change",position);
  position();window.addEventListener("resize",position);window.visualViewport?.addEventListener("resize",position);window.visualViewport?.addEventListener("scroll",position);
  return ()=>{
   alive=false;observer?.disconnect();appearance.removeEventListener?.("change",position);cancelAnimationFrame(frame);window.removeEventListener("resize",position);window.visualViewport?.removeEventListener("resize",position);window.visualViewport?.removeEventListener("scroll",position);
   if(page){delete page.dataset.wakDocked;page.style.removeProperty("--wak-dock-inset");page.style.removeProperty("--wak-page-available");}
   if(pane){if(priorPadding)pane.style.setProperty("scroll-padding-bottom",priorPadding,priorPriority);else pane.style.removeProperty("scroll-padding-bottom");}
   if(modal){delete modal.dataset.wakDocked;modal.style.removeProperty("--wak-modal-max");}
   if(backdrop){delete backdrop.dataset.wakDocked;backdrop.style.removeProperty("--wak-visible-top");backdrop.style.removeProperty("--wak-visible-height");}
  };
 },[docked]);
 useEffect(()=>{
  if(!docked)return;
  const outside=(event:PointerEvent)=>{
   const target=event.target;if(!(target instanceof Node))return;
   if(dockRef.current?.contains(target)||titleRef.current?.contains(target)||bodyElement()?.contains(target))return;
   // Preserve mode, but dismiss just as a phone keyboard does when selecting
   // another control or leaving the text editor.
   dismissDock();
  };
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();event.stopImmediatePropagation();dismissDock();}};
  document.addEventListener("pointerdown",outside,true);window.addEventListener("keydown",escape,true);
  return ()=>{document.removeEventListener("pointerdown",outside,true);window.removeEventListener("keydown",escape,true);};
 },[docked]);
 function activateOnMobile(field:Field,el:TextElement){
  selectField(field,el);
  if(enabled&&mobile){setDockOpen(true);hideNativeKeyboard();requestAnimationFrame(revealActive);}
 }
 function fieldBlur(event:React.FocusEvent<TextElement>){
  if(!mobile||!enabled)return;
  const next=event.relatedTarget;
  if(next===titleRef.current||next===bodyElement()||next instanceof Node&&dockRef.current?.contains(next))return;
  requestAnimationFrame(()=>{
   const focused=document.activeElement;
   if(focused!==titleRef.current&&focused!==bodyElement()&&!dockRef.current?.contains(focused)){setDockOpen(false);restore.current=null;}
  });
 }
 function advance(){
  const el=bodyElement();if(!el||disabledText(el))return;
  activeRef.current="body";setActive("body");setPending([]);setDockOpen(true);
  focusEdit("body",values.current.body);requestAnimationFrame(revealActive);
 }
 function setPending(next:WakAccent[]){pending.current=next;setAccentDisplay(next);}
 function readSelection(field:Field,element:TextElement){
  const value=textValue(element),selection=textSelection(element)??values.current[field].selection;
  values.current[field]={value,selection};
  if(field==="body")onBodySelection?.(selection);
 }
 function focusEdit(field:Field,edit:WakEdit){
  const el=editor(field);if(!el||disabledText(el))return;
  try{el.focus({preventScroll:true});if(nativeText(el))el.setSelectionRange(edit.selection.start,edit.selection.end);else setInlineSelection(el,edit.selection);}catch{/* Native input remains available. */}
  values.current[field]=edit;
  if(field==="body"){onBodySelection?.(edit.selection);if(!nativeText(el))requestAnimationFrame(revealActive);}
 }
 useLayoutEffect(()=>{
  // Controlled inputs may commit after the key handler. Restore the exact
  // insertion point after the DOM reflects the new value, not before.
  if(identityRef.current!==bodyIdentity){
   identityRef.current=bodyIdentity;restore.current=null;values.current.body=snapshot(body);history.current.body={undo:[],redo:[]};setPending([]);
   onBodySelection?.(values.current.body.selection);
  }
  if(values.current.title.value!==title)values.current.title=snapshot(title);
  if(values.current.body.value!==body)values.current.body=snapshot(body);
  const request=restore.current;
  if(request&&(!editor(request.field)||textValue(editor(request.field)!)!==request.edit.value)){restore.current=null;}
  else if(request){
   restore.current=null;
   if(activeRef.current===request.field)focusEdit(request.field,request.edit);
  }
 });
 function selectField(field:Field,element:TextElement){
  if(activeRef.current!==field){activeRef.current=field;setActive(field);setPending([]);}
  readSelection(field,element);
 }
 function remember(field:Field,previous:WakEdit){
  const h=history.current[field];h.undo.push(previous);
  if(h.undo.length>MAX_HISTORY)h.undo.shift();
  h.redo=[];
 }
 function commit(field:Field,next:WakEdit,recordHistory=true){
  const current=values.current[field];
  if(current.value===next.value){focusEdit(field,next);return;}
  if(recordHistory)remember(field,current);
  values.current[field]=next;restore.current={field,edit:next};
  if(field==="title")onTitleChange(next.value);else if(onBodyChange(next.value,current.selection,next.selection)===false){
   values.current[field]=current;restore.current={field,edit:current};setInlineRender(v=>v+1);
  }
 }
 function nativeChange(field:Field,element:TextElement,inputType?:string){
  const previous=values.current[field],value=textValue(element);
  if(field==="body"&&!composing.current&&(inputType==="insertLineBreak"||inputType==="insertParagraph")&&runBodyParagraph("enter",undefined,previous.selection)){setInlineRender(v=>v+1);return;}
  if(enabled&&previous.value!==value)remember(field,previous);
  readSelection(field,element);
  setPending([]);
  if(field==="title")onTitleChange(value);else onBodyChange(value,previous.selection);
 }
 // Structural commands share the same caret and WAK bridge as ordinary
 // typing. The caller returns false to leave native editing/navigation alone.
 function runBodyParagraph(command:ParagraphCommand,el?:TextElement,range?:ParagraphRange){
  if(!onBodyParagraphCommand||composing.current)return false;
  const target=el??bodyElement();
  if(!target||disabledText(target))return false;
  if(pending.current.length&&(command==="space"||command==="backspace"))return false;
  if(el&&!range)selectField("body",el);
  const handled=onBodyParagraphCommand(command,range??values.current.body.selection);
  if(handled){inlineBefore.current=null;restore.current=null;setPending([]);setInlineNotice("");}
  return handled;
 }
 function inputParagraphCommand(event:InputEvent,standard=false):ParagraphCommand|undefined{
  if(event.inputType==="insertParagraph")return "enter";
  if(event.inputType==="insertLineBreak")return standard?"enter":"soft-break";
  if(event.inputType==="insertText"&&event.data===" ")return "space";
  if(event.inputType==="deleteContentBackward")return "backspace";
  if(event.inputType==="deleteContentForward")return "delete";
 }
 function apply(key:WakKey,field=activeRef.current){
  const el=editor(field);if(!el||disabledText(el)||field==="body"&&composing.current)return;
  const current=values.current[field],limit=field==="title"?160:bodyMaxLength;
  if(field==="body"){
   const structural:ParagraphCommand|undefined=key.type==="text"&&key.text===" "? "space":key.type==="backspace"||key.type==="delete"||key.type==="left"||key.type==="right"?key.type:undefined;
   if(structural&&runBodyParagraph(structural))return;
  }
  if(key.type==="accent"){
   const queued=queueWakAccent(pending.current,key.accent);setPending(queued.pending);
   if(queued.literal)commit(field,replaceWakSelection(current.value,current.selection,queued.literal,limit));
   else focusEdit(field,current);
   return;
  }
  if(key.type==="cancelAccent"){setPending([]);focusEdit(field,current);return;}
  if(key.type==="undo"||key.type==="redo"){
   setPending([]);
   if(field==="body"&&(onBodyUndo||onBodyRedo)){(key.type==="undo"?onBodyUndo:onBodyRedo)?.();return;}const h=history.current[field],from=key.type==="undo"?h.undo:h.redo,to=key.type==="undo"?h.redo:h.undo,next=from.pop();
   if(next){to.push(current);commit(field,next,false);}else focusEdit(field,current);
   return;
  }
  if(key.type==="backspace"&&pending.current.length){setPending(pending.current.slice(0,-1));focusEdit(field,current);return;}
  if(key.type==="text"){
   // Newlines are only meaningful in the document body.
   if(field==="title"&&key.text.includes("\n"))return;
   const text=composeWakText(pending.current,key.text);setPending([]);
   commit(field,replaceWakSelection(current.value,current.selection,text,limit));
   return;
  }
  setPending([]);
  if(key.type==="backspace"||key.type==="delete")commit(field,deleteWakGrapheme(current.value,current.selection,key.type==="backspace"?"backward":"forward"));
  else if(key.type==="left"||key.type==="right")commit(field,moveWakCaret(current.value,current.selection,key.type),false);
 }
 function physical(e:React.KeyboardEvent<TextElement>,field:Field){
  if(disabledText(e.currentTarget)||field==="body"&&composing.current||e.nativeEvent.isComposing||e.keyCode===229)return;
  if(field==="body"&&e.key==="Tab"&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.getModifierState("AltGraph")&&onBodyTab?.(e.shiftKey)){e.preventDefault();e.stopPropagation();setPending([]);return;}
  if(field==="body"&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.getModifierState("AltGraph")){
   const command:ParagraphCommand|undefined=e.key==="Enter"?(e.shiftKey?"soft-break":"enter"):e.key==="Tab"?(e.shiftKey?"list-outdent":"list-indent"):!e.shiftKey?(e.key==="Backspace"?"backspace":e.key==="Delete"?"delete":e.key==="ArrowLeft"?"left":e.key==="ArrowRight"?"right":e.key===" "?"space":undefined):undefined;
   if(command&&runBodyParagraph(command,e.currentTarget)){e.preventDefault();e.stopPropagation();return;}
  }
  if(field==="body"&&!e.nativeEvent.isComposing&&!e.getModifierState("AltGraph")&&(e.ctrlKey||e.metaKey)&&!e.altKey&&["z","y"].includes(e.key.toLowerCase())&&(onBodyUndo||onBodyRedo)){
   e.preventDefault();e.stopPropagation();(e.key.toLowerCase()==="y"||e.shiftKey?onBodyRedo:onBodyUndo)?.();return;
  }
  if(field==="body"&&richParagraphs&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="a"){
   e.preventDefault();e.stopPropagation();const v=values.current.body;focusEdit("body",{value:v.value,selection:{start:0,end:v.value.length}});return;
  }
  if(field==="body"&&onBodyFormat&&!e.nativeEvent.isComposing&&!e.getModifierState("AltGraph")&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey){
   const key=e.key.toLowerCase(),mark=key==="b"?"bold":key==="i"?"italic":key==="u"?"underline":undefined;
   if(mark){e.preventDefault();e.stopPropagation();readSelection("body",e.currentTarget);onBodyFormat(mark,values.current.body.selection);return;}
  }
  if(!enabled)return;
  selectField(field,e.currentTarget);
  if(e.nativeEvent.isComposing||e.getModifierState("AltGraph")||e.key==="Dead"||e.key==="Process"){setPending([]);return;}
  const key=configuredWakPhysicalKey(profileId,{key:e.key,code:e.code,shiftKey:e.shiftKey,altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey,isComposing:e.nativeEvent.isComposing,altGraph:e.getModifierState("AltGraph"),capsLock:e.getModifierState("CapsLock")},pending.current,shortcutSettings);
  if(key){e.preventDefault();e.stopPropagation();apply(key,field);return;}
  if(["Tab","Enter","Delete","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)||e.ctrlKey||e.metaKey)setPending([]);
 }
 // Handle supported editing intents before the browser creates arbitrary
 // markup. Fall back to native text mutations for IME/autocorrect/word delete;
 // those are reconciled through the same UTF-16 model, never through HTML.
 function insertInline(text:string){
  const el=inlineRef.current;if(!el||disabledText(el)||composing.current)return;
  const current=values.current.body;
  setPending([]);const input=text.replace(/\r\n?/g,"\n");
  if(current.value.length-(current.selection.end-current.selection.start)+input.length>bodyMaxLength){setInlineNotice("Text is too long for this block. Split it into smaller blocks.");return;}
  setInlineNotice("");commit("body",replaceWakSelection(current.value,current.selection,input,bodyMaxLength));
 }
 function inlineInput(el:HTMLDivElement,inputType?:string){
  if(composing.current)return;
  const previous=inlineBefore.current??values.current.body;inlineBefore.current=null;
  // Some mobile keyboards send a non-cancelable paragraph intent. Repaint
  // from the canonical model rather than retaining browser div/br markup.
  if(inputType==="insertParagraph"&&runBodyParagraph("enter",undefined,previous.selection)){
   delete el.dataset.inlineSignature;values.current.body=previous;setInlineRender(v=>v+1);return;
  }
  const next=textValue(el),range=inlineSelection(el)??{start:next.length,end:next.length};
  delete el.dataset.inlineSignature; // even a rejected edit is repainted
  setPending([]);setInlineRender(v=>v+1);
  if(disabledText(el)||next.length>bodyMaxLength){if(next.length>bodyMaxLength)setInlineNotice("Text is too long for this block. Split it into smaller blocks.");values.current.body=previous;restore.current={field:"body",edit:previous};return;}
  setInlineNotice("");values.current.body={value:next,selection:range};
  restore.current={field:"body",edit:{value:next,selection:range}};
  onBodySelection?.(range);
  if(next!==previous.value&&onBodyChange(next,previous.selection,range)===false){
   values.current.body=previous;restore.current={field:"body",edit:previous};onBodySelection?.(previous.selection);
  }
 }
 useLayoutEffect(()=>{
  const el=inlineRef.current;if(!el)return;
  const before=(event:InputEvent)=>{
   if(disabledText(el)){event.preventDefault();return;}
   if(composing.current||event.isComposing)return;
   selectField("body",el);
   inlineBefore.current=values.current.body;
   if(!event.cancelable)return;
   const type=event.inputType,command=inputParagraphCommand(event);
   if(command&&runBodyParagraph(command)){event.preventDefault();inlineBefore.current=null;return;}
   if((type==="insertText"&&event.data!==null)||type==="insertParagraph"||type==="insertLineBreak"){
    event.preventDefault();inlineBefore.current=null;insertInline(type==="insertText"?event.data??"":"\n");return;
   }
   if(type==="deleteContentBackward"||type==="deleteContentForward"){
    event.preventDefault();inlineBefore.current=null;setPending([]);const v=values.current.body;
    commit("body",deleteWakGrapheme(v.value,v.selection,type==="deleteContentBackward"?"backward":"forward"));return;
   }
   if(type==="historyUndo"||type==="historyRedo"){
    event.preventDefault();inlineBefore.current=null;(type==="historyUndo"?onBodyUndo:onBodyRedo)?.();return;
   }
   if(type.startsWith("format")||type==="insertFromDrop"||type==="insertFromPaste"||type==="insertFromPasteAsQuotation"){
    event.preventDefault();inlineBefore.current=null;
   }
  };
  el.addEventListener("beforeinput",before);return()=>el.removeEventListener("beforeinput",before);
 });
 // The standard textarea fallback gets the same commands, including phone
 // keyboards which produce beforeinput without a physical key event.
 useLayoutEffect(()=>{
  const el=bodyRef.current;if(!el||!onBodyParagraphCommand)return;
  const before=(event:InputEvent)=>{
   if(!event.cancelable||event.isComposing||composing.current||disabledText(el))return;
   const command=inputParagraphCommand(event,true);
   if(command&&runBodyParagraph(command,el))event.preventDefault();
  };
  el.addEventListener("beforeinput",before);return()=>el.removeEventListener("beforeinput",before);
 });
 useLayoutEffect(()=>{
  if(!bodyInsert||bodyInsert.serial===insertSerial.current)return;
  insertSerial.current=bodyInsert.serial;activeRef.current="body";setActive("body");setPending([]);
  const current=values.current.body;
  commit("body",replaceWakSelection(current.value,current.selection,bodyInsert.text,bodyMaxLength));
 },[bodyInsert?.serial]);
 useLayoutEffect(()=>{
  if(!bodySelect||bodySelect.serial===selectionSerial.current)return;
  selectionSerial.current=bodySelect.serial;activeRef.current="body";setActive("body");setPending([]);
  const start=Math.max(0,Math.min(body.length,bodySelect.start)),end=Math.max(start,Math.min(body.length,bodySelect.end));
  focusEdit("body",{value:body,selection:{start,end}});
  if(enabled&&mobile){setDockOpen(true);hideNativeKeyboard();requestAnimationFrame(revealActive);}
 },[bodySelect?.serial,bodyIdentity]);
 function toggle(){
  if(enabled&&settingsOpen&&settingsDirty&&!window.confirm("Discard unsaved keyboard shortcut changes?"))return;
  setPending([]);setShift(false);setCaps(false);setSymbols(false);setAlternate(false);setToneMode("nasal");
  if(enabled){setSettingsOpen(false);setSettingsDirty(false);restore.current=null;setDockOpen(false);editor(activeRef.current)?.blur();setEnabled(false);return;}
  history.current={title:{undo:[],redo:[]},body:{undo:[],redo:[]}};
  // Remove the native keyboard first; focus again after inputMode is committed.
  const field=activeRef.current,el=editor(field);
  if(el){readSelection(field,el);el.blur();restore.current={field,edit:values.current[field]};}
  if(mobile){setDockOpen(true);hideNativeKeyboard();}

  setEnabled(true);
 }
 function chooseProfile(id:WakProfileId){
  if(id===profileId)return;
  if(settingsOpen&&settingsDirty&&!window.confirm("Discard unsaved keyboard shortcut changes and switch layout?"))return;
  let storage:Storage|undefined;try{storage=window.localStorage;}catch{/* preference can still be kept in memory */}
  setProfileId(rememberWakProfile(id,storage));setPending([]);setSymbols(false);setAlternate(false);setShift(false);setCaps(false);setToneMode("nasal");
  setShortcutSettings(readWakShortcuts(id,storage));setSettingsOpen(false);setSettingsDirty(false);
 }
 function applyShortcutSettings(draft:WakShortcutSettings){
  const result=saveWakShortcuts(profileId,draft,wakShortcutStorage());if(!result)return false;
  setShortcutSettings(result.settings);setPending([]);setSettingsDirty(false);return result.persisted;
 }
 function closeShortcutSettings(){setSettingsOpen(false);setSettingsDirty(false);setPending([]);}
 function showShortcutSettings(){setPending([]);if(docked)dismissDock();setSettingsOpen(true);}
 const keyButton=(label:string,onClick:()=>void,ariaLabel=label,className="",pressed?:boolean,disabled=false)=>
  <button key={ariaLabel} type="button" className={className} aria-label={ariaLabel} aria-pressed={pressed} disabled={disabled} onPointerDown={e=>e.preventDefault()} onClick={onClick}>{label}</button>;
 const upper=caps!==shift;
 const insertLetter=(letter:string)=>{apply({type:"text",text:wakLetter(letter,upper)});if(shift)setShift(false);};
 function stripKey(key:WakProfileKey){
  if(key.kind==="letter")return keyButton(wakLetter(key.letter,upper),()=>insertLetter(key.letter));
  const a=key.accent;const label=profileId==="wak1"?(a==="acute"?"◌́":a==="grave"?"◌̀":a==="tilde"?"◌̃":ACCENTS[a].spacing):ACCENTS[a].spacing;
  return keyButton(label,()=>{apply({type:"accent",accent:a});if(mobile&&profileId==="wak2"&&alternate)setAlternate(false);},ACCENTS[a].label+" accent",accentDisplay.includes(a)?"wak-selected":"",accentDisplay.includes(a));
 }
 useLayoutEffect(()=>{
  if(!paperBody||richRuns||!bodyRef.current)return;
  const el=bodyRef.current;
  const fit=()=>{el.style.height="auto";el.style.height=Math.max(36,el.scrollHeight+2)+"px";};
  fit();
  let width=el.clientWidth;
  const observer=typeof ResizeObserver==="undefined"?undefined:new ResizeObserver(()=>{
   if(el.clientWidth!==width){width=el.clientWidth;fit();}
  });
  observer?.observe(el);
  window.addEventListener("resize",fit);
  return()=>{observer?.disconnect();window.removeEventListener("resize",fit);el.style.removeProperty("height");};
 },[paperBody,!!richRuns,body,bodyIdentity,paperBodyStyle?.fontSize,paperBodyStyle?.fontFamily,paperBodyStyle?.lineHeight,paperBodyStyle?.paddingLeft,paperBodyStyle?.textIndent]);
 const shortcutEntries=wakShortcutEntries(profileId,shortcutSettings);
 const shortcutPairs=shortcutEntries.filter(entry=>entry.field.startsWith("letter:"));
 const accentShortcuts=shortcutEntries.filter(entry=>entry.field.startsWith("accent:"));
 const directLetters=Array.from(new Set([...profile.rows.flat().filter(char=>!/^[a-z]$/.test(char)),...profile.primary.flatMap(key=>key.kind==="letter"?[key.letter]:[]),...profile.alternate.flatMap(key=>key.kind==="letter"?[key.letter]:[]),...(profileId==="wak1"?wakTwiGaDirectCharacters():[])]));
 const compositionGuide=<><p>{profileId==="wak1"?<>High tone <kbd>◌́</kbd>, low tone <kbd>◌̀</kbd> and nasalization <kbd>◌̃</kbd>. Choose the mark before the letter, or tap a ready-made vowel. For combined marks, choose acute then ã → ã́, or grave then ɔ̃ → ɔ̃̀. The More strip includes q, c and x for borrowed words and names.</>:<>Accent first: <kbd>`</kbd> then u → ù, <kbd>´</kbd> then e → é, <kbd>^</kbd> then e → ê, <kbd>~</kbd> then n → ñ.</>} Space or a repeated accent types the literal mark. Direct native spacing accents keep working in WAK mode.</p><div className="wak-shortcut-list">{accentShortcuts.map(entry=><div key={entry.field}><span>{ACCENTS[entry.output as WakAccent].label}</span><kbd>{entry.label}</kbd></div>)}</div><p>Add Shift for capitals. {shortcutSettings.modifier==="alt"?"Alt (or Ctrl + Alt where supported).":"Ctrl + Alt only."} Native AltGr stays available. Some browser or operating-system shortcuts cannot be intercepted; use Configure shortcuts or the character buttons when needed.</p></>;
 const listInPaper=paperBody&&!!paperListMarker;
 const listStyle:React.CSSProperties|undefined=listInPaper?{paddingLeft:paperBodyStyle?.paddingLeft,marginTop:paperBodyStyle?.marginTop,marginBottom:paperBodyStyle?.marginBottom,lineHeight:paperBodyStyle?.lineHeight,fontSize:paperBodyStyle?.fontSize}:undefined;
 const bodyStyle:React.CSSProperties|undefined=listInPaper?{...paperBodyStyle,paddingLeft:4,textIndent:undefined,marginTop:undefined,marginBottom:undefined}:paperBodyStyle;
 const listMarker=listInPaper?<span className="wak-paper-marker" aria-hidden="true">{paperListMarker}</span>:null;
 const titleField=<label className={paperTitleHost?"wak-paper-title-field":undefined}><span className={paperTitleHost?"wak-sr-only":undefined}>Title</span><input aria-label="Document title" ref={titleRef} type="text" required maxLength={160} value={title} inputMode={enabled?"none":undefined} onFocus={e=>activateOnMobile("title",e.currentTarget)} onClick={e=>activateOnMobile("title",e.currentTarget)} onBlur={fieldBlur} onSelect={e=>selectField("title",e.currentTarget)} onChange={e=>nativeChange("title",e.currentTarget)} onKeyDown={e=>physical(e,"title")} onCompositionStart={()=>setPending([])} onPaste={()=>setPending([])}/></label>;
 return <div className={"wak-editor"+(paperBody?" wak-paper-input":"")} ref={editorRef}>
  <style>{css}</style>
  <AuthoringQuickSlot><button className={enabled?"wak-toggle wak-selected":"wak-toggle"} type="button" aria-label={"Daregine "+profile.name+(enabled?" on":" off")} title={"Toggle Daregine "+profile.name} aria-pressed={enabled} onClick={toggle}>⌨ {profile.name} {enabled?"· On":""}</button></AuthoringQuickSlot>
  <RibbonSlot tab="home" label="Language typing"><div className="wak-editor-bar">
   <select className="wak-profile-select" aria-label="Daregine WAK layout" value={profileId} onChange={e=>{if(isWakProfile(e.target.value))chooseProfile(e.target.value);}}>
    {WAK_PROFILE_IDS.map(id=><option key={id} value={id}>{WAK_PROFILES[id].name} · {WAK_PROFILES[id].description}</option>)}
   </select>
   {enabled&&<button type="button" className="wak-shortcuts" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>Shortcuts</button>}
   {enabled&&!settingsOpen&&<button type="button" className="wak-shortcuts" onClick={showShortcutSettings}>Configure shortcuts</button>}
  </div></RibbonSlot>
  {enabled&&settingsOpen&&<AuthoringDialog title="Configure Daregine shortcuts" onClose={()=>{if(!settingsDirty||window.confirm("Discard unsaved keyboard shortcut changes?"))closeShortcutSettings();}}><WakShortcutSettingsPanel key={profileId} profileId={profileId} applied={shortcutSettings} onSave={applyShortcutSettings} onDirty={setSettingsDirty} onClose={closeShortcutSettings}/></AuthoringDialog>}
  {!hideTitle&&(paperTitleHost?createPortal(titleField,paperTitleHost):titleField)}
  {richRuns?<div className={"wak-paper-body-field"+(listInPaper?" wak-paper-list":"")} style={listStyle}>{listMarker}<div ref={inlineRef} className={"wak-rich-body"+(richParagraphs?" wak-continuous-body":"")} role="textbox" aria-label={bodyLabel} aria-multiline="true" tabIndex={0} contentEditable suppressContentEditableWarning inputMode={enabled?"none":undefined} spellCheck={!enabled} style={bodyStyle}
   onFocus={e=>activateOnMobile("body",e.currentTarget)} onClick={e=>activateOnMobile("body",e.currentTarget)} onBlur={e=>{if(composing.current){composing.current=false;inlineInput(e.currentTarget);}fieldBlur(e);}} onKeyDown={e=>physical(e,"body")}
   onInput={e=>inlineInput(e.currentTarget,(e.nativeEvent as InputEvent).inputType)}
   onCompositionStart={e=>{selectField("body",e.currentTarget);inlineBefore.current=values.current.body;composing.current=true;setPending([]);}}
   onCompositionEnd={e=>{composing.current=false;inlineInput(e.currentTarget);}}
   onPaste={e=>{e.preventDefault();if(composing.current)return;selectField("body",e.currentTarget);insertInline(e.clipboardData.getData("text/plain"));}}
   onCopy={e=>{if(!richParagraphs)return;const range=inlineSelection(e.currentTarget);if(range&&range.start!==range.end){e.preventDefault();e.clipboardData.setData("text/plain",body.slice(range.start,range.end));}}}
   onCut={e=>{e.preventDefault();if(composing.current||disabledText(e.currentTarget))return;selectField("body",e.currentTarget);const v=values.current.body;e.clipboardData.setData("text/plain",v.value.slice(v.selection.start,v.selection.end));insertInline("");}}
   onDrop={e=>e.preventDefault()} onDragOver={e=>e.preventDefault()}/></div>:<label className={paperBody?"wak-paper-body-field"+(listInPaper?" wak-paper-list":""):undefined} style={listStyle}><span className={paperBody?"wak-sr-only":undefined}>{bodyLabel}</span>{listMarker}<textarea aria-label={bodyLabel} style={paperBody?bodyStyle:undefined} ref={bodyRef} rows={paperBody?1:bodyRows} maxLength={bodyMaxLength} value={body} inputMode={enabled?"none":undefined} onFocus={e=>activateOnMobile("body",e.currentTarget)} onClick={e=>activateOnMobile("body",e.currentTarget)} onBlur={fieldBlur} onSelect={e=>selectField("body",e.currentTarget)} onChange={e=>nativeChange("body",e.currentTarget,(e.nativeEvent as InputEvent).inputType)} onKeyDown={e=>physical(e,"body")} onCompositionStart={()=>{composing.current=true;setPending([]);}} onCompositionEnd={()=>{composing.current=false;}} onPaste={e=>{setPending([]);if(!composing.current&&onBodyTablePaste?.(e.clipboardData.getData("text/plain")))e.preventDefault();}}/></label>}
  {richRuns&&inlineNotice&&<small role="status" className="wak-inline-notice">{inlineNotice}</small>}
  {enabled&&mobile&&help&&<AuthoringDialog title="Daregine keyboard shortcuts" onClose={()=>setHelp(false)}><div className="wak-guide"><p>{profile.name} · {profile.description}. Choose W1, W2 or W3 at the top of the dock. {profileId==="wak1"?<>Choose Nasal, High, Low or More to change the top row.</>:profile.alternateLabel?<>Tap {profile.alternateLabel} for {profileId==="wak2"?"tone and accent marks":"additional French letters"}.</>:<>Use the accent row before typing a letter.</>} Tap ⌄ to hide the keyboard without disabling it; tap a text field to reopen it.</p>{compositionGuide}</div></AuthoringDialog>}
  {enabled&&!mobile&&help&&<AuthoringDialog title="Daregine keyboard shortcuts" onClose={()=>setHelp(false)}><section className="wak-desktop" aria-label={profile.name+" physical keyboard"}>
   <div className="wak-desktop-summary"><strong>{profile.name} · {profile.description}</strong><span>Physical keyboard active</span>{accentDisplay.length>0&&<small aria-live="polite">{literalAccents(accentDisplay)} + letter</small>}</div>
   <div className="wak-guide">{shortcutPairs.filter(entry=>entry.chord).slice(0,3).map(entry=><span key={entry.field} className="wak-inline-shortcut">{entry.label} → {entry.output}</span>)}<span className="wak-inline-shortcut">Shift for capitals</span></div>
   {help&&<div className="wak-guide">
    <div className="wak-shortcut-list">{shortcutPairs.map(entry=><div key={entry.field}><kbd>{entry.label}</kbd><strong>{entry.output} / {wakLetter(entry.output,true)}</strong></div>)}</div>
    {compositionGuide}
    <div className="wak-character-tools"><strong>Insert character</strong><div className="wak-character-row">{directLetters.map(letter=>keyButton(wakLetter(letter,upper),()=>insertLetter(letter)))}{keyButton("⇧",()=>setShift(v=>!v),"Shift",shift?"wak-selected":"",shift)}{keyButton("Caps",()=>setCaps(v=>!v),"Caps lock",caps?"wak-selected":"",caps)}</div>
     <div className="wak-character-row">{(Object.keys(ACCENTS) as WakAccent[]).map(a=>stripKey({kind:"accent",accent:a}))}</div>
     <small aria-live="polite">{accentDisplay.length?literalAccents(accentDisplay)+" + letter":""}</small>
    </div>
   </div>}
  </section></AuthoringDialog>}
  {docked&&typeof document!=="undefined"&&createPortal(
   <div ref={dockRef} className="wak-dock" data-profile={profileId} data-tone-modes={profileId==="wak1"&&!symbolsOpen?"true":undefined} data-short={Number(dockStyle.height)<190?"true":undefined} style={dockStyle} role="group" aria-label={"Daregine "+profile.name+" keyboard"} onPointerDown={e=>{if(e.target===e.currentTarget)e.preventDefault();}}>
    <div className="wak-dock-toolbar">
     <div className="wak-dock-profiles" role="group" aria-label="Keyboard layout">{WAK_PROFILE_IDS.map(id=>keyButton(WAK_PROFILES[id].shortName,()=>chooseProfile(id),WAK_PROFILES[id].name+" · "+WAK_PROFILES[id].description,id===profileId?"wak-selected":"",id===profileId))}</div>
     <div className="wak-dock-utilities">
      {keyButton("Caps",()=>setCaps(v=>!v),"Caps lock",caps?"wak-selected":"",caps)}
      {keyButton("←",()=>apply({type:"left"}),"Move caret left")}
      {keyButton("→",()=>apply({type:"right"}),"Move caret right")}
      {keyButton("↶",()=>apply({type:"undo"}),"Undo")}
      {keyButton("↷",()=>apply({type:"redo"}),"Redo")}
      {keyButton("⌄",dismissDock,"Hide keyboard","wak-dock-hide")}
     </div>
     <span className="wak-sr-only" aria-live="polite">{accentDisplay.length?literalAccents(accentDisplay)+" + letter":""}</span>
    </div>
    {profileId==="wak1"&&!symbolsOpen&&<div className="wak-tone-modes" role="group" aria-label="Twi and Ga vowel marks">{WAK_TWI_GA_MODES.map(mode=>keyButton(WAK_TWI_GA_MODE_LABELS[mode],()=>setToneMode(mode),WAK_TWI_GA_MODE_LABELS[mode]+" vowel strip",toneMode===mode?"wak-selected":"",toneMode===mode))}</div>}
    <div className="wak-dock-row wak-dock-special">{symbolsOpen?Array.from("1234567890").map(n=>keyButton(n,()=>apply({type:"text",text:n}))):(profileId==="wak1"?wakTwiGaStrip(toneMode):wakProfileStrip(profileId,alternate)).map(stripKey)}</div>
    {(symbolsOpen?symbols.slice(1).concat([["[","]","{","}","_","*","/"]]):profile.rows).map((row,i)=><div key={i} className={"wak-dock-row wak-dock-letters wak-dock-letters-"+i}>
     {i===2&&keyButton("⇧",()=>setShift(v=>!v),"Shift","wak-dock-modifier"+(shift?" wak-selected":""),shift,symbolsOpen)}
     {row.map(letter=>symbolsOpen?keyButton(letter,()=>apply({type:"text",text:letter})):keyButton(wakLetter(letter,upper),()=>insertLetter(letter)))}
     {i===2&&keyButton("⌫",()=>apply({type:"backspace"}),"Backspace","wak-dock-modifier")}
    </div>)}
    <div className="wak-dock-row wak-dock-bottom">
     {keyButton(symbolsOpen?"ABC":"123",()=>setSymbols(v=>!v),"Numbers and symbols","wak-dock-modifier",symbolsOpen)}
     {!symbolsOpen&&profile.alternate.length>0&&keyButton(alternate?"ABC":profileId==="wak2"&&accentDisplay.length?literalAccents(accentDisplay):profile.alternateLabel,()=>setAlternate(v=>!v),alternate?"Return to main language letters":profile.alternateLabel+" characters","wak-dock-modifier wak-layer",alternate)}
     {keyButton(",",()=>apply({type:"text",text:","}),"Comma")}
     {keyButton("Space",()=>apply({type:"text",text:" "}),"Space","wak-dock-space")}
     {keyButton(".",()=>apply({type:"text",text:"."}),"Period")}
     {active==="title"?keyButton("Next",advance,"Next field","wak-dock-modifier wak-dock-enter"):keyButton("↵",()=>{if(!runBodyParagraph("enter"))apply({type:"text",text:"\n"});},"New paragraph or line","wak-dock-modifier wak-dock-enter")}
    </div>
   </div>,document.body)}
 </div>;
}
const css=`
.wak-editor{min-width:0}
.wak-editor-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap}
.wak-editor .wak-toggle{min-height:35px;text-align:left}
.wak-editor .wak-selected{border-color:var(--primary-color,#8a38cb)!important;background:color-mix(in srgb,var(--primary-color,#8a38cb) 17%,var(--surface,#fff))!important}
.wak-profile-select{min-width:0;max-width:100%;min-height:35px;font:inherit;color:var(--text,#172033);background:var(--surface,#fff);border:1px solid var(--border,#d4dae3);border-radius:7px;padding:4px 7px}
.wak-desktop{border:1px solid var(--border,#d4dae3);border-radius:9px;padding:8px 10px;margin-bottom:10px;background:var(--surface-2,var(--surface,#f2f4f7))}
.wak-desktop-summary{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px;font-size:12px}.wak-desktop-summary span{color:var(--muted,#64748b)}
.wak-guide{font-size:12px;line-height:1.5;color:var(--text,#172033);user-select:text;-webkit-user-select:text;padding:3px 0}
.wak-guide p{margin:5px 0}.wak-inline-shortcut{display:inline-block;margin:2px 12px 2px 0}
.wak-shortcut-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(126px,1fr));gap:4px 12px;margin:5px 0}
.wak-shortcut-list>div{display:flex;justify-content:space-between;gap:6px;padding:3px 0;border-bottom:1px solid var(--border,#d4dae3)}
.wak-character-tools{margin-top:8px}.wak-character-row{display:flex;gap:4px;flex-wrap:wrap;margin-top:5px}
.wak-character-row button{min-width:32px;min-height:30px;padding:3px 8px;font-size:16px;border-radius:5px}
/* Full-width mobile IME-style dock; never participates in document flow. */
.wak-dock{position:fixed;z-index:2147483000;box-sizing:border-box;display:grid;grid-template-rows:minmax(20px,.58fr) repeat(5,minmax(0,1fr));gap:4px;padding:4px 3px max(4px,env(safe-area-inset-bottom,0px));background:var(--surface-2,var(--surface,#e5e7eb));color:var(--text,#172033);border-top:1px solid var(--border,#cbd5e1);box-shadow:0 -4px 16px #0001;user-select:none;-webkit-user-select:none;touch-action:manipulation;font:inherit;overflow:hidden}
.wak-dock-toolbar,.wak-dock-row{display:flex;align-items:stretch;gap:3px;width:100%;min-width:0;min-height:0}
.wak-dock-toolbar{align-items:stretch;justify-content:space-between;gap:4px}
.wak-dock-profiles,.wak-dock-utilities{display:flex;min-width:0;gap:2px;align-items:stretch}.wak-dock-profiles{flex:3 1 0}.wak-dock-utilities{flex:6 1 0;justify-content:flex-end}
.wak-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.wak-dock button{appearance:none;-webkit-appearance:none;flex:1 1 0;min-width:0;min-height:0;height:100%;padding:0!important;border:1px solid var(--border,#d4d7dd);border-radius:5px;background:var(--surface,#fff);color:var(--text,#172033);font:600 18px/1 system-ui,Arial,sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 1px #0001;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.wak-dock button:focus-visible{outline:2px solid var(--primary-color,#8a38cb);outline-offset:-2px}
.wak-dock button:active{background:color-mix(in srgb,var(--primary-color,#8a38cb) 18%,var(--surface,#fff))}
.wak-dock .wak-selected{background:color-mix(in srgb,var(--primary-color,#8a38cb) 20%,var(--surface,#fff));border-color:var(--primary-color,#8a38cb)}
.wak-dock-toolbar button{flex:1 1 0;min-width:0;padding:0 2px!important;font-size:13px;box-shadow:none;background:transparent;border-color:transparent}
.wak-dock-profiles button{border-color:var(--border,#d4d7dd);font-size:12px;font-weight:750}
.wak-dock-toolbar .wak-dock-hide{font-size:20px;min-width:23px;color:var(--text,#172033)}
.wak-dock-special button{font-size:19px;font-weight:600;line-height:1.3}
.wak-dock[data-tone-modes="true"]{grid-template-rows:minmax(19px,.55fr) minmax(20px,.57fr) repeat(5,minmax(0,1fr));gap:3px}
.wak-tone-modes{display:flex;min-width:0;min-height:0;gap:3px}
.wak-tone-modes button{font-size:12px;font-weight:650;box-shadow:none;background:transparent}
.wak-tone-modes button.wak-selected{background:color-mix(in srgb,var(--primary-color,#8a38cb) 18%,var(--surface,#fff))}
.wak-dock[data-profile="wak1"] .wak-dock-special button{font-size:clamp(15px,5.1vw,22px);font-weight:600}
.wak-dock[data-profile="wak1"] .wak-dock-letters button{font-size:clamp(17px,5.7vw,24px)}
.wak-dock[data-profile="wak1"] .wak-dock-letters-2{width:90%;justify-self:center}
.wak-dock[data-short="true"] .wak-tone-modes button{font-size:10px}
.wak-dock:not([data-profile="wak1"]) .wak-dock-letters button{font-size:clamp(16px,5.7vw,24px)}
.wak-dock:not([data-profile="wak1"]) .wak-dock-letters-1{width:92%;justify-self:center}
.wak-dock:not([data-profile="wak1"]) .wak-dock-letters-2{width:100%}
.wak-dock[data-short="true"] .wak-dock-toolbar button{font-size:10px}
.wak-dock[data-short="true"] .wak-dock-row button{font-size:13px}
.wak-dock button:disabled{opacity:.45}.wak-dock .wak-layer{flex:1.5 1 0;font-size:12px}
.wak-dock-letters-2 .wak-dock-modifier{flex:1.25 1 0}
.wak-dock .wak-dock-modifier{background:color-mix(in srgb,var(--surface,#fff) 65%,var(--border,#bfc5ce));font-size:16px}
.wak-dock .wak-dock-modifier.wak-selected{background:color-mix(in srgb,var(--primary-color,#8a38cb) 20%,var(--surface,#fff))}
.wak-dock-bottom .wak-dock-space{flex:4.5 1 0;font-size:15px;font-weight:600}.wak-dock-bottom .wak-dock-enter{flex:1.7 1 0}.wak-dock-bottom>button:first-child{flex:1.65 1 0}
.ba-modal-backdrop[data-wak-docked="true"]{top:var(--wak-visible-top,0px)!important;bottom:auto!important;height:var(--wak-visible-height)!important;max-height:var(--wak-visible-height)!important;box-sizing:border-box;place-items:start center!important;align-items:flex-start!important;padding:4px 6px!important}
.docs-modal[data-wak-docked="true"]{max-height:var(--wak-modal-max)!important;overflow-y:auto!important;overscroll-behavior:contain;scroll-padding-block:8px}
.docs-editor-page[data-wak-docked="true"] .wak-editor textarea:focus{max-height:max(80px,calc(var(--wak-page-available) - 78px))}
.docs-editor-page[data-wak-docked="true"] .wak-editor :is(input,textarea):focus{scroll-margin-block-start:54px}
@media(max-width:640px){.docs-editor-page[data-wak-docked="true"] .docs-editor-tools{width:auto;order:0}.docs-editor-page[data-wak-docked="true"] .docs-editor-tools button:not([type="submit"]){display:none}.docs-editor-page[data-wak-docked="true"] .docs-editor-status{display:none}}
.docs-modal[data-wak-docked="true"] .wak-editor textarea:focus{max-height:max(92px,calc(var(--wak-modal-max) - 100px))}
@media(max-width:340px){.wak-dock{gap:3px;padding-inline:2px}.wak-dock-row{gap:2px}.wak-dock-letters button{font-size:16px}.wak-dock-toolbar button{padding:0 1px!important;font-size:11px}.wak-dock .wak-layer{font-size:11px}.wak-dock .wak-dock-modifier{font-size:13px}}
@media(max-width:480px){.wak-editor-bar{justify-content:flex-start}.wak-profile-select{flex:1 1 130px}.wak-editor .wak-toggle{flex:0 1 auto}}
`;
