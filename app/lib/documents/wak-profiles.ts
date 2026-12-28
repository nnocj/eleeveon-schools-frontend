/** App-scoped Daregine layouts. Public WAK-1 is the general Ghanaian layout,
 * WAK-2 is the tone-focused Ghanaian layout, and WAK-3 is French.
 * Keep the original internal layout IDs stable: device preferences, shortcut
 * assignments and key mapping logic must stay attached to the same layout. */
import {ACCENTS,WAK_CODES,WAK_GHANAIAN_CODES,WAK_ROWS,wakPhysicalKey,type WakAccent,type WakKey,type PhysicalKey} from "./wak1";

import {DEFAULT_COUNTRY,WEST_AFRICA,type RegionCountry} from "../region/west-africa";

export type WakProfileId="wak1"|"wak2"|"wak3"|"wak4"|"wak5"|"wak6"|"wak7";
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
 wak4:{id:"wak4",name:"WAK-4",shortName:"W4",description:"Hausa & Fulfulde — hooked letters",rows:qwerty,primary:letters("ɓɗƙƴŋñʼ"),alternate:allAccents,alternateLabel:"Tone",codes:{KeyB:"ɓ",KeyD:"ɗ",KeyK:"ƙ",KeyY:"ƴ",KeyN:"ŋ",KeyJ:"ñ",KeyX:"ʼ"}},
 wak5:{id:"wak5",name:"WAK-5",shortName:"W5",description:"Yoruba & Igbo — dotted vowels and tones",rows:qwerty,primary:letters("ẹọṣịụṅ"),alternate:allAccents,alternateLabel:"Tone",codes:{KeyE:"ẹ",KeyO:"ọ",KeyS:"ṣ",KeyI:"ị",KeyU:"ụ",KeyN:"ṅ"}},
 wak6:{id:"wak6",name:"WAK-6",shortName:"W6",description:"West African Latin — shared special letters",rows:qwerty,primary:letters("ɛɔŋɲñɓɗƴ"),alternate:allAccents,alternateLabel:"Tone",codes:{KeyE:"ɛ",KeyO:"ɔ",KeyN:"ŋ",KeyJ:"ɲ",KeyH:"ñ",KeyB:"ɓ",KeyD:"ɗ",KeyY:"ƴ"}},
 wak7:{id:"wak7",name:"WAK-7",shortName:"W7",description:"Portuguese & Creole — Latin accents",rows:qwerty,primary:letters("áàâãéêíóôõ"),alternate:letters("úçü"),alternateLabel:"More",codes:{KeyA:"á",KeyQ:"à",KeyW:"â",KeyX:"ã",KeyE:"é",KeyR:"ê",KeyI:"í",KeyO:"ó",KeyP:"ô",KeyL:"õ",KeyU:"ú",KeyC:"ç",KeyH:"ü"}},

};
// Internal IDs do not encode the public layout number; order by public label.
export const WAK_PROFILE_IDS=["wak2","wak1","wak3","wak4","wak5","wak6","wak7"] as const;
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
const recentByCountry=new Map<RegionCountry,WakProfileId>();
export function recommendedWakProfiles(country:RegionCountry):readonly WakProfileId[]{return WEST_AFRICA[country].profiles;}
export function defaultWakProfile(country:RegionCountry):WakProfileId{return recommendedWakProfiles(country)[0]??DEFAULT_WAK_PROFILE_ID;}
export function orderedWakProfiles(country:RegionCountry):WakProfileId[]{return Array.from(new Set([...recommendedWakProfiles(country),...WAK_PROFILE_IDS]));}
export function readWakProfile(storage?:PreferenceStorage,country:RegionCountry=DEFAULT_COUNTRY):WakProfileId{
 let recent=recentByCountry.get(country)??defaultWakProfile(country);
 try{const saved=storage?.getItem(WAK_PROFILE_STORAGE_KEY+":"+country)??(country===DEFAULT_COUNTRY?storage?.getItem(WAK_PROFILE_STORAGE_KEY):null);if(isWakProfile(saved))recent=saved;}catch{}
 recentByCountry.set(country,recent);return recent;
}
export function rememberWakProfile(id:WakProfileId,storage?:PreferenceStorage,country:RegionCountry=DEFAULT_COUNTRY){
 const recent=resolveWakProfile(id);recentByCountry.set(country,recent);try{storage?.setItem(WAK_PROFILE_STORAGE_KEY+":"+country,recent);if(country===DEFAULT_COUNTRY)storage?.setItem(WAK_PROFILE_STORAGE_KEY,recent);}catch{}
 return recent;
}
