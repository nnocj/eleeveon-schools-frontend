/** User-editable, device-local physical shortcuts for Daregine WAK.
 * Chords are scoped to the focused, opted-in fields. Never register global
 * shortcuts or override native composition, Meta, or standard Control keys. */
import {ACCENTS,composeWakText,queueWakAccent,replaceWakSelection,wakLetter,wakPhysicalKey,type PhysicalKey,type WakAccent,type WakEdit,type WakKey} from "./wak1";
import {WAK_PROFILES,type WakProfileId} from "./wak-profiles";

export type WakModifier="alt"|"ctrl-alt";
export type WakShortcutSettings={modifier:WakModifier;letters:Record<string,string>;accents:Record<WakAccent,string>};
export type WakShortcutIssue={fields:string[];message:string};
export type WakShortcutEntry={field:string;output:string;chord:string;label:string;warning?:string};
export const WAK_LETTER_KEYS=Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZ",c=>"Key"+c);
const punctuation:Readonly<Record<string,string>>={Backquote:"`",Quote:"'",Comma:",",Minus:"-",Period:".",Semicolon:";",BracketLeft:"[",BracketRight:"]",Slash:"/",Equal:"=",Backslash:"\\",...Object.fromEntries(Array.from("0123456789",c=>["Digit"+c,c]))};
export const WAK_ACCENT_KEYS=Object.keys(punctuation).flatMap(code=>[code,"Shift+"+code]);
export const WAK_ACCENT_NAMES=Object.keys(ACCENTS) as WakAccent[];
const defaultAccents:Readonly<Record<WakAccent,string>>={grave:"Backquote",acute:"Quote",circumflex:"Digit6",diaeresis:"Shift+Quote",cedilla:"Comma",tilde:"Shift+Backquote",macron:"Minus",dotBelow:"Period"};
const own=(value:object,key:string)=>Object.prototype.hasOwnProperty.call(value,key);
const record=(value:unknown):value is Record<string,unknown>=>value!==null&&typeof value==="object"&&!Array.isArray(value);
export const wakShortcutLetters=(profile:WakProfileId)=>Object.values(WAK_PROFILES[profile].codes);
export function defaultWakShortcuts(profile:WakProfileId):WakShortcutSettings{
 return {modifier:"alt",letters:Object.fromEntries(Object.entries(WAK_PROFILES[profile].codes).map(([code,letter])=>[letter,code])),accents:{...defaultAccents}};
}
export function cloneWakShortcuts(value:WakShortcutSettings):WakShortcutSettings{return {modifier:value.modifier,letters:{...value.letters},accents:{...value.accents}};}
export function wakChordLabel(modifier:WakModifier,chord:string):string{
 if(!chord)return "Not assigned";
 const shift=chord.startsWith("Shift+"),code=shift?chord.slice(6):chord;
 const label=code.startsWith("Key")?code.slice(3):punctuation[code]??code;
 return (modifier==="ctrl-alt"?"Ctrl + Alt":"Alt")+(shift?" + Shift":"")+" + "+label;
}
export function wakChordWarning(modifier:WakModifier,chord:string):string|undefined{
 if(!chord||modifier!=="alt")return;
 if(/^(?:Key[DBEFHTV]|(?:Shift\+)?Digit[0-9])$/.test(chord))return "This combination may be reserved by your browser or system. Try it in the practice area; choose another key if needed.";
}
/** Validate the entire profile before using or persisting it. Unknown output
 * characters, arbitrary codes, duplicate chords and non-string data fail closed.
 * Shift on a direct letter is automatically reserved for its capital. */
export function validateWakShortcuts(profile:WakProfileId,value:unknown):{settings:WakShortcutSettings|null;issues:WakShortcutIssue[]}{
 const issues:WakShortcutIssue[]=[];
 if(!record(value)||!record(value.letters)||!record(value.accents)||(value.modifier!=="alt"&&value.modifier!=="ctrl-alt"))return {settings:null,issues:[{fields:[],message:"Invalid shortcut settings."}]};
 const letters=wakShortcutLetters(profile),all:WakShortcutEntry[]=[];
 const modifier=value.modifier,letterSource=value.letters,accentSource=value.accents;
 const groups:{prefix:string;expected:readonly string[];source:Record<string,unknown>;allowed:readonly string[]}[]=[{prefix:"letter:",expected:letters,source:letterSource,allowed:WAK_LETTER_KEYS},{prefix:"accent:",expected:WAK_ACCENT_NAMES,source:accentSource,allowed:WAK_ACCENT_KEYS}];
 for(const group of groups){
  if(Object.keys(group.source).some(k=>!group.expected.includes(k)))issues.push({fields:[],message:"Shortcut settings contain an unsupported output."});
  for(const output of group.expected){
   const field=group.prefix+output,chord=group.source[output];
   if(!own(group.source,output)||typeof chord!=="string"||(chord!==""&&!group.allowed.includes(chord))){issues.push({fields:[field],message:"Choose an allowed key or leave it unassigned."});continue;}
   if(!chord)continue;
   all.push({field,output,chord,label:wakChordLabel(modifier,chord)});
  }
 }
 const used=new Map<string,WakShortcutEntry[]>();
 for(const entry of all){const list=used.get(entry.chord)??[];list.push(entry);used.set(entry.chord,list);}
 for(const entries of used.values())if(entries.length>1)issues.push({fields:entries.map(e=>e.field),message:entries[0].label+" is assigned more than once. Choose distinct keys."});
 if(issues.length)return {settings:null,issues};
 return {settings:{modifier,letters:Object.fromEntries(letters.map(letter=>[letter,letterSource[letter] as string])),accents:Object.fromEntries(WAK_ACCENT_NAMES.map(accent=>[accent,accentSource[accent] as string])) as Record<WakAccent,string>},issues:[]};
}
export function wakShortcutEntries(profile:WakProfileId,settings:WakShortcutSettings):WakShortcutEntry[]{
 const entry=(field:string,output:string,chord:string):WakShortcutEntry=>({field,output,chord,label:wakChordLabel(settings.modifier,chord),warning:wakChordWarning(settings.modifier,chord)});
 return [...wakShortcutLetters(profile).map(letter=>entry("letter:"+letter,letter,settings.letters[letter]??"")),...WAK_ACCENT_NAMES.map(accent=>entry("accent:"+accent,accent,settings.accents[accent]??""))];
}
export function sameWakShortcuts(profile:WakProfileId,a:WakShortcutSettings,b:WakShortcutSettings):boolean{
 return a.modifier===b.modifier&&wakShortcutLetters(profile).every(letter=>a.letters[letter]===b.letters[letter])&&WAK_ACCENT_NAMES.every(accent=>a.accents[accent]===b.accents[accent]);
}
/** A physical code is authoritative: do not resolve a different letter via
 * event.key when a non-QWERTY keyboard reports a valid code. A missing code
 * can fall back only to an ordinary ASCII letter. */
export function configuredWakPhysicalKey(profile:WakProfileId,event:PhysicalKey,pending:readonly WakAccent[],settings:WakShortcutSettings):WakKey|null{
 if(event.isComposing||event.metaKey||event.altGraph||event.key==="Dead"||event.key==="Process")return null;
 if(!event.altKey)return wakPhysicalKey(event,pending,{});
 if(settings.modifier==="ctrl-alt"&&!event.ctrlKey)return null;
 // Alt mode retains the earlier Ctrl+Alt alias where it is not AltGraph.
 const code=event.code&&event.code!=="Unidentified"?event.code:(/^[a-z]$/i.test(event.key)?"Key"+event.key.toUpperCase():"");
 if(!code)return null;
 const keys=validateWakShortcuts(profile,settings).settings;
 if(!keys)return null;
 for(const letter of wakShortcutLetters(profile))if(keys.letters[letter]===code)return {type:"text",text:wakLetter(letter,Boolean(event.shiftKey)!==Boolean(event.capsLock))};
 const chord=(event.shiftKey?"Shift+":"")+code;
 for(const accent of WAK_ACCENT_NAMES)if(keys.accents[accent]===chord)return {type:"accent",accent};
 // A chord which has been removed/remapped must not fall through to an old
 // default. Other native/browser shortcuts are left alone.
 return null;
}
export const WAK_SHORTCUT_STORAGE_PREFIX="eleeveon:daregine-wak-shortcuts:v1:";
export type WakShortcutStorage={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void};
const memory=new Map<WakProfileId,WakShortcutSettings>(),volatile=new Set<WakProfileId>();
export function readWakShortcuts(profile:WakProfileId,storage?:WakShortcutStorage):WakShortcutSettings{
 if(volatile.has(profile)||!storage)return cloneWakShortcuts(memory.get(profile)??defaultWakShortcuts(profile));
 try{
  const raw=storage.getItem(WAK_SHORTCUT_STORAGE_PREFIX+profile);
  // Bound the persisted payload; corrupt/old data must never break typing.
  let saved:WakShortcutSettings|null=null;
  try{if(raw&&raw.length<=12000){
   const decoded=JSON.parse(raw);saved=validateWakShortcuts(profile,decoded).settings;
   // Historical settings under stable 'wak1' used the same nine keys as the general layout.
   // Keep the valid user assignments for ɛ/ɔ/ŋ, modifier and accents; ignore
   // only the retired layout's six wider-alphabet assignments.
   if(!saved&&profile==="wak1"){
    const legacy=validateWakShortcuts("wak2",decoded).settings;
    if(legacy)saved=validateWakShortcuts("wak1",{...legacy,letters:Object.fromEntries(wakShortcutLetters("wak1").map(letter=>[letter,legacy.letters[letter]]))}).settings;
   }
  }}catch{/* Invalid JSON uses profile defaults. */}
  const value=saved??defaultWakShortcuts(profile);memory.set(profile,value);return cloneWakShortcuts(value);
 }catch{return cloneWakShortcuts(memory.get(profile)??defaultWakShortcuts(profile));}
}
export function saveWakShortcuts(profile:WakProfileId,draft:unknown,storage?:WakShortcutStorage):{settings:WakShortcutSettings;persisted:boolean}|null{
 const {settings}=validateWakShortcuts(profile,draft);if(!settings)return null;
 let persisted=false;
 try{if(storage){storage.setItem(WAK_SHORTCUT_STORAGE_PREFIX+profile,JSON.stringify(settings));persisted=true;}}catch{/* Keep the valid choice for this tab. */}
 memory.set(profile,cloneWakShortcuts(settings));if(persisted)volatile.delete(profile);else volatile.add(profile);
 return {settings:cloneWakShortcuts(settings),persisted};
}
export function wakShortcutStorage():WakShortcutStorage|undefined{try{return typeof window==="undefined"?undefined:window.localStorage;}catch{return undefined;}}

/** Practice uses the exact same composition and insertion helpers as the
 * document editor, but only changes the practice area's own value. */
export const MAX_WAK_PRACTICE=2000;
export function applyWakPracticeKey(edit:WakEdit,pending:readonly WakAccent[],key:WakKey):{edit:WakEdit;pending:WakAccent[]}{
 if(key.type==="cancelAccent")return {edit,pending:[]};
 if(key.type==="accent"){
  const next=queueWakAccent(pending,key.accent);
  return {edit:next.literal?replaceWakSelection(edit.value,edit.selection,next.literal,MAX_WAK_PRACTICE):edit,pending:next.pending};
 }
 if(key.type==="text")return {edit:replaceWakSelection(edit.value,edit.selection,composeWakText(pending,key.text),MAX_WAK_PRACTICE),pending:[]};
 return {edit,pending:[]};
}
