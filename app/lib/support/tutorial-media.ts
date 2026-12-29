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

// Existing single-file tutorials remain playable without rewriting their saved
// media configuration. Only explicitly configured editions take precedence.
export function playableEditions(t:HelpTutorial):TutorialEdition[]{
 const ready=(t.resources||[]).filter(r=>r.status==="ready"&&r.mimeType.startsWith("video/"));
 const configured=editionsOf(t).filter(e=>ready.some(r=>r.id===e.videoId));
 if(configured.length)return configured;
 const first=ready[0];
 return first?[{device:"universal",videoId:first.id,narrations:[],captions:[],defaultNarrationId:""}]:[];
}

// Covers use the existing private tutorial resource storage and permissions.
// A newer ready cover replaces an older one visually; pending files never do.
export function tutorialCover(t:HelpTutorial){
 return (t.resources||[]).filter(r=>r.status==="ready"&&/^image\/(png|jpeg|webp)$/i.test(r.mimeType)&&/^(thumbnail|cover|poster)(?:[._ -]|$)/i.test(r.name))
 .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))[0];
}
