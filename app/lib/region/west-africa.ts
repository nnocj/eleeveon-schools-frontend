/** Regional presentation preferences only: no IP lookup, FX conversion,
 * billing changes, or translation claims. ISO codes remain authoritative. */
import type {WakProfileId} from "../documents/wak-profiles";
type RegionDefinition={name:string;currency:string;symbol:string;minorDigits:0|2;profiles:readonly [WakProfileId,WakProfileId,WakProfileId];languages:string;zones:readonly string[]};
export const WEST_AFRICA={
 GH:{name:"Ghana",currency:"GHS",symbol:"GH₵",minorDigits:2,profiles:["wak2","wak1","wak3"],languages:"Akan (Fante and Twi), Dagaare, Dagbani, Dangme, Ewe, Ga, Gonja, Hausa, Kasem, Nzema and many more",zones:["Africa/Accra"]},
 NG:{name:"Nigeria",currency:"NGN",symbol:"₦",minorDigits:2,profiles:["wak4","wak5","wak3"],languages:"Hausa, Yoruba, Igbo, Fulfulde and other Nigerian language communities",zones:["Africa/Lagos"]},
 GM:{name:"The Gambia",currency:"GMD",symbol:"D",minorDigits:2,profiles:["wak6","wak4","wak3"],languages:"Mandinka, Wolof, Fula, and other Gambian language communities",zones:["Africa/Banjul"]},
 SL:{name:"Sierra Leone",currency:"SLE",symbol:"Le",minorDigits:2,profiles:["wak6","wak2","wak3"],languages:"Krio, Mende, Temne and other Sierra Leonean language communities",zones:["Africa/Freetown"]},
 LR:{name:"Liberia",currency:"LRD",symbol:"L$",minorDigits:2,profiles:["wak6","wak2","wak3"],languages:"Kpelle, Bassa, Vai and other Liberian language communities",zones:["Africa/Monrovia"]},
 BJ:{name:"Benin",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak2","wak4","wak3"],languages:"Fon, Yoruba, Bariba and other Beninese language communities",zones:["Africa/Porto-Novo"]},
 TG:{name:"Togo",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak2","wak1","wak3"],languages:"Ewe, Kabiyè and other Togolese language communities",zones:["Africa/Lome"]},
 CI:{name:"Côte d’Ivoire",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak2","wak6","wak3"],languages:"Akan, Dioula, Bété and other Ivorian language communities",zones:["Africa/Abidjan"]},
 SN:{name:"Senegal",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak6","wak4","wak3"],languages:"Wolof, Pulaar, Serer, Mandinka and other Senegalese language communities",zones:["Africa/Dakar"]},
 BF:{name:"Burkina Faso",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak2","wak6","wak3"],languages:"Mooré, Dioula, Fulfulde and other Burkinabè language communities",zones:["Africa/Ouagadougou"]},
 ML:{name:"Mali",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak6","wak4","wak3"],languages:"Bambara, Fulfulde, Songhay and other Malian language communities",zones:["Africa/Bamako"]},
 NE:{name:"Niger",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak4","wak6","wak3"],languages:"Hausa, Zarma, Fulfulde and other Nigerien language communities",zones:["Africa/Niamey"]},
 GN:{name:"Guinea",currency:"GNF",symbol:"FG",minorDigits:0,profiles:["wak6","wak4","wak3"],languages:"Pular, Maninka, Susu and other Guinean language communities",zones:["Africa/Conakry"]},
 GW:{name:"Guinea-Bissau",currency:"XOF",symbol:"CFA",minorDigits:0,profiles:["wak6","wak7","wak3"],languages:"Kriol, Balanta, Fula and other language communities in Guinea-Bissau",zones:["Africa/Bissau"]},
 CV:{name:"Cabo Verde",currency:"CVE",symbol:"Esc",minorDigits:2,profiles:["wak7","wak6","wak3"],languages:"Cape Verdean Creole, Portuguese and other language communities",zones:["Atlantic/Cape_Verde"]},
 MR:{name:"Mauritania",currency:"MRU",symbol:"UM",minorDigits:2,profiles:["wak6","wak4","wak3"],languages:"Pulaar, Soninke, Wolof and other Mauritanian language communities",zones:["Africa/Nouakchott"]},
} as const satisfies Record<string,RegionDefinition>;
export type RegionCountry=keyof typeof WEST_AFRICA;
export const DEFAULT_COUNTRY:RegionCountry="GH";
export const REGION_COUNTRIES=Object.keys(WEST_AFRICA) as RegionCountry[];
export const REGION_STORAGE_KEY="eleeveon:regional-country:v1";
export function regionCountry(value:unknown):RegionCountry|undefined{
 if(typeof value!=="string")return;
 const s=value.trim().toUpperCase();
 if(Object.prototype.hasOwnProperty.call(WEST_AFRICA,s))return s as RegionCountry;
 const normalized=(v:string)=>v.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z]/g,"");
 const name=normalized(value);
 return REGION_COUNTRIES.find(code=>normalized(WEST_AFRICA[code].name)===name)
  ??(name==="gambia"?"GM":name==="ivorycoast"?"CI":name==="capeverde"?"CV":name==="republicofguinea"?"GN":undefined);
}
export function browserSuggestedCountry(languages:readonly string[]=[],zone=""):RegionCountry{
 // Explicit regional locales are a stronger signal than a potentially
 // canonicalized timezone. Neither proves where a person is physically located.
 for(const language of languages){
  try{const country=regionCountry(new Intl.Locale(language).region);if(country)return country;}catch{}
 }
 const matched=REGION_COUNTRIES.find(code=>(WEST_AFRICA[code].zones as readonly string[]).includes(zone));
 return matched??DEFAULT_COUNTRY;
}
export function readRegionalCountry():RegionCountry{
 if(typeof window==="undefined")return DEFAULT_COUNTRY;
 try{const stored=regionCountry(window.localStorage.getItem(REGION_STORAGE_KEY));if(stored)return stored;}catch{}
 return browserSuggestedCountry(navigator.languages?.length?navigator.languages:[navigator.language],Intl.DateTimeFormat().resolvedOptions().timeZone);
}
export function saveRegionalCountry(country:RegionCountry){
 try{window.localStorage.setItem(REGION_STORAGE_KEY,country);}catch{}
}
export function regionCurrencySymbol(code:string, fallback:string){
 const existing=REGION_COUNTRIES.find(c=>WEST_AFRICA[c].currency===code);
 if(existing)return WEST_AFRICA[existing].symbol;
 try{return new Intl.NumberFormat("en",{style:"currency",currency:code,currencyDisplay:"narrowSymbol"}).formatToParts(0).find(p=>p.type==="currency")?.value||code;}catch{return fallback;}
}
