/** Three app-scoped Daregine layouts. Public WAK-1 is the general Ghanaian layout,
 * WAK-2 is the tone-focused Ghanaian layout, and WAK-3 is French.
 * Keep the original internal layout IDs stable: device preferences, shortcut
 * assignments and key mapping logic must stay attached to the same layout. */
import {ACCENTS,WAK_CODES,WAK_GHANAIAN_CODES,WAK_ROWS,wakPhysicalKey,type WakAccent,type WakKey,type PhysicalKey} from "./wak1";

export type WakProfileId="wak1"|"wak2"|"wak3";
export type WakProfileKey={kind:"letter";letter:string}|{kind:"accent";accent:WakAccent};
export type WakProfile={
 id:WakProfileId;name:string;shortName:string;description:string;
 rows:readonly (readonly string[])[];
 primary:readonly WakProfileKey[];alternate:readonly WakProfileKey[];
 alternateLabel:string;codes:Readonly<Record<string,string>>;
};
const letters=(s:string):WakProfileKey[]=>Array.from(s,letter=>({kind:"letter",letter}));
const accents=(names:readonly WakAccent[]):WakProfileKey[]=>names.map(accent=>({kind:"accent",accent}));
export const WAK_TWI_GA_MODES=["nasal","high","low","more"] as const;
export type WakTwiGaMode=typeof WAK_TWI_GA_MODES[number];
export const WAK_TWI_GA_MODE_LABELS:Readonly<Record<WakTwiGaMode,string>>={nasal:"Nasal",high:"High",low:"Low",more:"More"};
// Seven directly accessible vowel bases accommodate teaching/transcription
// conventions without claiming that every nasal symbol is a distinct phoneme.
export const WAK_TWI_GA_VOWELS=["a","e","ɛ","i","o","ɔ","u"] as const;
export function wakTwiGaStrip(mode:WakTwiGaMode):readonly WakProfileKey[]{
 const tone=mode==="nasal"?"tilde":mode==="high"?"acute":"grave";
 if(mode==="more")return [...letters("qcx"),...accents(["tilde","macron","circumflex","dotBelow","acute","grave"])];
 return [...WAK_TWI_GA_VOWELS.map(letter=>({kind:"letter" as const,letter:(letter+ACCENTS[tone].mark).normalize("NFC")})),...accents(["acute","grave"])];
}
export const wakTwiGaDirectCharacters=()=>Array.from(new Set(WAK_TWI_GA_MODES.flatMap(mode=>wakTwiGaStrip(mode).flatMap(key=>key.kind==="letter"?[key.letter]:[]))));
const allAccents=accents(Object.keys(ACCENTS) as WakAccent[]);
const qwerty=["qwertyuiop","asdfghjkl","zxcvbnm"].map(row=>Array.from(row));
export const WAK_FRENCH_CODES:Readonly<Record<string,string>>={
 KeyE:"é",KeyR:"è",KeyT:"ê",KeyW:"ë",KeyA:"à",KeyQ:"â",KeyC:"ç",KeyU:"ù",
 KeyY:"û",KeyI:"î",KeyP:"ï",KeyO:"ô",KeyJ:"œ",KeyK:"æ",KeyH:"ü",KeyF:"ÿ",
};
export const WAK_PROFILES:Readonly<Record<WakProfileId,WakProfile>>={
 wak1:{id:"wak1",name:"WAK-2",shortName:"W2",description:"Ghanaian languages — tone-focused",rows:WAK_ROWS,primary:wakTwiGaStrip("nasal"),alternate:[],alternateLabel:"",codes:WAK_CODES},
 wak2:{id:"wak2",name:"WAK-1",shortName:"W1",description:"Ghanaian languages — general",rows:qwerty,primary:letters("ɛɔŋɖƒɣɩʋʒ"),alternate:allAccents,alternateLabel:"Tone",codes:WAK_GHANAIAN_CODES},
 wak3:{id:"wak3",name:"WAK-3",shortName:"W3",description:"French",rows:qwerty,primary:letters("éèêëàâçùûô"),alternate:letters("îïüœæÿ"),alternateLabel:"More",codes:WAK_FRENCH_CODES},
};
// Internal IDs do not encode the public layout number; order by public label.
export const WAK_PROFILE_IDS=["wak2","wak1","wak3"] as const;
export const DEFAULT_WAK_PROFILE_ID:WakProfileId="wak2";
export function isWakProfile(value:unknown):value is WakProfileId{return typeof value==="string"&&WAK_PROFILE_IDS.some(id=>id===value);}
export function resolveWakProfile(value:unknown):WakProfileId{return isWakProfile(value)?value:DEFAULT_WAK_PROFILE_ID;}
export function wakProfileStrip(id:WakProfileId,alternate:boolean):readonly WakProfileKey[]{
 const profile=WAK_PROFILES[id];return alternate&&profile.alternate.length?profile.alternate:profile.primary;
}
export function wakProfilePhysicalKey(profile:WakProfileId,event:PhysicalKey,pending:readonly WakAccent[]):WakKey|null{
 return wakPhysicalKey(event,pending,WAK_PROFILES[profile].codes);
}
/** Preference holds only a layout ID, never school or document data. The enabled
 * state stays opt-in. Tab memory works even if browser storage is unavailable. */
export const WAK_PROFILE_STORAGE_KEY="eleeveon:daregine-wak-layout:v1";
type PreferenceStorage={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void};
let recent:WakProfileId=DEFAULT_WAK_PROFILE_ID;
export function readWakProfile(storage?:PreferenceStorage):WakProfileId{
 try{const saved=storage?.getItem(WAK_PROFILE_STORAGE_KEY);if(isWakProfile(saved))recent=saved;}catch{/* storage can be denied */}
 return recent;
}
export function rememberWakProfile(id:WakProfileId,storage?:PreferenceStorage){
 recent=resolveWakProfile(id);try{storage?.setItem(WAK_PROFILE_STORAGE_KEY,recent);}catch{/* session preference still works */}
 return recent;
}
