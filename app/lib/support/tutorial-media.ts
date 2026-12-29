import type {HelpTutorial,TutorialDevice,TutorialEdition,TutorialMedia,TutorialTrack} from "./supportApi";
export const devices:TutorialDevice[]=["universal","desktop","mobile"];
export const deviceLabel:Record<TutorialDevice,string>={universal:"All devices",desktop:"Desktop",mobile:"Mobile phone"};
export function editionsOf(t:HelpTutorial):TutorialEdition[]{
 const value=t.media as TutorialMedia|undefined;
 return value?.version===1&&Array.isArray(value.editions)?value.editions:[];
}
export function primaryEdition(editions:TutorialEdition[],mobile:boolean):TutorialEdition|undefined{
 return editions.find(e=>e.device===(mobile?"mobile":"desktop"))||editions.find(e=>e.device==="universal")||editions[0];
}
export function preferredNarration(edition:TutorialEdition,preference:string):string{
 if(preference==="original")return "";
 const match=edition.narrations.find(t=>voicePreference(t)===preference);
 return match?.resourceId||edition.defaultNarrationId||"";
}
export function voicePreference(track:TutorialTrack){return track.label.trim().toLowerCase()+"|"+track.language.toLowerCase();}
export function mediaIds(edition:TutorialEdition):string[]{
 return [edition.videoId,...edition.narrations.map(t=>t.resourceId),...edition.captions.map(t=>t.resourceId)];
}
