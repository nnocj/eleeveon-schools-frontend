"use client";
import {db} from "../db/db";
import { readOfflineImageBlob, ensureOfflineImage } from "../media/offlineImageCache";
import {importRichIllustration} from "./rich-image";
import {validatedExamLogo,type ExamLogo,type LogoOwner} from "./exam-branding";
import type {DocumentScope} from "./document-model";
const MAX_LOGO_BYTES=4*1024*1024;
const cache=new Map<string,Promise<ExamLogo|undefined>>();
const supported=(type:string)=>["image/jpeg","image/png","image/webp"].includes(type);
async function compress(blob:Blob):Promise<ExamLogo|undefined>{
 if(!supported(blob.type)||!blob.size||blob.size>MAX_LOGO_BYTES)return;
 try{return validatedExamLogo(await importRichIllustration(new File([blob],"school-logo",{type:blob.type})));}catch{return;}
}
async function inline(value:unknown):Promise<ExamLogo|undefined>{
 if(typeof value!=="string"||value.length>MAX_LOGO_BYTES*1.4||!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(value))return;
 try{const split=value.indexOf(","),body=atob(value.slice(split+1)),bytes=Uint8Array.from(body,c=>c.charCodeAt(0));
  return compress(new Blob([bytes],{type:value.slice(5,value.indexOf(";"))}));
 }catch{return;}
}
async function remote(value:unknown):Promise<ExamLogo|undefined>{
 if(typeof value!=="string"||!navigator.onLine)return;
 try{
  const url=new URL(value);if(url.protocol!=="https:"||url.username||url.password)return;
  const signal=AbortSignal.timeout(5000);
  const res=await fetch(url.href,{credentials:"omit",cache:"force-cache",referrerPolicy:"no-referrer",signal});
  if(!res.ok||!supported((res.headers.get("content-type")??"").split(";")[0])||Number(res.headers.get("content-length")??0)>MAX_LOGO_BYTES)return;
  // Bound streamed bytes even without content-length.
  if(!res.body)return;
  const reader=res.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];let size=0;
  try{
   for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>MAX_LOGO_BYTES){await reader.cancel();return;}chunks.push(new Uint8Array(next.value));}
   return compress(new Blob(chunks,{type:(res.headers.get("content-type")??"").split(";")[0]}));
  }finally{reader.releaseLock();}
 }catch{return;}
}
async function lookup(scope:DocumentScope,owners:LogoOwner[],allowRemote:boolean):Promise<ExamLogo|undefined>{
 let remoteAttempted=false;
 for(const owner of owners){
  // Same account, owner and logo field. Reject foreign tenant metadata.
  const assets=await db.mediaAssets.where("[accountId+ownerTable+fieldKey]").equals([scope.accountId,owner.table,owner.fieldKey??"logo"]).filter(a=>a.ownerId===owner.id&&a.accountId===scope.accountId&&a.isDeleted!==true&&a.active!==false&&(!a.schoolId||a.schoolId===scope.schoolId)&&(!a.branchId||a.branchId===scope.branchId)).toArray().catch(()=>[]);
  const asset=owner.mediaId?assets.find(a=>a.id===owner.mediaId):assets.sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0))[0];
  if(asset){
   const blob=await readOfflineImageBlob(asset);
   if(blob){const logo=await compress(blob);if(logo)return logo;}
   for(const v of [asset.previewDataUrl,asset.thumbnailDataUrl]){const logo=await inline(v);if(logo)return logo;}
   const url=asset.publicUrl||asset.remoteUrl;
   if(allowRemote&&!remoteAttempted&&typeof url==="string"&&url.startsWith("https://")){
    remoteAttempted=true;const downloaded=await ensureOfflineImage(asset,true);
    const logo=downloaded?await compress(downloaded):undefined;if(logo)return logo;
   }
  }
  const legacy=await inline(owner.legacy);if(legacy)return legacy;
  if(allowRemote&&!remoteAttempted&&owner.legacy.startsWith("https://")){remoteAttempted=true;const logo=await remote(owner.legacy);if(logo)return logo;}
 }
 return undefined;
}
export function readExamLogo(scope:DocumentScope,owners:LogoOwner[],revision:string,allowRemote:boolean){
 const key=JSON.stringify([scope.accountId,scope.schoolId,scope.branchId,revision,allowRemote]);
 const found=cache.get(key);if(found)return found;
 const task=lookup(scope,owners,allowRemote).catch(()=>undefined);
 if(cache.size>=12)cache.delete(cache.keys().next().value!);
 cache.set(key,task);
 void task.then(value=>{if(!value&&cache.get(key)===task)cache.delete(key);});
 return task;
}
