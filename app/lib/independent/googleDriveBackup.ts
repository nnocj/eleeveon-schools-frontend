"use client";
import { encryptSchoolArchive, type SchoolArchive } from "./archive";
import { captureAccountScopedSchoolBackup } from "./accountScopedSnapshot";
import { inspectEncryptedBackup, validateSnapshot } from "./backupVerification";
import { assertDriveSnapshotIsolation } from "./driveIsolation";

import { pendingJournals } from "./driveOutbox";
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
const maxTransferBytes=256*1024*1024;
async function retry<T>(fn:()=>Promise<T>,signal?:AbortSignal):Promise<T>{for(let i=0;;i++){signal?.throwIfAborted();try{return await fn();}catch(e){if(i>=3||signal?.aborted||[400,401,403,404,410].includes((e as {status?:number}).status??0))throw e;await new Promise<void>((resolve,reject)=>{const abort=()=>{clearTimeout(timer);reject(signal?.reason??Error('Transfer cancelled'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},500*2**i);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();});}}}
export async function downloadDriveBackup(id:string,options:TransferOptions={}){
 const parts:Uint8Array<ArrayBuffer>[]=[];let offset=0,total=0,version:string|undefined;
 do{const r=await retry(()=>apiClient<{data:string;size:number;version:string}>(base+'/backups/'+encodeURIComponent(id)+'/chunk',{method:'POST',body:{offset},signal:options.signal}),options.signal);
 options.signal?.throwIfAborted();
 if(!r||!Number.isSafeInteger(r.size)||r.size<1||r.size>maxTransferBytes||typeof r.version!=='string'||!r.version||r.version.length>128)throw new Error('Invalid backup download metadata');
 if(offset&&(total!==r.size||version!==r.version))throw new Error('Backup changed during download');
 total=r.size;version=r.version;const expected=Math.min(chunkSize,total-offset);
 if(typeof r.data!=='string'||r.data.length!==4*Math.ceil(expected/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(r.data))throw new Error('Invalid download chunk');
 const bytes=Uint8Array.from(atob(r.data),c=>c.charCodeAt(0));if(bytes.length!==expected)throw new Error('Invalid download chunk');parts.push(bytes);offset+=bytes.length;options.onProgress?.('Downloading',offset,total);
 }while(offset<total);options.signal?.throwIfAborted();return new Blob(parts).text();
}
export type AutomaticBackupBinding={writer:string;generation:number;previousId:string|null;sha256:string;attemptId?:string};
async function uploadChunks(blob:Blob,options:TransferOptions&{onTransferStarted?:(id:string)=>void},managed=false,automatic?:AutomaticBackupBinding){
 const {id}=await apiClient<{id:string}>(base+(automatic?'/transfers/start-automatic':'/transfers/start'),{method:'POST',body:{size:blob.size,...(managed?{managed:true}:{}),...(automatic?{automatic}:{})},signal:options.signal});const path=base+'/transfers/'+id;let offset=0;let completed=false;
 type Reply={offset:number;file?:{id:string;name:string}};
 try{options.onTransferStarted?.(id);while(offset<blob.size){options.signal?.throwIfAborted();const bytes=new Uint8Array(await blob.slice(offset,offset+chunkSize).arrayBuffer());let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));const data=btoa(raw);let r:Reply;
 try{r=await apiClient<Reply>(path+'/chunk',{method:'POST',body:{offset,data},signal:options.signal});}catch(e){options.signal?.throwIfAborted();r=await retry(()=>apiClient<Reply>(path+'/chunk',{method:'POST',body:{offset},signal:options.signal}),options.signal);if(r.offset===offset&&!r.file)r=await retry(()=>apiClient<Reply>(path+'/chunk',{method:'POST',body:{offset,data},signal:options.signal}),options.signal);}
 if(r.offset<=offset||r.offset>blob.size)throw new Error('Upload did not advance; restart backup');offset=r.offset;options.onProgress?.('Uploading',offset,blob.size);if(r.file&&offset===blob.size){completed=true;return {...r.file,transferId:id};}
 }throw new Error('Missing upload completion metadata');}finally{if(!completed&&!automatic?.attemptId)await apiClient(path+'/cancel',{method:'POST'}).catch(()=>{});}
}
export async function uploadEncryptedDriveBackup(args:{databaseName:string;accountId:string;passphrase:string;managed?:boolean}&TransferOptions){
 if(args.managed&&(await pendingJournals(args.accountId)).length)throw Error("Reconcile legacy journal uploads before managed backup");
 const snapshot=await captureAccountScopedSchoolBackup(args.databaseName,args.accountId,args.managed===true);
 if(args.managed&&(await pendingJournals(args.accountId)).length)throw Error("Legacy journal uploads appeared during backup; retry after reconciliation");
 return uploadCapturedDriveBackup(snapshot,args);
}
/** The same captured snapshot is hashed and uploaded; never recapture after detecting a change. */
export async function uploadCapturedDriveBackup(snapshot:SchoolArchive,args:{databaseName:string;accountId:string;passphrase:string;managed?:boolean;automatic?:Omit<AutomaticBackupBinding,'sha256'>;onTransferStarted?:(id:string)=>void;beforePublish?:(candidate:{id:string;sha256:string;bytes:number})=>Promise<void>}&TransferOptions){
 args.signal?.throwIfAborted();
 if(args.automatic&&!args.managed)throw Error("Automatic backup must be managed");
 const expected=validateSnapshot(snapshot,args.databaseName);
 assertDriveSnapshotIsolation(snapshot,args.accountId);
 const encrypted=JSON.stringify(await encryptSchoolArchive(snapshot,args.passphrase));
 args.signal?.throwIfAborted();
 const blob=new Blob([encrypted]);
 if(blob.size>maxTransferBytes)throw new Error("Backup exceeds current 256 MiB transfer limit");
 const sha256=args.automatic?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join(""):undefined;
 const file=await uploadChunks(blob,args,args.managed===true,args.automatic&&sha256?{...args.automatic,sha256}:undefined);
 const downloaded=await downloadDriveBackup(file.id,args);
 if(downloaded!==encrypted)throw new Error("Drive backup byte verification failed.");
 const verified=await inspectEncryptedBackup(downloaded,args.passphrase,args.databaseName);
 if(verified.records!==expected.records||verified.tables!==expected.tables||verified.createdAt!==expected.createdAt)throw new Error("Remote backup verification failed.");
 args.signal?.throwIfAborted();
 const published=args.automatic?(await args.beforePublish?.({id:file.id,sha256:sha256!,bytes:blob.size}),args.signal?.throwIfAborted(),await apiClient<{id:string;name:string}>(base+'/transfers/'+file.transferId+'/publish-automatic',{method:'POST',signal:args.signal})):file;
 if(published.id!==file.id)throw Error("Published backup identity mismatch");
 return {id:published.id,name:published.name,...verified,bytes:blob.size};
}
