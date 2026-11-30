"use client";
import { encryptSchoolArchive } from "./archive";
import { captureAccountScopedSchoolBackup } from "./accountScopedSnapshot";
import { inspectEncryptedBackup, validateSnapshot } from "./backupVerification";
import { assertDriveSnapshotIsolation } from "./driveIsolation";

import { apiClient } from "../api/apiClient";
const base="/drive-connection";
export type DriveBackup={id:string;name:string;createdTime?:string;size?:string};
export const driveStatus=()=>apiClient<{connected:boolean;status:string}>(base+"/status");
export const authorizeDrive=()=>apiClient<{authorizationUrl:string}>(base+"/begin",{method:"POST"});
export const disconnectDrive=()=>apiClient<{connected:boolean}>(base+"/disconnect",{method:"POST"});
export const validateDrive=()=>apiClient<{connected:boolean}>(base+"/validate",{method:"POST"});
export const listDriveBackups=()=>apiClient<DriveBackup[]>(base+"/backups");
export type TransferOptions={signal?:AbortSignal;onProgress?:(phase:string,done:number,total:number)=>void};
const chunkSize=1048576;
async function retry<T>(fn:()=>Promise<T>,signal?:AbortSignal):Promise<T>{for(let i=0;;i++){signal?.throwIfAborted();try{return await fn();}catch(e){if(i>=3||signal?.aborted||[400,401,403,404].includes((e as {status?:number}).status??0))throw e;await new Promise(r=>setTimeout(r,500*2**i));}}}
export async function downloadDriveBackup(id:string,options:TransferOptions={}){
 const parts:Uint8Array<ArrayBuffer>[]=[];let offset=0,total=0,version:string|undefined;
 do{const r=await retry(()=>apiClient<{data:string;size:number;version:string}>(base+'/backups/'+encodeURIComponent(id)+'/chunk',{method:'POST',body:{offset},signal:options.signal}),options.signal);
 if(offset&&(total!==r.size||version!==r.version))throw new Error('Backup changed during download');total=r.size;version=r.version;const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));if(!bytes.length||offset+bytes.length>total)throw new Error('Invalid download chunk');parts.push(bytes);offset+=bytes.length;options.onProgress?.('Downloading',offset,total);
 }while(offset<total);return new Blob(parts).text();
}
async function uploadChunks(blob:Blob,options:TransferOptions){
 const {id}=await apiClient<{id:string}>(base+'/transfers/start',{method:'POST',body:{size:blob.size},signal:options.signal});const path=base+'/transfers/'+id;let offset=0;let completed=false;
 type Reply={offset:number;file?:{id:string;name:string}};
 try{while(offset<blob.size){options.signal?.throwIfAborted();const bytes=new Uint8Array(await blob.slice(offset,offset+chunkSize).arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));const data=btoa(raw);let r:Reply;
 try{r=await apiClient<Reply>(path+'/chunk',{method:'POST',body:{offset,data},signal:options.signal});}catch(e){options.signal?.throwIfAborted();r=await retry(()=>apiClient<Reply>(path+'/chunk',{method:'POST',body:{offset},signal:options.signal}),options.signal);if(r.offset===offset&&!r.file)r=await retry(()=>apiClient<Reply>(path+'/chunk',{method:'POST',body:{offset,data},signal:options.signal}),options.signal);}
 if(r.offset<=offset||r.offset>blob.size)throw new Error('Upload did not advance; restart backup');offset=r.offset;options.onProgress?.('Uploading',offset,blob.size);if(r.file&&offset===blob.size){completed=true;return r.file;}
 }throw new Error('Missing upload completion metadata');}finally{if(!completed)await apiClient(path+'/cancel',{method:'POST'}).catch(()=>{});}
}
export async function uploadEncryptedDriveBackup(args:{databaseName:string;accountId:string;passphrase:string}&TransferOptions){
 const snapshot=await captureAccountScopedSchoolBackup(args.databaseName,args.accountId);
 const expected=validateSnapshot(snapshot,args.databaseName);
 assertDriveSnapshotIsolation(snapshot,args.accountId);
 const encrypted=JSON.stringify(await encryptSchoolArchive(snapshot,args.passphrase));
 const file=await uploadChunks(new Blob([encrypted]),args);
 const downloaded=await downloadDriveBackup(file.id,args);
 if(downloaded!==encrypted)throw new Error("Drive backup byte verification failed.");
 const verified=await inspectEncryptedBackup(downloaded,args.passphrase,args.databaseName);
 if(verified.records!==expected.records||verified.tables!==expected.tables||verified.createdAt!==expected.createdAt)throw new Error("Remote backup verification failed.");
 return {...file,...verified,bytes:new Blob([downloaded]).size};
}
