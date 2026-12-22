/** Existing notice format adapter. No new storage or direct monetary writes. */
export const STUDENT_NOTICE_MARKER = 'ELEEVEON_STUDENT_NOTICE_V1:';
export interface NoticeItem {name:string;amount:number;kind?:string;description?:string}
export function validateNoticeRecipients(selected:readonly string[], eligible:readonly string[]): string[] {
  const valid=new Set(eligible);
  if (!selected.length || selected.some(s=>!s || !valid.has(s)) || new Set(selected).size!==selected.length) throw Error('Select valid students from the chosen class.');
  return [...selected];
}
export function replaceSelectedNoticeOverrides<T extends NoticeItem>(items:readonly T[], selected:readonly string[], eligible:readonly string[], makeOverride:(studentId:string)=>T):T[] {
  const ids=validateNoticeRecipients(selected,eligible);
  const names=new Set(ids.map(id=>STUDENT_NOTICE_MARKER+id));
  const overrides=ids.map(studentId=>{
    const row=makeOverride(studentId);
    if(row.name!==STUDENT_NOTICE_MARKER+studentId || row.kind!=='notice_meta' || row.amount!==0 || !row.description) throw Error('Invalid student notice override.');
    return row;
  });
  return [...items.filter(row=>!(row.kind==='notice_meta' && names.has(row.name))),...overrides];
}
/** Use the larger of settled receipt totals and recorded paid amount, never both added. */
export function recordedNoticeBalance(total:number, amountPaid:number|undefined, settledPayments:readonly number[]):number|undefined {
  if(!Number.isFinite(total)||total<0) return undefined;
  const values=[...settledPayments,amountPaid??0];
  if(values.some(v=>!Number.isFinite(v)||v<0)) return undefined;
  const paid=Math.max(settledPayments.reduce((sum,v)=>sum+Math.round(v*100),0),Math.round((amountPaid??0)*100));
  const cents=Math.round(total*100);
  if(!Number.isSafeInteger(paid)||!Number.isSafeInteger(cents))return undefined;
  return Math.max(0,cents-paid)/100;
}
/** Personal-only storage is NOT a shared notice and cannot bill the class. */
export function hasClassNoticeItems(items:readonly NoticeItem[]|undefined):boolean {
 return Boolean(items?.some(item=>item.kind!=='notice_meta'||item.name==='ELEEVEON_TERM_NOTICE_V1'));
}
