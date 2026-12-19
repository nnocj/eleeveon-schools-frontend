/** Photos have one permanent asset UUID per upload. An owner may have multiple
 * historical photos, so the owner field is never a replacement for this UUID. */
export function isProfilePhoto(value: any): boolean {
  return (value?.ownerTable === "students" || value?.ownerTable === "teachers")
    && value.fieldKey === "photo";
}

export function isSeparateMediaRecord(row: any): boolean {
  return isProfilePhoto(row?.payload) || row?.isDeleted === true ||
    row?.payload?.isDeleted === true || row?.payload?.active === false;
}

export function samePhotoOwner(asset: any, requested: any): boolean {
  return isProfilePhoto(asset) && isProfilePhoto(requested)
    && Boolean(asset.accountId && asset.ownerId)
    && asset.accountId === requested.accountId
    && asset.ownerId === requested.ownerId
    && asset.ownerTable === requested.ownerTable;
}

export function photoPreview(value: unknown): string {
  return typeof value === "string" && /^data:image\/(?:png|jpeg|webp|gif|avif);base64,/i.test(value) ? value : "";
}

/** Bootstrap replaces local rows. Keep only device-owned preview fields for
 * the exact same active UUID, owner and tenant. This helper only merges local state. */
export function localPhotoFields(old: any, incoming: any): Record<string, unknown> {
  if (!samePhotoOwner(old, incoming) || !old.id || old.id !== incoming.id ||
      incoming.isDeleted || incoming.active === false || old.isDeleted || old.active === false ||
      old.schoolId !== incoming.schoolId || old.branchId !== incoming.branchId) return {};
  const oldUrl = old.publicUrl || old.remoteUrl;
  const nextUrl = incoming.publicUrl || incoming.remoteUrl;
  if (oldUrl && nextUrl && oldUrl !== nextUrl) return {};
  return {
    ...(old.localBlobId != null ? { localBlobId: old.localBlobId } : {}),
    ...(photoPreview(old.previewDataUrl) ? { previewDataUrl: old.previewDataUrl } : {}),
    ...(photoPreview(old.thumbnailDataUrl) ? { thumbnailDataUrl: old.thumbnailDataUrl } : {}),
  };
}
