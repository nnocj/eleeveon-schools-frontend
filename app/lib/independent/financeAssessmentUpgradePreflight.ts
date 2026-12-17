/** Read-only native schema rehearsal. Never creates, upgrades, restores or deletes
 * a database. Recovery authorization, backup verification, journal handling and
 * an actual migration must be performed separately. */
import { parseDexieIndexes } from '../db/core/indexes';
export type NativeIndex = {name:string;keyPath:string|string[]|null;unique:boolean;multiEntry:boolean};
export type NativeStore = {name:string;keyPath:string|string[]|null;autoIncrement:boolean;indexes:NativeIndex[]};
export function nativeLayout(map:Readonly<Record<string,string>>):NativeStore[]{
 return Object.entries(map).map(([name,definition])=>{
  const [primary,...rest]=parseDexieIndexes(definition);
  if(!primary||!primary.fields.length||primary.fields.some(x=>!x)||primary.multiEntry||primary.compound&&primary.autoIncrement)throw Error('Invalid primary key: '+name);
  const path=(i:typeof primary)=>i.compound?i.fields:i.fields[0];
  const indexes=rest.map(i=>{if(i.autoIncrement||i.fields.some(x=>!x)||i.compound&&i.multiEntry)throw Error('Invalid index: '+name);return {name:i.compound?'['+i.fields.join('+')+']':i.fields[0],keyPath:path(i),unique:i.unique,multiEntry:i.multiEntry};});
  if(new Set(indexes.map(i=>i.name)).size!==indexes.length)throw Error('Duplicate indexes: '+name);
  return {name,keyPath:path(primary),autoIncrement:primary.autoIncrement,indexes};
 });
}
const canonical=(stores:readonly NativeStore[])=>JSON.stringify([...stores].sort((a,b)=>a.name.localeCompare(b.name)).map(s=>({name:s.name,keyPath:s.keyPath,autoIncrement:s.autoIncrement,indexes:[...s.indexes].sort((a,b)=>a.name.localeCompare(b.name)).map(i=>({name:i.name,keyPath:i.keyPath,unique:i.unique,multiEntry:i.multiEntry}))})));
export function rehearseAdditiveUpgrade(args:{source:Readonly<Record<string,string>>;target:Readonly<Record<string,string>>;liveVersion:number;liveStores:readonly NativeStore[];sourceVersion:number;targetVersion:number}){
 if(!Number.isSafeInteger(args.sourceVersion)||args.sourceVersion<=0||args.targetVersion!==args.sourceVersion+1||args.liveVersion!==args.sourceVersion*10)throw Error('Unexpected IndexedDB schema version');
 const source=nativeLayout(args.source),target=nativeLayout(args.target);
 if(canonical(source)!==canonical(args.liveStores))throw Error('Live schema differs from released source');
 const old=new Set(source.map(s=>s.name));
 if(canonical(source)!==canonical(target.filter(s=>old.has(s.name))))throw Error('Target changes existing store definitions');
 const additions=target.filter(s=>!old.has(s.name));
 if(!additions.length)throw Error('No additive migration defined');
 return {sourceNativeVersion:args.sourceVersion*10,targetNativeVersion:args.targetVersion*10,retainedStores:source.length,addedStores:additions.map(s=>s.name),activationAllowed:false as const};
}
export async function inspectExistingNativeLayout(name:string,guard:()=>void,factory:IDBFactory=indexedDB){
 guard();if(!name||typeof factory.databases!=='function')throw Error('Safe database discovery unavailable');
 const known=(await factory.databases()).find(d=>d.name===name);guard();if(!known)throw Error('Existing database required');
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const req=factory.open(name);let failed=false;
  req.onupgradeneeded=()=>{failed=true;req.transaction?.abort();reject(Error('Rehearsal cannot create or upgrade a database'));};
  req.onblocked=()=>{failed=true;reject(Error('Database blocked'));};
  req.onerror=()=>reject(req.error??Error('Database inspection failed'));
  req.onsuccess=()=>{if(failed){req.result.close();return;}resolve(req.result);};
 });
 try{guard();if(db.name!==name||db.version!==known.version)throw Error('Database changed during inspection');
 const names=Array.from(db.objectStoreNames);if(!names.length)throw Error('Empty database schema');
 const tx=db.transaction(names,'readonly');const stores=names.map(n=>{const s=tx.objectStore(n);return {name:n,keyPath:s.keyPath,autoIncrement:s.autoIncrement,indexes:Array.from(s.indexNames).map(i=>{const x=s.index(i);return {name:i,keyPath:x.keyPath,unique:x.unique,multiEntry:x.multiEntry};})};});guard();return {liveVersion:db.version,liveStores:stores};
 }finally{db.close();}
}
