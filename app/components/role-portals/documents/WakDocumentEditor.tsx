"use client";
import React,{useLayoutEffect,useRef,useState} from "react";
import {ACCENTS,WAK_ROWS,composeWakText,deleteWakGrapheme,literalAccents,moveWakCaret,queueWakAccent,replaceWakSelection,wakLetter,wakPhysicalKey,type WakAccent,type WakEdit,type WakKey} from "../../../lib/documents/wak1";
import {MAX_DOCUMENT_TEXT} from "../../../lib/documents/document-model";

type Field="title"|"body";
type TextElement=HTMLInputElement|HTMLTextAreaElement;
type History={undo:WakEdit[];redo:WakEdit[]};
type Props={title:string;body:string;bodyLabel:string;onTitleChange:(value:string)=>void;onBodyChange:(value:string,previousSelection?:{start:number;end:number})=>void;
 bodyIdentity?:string;bodyRows?:number;bodyMaxLength?:number;wakEnabled?:boolean;onWakToggle?:(value:boolean)=>void;
 onBodySelection?:(selection:{start:number;end:number})=>void;
 onBodyUndo?:()=>void;onBodyRedo?:()=>void;bodyInsert?:{serial:number;text:string};
};
const snapshot=(value:string):WakEdit=>({value,selection:{start:value.length,end:value.length}});
const MAX_HISTORY=80;
const symbols=[["1","2","3","4","5","6","7","8","9","0"],["@", "#", "₵", "$", "%", "&", "(", ")", "-", "+"],["!", "?", "'", '"', ",", ".", ":", ";", "/", "="]];
export default function WakDocumentEditor({title,body,bodyLabel,onTitleChange,onBodyChange,bodyIdentity,bodyRows=12,bodyMaxLength=MAX_DOCUMENT_TEXT,onBodySelection,onBodyUndo,onBodyRedo,bodyInsert,wakEnabled,onWakToggle}:Props){
 const titleRef=useRef<HTMLInputElement>(null),bodyRef=useRef<HTMLTextAreaElement>(null);
 const [localEnabled,setLocalEnabled]=useState(false),[symbolsOpen,setSymbols]=useState(false),[shift,setShift]=useState(false),[caps,setCaps]=useState(false),[help,setHelp]=useState(false);
 const enabled=wakEnabled??localEnabled;
 const setEnabled=(value:boolean)=>{setLocalEnabled(value);onWakToggle?.(value);};
 const [active,setActive]=useState<Field>("body");
 const [accentDisplay,setAccentDisplay]=useState<WakAccent[]>([]);
 const activeRef=useRef<Field>("body"),pending=useRef<WakAccent[]>([]);
 const values=useRef<Record<Field,WakEdit>>({title:snapshot(title),body:snapshot(body)});
 const history=useRef<Record<Field,History>>({title:{undo:[],redo:[]},body:{undo:[],redo:[]}});
 const restore=useRef<{field:Field;edit:WakEdit}|null>(null);
 const identityRef=useRef(bodyIdentity),insertSerial=useRef(bodyInsert?.serial??0);
 const editor=(field:Field):TextElement|null=>field==="title"?titleRef.current:bodyRef.current;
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
 function toggle(){
  setPending([]);setShift(false);setCaps(false);setSymbols(false);
  if(enabled){restore.current=null;setEnabled(false);return;}
  history.current={title:{undo:[],redo:[]},body:{undo:[],redo:[]}};
  // Remove the native keyboard first; focus again after inputMode is committed.
  const field=activeRef.current,el=editor(field);
  if(el){readSelection(field,el);el.blur();restore.current={field,edit:values.current[field]};}
  setEnabled(true);
 }
 const keyButton=(label:string,onClick:()=>void,ariaLabel=label,className="",pressed?:boolean,disabled=false)=>
  <button key={ariaLabel} type="button" className={className} aria-label={ariaLabel} aria-pressed={pressed} disabled={disabled} onPointerDown={e=>e.preventDefault()} onClick={onClick}>{label}</button>;
 const upper=caps!==shift;
 const insertLetter=(letter:string)=>{apply({type:"text",text:wakLetter(letter,upper)});if(shift)setShift(false);};
 return <div className="wak-editor">
  <style>{css}</style>
  <div className="wak-editor-bar">
   <button className={enabled?"wak-toggle wak-selected":"wak-toggle"} type="button" aria-pressed={enabled} onClick={toggle}>⌨ Daregine WAK-1 {enabled?"· On":""}</button>
   {enabled&&<button type="button" className="wak-shortcuts" onClick={()=>setHelp(v=>!v)} aria-expanded={help}>Shortcuts</button>}
  </div>
  <label>Title<input ref={titleRef} type="text" required maxLength={160} value={title} inputMode={enabled?"none":undefined} onFocus={e=>selectField("title",e.currentTarget)} onSelect={e=>selectField("title",e.currentTarget)} onChange={e=>nativeChange("title",e.currentTarget)} onKeyDown={e=>physical(e,"title")} onCompositionStart={()=>setPending([])} onPaste={()=>setPending([])}/></label>
  <label>{bodyLabel}<textarea ref={bodyRef} rows={bodyRows} maxLength={bodyMaxLength} value={body} inputMode={enabled?"none":undefined} onFocus={e=>selectField("body",e.currentTarget)} onSelect={e=>selectField("body",e.currentTarget)} onChange={e=>nativeChange("body",e.currentTarget)} onKeyDown={e=>physical(e,"body")} onCompositionStart={()=>setPending([])} onPaste={()=>setPending([])}/></label>
  {enabled&&<div className="wak-panel" role="group" aria-label="Daregine WAK-1 keyboard">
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
@media(max-width:480px){.wak-row,.wak-accents,.wak-actions{gap:2px}.wak-panel{padding:4px}.wak-panel button{min-height:37px;font-size:14px!important;border-radius:5px}.wak-accents button{min-height:32px}.wak-number button{min-height:26px}}
`;
