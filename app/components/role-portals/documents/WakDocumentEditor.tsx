"use client";
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ACCENTS,WAK_ROWS,composeWakText,deleteWakGrapheme,literalAccents,moveWakCaret,queueWakAccent,replaceWakSelection,wakLetter,wakPhysicalKey,wakDockGeometry,wakWorkspaceInsets,type WakAccent,type WakEdit,type WakKey} from "../../../lib/documents/wak1";
import {MAX_DOCUMENT_TEXT} from "../../../lib/documents/document-model";

type Field="title"|"body";
type TextElement=HTMLInputElement|HTMLTextAreaElement;
type History={undo:WakEdit[];redo:WakEdit[]};
type Props={title:string;body:string;bodyLabel:string;onTitleChange:(value:string)=>void;onBodyChange:(value:string,previousSelection?:{start:number;end:number})=>void;
 bodyIdentity?:string;bodyRows?:number;bodyMaxLength?:number;wakEnabled?:boolean;onWakToggle?:(value:boolean)=>void;
 onBodySelection?:(selection:{start:number;end:number})=>void;
 onBodyUndo?:()=>void;onBodyRedo?:()=>void;bodyInsert?:{serial:number;text:string};
 bodySelect?:{serial:number;start:number;end:number};
 onBodyFormat?:(mark:"bold"|"italic"|"underline",selection:{start:number;end:number})=>void;
};
const snapshot=(value:string):WakEdit=>({value,selection:{start:value.length,end:value.length}});
const MAX_HISTORY=80;
const symbols=[["1","2","3","4","5","6","7","8","9","0"],["@", "#", "₵", "$", "%", "&", "(", ")", "-", "+"],["!", "?", "'", '"', ",", ".", ":", ";", "/", "="]];
export default function WakDocumentEditor({title,body,bodyLabel,onTitleChange,onBodyChange,bodyIdentity,bodyRows=12,bodyMaxLength=MAX_DOCUMENT_TEXT,onBodySelection,onBodyUndo,onBodyRedo,bodyInsert,bodySelect,onBodyFormat,wakEnabled,onWakToggle}:Props){
 const titleRef=useRef<HTMLInputElement>(null),bodyRef=useRef<HTMLTextAreaElement>(null),editorRef=useRef<HTMLDivElement>(null),dockRef=useRef<HTMLDivElement>(null);
 const [mobile,setMobile]=useState(false),[dockOpen,setDockOpen]=useState(false);
 const [dockStyle,setDockStyle]=useState<React.CSSProperties>({});
 const [localEnabled,setLocalEnabled]=useState(false),[symbolsOpen,setSymbols]=useState(false),[shift,setShift]=useState(false),[caps,setCaps]=useState(false),[help,setHelp]=useState(false);
 const enabled=wakEnabled??localEnabled;
 const setEnabled=(value:boolean)=>{setLocalEnabled(value);onWakToggle?.(value);};
 const [active,setActive]=useState<Field>("body");
 const [accentDisplay,setAccentDisplay]=useState<WakAccent[]>([]);
 const activeRef=useRef<Field>("body"),pending=useRef<WakAccent[]>([]);
 const values=useRef<Record<Field,WakEdit>>({title:snapshot(title),body:snapshot(body)});
 const history=useRef<Record<Field,History>>({title:{undo:[],redo:[]},body:{undo:[],redo:[]}});
 const restore=useRef<{field:Field;edit:WakEdit}|null>(null);
 const identityRef=useRef(bodyIdentity),insertSerial=useRef(bodyInsert?.serial??0),selectionSerial=useRef(0);
 const editor=(field:Field):TextElement|null=>field==="title"?titleRef.current:bodyRef.current;
 useLayoutEffect(()=>{
  const mq=window.matchMedia("(max-width: 640px), (pointer: coarse) and (max-width: 1024px)");
  const update=()=>setMobile(mq.matches);update();
  if(mq.addEventListener)mq.addEventListener("change",update);else mq.addListener(update);
  return ()=>{if(mq.removeEventListener)mq.removeEventListener("change",update);else mq.removeListener(update);};
 },[]);
 const docked=enabled&&mobile&&dockOpen;
 function hideNativeKeyboard(){
  // Chromium may expose this API. inputMode=none is the portable hint;
  // neither mechanism requires permissions or changes the OS keyboard.
  try{(navigator as Navigator&{virtualKeyboard?:{hide:()=>void}}).virtualKeyboard?.hide();}catch{/* Keyboard hint is best effort. */}
 }
 function revealActive(){
  const el=editor(activeRef.current);if(!el||document.activeElement!==el)return;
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
  const computed=getComputedStyle(root);
  const theme=Object.fromEntries(vars.map(key=>[key,computed.getPropertyValue(key).trim()]).filter(([,value])=>!!value));
  let frame=0,alive=true;
  const position=()=>{
   if(!alive)return;
   const vv=window.visualViewport;
   const geometry=wakDockGeometry(vv?{width:vv.width,height:vv.height,offsetLeft:vv.offsetLeft,offsetTop:vv.offsetTop}:{width:window.innerWidth,height:window.innerHeight});
   const {left,top,width,height,availableHeight,viewportTop}=geometry;
   setDockStyle({...theme,left,top,width,height} as React.CSSProperties);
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
  position();window.addEventListener("resize",position);window.visualViewport?.addEventListener("resize",position);window.visualViewport?.addEventListener("scroll",position);
  return ()=>{
   alive=false;cancelAnimationFrame(frame);window.removeEventListener("resize",position);window.visualViewport?.removeEventListener("resize",position);window.visualViewport?.removeEventListener("scroll",position);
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
   if(dockRef.current?.contains(target)||titleRef.current?.contains(target)||bodyRef.current?.contains(target))return;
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
  if(next===titleRef.current||next===bodyRef.current||next instanceof Node&&dockRef.current?.contains(next))return;
  requestAnimationFrame(()=>{
   const focused=document.activeElement;
   if(focused!==titleRef.current&&focused!==bodyRef.current&&!dockRef.current?.contains(focused)){setDockOpen(false);restore.current=null;}
  });
 }
 function advance(){
  const el=bodyRef.current;if(!el||el.matches(":disabled"))return;
  activeRef.current="body";setActive("body");setPending([]);setDockOpen(true);
  focusEdit("body",values.current.body);requestAnimationFrame(revealActive);
 }
 function setPending(next:WakAccent[]){pending.current=next;setAccentDisplay(next);}
 function readSelection(field:Field,element:TextElement){
  const start=element.selectionStart??element.value.length,end=element.selectionEnd??start;
  values.current[field]={value:element.value,selection:{start,end}};
  if(field==="body")onBodySelection?.({start,end});
 }
 function focusEdit(field:Field,edit:WakEdit){
  const el=editor(field);if(!el)return;
  try{el.focus({preventScroll:true});el.setSelectionRange(edit.selection.start,edit.selection.end);}catch{/* Native input remains available. */}
  values.current[field]=edit;
  if(field==="body")onBodySelection?.(edit.selection);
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
  if(request&&editor(request.field)?.value!==request.edit.value){restore.current=null;}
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
  if(field==="title")onTitleChange(next.value);else onBodyChange(next.value,current.selection);
 }
 function nativeChange(field:Field,element:TextElement){
  const previous=values.current[field];
  if(enabled&&previous.value!==element.value)remember(field,previous);
  readSelection(field,element);
  setPending([]);
  if(field==="title")onTitleChange(element.value);else onBodyChange(element.value,previous.selection);
 }
 function apply(key:WakKey,field=activeRef.current){
  if(editor(field)?.matches(":disabled"))return;
  const current=values.current[field],limit=field==="title"?160:bodyMaxLength;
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
  if(field==="body"&&!e.nativeEvent.isComposing&&(e.ctrlKey||e.metaKey)&&!e.altKey&&["z","y"].includes(e.key.toLowerCase())&&(onBodyUndo||onBodyRedo)){
   e.preventDefault();e.stopPropagation();(e.key.toLowerCase()==="y"||e.shiftKey?onBodyRedo:onBodyUndo)?.();return;
  }
  if(field==="body"&&onBodyFormat&&!e.nativeEvent.isComposing&&(e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey){
   const key=e.key.toLowerCase(),mark=key==="b"?"bold":key==="i"?"italic":key==="u"?"underline":undefined;
   if(mark){e.preventDefault();e.stopPropagation();const start=e.currentTarget.selectionStart??0,end=e.currentTarget.selectionEnd??start;readSelection("body",e.currentTarget);onBodyFormat(mark,{start,end});return;}
  }
  if(!enabled)return;
  selectField(field,e.currentTarget);
  if(e.nativeEvent.isComposing){setPending([]);return;}
  const key=wakPhysicalKey({key:e.key,code:e.code,shiftKey:e.shiftKey,altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey,isComposing:e.nativeEvent.isComposing,altGraph:e.getModifierState("AltGraph"),capsLock:e.getModifierState("CapsLock")},pending.current);
  if(key){e.preventDefault();e.stopPropagation();apply(key,field);return;}
  if(["Tab","Enter","Delete","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)||e.ctrlKey||e.metaKey)setPending([]);
 }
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
  setPending([]);setShift(false);setCaps(false);setSymbols(false);
  if(enabled){restore.current=null;setDockOpen(false);editor(activeRef.current)?.blur();setEnabled(false);return;}
  history.current={title:{undo:[],redo:[]},body:{undo:[],redo:[]}};
  // Remove the native keyboard first; focus again after inputMode is committed.
  const field=activeRef.current,el=editor(field);
  if(el){readSelection(field,el);el.blur();restore.current={field,edit:values.current[field]};}
  if(mobile){setDockOpen(true);hideNativeKeyboard();}
  setEnabled(true);
 }
 const keyButton=(label:string,onClick:()=>void,ariaLabel=label,className="",pressed?:boolean,disabled=false)=>
  <button key={ariaLabel} type="button" className={className} aria-label={ariaLabel} aria-pressed={pressed} disabled={disabled} onPointerDown={e=>e.preventDefault()} onClick={onClick}>{label}</button>;
 const upper=caps!==shift;
 const insertLetter=(letter:string)=>{apply({type:"text",text:wakLetter(letter,upper)});if(shift)setShift(false);};
 return <div className="wak-editor" ref={editorRef}>
  <style>{css}</style>
  <div className="wak-editor-bar">
   <button className={enabled?"wak-toggle wak-selected":"wak-toggle"} type="button" aria-pressed={enabled} onClick={toggle}>⌨ Daregine WAK-1 {enabled?"· On":""}</button>
   {enabled&&<button type="button" className="wak-shortcuts" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>Shortcuts</button>}
  </div>
  <label>Title<input ref={titleRef} type="text" required maxLength={160} value={title} inputMode={enabled?"none":undefined} onFocus={e=>activateOnMobile("title",e.currentTarget)} onClick={e=>activateOnMobile("title",e.currentTarget)} onBlur={fieldBlur} onSelect={e=>selectField("title",e.currentTarget)} onChange={e=>nativeChange("title",e.currentTarget)} onKeyDown={e=>physical(e,"title")} onCompositionStart={()=>setPending([])} onPaste={()=>setPending([])}/></label>
  <label>{bodyLabel}<textarea ref={bodyRef} rows={bodyRows} maxLength={bodyMaxLength} value={body} inputMode={enabled?"none":undefined} onFocus={e=>activateOnMobile("body",e.currentTarget)} onClick={e=>activateOnMobile("body",e.currentTarget)} onBlur={fieldBlur} onSelect={e=>selectField("body",e.currentTarget)} onChange={e=>nativeChange("body",e.currentTarget)} onKeyDown={e=>physical(e,"body")} onCompositionStart={()=>setPending([])} onPaste={()=>setPending([])}/></label>
  {enabled&&mobile&&help&&<div className="wak-guide"><p>Use the accent strip before typing a letter, or use the physical keyboard shortcuts. Tap ⌄ to hide WAK without disabling it; tap a text field to reopen it.</p><p>Alt + E = ɛ, Alt + O = ɔ, Alt + N = ŋ. Shift makes capital letters.</p></div>}
  {enabled&&!mobile&&<div className="wak-panel" role="group" aria-label="Daregine WAK-1 keyboard">
   <div className="wak-status"><span>Daregine WAK-1</span><span aria-live="polite">{accentDisplay.length?literalAccents(accentDisplay)+" + letter":active==="title"?"Title":bodyLabel}</span></div>
   {help&&<div className="wak-guide">
    <p>Alt + E = ɛ · Alt + O = ɔ · Alt + I = ɩ · Alt + D = ɖ · Alt + F = ƒ · Alt + G = ɣ · Alt + N = ŋ · Alt + Z = ʒ · Alt + V = ʋ. Add Shift for capitals. Ctrl + Alt also works where supported.</p>
    <p>Accent first: <kbd>`</kbd> then u → ù, <kbd>Alt + '</kbd> then e → é, ^ then e → ê, ~ then n → ñ. Alt + Shift + apostrophe = diaeresis; Alt + comma = cedilla; Alt + minus = macron; Alt + period = dot below. Press Space or repeat an accent to type the literal mark.</p>
    <p>Use the accent buttons if your device reserves a shortcut. Turn WAK off to return to your native keyboard.</p>
   </div>}
   <div className="wak-accents">{(Object.keys(ACCENTS) as WakAccent[]).map(a=>keyButton(ACCENTS[a].spacing,()=>apply({type:"accent",accent:a}),ACCENTS[a].label+" accent",accentDisplay.includes(a)?"wak-selected":"",accentDisplay.includes(a)))}</div>
   {!symbolsOpen&&<div className="wak-row wak-number">{Array.from("1234567890").map(n=>keyButton(n,()=>apply({type:"text",text:n})))}</div>}
   {(symbolsOpen?symbols:WAK_ROWS).map((row,i)=><div key={i} className={"wak-row wak-row-"+i}>{row.map(letter=>symbolsOpen?keyButton(letter,()=>apply({type:"text",text:letter})):keyButton(wakLetter(letter,upper),()=>insertLetter(letter),wakLetter(letter,upper)))}</div>)}
   <div className="wak-actions">
    {keyButton("⇧",()=>setShift(v=>!v),"Shift",shift?"wak-selected":"",shift)}
    {keyButton("Caps",()=>setCaps(v=>!v),"Caps lock",caps?"wak-selected":"",caps)}
    {keyButton(symbolsOpen?"ABC":"123",()=>setSymbols(v=>!v),"Numbers and symbols","",symbolsOpen)}
    {keyButton("←",()=>apply({type:"left"}),"Move caret left")}
    {keyButton("→",()=>apply({type:"right"}),"Move caret right")}
    {keyButton("⌫",()=>apply({type:"backspace"}),"Backspace","wak-backspace")}
   </div>
   <div className="wak-actions wak-last-row">
    {keyButton("↶",()=>apply({type:"undo"}),"Undo")}
    {keyButton("↷",()=>apply({type:"redo"}),"Redo")}
    {keyButton(",",()=>apply({type:"text",text:","}),"Comma")}
    {keyButton("Space",()=>apply({type:"text",text:" "}),"Space","wak-space")}
    {keyButton(".",()=>apply({type:"text",text:"."}),"Period")}
    {keyButton("↵",()=>apply({type:"text",text:"\n"}),"New line","",undefined,active==="title")}
   </div>
  </div>}
  {docked&&typeof document!=="undefined"&&createPortal(
   <div ref={dockRef} className="wak-dock" style={dockStyle} role="group" aria-label="Daregine WAK-1 keyboard" onPointerDown={e=>{if(e.target===e.currentTarget)e.preventDefault();}}>
    <div className="wak-dock-toolbar">
     <span className="wak-dock-brand">WAK-1</span>
     <span className="wak-dock-target" aria-live="polite">{accentDisplay.length?literalAccents(accentDisplay)+" + letter":active==="title"?"Title":bodyLabel}</span>
     {keyButton("Caps",()=>setCaps(v=>!v),"Caps lock",caps?"wak-selected":"",caps)}
     {keyButton("←",()=>apply({type:"left"}),"Move caret left")}
     {keyButton("→",()=>apply({type:"right"}),"Move caret right")}
     {keyButton("↶",()=>apply({type:"undo"}),"Undo")}
     {keyButton("↷",()=>apply({type:"redo"}),"Redo")}
     {keyButton("⌄",dismissDock,"Hide keyboard","wak-dock-hide")}
    </div>
    <div className="wak-dock-row wak-dock-accents">{(Object.keys(ACCENTS) as WakAccent[]).map(a=>keyButton(ACCENTS[a].spacing,()=>apply({type:"accent",accent:a}),ACCENTS[a].label+" accent",accentDisplay.includes(a)?"wak-selected":"",accentDisplay.includes(a)))}</div>
    {(symbolsOpen?symbols:WAK_ROWS).map((row,i)=><div key={i} className={"wak-dock-row wak-dock-letters wak-dock-letters-"+i}>
     {i===2&&keyButton("⇧",()=>setShift(v=>!v),"Shift","wak-dock-modifier"+(shift?" wak-selected":""),shift)}
     {row.map(letter=>symbolsOpen?keyButton(letter,()=>apply({type:"text",text:letter})):keyButton(wakLetter(letter,upper),()=>insertLetter(letter),wakLetter(letter,upper)))}
     {i===2&&keyButton("⌫",()=>apply({type:"backspace"}),"Backspace","wak-dock-modifier")}
    </div>)}
    <div className="wak-dock-row wak-dock-bottom">
     {keyButton(symbolsOpen?"ABC":"123",()=>setSymbols(v=>!v),"Numbers and symbols","wak-dock-modifier",symbolsOpen)}
     {keyButton(",",()=>apply({type:"text",text:","}),"Comma")}
     {keyButton("Space",()=>apply({type:"text",text:" "}),"Space","wak-dock-space")}
     {keyButton(".",()=>apply({type:"text",text:"."}),"Period")}
     {active==="title"?keyButton("Next",advance,"Next field","wak-dock-modifier wak-dock-enter"):keyButton("↵",()=>apply({type:"text",text:"\n"}),"New line","wak-dock-modifier wak-dock-enter")}
    </div>
   </div>,document.body)}
 </div>;
}
const css=`
.wak-editor{min-width:0}
.wak-editor-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px;flex-wrap:wrap}
.wak-editor .wak-toggle{min-height:35px;text-align:left}
.wak-editor .wak-selected{border-color:var(--primary-color,#8a38cb)!important;background:color-mix(in srgb,var(--primary-color,#8a38cb) 17%,var(--surface,#fff))!important}
.wak-panel{border:1px solid var(--border,#d4dae3);border-radius:12px;background:var(--surface-2,var(--surface,#f2f4f7));padding:7px;display:flex;flex-direction:column;gap:5px;min-width:0;user-select:none;-webkit-user-select:none;margin:0 0 13px;position:sticky;bottom:0;z-index:3}
.wak-status{display:flex;justify-content:space-between;gap:6px;font-size:12px;font-weight:700;padding:3px 2px;color:var(--text,#172033)}
.wak-status span:last-child{color:var(--muted,#64748b);text-align:right}
.wak-guide{font-size:12px;line-height:1.4;color:var(--text,#172033);user-select:text;-webkit-user-select:text;padding:3px 6px}
.wak-guide p{margin:4px 0}
.wak-row,.wak-accents,.wak-actions{display:flex;align-items:stretch;justify-content:center;gap:4px;width:100%;min-width:0}
.wak-row-2{width:78%;align-self:center}
.wak-panel button{flex:1 1 0;min-width:0;min-height:38px;padding:3px 0!important;font-size:15px!important;line-height:1.1;touch-action:manipulation;text-align:center;border-radius:7px}
.wak-accents button{font-size:17px!important;min-height:32px}
.wak-number button{min-height:28px;font-size:12px!important}
.wak-actions button{font-size:12px!important}
.wak-last-row .wak-space{flex:3 1 0}
/* Full-width mobile IME-style dock; never participates in document flow. */
.wak-dock{position:fixed;z-index:2147483000;box-sizing:border-box;display:grid;grid-template-rows:minmax(20px,.62fr) minmax(24px,.75fr) repeat(4,minmax(0,1fr));gap:4px;padding:4px 3px max(4px,env(safe-area-inset-bottom,0px));background:var(--surface,#e5e7eb);color:var(--text,#172033);border-top:1px solid var(--border,#cbd5e1);box-shadow:0 -4px 16px #0001;user-select:none;-webkit-user-select:none;touch-action:manipulation;font:inherit;overflow:hidden}
.wak-dock-toolbar,.wak-dock-row{display:flex;align-items:stretch;gap:3px;width:100%;min-width:0;min-height:0}
.wak-dock-toolbar{align-items:center;gap:2px}
.wak-dock-brand{flex:none;font-size:11px;font-weight:800;white-space:nowrap;padding:0 2px}.wak-dock-target{font-size:10px;color:var(--muted,#64748b);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wak-dock button{appearance:none;-webkit-appearance:none;flex:1 1 0;min-width:0;min-height:0;height:100%;padding:0!important;border:1px solid var(--border,#d4d7dd);border-radius:5px;background:var(--surface,#fff);color:var(--text,#172033);font:600 18px/1 system-ui,Arial,sans-serif;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 1px #0001;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.wak-dock button:active{background:color-mix(in srgb,var(--primary-color,#8a38cb) 18%,var(--surface,#fff))}
.wak-dock .wak-selected{background:color-mix(in srgb,var(--primary-color,#8a38cb) 20%,var(--surface,#fff));border-color:var(--primary-color,#8a38cb)}
.wak-dock-toolbar button{flex:0 0 auto;min-width:25px;padding:0 4px!important;font-size:13px;box-shadow:none;background:transparent;border-color:transparent}
.wak-dock-toolbar .wak-dock-hide{font-size:22px;min-width:31px;color:var(--text,#172033)}
.wak-dock-accents button{font-size:16px;font-weight:500}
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
@media(max-width:340px){.wak-dock{gap:3px;padding-inline:2px}.wak-dock-row{gap:2px}.wak-dock-letters button{font-size:16px}.wak-dock-toolbar button{min-width:21px;padding:0 2px!important}.wak-dock-brand{font-size:10px}}
@media(max-width:480px){.wak-row,.wak-accents,.wak-actions{gap:2px}.wak-panel{padding:4px}.wak-panel button{min-height:37px;font-size:14px!important;border-radius:5px}.wak-accents button{min-height:32px}.wak-number button{min-height:26px}}
`;
