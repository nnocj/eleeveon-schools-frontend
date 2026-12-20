/** Daregine WAK-1. Pure, offline, reusable keyboard engine.
 * Desktop shortcuts are opt-in and scoped to a registered document field.
 */
// WAK-1 is dedicated to Twi and Ga. C/Q/X remain in the More strip.
export const WAK_ROWS = [
  ["ɛ","w","e","r","t","y","u","i","o","p"],
  ["a","s","d","f","g","h","j","k","l","ɔ"],
  ["z","v","b","n","m","ŋ"],
] as const;

export const WAK_CODES: Readonly<Record<string,string>> = {
  KeyE:"ɛ", KeyO:"ɔ", KeyN:"ŋ",
};
// WAK-2 retains the wider Ghanaian alphabet and all former physical positions.
export const WAK_GHANAIAN_CODES: Readonly<Record<string,string>> = {
  KeyE:"ɛ", KeyO:"ɔ", KeyI:"ɩ", KeyD:"ɖ", KeyF:"ƒ",
  KeyG:"ɣ", KeyN:"ŋ", KeyZ:"ʒ", KeyV:"ʋ",
};
/** Explicit capitals avoid depending on the platform's locale. */
const UPPER: Readonly<Record<string,string>> = {
  "ɛ":"Ɛ","ɔ":"Ɔ","ɩ":"Ɩ","ɖ":"Ɖ","ƒ":"Ƒ","ɣ":"Ɣ","ŋ":"Ŋ","ʒ":"Ʒ","ʋ":"Ʋ",
};
export const wakLetter=(value:string,upper:boolean)=>upper?(UPPER[value]??value.toUpperCase()):value;

export const ACCENTS = {
  grave:{label:"Grave",spacing:"`",mark:"\u0300",allowed:"aeiouyɛɔɩmnŋ"},
  acute:{label:"Acute",spacing:"´",mark:"\u0301",allowed:"aeiouyɛɔɩmnŋ"},
  circumflex:{label:"Circumflex",spacing:"^",mark:"\u0302",allowed:"aeiouyɛɔɩ"},
  diaeresis:{label:"Diaeresis",spacing:"¨",mark:"\u0308",allowed:"aeiouyɛɔɩ"},
  cedilla:{label:"Cedilla",spacing:"¸",mark:"\u0327",allowed:"c"},
  tilde:{label:"Tilde",spacing:"~",mark:"\u0303",allowed:"aeiouyɛɔɩn"},
  macron:{label:"Macron",spacing:"¯",mark:"\u0304",allowed:"aeiouyɛɔɩmnŋ"},
  dotBelow:{label:"Dot below",spacing:"◌̣",mark:"\u0323",allowed:"aeiouyɛɔɩsdt"},
} as const;
export type WakAccent=keyof typeof ACCENTS;
export type WakSelection={start:number;end:number};
export type WakEdit={value:string;selection:WakSelection};
export type WakKey =
 | {type:"text";text:string}|{type:"accent";accent:WakAccent}
 | {type:"backspace"|"delete"|"left"|"right"|"undo"|"redo"|"cancelAccent"};

type SegmenterLike={segment(value:string):Iterable<{index:number}>};
function boundaries(value:string):number[]{
 const Seg=(Intl as unknown as {Segmenter?:new(locale?:string,options?:{granularity:"grapheme"})=>SegmenterLike}).Segmenter;
 if(Seg){return [...Array.from(new Seg(undefined,{granularity:"grapheme"}).segment(value),x=>x.index),value.length];}
 // Older browser fallback: retain Unicode scalars, combining tone marks,
 // variation selectors and common ZWJ sequences as one editing unit.
 const indices=[0];let at=0,joinNext=false;
 for(const char of Array.from(value)){
  const code=char.codePointAt(0)??0;
  const combining=(code>=0x300&&code<=0x36f)||(code>=0x1ab0&&code<=0x1aff)||(code>=0x1dc0&&code<=0x1dff)||(code>=0x20d0&&code<=0x20ff)||(code>=0xfe20&&code<=0xfe2f)||(code>=0xfe00&&code<=0xfe0f)||(code>=0x1f3fb&&code<=0x1f3ff);
  if(at>0&&!combining&&!joinNext&&code!==0x200d)indices.push(at);
  at+=char.length;joinNext=code===0x200d;
 }
 if(at!==0)indices.push(at);
 return indices;
}
function clampSelection(value:string,selection:WakSelection):WakSelection{
 const clamp=(n:number)=>Math.max(0,Math.min(value.length,Number.isFinite(n)?Math.trunc(n):value.length));
 const a=clamp(selection.start),b=clamp(selection.end);
 return {start:Math.min(a,b),end:Math.max(a,b)};
}
export function replaceWakSelection(value:string,selection:WakSelection,text:string,maxLength=32000):WakEdit{
 const {start,end}=clampSelection(value,selection);
 if(value.length-(end-start)+text.length>maxLength)return {value,selection:{start,end}};
 const next=value.slice(0,start)+text+value.slice(end);
 return {value:next,selection:{start:start+text.length,end:start+text.length}};
}
export function deleteWakGrapheme(value:string,selection:WakSelection,direction:"backward"|"forward"):WakEdit{
 const {start,end}=clampSelection(value,selection);
 if(start!==end)return replaceWakSelection(value,{start,end},"",value.length);
 const stops=boundaries(value);
 const previous=stops.filter(i=>i<start).pop()??0;
 const next=stops.find(i=>i>start)??value.length;
 // If a native caret happens to sit inside a grapheme, delete the whole cluster.
 const onBoundary=stops.includes(start);
 const range=onBoundary?(direction==="backward"?{start:previous,end:start}:{start,end:next}):{start:previous,end:next};
 return replaceWakSelection(value,range,"",value.length);
}
export function moveWakCaret(value:string,selection:WakSelection,direction:"left"|"right"):WakEdit{
 const {start,end}=clampSelection(value,selection);
 const stops=boundaries(value);
 const point=start!==end?(direction==="left"?start:end):direction==="left"?(stops.filter(i=>i<start).pop()??0):(stops.find(i=>i>start)??value.length);
 return {value,selection:{start:point,end:point}};
}
export const literalAccents=(pending:readonly WakAccent[])=>pending.map(a=>ACCENTS[a].spacing).join("");
/** Compose only explicitly supported bases. Keep unknown combinations literal.
 * NFC precomposes French and supported Latin letters; unsupported precomposed
 * Ghanaian tone combinations remain valid base + combining marks.
 */
export function composeWakText(pending:readonly WakAccent[],text:string):string{
 if(!pending.length)return text;
 if(text===" ")return literalAccents(pending);
 // Work on the first full base-and-mark cluster, including characters
 // inserted directly from the nasal/high/low strip. Do not split existing
 // combining accents or add a second copy of the same mark.
 const cluster=text.match(/^.\p{M}*/us)?.[0]??"";
 const [base,...tail]=Array.from(cluster.normalize("NFD"));
 if(!base||!pending.every(a=>ACCENTS[a].allowed.includes(base.toLowerCase())))return literalAccents(pending)+text;
 let end=0;while(end<tail.length&&/^\p{M}$/u.test(tail[end]))end++;
 const marks=Array.from(new Set([...tail.slice(0,end),...pending.map(a=>ACCENTS[a].mark)]));
 // Same-class combining marks are canonically distinct depending on order.
 // Use tilde before high/low tone for a consistent nasal + tone sequence.
 const tilde=ACCENTS.tilde.mark,tones=[ACCENTS.grave.mark,ACCENTS.acute.mark];
 if(marks.includes(tilde)&&marks.some(m=>tones.some(t=>t===m))){marks.splice(marks.indexOf(tilde),1);marks.splice(marks.findIndex(m=>tones.some(t=>t===m)),0,tilde);}
 return (base+marks.join("")+tail.slice(end).join("")).normalize("NFC")+text.slice(cluster.length);
}
export function queueWakAccent(pending:readonly WakAccent[],accent:WakAccent):{pending:WakAccent[];literal:string}{
 if(pending.includes(accent))return {pending:[],literal:literalAccents(pending)};
 if(pending.length>=3)return {pending:[accent],literal:literalAccents(pending)};
 return {pending:[...pending,accent],literal:""};
}
export type PhysicalKey={key:string;code?:string;shiftKey?:boolean;altKey?:boolean;ctrlKey?:boolean;metaKey?:boolean;isComposing?:boolean;altGraph?:boolean;capsLock?:boolean};
/** Return null for ordinary native keys and shortcuts. WAK only intercepts
 * keys when the field has explicitly opted in.
 */
export function wakPhysicalKey(event:PhysicalKey,pending:readonly WakAccent[],codes:Readonly<Record<string,string>>=WAK_CODES):WakKey|null{
 if(event.isComposing||event.metaKey||event.key==="Dead"||event.key==="Process")return null;
 const {key,code="",altKey=false,ctrlKey=false,shiftKey=false,altGraph=false}=event;
 if(ctrlKey&&!altKey&&!altGraph){
  if(key.toLowerCase()==="z")return {type:shiftKey?"redo":"undo"};
  if(key.toLowerCase()==="y")return {type:"redo"};
  return null;
 }
 if(altKey||altGraph){
  const letter=codes[code]??codes["Key"+key.toUpperCase()];
  if(letter)return {type:"text",text:wakLetter(letter,shiftKey!==Boolean(event.capsLock))};
  const accent:WakAccent|undefined=({Quote:shiftKey?"diaeresis":"acute",Comma:"cedilla",Minus:"macron",Period:"dotBelow",Backquote:shiftKey?"tilde":"grave",Digit6:"circumflex"} as Record<string,WakAccent>)[code];
  return accent?{type:"accent",accent}:null;
 }
 // Leave normal apostrophes and punctuation used in French/English alone.
 // The unambiguous accent marks may be typed directly in WAK mode.
 const accents:Record<string,WakAccent>={"`":"grave","^":"circumflex","~":"tilde","´":"acute","¨":"diaeresis","¸":"cedilla","¯":"macron"};
 if(accents[key])return {type:"accent",accent:accents[key]};
 if(pending.length){
  if(key==="Backspace"||key==="Escape")return {type:"cancelAccent"};
  if(key==="Delete"||key==="ArrowLeft"||key==="ArrowRight"||key==="Tab"||key==="Enter")return null;
  if(Array.from(key).length===1)return {type:"text",text:key};
 }
 return null;
}

/** Size the mobile keyboard against the visible viewport, not the document
 * or a modal's width. Keep editing room even on short landscape screens. */
export function wakDockGeometry(viewport:{width:number;height:number;offsetTop?:number;offsetLeft?:number}){
 const width=Math.max(1,Math.round(viewport.width)),visibleHeight=Math.max(1,Math.round(viewport.height));
 const viewportTop=Math.round(viewport.offsetTop??0),left=Math.round(viewport.offsetLeft??0);
 const height=Math.min(310,Math.max(150,Math.round(visibleHeight*.43)),Math.max(1,visibleHeight-90));
 const availableHeight=visibleHeight-height;
 return {width,left,viewportTop,height,availableHeight,top:viewportTop+availableHeight};
}


// The dock sits outside the role shell. Reserve only the part of its
// height that actually overlaps the shell's scrolling viewport.
export function wakWorkspaceInsets(pane:{top:number;bottom:number},dockTop:number,viewportTop=0){
 const paneHeight=Math.max(0,pane.bottom-pane.top);
 return {
  inset:Math.max(0,Math.min(paneHeight,pane.bottom-dockTop)),
  available:Math.max(0,Math.min(pane.bottom,dockTop)-Math.max(pane.top,viewportTop)),
 };
}
