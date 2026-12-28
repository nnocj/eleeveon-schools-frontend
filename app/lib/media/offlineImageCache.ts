/**
 * Device-only, scope-checked image hydration. SyncRecord still carries only
 * metadata. Downloaded bytes live in the existing local-only mediaBlobs store.
 * No upload, revision bump, sync scheduling or polling is performed here.
 */
import { db, type MediaAsset, type MediaBlob } from "../db";
import { IS_INDEPENDENT_DATABASE } from "../db/db-version";
import { getSessionGeneration, isSessionGenerationCurrent, registerSessionAbortController } from "../auth/sessionGeneration";
import { getAccountId } from "../sync/syncConfig";
import { publishManualDataRefresh } from "../sync/syncEvents";
import { photoPreview } from "./profilePhotoSync";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_CONCURRENT = 3;
const RASTER = /^image\/(?:png|jpeg|webp|gif|avif)$/i;
type ImageAsset = Partial<MediaAsset> & { storageUrl?: string; downloadUrl?: string; kind?: string };
type CachedBlob = MediaBlob & { isDeleted?: boolean; active?: boolean; schoolId?: string|null; branchId?: string|null;
  imageCacheSource?: string; imageCacheOwner?: string; arrayBuffer?: ArrayBuffer };
type Scope = { accountId: string; generation: number; membership: string; role: string; schoolId?: string; branchId?: string };

export function isRasterImage(a: ImageAsset | undefined | null): boolean {
  return !!a && (RASTER.test(a.mimeType || "") || ((!a.mimeType || a.mimeType==="application/octet-stream") && (a.assetKind === "image" || a.kind === "image")));
}

export function imageRemoteUrl(a: ImageAsset): string {
  let value = String(a.publicUrl || a.remoteUrl || a.storageUrl || a.downloadUrl || "").trim();
  const api = (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (value.startsWith("http://localhost:4000/") && api) value = value.replace("http://localhost:4000",api);
  if (!value) return "";
  try {
    const url = new URL(value, typeof location !== "undefined" ? location.origin : undefined);
    if (url.username || url.password) return "";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost","127.0.0.1"].includes(url.hostname))) return "";
    // The backend's public media route embeds the owning account.
    const match = url.pathname.match(/\/media\/files\/([^/]+)\//);
    if (match && decodeURIComponent(match[1]) !== a.accountId) return "";
    return url.href;
  } catch { return ""; }
}

function ownerKey(a: ImageAsset) {
  return JSON.stringify([a.accountId,a.id,a.schoolId || "",a.branchId || "",a.ownerTable,a.ownerId,a.ownerTempKey,a.fieldKey]);
}
function eligible(a: ImageAsset | undefined | null): a is ImageAsset & { id: string; accountId: string } {
  return !!a && !!a.id && !!a.accountId && !!(a.ownerId || a.ownerTempKey) && !a.isDeleted && a.active !== false && isRasterImage(a);
}
function blobMatches(row: CachedBlob | undefined, a: ImageAsset): boolean {
  return !!row && !row.isDeleted && row.active !== false &&
    row.accountId === a.accountId && row.assetId === a.id &&
    (!row.schoolId || row.schoolId === a.schoolId) && (!row.branchId || row.branchId === a.branchId) &&
    (!row.imageCacheSource || (row.imageCacheSource === imageRemoteUrl(a) && row.imageCacheOwner === ownerKey(a)));
}
function bytes(row: CachedBlob | undefined, a: ImageAsset): Blob | undefined {
  if (!blobMatches(row,a)) return;
  const file = row?.blob instanceof Blob ? row.blob : row?.arrayBuffer
    ? new Blob([row.arrayBuffer],{type:row.mimeType || a.mimeType || ""}) : undefined;
  return file && file.size && RASTER.test(file.type) ? file : undefined;
}

export async function readOfflineImageBlob(a: ImageAsset): Promise<Blob | undefined> {
  if (!eligible(a)) return;
  if (Number.isSafeInteger(a.localBlobId) && Number(a.localBlobId) > 0) {
    const found = bytes(await db.mediaBlobs.get(Number(a.localBlobId)).catch(()=>undefined),a);
    if (found) return found;
  }
  // Numeric pointers from another device cannot be trusted. Use the permanent
  // owner/tenant/asset UUID, and never a different image's blob.
  const rows = await db.mediaBlobs.where("[accountId+assetId]").equals([a.accountId,a.id]).toArray().catch(()=>[]);
  for (const row of rows) { const found = bytes(row,a); if (found) return found; }
}
export async function offlineImageDataUrl(a: ImageAsset): Promise<string> {
  if (!eligible(a)) return "";
  const preview = photoPreview(a.previewDataUrl);
  if (preview) return preview;
  const blob = await readOfflineImageBlob(a);
  if (!blob) return "";
  return new Promise(resolve=>{
    const reader = new FileReader();
    reader.onload = ()=>resolve(photoPreview(reader.result));
    reader.onerror = reader.onabort = ()=>resolve("");
    reader.readAsDataURL(blob);
  });
}

function currentScope(): Scope | undefined {
  if (typeof window === "undefined" || IS_INDEPENDENT_DATABASE) return;
  try {
    const accountId = getAccountId();
    const opened = JSON.parse(localStorage.getItem("eleeveon_open_workspace") || "null");
    const m = opened?.membership || JSON.parse(localStorage.getItem("activeMembership") || "null");
    const membership = String(m?.id || opened?.membershipId || "");
    const role = String(m?.role || opened?.role || "").toLowerCase();
    if (!accountId || !membership || !role || (m?.accountId && m.accountId !== accountId)) return;
    return {accountId,generation:getSessionGeneration(),membership,role,
      schoolId:m?.schoolId || opened?.schoolId,branchId:m?.branchId || opened?.branchId};
  } catch { return; }
}
function stillCurrent(s: Scope) {
  const next = currentScope();
  return isSessionGenerationCurrent(s.generation) && !!next &&
    JSON.stringify(next) === JSON.stringify(s);
}
function canPrepare(a: ImageAsset,s: Scope) {
  if (!eligible(a) || !a.ownerId || a.accountId !== s.accountId) return false;
  const schoolLogo = a.ownerTable === "schools" && a.ownerId === s.schoolId && a.fieldKey === "logo";
  const branchLogo = a.ownerTable === "branches" && a.ownerId === s.branchId && a.fieldKey === "logo";
  if (s.schoolId && a.schoolId && a.schoolId !== s.schoolId) return false;
  if (s.branchId && a.branchId && a.branchId !== s.branchId && !schoolLogo) return false;
  if (s.schoolId && !a.schoolId && !schoolLogo && !branchLogo) return false;
  if (s.branchId && !a.branchId && !schoolLogo && !branchLogo) return false;
  return true;
}

async function boundedImage(response: Response): Promise<Blob | undefined> {
  const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!response.ok || !RASTER.test(mime) || Number(response.headers.get("content-length") || 0) > MAX_BYTES || !response.body) return;
  const reader = response.body.getReader(), chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      total += next.value.byteLength;
      if (total > MAX_BYTES) { await reader.cancel(); return; }
      chunks.push(new Uint8Array(next.value));
    }
    if (total) return new Blob(chunks,{type:mime});
  } finally { reader.releaseLock(); }
}

const failureUntil = new Map<string,number>();
type Job = { key: string; asset: ImageAsset; scope: Scope; run: () => Promise<Blob|undefined>; resolve: (b: Blob|undefined)=>void };
const pending = new Map<string,Promise<Blob|undefined>>();
const jobs: Job[] = [];
let running = 0;
let notice: ReturnType<typeof setTimeout> | undefined;
function notifyBlob(accountId: string) {
  if (notice) clearTimeout(notice);
  notice = setTimeout(()=>{
    notice = undefined;
    if (getAccountId() === accountId) publishManualDataRefresh({accountId,changedTables:["mediaBlobs"],metadata:{reason:"offline-image-ready"}});
  },180);
}
function drain() {
  while (running < MAX_CONCURRENT && jobs.length) {
    const job = jobs.shift()!;
    running++;
    void job.run().catch(()=>undefined).then(job.resolve).finally(()=>{
      running--; pending.delete(job.key); drain();
    });
  }
}

/** Idempotent download, shared by visible image resolution and background preparation. */
export async function ensureOfflineImage(a: ImageAsset, priority = false): Promise<Blob | undefined> {
  const local = await readOfflineImageBlob(a);
  if (local) return local;
  const scope = currentScope();
  const url = imageRemoteUrl(a);
  if (!scope || !canPrepare(a,scope) || !url || !navigator.onLine || !stillCurrent(scope)) return;
  const key = JSON.stringify([scope.generation,scope.membership,ownerKey(a),url]);
  if ((failureUntil.get(key)||0) > Date.now()) return;
  const existing = pending.get(key);
  if (existing) {
    if (priority) {
      const i = jobs.findIndex(j=>j.key===key);
      if (i>0) jobs.unshift(...jobs.splice(i,1));
    }
    return existing;
  }
  const run = async () => {
    if (!navigator.onLine || !stillCurrent(scope)) return;
    // The asset might be deleted/replaced while queued.
    const current = await db.mediaAssets.get(String(a.id));
    if (!current || !canPrepare(current,scope) || ownerKey(current)!==ownerKey(a) || imageRemoteUrl(current)!==url) return;
    const already = await readOfflineImageBlob(current);
    if (already) return already;
    const controller = new AbortController(), unregister = registerSessionAbortController(controller);
    const timer = setTimeout(()=>controller.abort(),15000);
    try {
      const response = await fetch(url,{credentials:"omit",cache:"force-cache",referrerPolicy:"no-referrer",redirect:"error",signal:controller.signal});
      const blob = await boundedImage(response);
      if (!blob) throw new Error("Unable to store a supported image.");
      if (!stillCurrent(scope)) return;
      let stored = false;
      await db.transaction("rw",db.mediaAssets,db.mediaBlobs,async()=>{
        const latest = await db.mediaAssets.get(String(a.id));
        if (!stillCurrent(scope) || !latest || !canPrepare(latest,scope) || ownerKey(latest)!==ownerKey(a) || imageRemoteUrl(latest)!==url) return;
        if (await readOfflineImageBlob(latest)) { stored=true; return; }
        const old = await db.mediaBlobs.where("[accountId+assetId]").equals([scope.accountId,String(a.id)]).toArray();
        // Only replace downloads made by this cache. Never delete original
        // local uploads, pending edits, or another account's files.
        for (const row of old as CachedBlob[]) {
          if (row.imageCacheSource && row.id!=null && row.imageCacheOwner===ownerKey(latest)) await db.mediaBlobs.delete(row.id);
        }
        const value: CachedBlob = {accountId:scope.accountId,assetId:String(a.id),schoolId:latest.schoolId,branchId:latest.branchId,
          imageCacheSource:url,imageCacheOwner:ownerKey(latest),mimeType:blob.type,sizeBytes:blob.size,blob,createdAt:Date.now(),updatedAt:Date.now()};
        await db.mediaBlobs.add(value); stored=true;
      });
      if (stored) { failureUntil.delete(key); notifyBlob(scope.accountId); return blob; }
    } catch {
      if (stillCurrent(scope) && navigator.onLine) {
        if (failureUntil.size>=3000) failureUntil.delete(failureUntil.keys().next().value!);
        failureUntil.set(key,Date.now()+60000);
      }
    } finally { clearTimeout(timer); unregister(); }
  };
  let finish!: (value: Blob|undefined)=>void;
  const result = new Promise<Blob|undefined>(resolve=>{finish=resolve;});
  pending.set(key,result);
  const job = {key,asset:a,scope,run,resolve:finish};
  if (priority) jobs.unshift(job); else jobs.push(job);
  drain();
  return result;
}

/** Called only after verified sync metadata has committed. */
export function preparePulledImages(accountId: string, ids: readonly string[]) {
  const scope=currentScope();
  if (!scope || scope.accountId!==accountId || !navigator.onLine || !ids.length) return;
  void db.mediaAssets.bulkGet([...new Set(ids.filter(Boolean))]).then(rows=>{
    if (!stillCurrent(scope)) return;
    for (const a of rows) if (a && canPrepare(a,scope)) void ensureOfflineImage(a).catch(()=>undefined);
  }).catch(()=>undefined);
}

/** Catch up old devices on workspace entry/reconnect, without fetching metadata
 * or extending a teacher's access to unrelated student images. */
export async function prepareExistingWorkspaceImages(reconnected = false) {
  if (reconnected) failureUntil.clear();
  const scope=currentScope();
  if (!scope || !navigator.onLine) return;
  const wholeBranch = ["branch_admin","school_admin","owner","super_admin","admin"].includes(scope.role);
  const rows = await db.mediaAssets.where("accountId").equals(scope.accountId).filter(a=>
    canPrepare(a,scope) && (wholeBranch ||
      (["schools","branches","schoolBranchSettings"].includes(a.ownerTable) && a.fieldKey==="logo"))
  ).toArray().catch(()=>[]);
  if (!stillCurrent(scope)) return;
  for (const a of rows) {
    if (!stillCurrent(scope) || !navigator.onLine) break;
    void ensureOfflineImage(a).catch(()=>undefined);
  }
}

/** Read-only status for the branch/owner workspace. The count is based on
 * image metadata already on this device, not a claim that every cloud record
 * has been downloaded. School records and sync readiness stay independent. */
export async function readOfflineImageAvailability(): Promise<{stored:number;total:number}|undefined> {
  const scope=currentScope();
  if (!scope || !["branch_admin","school_admin","owner","super_admin","admin"].includes(scope.role)) return;
  const assets=await db.mediaAssets.where("accountId").equals(scope.accountId)
    .filter(a=>canPrepare(a,scope)).toArray().catch(()=>[]);
  let stored=0;
  for(const a of assets) {
    if (!stillCurrent(scope)) return;
    if (photoPreview(a.previewDataUrl) || await readOfflineImageBlob(a)) stored++;
  }
  if(stillCurrent(scope)) return {stored,total:assets.length};
}
