/** Three app-scoped Daregine WAK layouts. The universal rows and original
 * Alt/composition behaviour remain the WAK-1 compatibility baseline. */
import {ACCENTS,WAK_CODES,WAK_ROWS,wakPhysicalKey,type WakAccent,type WakKey,type PhysicalKey} from "./wak1";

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
const allAccents=accents(Object.keys(ACCENTS) as WakAccent[]);
const qwerty=["qwertyuiop","asdfghjkl","zxcvbnm"].map(row=>Array.from(row));
export const WAK_FRENCH_CODES:Readonly<Record<string,string>>={
 KeyE:"é",KeyR:"è",KeyT:"ê",KeyW:"ë",KeyA:"à",KeyQ:"â",KeyC:"ç",KeyU:"ù",
 KeyY:"û",KeyI:"î",KeyP:"ï",KeyO:"ô",KeyJ:"œ",KeyK:"æ",KeyH:"ü",KeyF:"ÿ",
};
export const WAK_PROFILES:Readonly<Record<WakProfileId,WakProfile>>={
 wak1:{id:"wak1",name:"WAK-1",shortName:"W1",description:"Universal",rows:WAK_ROWS,primary:allAccents,alternate:[],alternateLabel:"",codes:WAK_CODES},
 wak2:{id:"wak2",name:"WAK-2",shortName:"W2",description:"Ghanaian languages",rows:qwerty,primary:letters("ɛɔŋɖƒɣɩʋʒ"),alternate:allAccents,alternateLabel:"Tone",codes:WAK_CODES},
 wak3:{id:"wak3",name:"WAK-3",shortName:"W3",description:"French",rows:qwerty,primary:letters("éèêëàâçùûô"),alternate:letters("îïüœæÿ"),alternateLabel:"More",codes:WAK_FRENCH_CODES},
};
export const WAK_PROFILE_IDS=["wak1","wak2","wak3"] as const;
export function isWakProfile(value:unknown):value is WakProfileId{return typeof value==="string"&&WAK_PROFILE_IDS.some(id=>id===value);}
export function resolveWakProfile(value:unknown):WakProfileId{return isWakProfile(value)?value:"wak1";}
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
let recent:WakProfileId="wak1";
export function readWakProfile(storage?:PreferenceStorage):WakProfileId{
 try{const saved=storage?.getItem(WAK_PROFILE_STORAGE_KEY);if(isWakProfile(saved))recent=saved;}catch{/* storage can be denied */}
 return recent;
}
export function rememberWakProfile(id:WakProfileId,storage?:PreferenceStorage){
 recent=resolveWakProfile(id);try{storage?.setItem(WAK_PROFILE_STORAGE_KEY,recent);}catch{/* session preference still works */}
 return recent;
}
