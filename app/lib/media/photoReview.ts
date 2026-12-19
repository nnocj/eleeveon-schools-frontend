import { db } from "../db";
import { getAccountId, getApiBaseUrl, SYNC_STATUS_VALUE } from "../sync/syncConfig";
import { getSessionGeneration, isSessionGenerationCurrent } from "../auth/sessionGeneration";

export type PhotoScope = {
  accountId: string; schoolId: string; branchId: string;
  ownerTable: "students" | "teachers"; ownerId: string; reference: string;
};
export type PhotoChoice = {
  scope: PhotoScope; assetId: string; src: string; personVersion: number; personTime: number;
  assetVersion: number; assetTime: number; generation: number;
};
type Review = { kind: "link"; choice: PhotoChoice } |
  { kind: "retry"; choice: PhotoChoice; bytes: Blob } |
  { kind: "notice"; message: string } | null;
const active = (row: any) => !!row && !row.isDeleted && row.active !== false;
const inScope = (row: any, s: PhotoScope) => row?.accountId === s.accountId &&
  row.schoolId === s.schoolId && row.branchId === s.branchId;
function sameScope(x: PhotoScope, y: PhotoScope) {
  return x.accountId===y.accountId && x.schoolId===y.schoolId && x.branchId===y.branchId &&
    x.ownerTable===y.ownerTable && x.ownerId===y.ownerId && x.reference===y.reference;
}
function allowedImage(src: string, accountId: string) {
  try {
    const u = new URL(src), api = new URL(getApiBaseUrl());
    const folder = "/media/files/" + encodeURIComponent(accountId) + "/";
    if (u.protocol !== "https:" || u.origin !== api.origin || u.username || u.password ||
        u.search || u.hash || !u.pathname.startsWith(folder)) return false;
    return /^[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(u.pathname.slice(folder.length));
  } catch { return false; }
}
const busy = "The upload may still be running. Check its status again on the original device.";
const unavailable = "This upload has no usable local file here. Check the original device or an authorized backup.";
const notice = (message: string): Review => ({kind:"notice",message});

export async function inspectProfilePhoto(s: PhotoScope): Promise<Review> {
  if (db.name !== "EleeveonDB" || !s.accountId || !s.branchId || !s.schoolId || !s.ownerId ||
      !s.reference || getAccountId() !== s.accountId) return null;
  const generation = getSessionGeneration();
  const outcome = await db.transaction("r", [db.students, db.teachers, db.mediaAssets, db.mediaBlobs], async (): Promise<Review> => {
    const person = await db[s.ownerTable].get(s.ownerId);
    if (!person || !active(person) || !inScope(person,s) || person.photoMediaId !== s.reference ||
        person.synced !== SYNC_STATUS_VALUE.SYNCED) return null;
    const exact = await db.mediaAssets.get(s.reference);
    if (exact && (!inScope(exact,s) || exact.ownerTable !== s.ownerTable ||
        exact.ownerId !== s.ownerId || exact.fieldKey !== "photo" || !active(exact))) return null;
    if (exact && (exact.publicUrl || exact.remoteUrl)) return null;
    const rows = await db.mediaAssets.where("ownerId").equals(s.ownerId).toArray();
    const live = rows.filter(row=>row.accountId===s.accountId && row.ownerTable===s.ownerTable &&
      row.fieldKey==="photo" && active(row));
    if (live.length!==1) return null;
    const asset=live[0];
    if (!inScope(asset,s) || !asset.id || asset.ownerTempKey || asset.synced!==SYNC_STATUS_VALUE.SYNCED ||
        !Number.isSafeInteger(person.version) || !Number.isSafeInteger(person.updatedAt) ||
        !Number.isSafeInteger(asset.version) || !Number.isSafeInteger(asset.updatedAt)) return null;
    // Ambiguous references or cross-profile reuse must be reviewed outside the app.
    for (const table of ["students","teachers"] as const) {
      const other=await db.table(table).where("accountId").equals(s.accountId).filter((row:any)=>
        active(row) && (row.id!==s.ownerId || table!==s.ownerTable) &&
        (row.photoMediaId===asset.id || row.photoMediaId===s.reference)).first();
      if (other) return null;
    }
    const src=String(asset.publicUrl || asset.remoteUrl || "");
    const choice: PhotoChoice = {scope:{...s},assetId:asset.id,src,
      personTime:person.updatedAt,personVersion:person.version,
      assetTime:asset.updatedAt,assetVersion:asset.version,generation};
    if (!exact) {
      if (asset.id===s.reference || !allowedImage(src,s.accountId)) return null;
      const reused=await db.mediaAssets.where("accountId").equals(s.accountId).filter(row=>
        row.id!==asset.id && (row.publicUrl===src || row.remoteUrl===src)).first();
      if (reused) return null;
      return {kind:"link",choice};
    }
    if (asset.id!==s.reference || src || !["failed","uploading","queued","local"].includes(asset.uploadStatus)) return null;
    if (asset.uploadStatus==="uploading") {
      const started = Date.parse(asset.lastUploadAttemptAt || "") || asset.updatedAt;
      if (!started || Date.now()-started < 15*60*1000) return notice(busy);
    }
    const blobs = await db.mediaBlobs.where("assetId").equals(asset.id).toArray();
    const owned = blobs.filter((b:any)=>active(b) && inScope(b,s));
    if (owned.length!==1 || blobs.length!==1) return notice(unavailable);
    const row=owned[0];
    if (asset.localBlobId!=null && asset.localBlobId!==row.id) return notice(unavailable);
    const bytes=row.blob;
    if (!(bytes instanceof Blob) || !bytes.size || !/^image\/(png|jpeg|webp|gif|avif)$/i.test(bytes.type)) return notice(unavailable);
    return {kind:"retry",choice,bytes};
  });
  return getAccountId()===s.accountId && isSessionGenerationCurrent(generation) ? outcome : null;
}

export async function verifyPhotoChoice(scope: PhotoScope, choice: PhotoChoice, kind: "link"|"retry") {
  const changed="This photo or profile changed. Reopen it and review the current photo.";
  if (!sameScope(scope,choice.scope) || !isSessionGenerationCurrent(choice.generation)) throw new Error(changed);
  const result=await inspectProfilePhoto(scope);
  if (!result || result.kind!==kind) throw new Error(changed);
  const fresh=result.choice;
  if (fresh.assetId!==choice.assetId || fresh.src!==choice.src || fresh.generation!==choice.generation ||
      fresh.personTime!==choice.personTime || fresh.assetTime!==choice.assetTime ||
      fresh.assetVersion!==choice.assetVersion || fresh.personVersion!==choice.personVersion) throw new Error(changed);
  return {version:fresh.personVersion,updatedAt:fresh.personTime,photoMediaId:scope.reference,
    accountId:scope.accountId,schoolId:scope.schoolId,branchId:scope.branchId};
}
