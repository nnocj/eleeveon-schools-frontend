import type { SchoolArchive } from './archive';
const rows=(a:SchoolArchive,n:string)=>a.tables.find(t=>t.name===n)?.rows.map(r=>r.value as Record<string,unknown>)??[];
const absent=(v:unknown)=>v==null||typeof v==='object'&&(v as Record<string,unknown>).__eleeveonType==='undefined';
async function digest(row:Record<string,unknown>){
 const b=row.blob as Record<string,unknown>|undefined;
 if(!b||b.__eleeveonType!=='blob'||typeof b.data!=='string'||typeof b.mime!=='string') throw new Error('Missing Blob');
 const bytes=Uint8Array.from(atob(b.data),c=>c.charCodeAt(0));
 if(bytes.length!==row.sizeBytes||b.mime!==row.mimeType) throw new Error('Binary size or MIME mismatch');
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function inspectMedia(a:SchoolArchive,stamp=false){
 const result={verified:0,missing:0,corrupted:0,unverified:0};
 const assets=rows(a,'mediaAssets'), blobs=rows(a,'mediaBlobs');
 const seen=new Set<unknown>();
 const assetIds=new Set(assets.map(a=>a.id));
 const byAsset=new Map<unknown,Record<string,unknown>[]>();
 for(const blob of blobs){const list=byAsset.get(blob.assetId);if(list)list.push(blob);else byAsset.set(blob.assetId,[blob]);}
 for(const asset of assets){
  const matches=byAsset.get(asset.id)??[];
  if(!matches.length){result.missing++;continue;}
  if(matches.length!==1||seen.has(asset.id)){result.corrupted++;continue;}
  seen.add(asset.id);
  const b=matches[0];
  try{
   if(asset.sizeBytes!==b.sizeBytes||asset.mimeType!==b.mimeType||(!absent(asset.localBlobId)&&asset.localBlobId!==b.id)) throw new Error('Asset metadata mismatch');
   const hash=await digest(b);
   if(!absent(asset.checksum)&&asset.checksum!==hash) throw new Error('Checksum mismatch');
   if(stamp) asset.checksum=hash;
   if(asset.checksum===hash) result.verified++;else result.unverified++;
  }catch{result.corrupted++;}
 }
 result.corrupted+=blobs.filter(b=>!assetIds.has(b.assetId)).length;
 return result;
}
export async function stampMediaChecksums(a:SchoolArchive){const r=await inspectMedia(a,true);if(r.corrupted)throw new Error('Backup blocked: corrupted media records');return r;}
