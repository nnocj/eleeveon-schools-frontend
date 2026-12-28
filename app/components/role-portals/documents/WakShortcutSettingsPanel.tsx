"use client";
import React,{useEffect,useLayoutEffect,useRef,useState} from "react";
import {ACCENTS,literalAccents,wakLetter,type WakAccent,type WakEdit} from "../../../lib/documents/wak1";
import {WAK_PROFILES,type WakProfileId} from "../../../lib/documents/wak-profiles";
import {WAK_ACCENT_KEYS,WAK_ACCENT_NAMES,WAK_LETTER_KEYS,MAX_WAK_PRACTICE,applyWakPracticeKey,cloneWakShortcuts,configuredWakPhysicalKey,defaultWakShortcuts,sameWakShortcuts,validateWakShortcuts,wakChordLabel,wakChordWarning,wakShortcutLetters,type WakModifier,type WakShortcutSettings} from "../../../lib/documents/wak-shortcuts";

type Props={profileId:WakProfileId;applied:WakShortcutSettings;onSave:(draft:WakShortcutSettings)=>boolean;onDirty:(dirty:boolean)=>void;onClose:()=>void};
const sample:Record<WakProfileId,string>={wak1:"ɛ ɔ ŋ Ɛ Ɔ Ŋ · ã ɛ̃ ɔ̃ · á à ɛ́ ɛ̀ · ã́",wak2:"ɛ ɔ ŋ ɖ ƒ ɣ ɩ ʋ ʒ",wak3:"é è ê ç œ É È Ê Ç Œ",wak4:"ɓ ɗ ƙ ƴ Ɓ Ɗ Ƙ Ƴ",wak5:"ẹ́ ọ̀ ṣ ị ụ ṅ Ẹ Ọ Ṣ",wak6:"ɛ ɔ ŋ ɲ ñ ɓ ɗ ƴ",wak7:"á à â ã é ê í ó ô õ ú ç"};
const emptyEdit=():WakEdit=>({value:"",selection:{start:0,end:0}});
const PRACTICE_HISTORY=40;
function PracticeArea({profileId,settings}:{profileId:WakProfileId;settings:WakShortcutSettings|null}){
 const [value,setValue]=useState(""),[pendingDisplay,setPendingDisplay]=useState<WakAccent[]>([]),[notice,setNotice]=useState("");
 const el=useRef<HTMLTextAreaElement>(null),prior=useRef<WakEdit>(emptyEdit()),restore=useRef<WakEdit|null>(null),pending=useRef<WakAccent[]>([]);
 const history=useRef<{undo:WakEdit[];redo:WakEdit[]}>({undo:[],redo:[]});
 function setPending(next:WakAccent[]){pending.current=next;setPendingDisplay(next);}
 useEffect(()=>{setPending([]);setNotice("");},[settings]);
 function snapshot(target:HTMLTextAreaElement):WakEdit{
  return {value:target.value,selection:{start:target.selectionStart,end:target.selectionEnd}};
 }
 function remember(previous:WakEdit){history.current.undo.push(previous);if(history.current.undo.length>PRACTICE_HISTORY)history.current.undo.shift();history.current.redo=[];}
 function commit(next:WakEdit,previous:WakEdit,recordHistory=true){
  if(recordHistory&&next.value!==previous.value)remember(previous);
  prior.current=next;
  if(next.value===previous.value){el.current?.setSelectionRange(next.selection.start,next.selection.end);return;}
  restore.current=next;setValue(next.value);
 }
 useLayoutEffect(()=>{const edit=restore.current;if(edit&&el.current?.value===edit.value){el.current.setSelectionRange(edit.selection.start,edit.selection.end);restore.current=null;}},[value]);
 function reset(){setPending([]);setNotice("");history.current={undo:[],redo:[]};prior.current=emptyEdit();restore.current=prior.current;setValue("");}
 function physical(e:React.KeyboardEvent<HTMLTextAreaElement>){
  // Practice keystrokes must never bubble to the enclosing document form.
  e.stopPropagation();
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="s"){e.preventDefault();setNotice("Practice is never saved to the school document.");return;}
  if(e.nativeEvent.isComposing||e.getModifierState("AltGraph")||e.key==="Dead"||e.key==="Process"){setPending([]);return;}
  const previous=snapshot(e.currentTarget);prior.current=previous;
  // The isolated history also includes typed native letters and paste.
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&["z","y"].includes(e.key.toLowerCase())){
   e.preventDefault();setPending([]);const redo=e.key.toLowerCase()==="y"||e.shiftKey,from=redo?history.current.redo:history.current.undo,to=redo?history.current.undo:history.current.redo,next=from.pop();
   if(next){to.push(previous);if(to.length>PRACTICE_HISTORY)to.shift();commit(next,previous,false);}
   return;
  }
  if(!settings){setPending([]);return;}
  const key=configuredWakPhysicalKey(profileId,{key:e.key,code:e.code,altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey,shiftKey:e.shiftKey,isComposing:e.nativeEvent.isComposing,altGraph:e.getModifierState("AltGraph"),capsLock:e.getModifierState("CapsLock")},pending.current,settings);
  if(key){
   e.preventDefault();const next=applyWakPracticeKey(previous,pending.current,key);setPending(next.pending);commit(next.edit,previous);setNotice(key.type==="text"?"WAK key recognised: "+key.text:key.type==="accent"?ACCENTS[key.accent].label+" accent recognised":"Accent cancelled");return;
  }
  if(["Tab","Escape","Enter","Delete","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)||e.ctrlKey||e.metaKey)setPending([]);
  if(e.altKey&&!["Alt","Control","Shift","Meta"].includes(e.key))setNotice("No assigned WAK key was recognised. Check the mapping or try another combination.");
 }
 return <div className="wak-practice">
  <div className="wak-settings-heading"><strong>Try your shortcuts</strong><button type="button" onClick={reset}>Clear practice</button></div>
  <p className="wak-settings-note">Test the draft mappings here before saving. Practice text is not part of the document and is discarded when this panel closes.</p>
  <small className="wak-settings-note">Try: {sample[profileId]}</small>
  <label className="wak-setting-label">Practice text<textarea ref={el} value={value} rows={3} maxLength={MAX_WAK_PRACTICE} onKeyDown={physical} onChange={e=>{const next=snapshot(e.currentTarget);if(next.value!==prior.current.value)remember(prior.current);prior.current=next;restore.current=null;setPending([]);setValue(next.value);}} onSelect={e=>{prior.current=snapshot(e.currentTarget);}} onCompositionStart={()=>setPending([])} onPaste={()=>setPending([])} onBlur={()=>setPending([])} spellCheck={false}/></label>
  <div className="wak-settings-note" role="status">{settings?pendingDisplay.length?literalAccents(pendingDisplay)+" + letter":notice||"Waiting for a key combination.": "Resolve conflicting assignments to test WAK shortcuts."}</div>
 </div>;
}
export default function WakShortcutSettingsPanel({profileId,applied,onSave,onDirty,onClose}:Props){
 const [draft,setDraft]=useState(()=>cloneWakShortcuts(applied)),[message,setMessage]=useState(""),[accentsOpen,setAccentsOpen]=useState(false);
 // Revalidate only as config changes: keep pending practice accents stable
 // during unrelated renders, and never send an invalid draft to the resolver.
 const validated=React.useMemo(()=>validateWakShortcuts(profileId,draft),[profileId,draft]);
 const dirty=!sameWakShortcuts(profileId,applied,draft);
 useEffect(()=>{onDirty(dirty);},[dirty,onDirty]);
 function update(next:WakShortcutSettings){setDraft(next);setMessage("");}
 const entries=(field:string)=>validated.issues.filter(issue=>issue.fields.includes(field));
 function save(){
  if(!validated.settings)return;
  const persisted=onSave(validated.settings);setMessage(persisted?"Shortcuts saved on this device.":"Shortcuts applied for this tab. Browser storage is unavailable.");
 }
 return <section className="wak-settings" aria-label={WAK_PROFILES[profileId].name+" shortcut settings"} onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="s")e.preventDefault();}}>
  <style>{css}</style>
  <div className="wak-settings-heading"><strong>{WAK_PROFILES[profileId].name} shortcut settings</strong><button type="button" onClick={onClose}>{dirty?"Discard & close":"Close"}</button></div>
  <div className="wak-settings-line"><label className="wak-setting-label">Modifier<select value={draft.modifier} onChange={e=>update({...draft,modifier:e.target.value as WakModifier})}><option value="alt">Alt (default)</option><option value="ctrl-alt">Ctrl + Alt only</option></select></label><p className="wak-settings-note">Add Shift for a capital letter. Native AltGr, standard Ctrl/Command shortcuts and composition are not reassigned.</p></div>
  <p className="wak-settings-note">Choose physical key positions for special letters. Leave unassigned to use native typing for that combination. Two outputs cannot share an assignment.</p>
  <div className="wak-settings-grid">
   {wakShortcutLetters(profileId).map(letter=>{
    const field="letter:"+letter,chord=draft.letters[letter],issues=entries(field);
    return <label className={"wak-setting-label"+(issues.length?" wak-setting-conflict":"")} key={field}><span>{letter} / {wakLetter(letter,true)}</span>
     <select aria-label={"Shortcut for "+letter} aria-invalid={issues.length>0} value={chord} onChange={e=>update({...draft,letters:{...draft.letters,[letter]:e.target.value}})}><option value="">Not assigned</option>{WAK_LETTER_KEYS.map(code=><option key={code} value={code}>{wakChordLabel(draft.modifier,code)}</option>)}</select>
     {issues.length>0?<small className="wak-conflict-text">Duplicate or invalid assignment</small>:wakChordWarning(draft.modifier,chord)&&<small className="wak-settings-note">Possible system shortcut</small>}
    </label>;
   })}
  </div>
  <button type="button" className="wak-settings-accent-toggle" aria-expanded={accentsOpen} onClick={()=>setAccentsOpen(v=>!v)}>Accent shortcuts{accentsOpen?" ▴":" ▾"}</button>
  {accentsOpen&&<div className="wak-settings-grid">
   {WAK_ACCENT_NAMES.map(accent=>{
    const field="accent:"+accent,chord=draft.accents[accent],issues=entries(field);
    return <label key={field} className={"wak-setting-label"+(issues.length?" wak-setting-conflict":"")}><span>{ACCENTS[accent].label} {ACCENTS[accent].spacing}</span>
     <select aria-label={"Shortcut for "+ACCENTS[accent].label+" accent"} aria-invalid={issues.length>0} value={chord} onChange={e=>update({...draft,accents:{...draft.accents,[accent]:e.target.value}})}><option value="">Not assigned</option>{WAK_ACCENT_KEYS.map(code=><option key={code} value={code}>{wakChordLabel(draft.modifier,code)}</option>)}</select>
     {issues.length>0?<small className="wak-conflict-text">Duplicate or invalid assignment</small>:wakChordWarning(draft.modifier,chord)&&<small className="wak-settings-note">Possible system shortcut</small>}
    </label>;
   })}
  </div>}
  {validated.issues.length>0&&<ul className="wak-conflict-list" role="alert">{validated.issues.map((issue,i)=><li key={i}>{issue.message}</li>)}</ul>}
  <PracticeArea profileId={profileId} settings={validated.settings}/>
  <p className="wak-settings-note">Browsers and operating systems can reserve shortcuts before Eleeveon receives them. If no recognition appears, try a different key or the Ctrl + Alt modifier. Native AltGr remains available.</p>
  <div className="wak-settings-actions"><button type="button" onClick={()=>update(defaultWakShortcuts(profileId))}>Restore defaults</button><button type="button" disabled={!dirty||!validated.settings} onClick={save}>Save shortcuts</button></div>
  {message&&<p className="wak-settings-note" role="status">{message}</p>}
 </section>;
}
const css=`
.wak-settings{border:1px solid var(--border,#d4dae3);border-radius:9px;padding:10px;margin:8px 0;background:var(--surface,var(--bg,#fff));min-width:0;color:var(--text,#172033);font-size:13px}
.wak-settings-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}.wak-settings-heading strong{font-size:14px}
.wak-settings-line{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.wak-settings-line p{flex:1;min-width:180px}
.wak-settings-note{font-size:12px;line-height:1.45;color:var(--muted,#64748b);margin:4px 0}
.wak-settings-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:7px 10px;margin:8px 0}
.wak-settings .wak-setting-label{display:flex;flex-direction:column;gap:3px;min-width:0;margin:0;font-size:12px;font-weight:600}
.wak-settings .wak-setting-label select,.wak-settings .wak-setting-label textarea{max-width:100%;min-width:0;width:100%;border:1px solid var(--border,#d4dae3);border-radius:6px;background:var(--surface-2,var(--surface,#fff));color:var(--text,#172033);padding:6px;font:inherit}
.wak-settings .wak-setting-label textarea{font-size:16px;font-weight:400;resize:vertical;min-height:70px}
.wak-settings .wak-setting-conflict select{border-color:var(--danger,#d33);outline:1px solid var(--danger,#d33)}
.wak-conflict-text,.wak-conflict-list{color:var(--danger,#d33);font-size:12px}.wak-conflict-list{margin:6px 0;padding-left:20px}
.wak-settings-accent-toggle{margin:4px 0}.wak-practice{border-top:1px solid var(--border,#d4dae3);padding-top:8px;margin-top:8px}
.wak-settings-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:7px;margin-top:8px}.wak-settings-actions button:last-child:not(:disabled){background:var(--primary-color,#8036bd);color:#fff;border-color:var(--primary-color,#8036bd)}
`;
