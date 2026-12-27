"use client";
import Dexie,{type Table} from "dexie";
import type {CertificateRecord} from "./certificate-api";

type HistoryPage = {key:string;scope:string;records:CertificateRecord[];hasMore:boolean;cachedAt:number};
class CertificateHistoryCache extends Dexie {
  pages!:Table<HistoryPage,string>;
  constructor(){super("eleeveon-certificate-history");this.version(1).stores({pages:"key,scope,cachedAt"});}
}
let database:CertificateHistoryCache|undefined;
const cache=()=>database??=new CertificateHistoryCache();
export const certificateHistoryKey=(scope:string,search:string,status:string,page:number)=>JSON.stringify([scope,search,status,page]);
export async function readCertificateHistoryPage(key:string) {
  try{return await cache().pages.get(key);}catch{return undefined;}
}
export async function storeCertificateHistoryPage(scope:string,key:string,data:{records:CertificateRecord[];hasMore:boolean}){
  try{
    const db=cache();
    await db.transaction("rw",db.pages,async()=>{
      await db.pages.put({key,scope,...data,cachedAt:Date.now()});
      // Keep a bounded cache of committed directory pages. Official issuance,
      // printing and revocation always require the authoritative server.
      const entries=await db.pages.where("scope").equals(scope).sortBy("cachedAt");
      if(entries.length>40)await db.pages.bulkDelete(entries.slice(0,entries.length-40).map(r=>r.key));
    });
  }catch{/* Storage failure never changes the authoritative list. */}
}
export async function clearCertificateHistoryPages(scope:string){
  try{await cache().pages.where("scope").equals(scope).delete();}catch{}
}

export async function findCachedCertificate(scope:string,id:string,token?:string){
 try{const pages=await cache().pages.where("scope").equals(scope).reverse().sortBy("cachedAt");for(const page of pages.sort((a,b)=>b.cachedAt-a.cachedAt)){const record=page.records.find(r=>id?r.id===id:token&&r.verificationUrl.endsWith("/"+token));if(record)return {record,cachedAt:page.cachedAt};}}catch{}
 return undefined;
}
