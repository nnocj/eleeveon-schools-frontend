import { encodeIDB } from './archive';
/** Content revision, not a timestamp. Missing rows have a distinct sentinel. */
export async function recordRevision(row: unknown): Promise<string> {
  if (row === undefined) return 'missing';
  const encoded = await encodeIDB(row);
  function canonical(v: unknown): string {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Unsupported nonfinite record number');
      return JSON.stringify(v);
    }
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    const obj = v as Record<string, unknown>;
    return '{' + Object.keys(obj).sort().map(k => JSON.stringify(k)+':'+canonical(obj[k])).join(',') + '}';
  }
  const bytes = new TextEncoder().encode(canonical(encoded));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2,'0')).join('');
}
