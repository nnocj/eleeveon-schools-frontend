import type { SchoolArchive } from './archive';
export type BackupCheckpoint={digest:string;fileId:string;verifiedAt:string};
export type AutoBackupPreference={enabled:boolean;intervalMinutes?:BackupIntervalMinutes;checkpoint?:BackupCheckpoint};
export const BACKUP_SCAN_INTERVAL=5*60_000;
export const BACKUP_INTERVAL_MINUTES=[5,15,30,60] as const;
export type BackupIntervalMinutes=typeof BACKUP_INTERVAL_MINUTES[number];
export function backupIntervalMs(p:AutoBackupPreference){return (p.intervalMinutes??5)*60_000;}
export function autoBackupStorageKey(accountId:string,databaseName:string,installationId:string){
 return 'eleeveon-auto-backup-v1:'+JSON.stringify([accountId,databaseName,installationId]);
}
export function readAutoBackupPreference(storage:Pick<Storage,'getItem'>,key:string):AutoBackupPreference{
 const raw=storage.getItem(key);if(!raw)return {enabled:false};
 const p=JSON.parse(raw) as AutoBackupPreference;
 if(typeof p?.enabled!=='boolean'||(p.intervalMinutes!==undefined&&!BACKUP_INTERVAL_MINUTES.includes(p.intervalMinutes))||(p.checkpoint!==undefined&&(!p.checkpoint||!/^[a-f0-9]{64}$/.test(p.checkpoint.digest)||!/^[a-zA-Z0-9_-]{1,200}$/.test(p.checkpoint.fileId)||!Number.isFinite(Date.parse(p.checkpoint.verifiedAt)))))throw Error('Automatic backup settings are invalid; review before continuing');
 return p;
}
export function saveAutoBackupPreference(storage:Pick<Storage,'setItem'>,key:string,value:AutoBackupPreference){storage.setItem(key,JSON.stringify(value));}
/** Snapshot already contains encoded IndexedDB values. Ignore creation time and diagnostic notes. */
export async function backupContentDigest(snapshot:SchoolArchive){
 const payload=JSON.stringify({accountId:snapshot.accountId,database:snapshot.database,indexedDBVersion:snapshot.indexedDBVersion,tables:snapshot.tables,journalBaseline:snapshot.journalBaseline??null});
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function backupDecision(checkpoint:BackupCheckpoint|undefined,digest:string,latestId:string|null):'unchanged'|'upload'{
 if(checkpoint&&checkpoint.fileId!==latestId)throw Error('Latest managed backup changed; automatic backup paused. Review backup history.');
 return checkpoint?.digest===digest?'unchanged':'upload';
}

export type PendingAutomaticBackup={attemptId:string;digest:string;previousId:string|null;generation:number;transferId?:string;candidate?:{id:string;sha256:string;bytes:number}};
const hex64=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fileId=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,200}$/.test(v);
export function readPendingAutomaticBackup(storage:Pick<Storage,'getItem'>,key:string):PendingAutomaticBackup|undefined{
 const raw=storage.getItem(key);if(!raw)return undefined;
 const p=JSON.parse(raw) as PendingAutomaticBackup;
 if(!p||typeof p.attemptId!=='string'||!/^[a-f0-9]{32}$/.test(p.attemptId)||!hex64(p.digest)||!(p.previousId===null||fileId(p.previousId))||!Number.isSafeInteger(p.generation)||p.generation<1||!(p.transferId===undefined||fileId(p.transferId))||(p.candidate!==undefined&&(!p.candidate||!p.transferId||!fileId(p.candidate.id)||!hex64(p.candidate.sha256)||!Number.isSafeInteger(p.candidate.bytes)||p.candidate.bytes<1||p.candidate.bytes>256*1024*1024)))throw Error('Invalid interrupted backup checkpoint; review backup history');
 return p;
}
export function savePendingAutomaticBackup(storage:Pick<Storage,'setItem'>,key:string,p:PendingAutomaticBackup){storage.setItem(key,JSON.stringify(p));}
