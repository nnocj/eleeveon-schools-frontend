"use client";
import { inspectMedia } from "../../lib/independent/mediaIntegrity";
import { useEffect, useState, useRef } from "react";
import { decryptSchoolArchive, type SchoolArchive, type EncryptedArchive } from "../../lib/independent/archive";
import { validateAccountBoundSnapshot } from "../../lib/independent/backupVerification";
import { assertDriveSnapshotIsolation } from "../../lib/independent/driveIsolation";
import { downloadDriveBackup, type DriveBackup } from "../../lib/independent/googleDriveBackup";

const object = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]);
function MediaPreview({ value }: { value: unknown }) {
  const row = object(value), blob = object(row.blob);
  const [url,setUrl] = useState("");
  const [status,setStatus] = useState("");
  useEffect(() => {
    setUrl(""); setStatus(""); let active = true; let local = "";
    try {
      if (blob.__eleeveonType !== "blob" || typeof blob.data !== "string" || typeof blob.mime !== "string") throw new Error("Binary Blob missing");
      const bytes = Uint8Array.from(atob(blob.data), c => c.charCodeAt(0));
      if (!bytes.length || typeof row.sizeBytes !== "number" || bytes.length !== row.sizeBytes) throw new Error("Missing bytes or size mismatch");
      if (row.mimeType !== blob.mime) throw new Error("MIME metadata mismatch");
      setStatus(`${bytes.length.toLocaleString()} bytes; size matches`);
      if (imageTypes.has(blob.mime)) {
        local = URL.createObjectURL(new Blob([bytes], {type:blob.mime}));
        if(active) setUrl(local);
      }
    } catch(e) {setStatus(e instanceof Error ? e.message : "Invalid binary data");}
    return () => {active=false; if(local) URL.revokeObjectURL(local);};
  }, [value]); // row/blob are derived from value
  return <div className="space-y-2"><p>{status}</p>{url && <img src={url} alt="Archived media" className="max-h-48 max-w-full object-contain" onError={()=>setStatus("Image decoding failed; binary may be damaged or unsupported")} />}</div>;
}
export default function BackupExplorer({ files, accountId, databaseName, disabled }: {files:DriveBackup[]; accountId:string; databaseName:string; disabled:boolean}) {
  const transfer=useRef<AbortController|null>(null);const [progress,setProgress]=useState("");
  const [integrity,setIntegrity]=useState<Awaited<ReturnType<typeof inspectMedia>>|null>(null);
  const [pass,setPass]=useState(""); const [archive,setArchive]=useState<SchoolArchive|null>(null);
  const [table,setTable]=useState(""); const [page,setPage]=useState(0); const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
  async function open(read:()=>Promise<string>) {
    setArchive(null);setError("");setBusy(true);
    try {
      const text=await read(); if(text.length>268435456) throw new Error("Archive exceeds inspection limit");
      const data=await decryptSchoolArchive(JSON.parse(text) as EncryptedArchive,pass);
      validateAccountBoundSnapshot(data,databaseName,accountId);assertDriveSnapshotIsolation(data,accountId);
      setIntegrity(await inspectMedia(data));setArchive(data);setTable(data.tables[0]?.name||"");setPage(0);
    } catch(e){setError(e instanceof Error?e.message:"Cannot inspect backup");} finally{setPass("");setBusy(false);transfer.current=null;setProgress("");}
  }
  const selected=archive?.tables.find(t=>t.name===table);
  const assets=archive?.tables.find(t=>t.name==="mediaAssets")?.rows||[];
  const blobs=archive?.tables.find(t=>t.name==="mediaBlobs")?.rows||[];
  const blobIds=new Set(blobs.map(r=>object(r.value).assetId).filter(x=>typeof x==="string"));
  const missing=assets.filter(r=>{const id=object(r.value).id;return typeof id!=="string"||!blobIds.has(id);}).length;
  return <section className="mt-5 rounded-xl border p-3 space-y-3" aria-label="Backup Explorer">
    <h3 className="font-semibold">Backup Explorer</h3><p className="text-xs">Decrypt and inspect locally. No school records are written. Close the explorer when finished.</p>
    <input type="password" autoComplete="off" className="w-full rounded border bg-transparent p-2" placeholder="Original backup passphrase" value={pass} onChange={e=>setPass(e.target.value)} disabled={busy||disabled}/>
    {files.map(f=><div key={f.id} className="flex flex-wrap justify-between gap-2 text-sm"><span>{f.name}</span><button type="button" className="rounded border px-2 py-1 disabled:opacity-50" disabled={disabled||busy||pass.length<12} onClick={()=>void open(()=>{const c=new AbortController();transfer.current=c;return downloadDriveBackup(f.id,{signal:c.signal,onProgress:(phase,done,total)=>setProgress(`${phase}: ${Math.round(done/total*100)}%`)});})}>Inspect Drive backup</button></div>)}
    <label className="block text-sm">Or inspect a local account-scoped backup<input type="file" accept=".eleeveonbak,application/json" disabled={disabled||busy||pass.length<12} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";if(f)void open(async()=>{if(f.size>268435456)throw new Error("File too large");return f.text();});}} /></label>
    {busy&&<p>{progress||"Decrypting and verifying…"} {transfer.current&&<button type="button" onClick={()=>transfer.current?.abort()}>Cancel transfer</button>}</p>}{error&&<p role="alert" className="text-red-600">{error}</p>}
    {archive&&<div className="space-y-3"><button type="button" className="rounded border px-3 py-1" onClick={()=>{setArchive(null);setPass("");}}>Close decrypted preview</button><p>Created: {archive.createdAt} · {archive.tables.reduce((n,t)=>n+t.rows.length,0)} records</p><p>{assets.length} media assets · {blobs.length} binary records · {missing} assets without matching asset ID in binary store (may be remote-only).</p>
    {integrity&&<p>Media integrity: {integrity.verified} verified, {integrity.missing} missing, {integrity.corrupted} corrupted, {integrity.unverified} unverified.</p>}
    <select className="w-full rounded border bg-transparent p-2" value={table} onChange={e=>{setTable(e.target.value);setPage(0);}}>{archive.tables.map(t=><option key={t.name} value={t.name}>{t.name} ({t.rows.length})</option>)}</select>
    {selected?.rows.slice(page*20,page*20+20).map((r,i)=><details key={`${table}-${page}-${i}`} className="rounded border p-2"><summary className="cursor-pointer text-sm">Record {page*20+i+1} · {String(object(r.value).name||object(r.value).fullName||object(r.value).fileName||"")}</summary>{table==="mediaBlobs"&&<MediaPreview value={r.value}/>}<pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(r.value,(k,v)=>k==="data"&&typeof v==="string"&&v.length>256?`[${v.length} encoded characters]`:typeof v==="string"&&v.length>4000?v.slice(0,4000)+"…":v,2)}</pre></details>)}
    <div className="flex gap-3 items-center"><button type="button" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1}</span><button type="button" disabled={!selected||(page+1)*20>=selected.rows.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></div>}
  </section>;
}
