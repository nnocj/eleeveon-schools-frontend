/**
 * Read-only school finance projection. Invoice totals are authoritative;
 * settled receipts are matched to the exact invoice and student. A recorded
 * aggregate may include imported payments without individual receipt rows.
 * Never add that aggregate to the receipt sum (that would double-count).
 * No database, synchronization, network or mutation imports.
 */
import { isSettledFeePayment } from "./paymentDeletionPlan";

type Invoice = {
  id?: unknown; studentId?: unknown; classId?: unknown; academicStructureId?: unknown;
  academicPeriodId?: unknown; currencyCode?: unknown; total?: unknown; amountPaid?: unknown;
  balance?: unknown; status?: unknown; isDeleted?: unknown; active?: unknown;
};
type Payment = {
  id?: unknown; invoiceId?: unknown; studentId?: unknown; currencyCode?: unknown;
  amount?: unknown; status?: unknown; isDeleted?: unknown; active?: unknown;
};
type Enrollment = {
  studentId?: unknown; classId?: unknown; academicStructureId?: unknown;
  academicPeriodId?: unknown; status?: unknown; updatedAt?: unknown; startDate?: unknown;
  isDeleted?: unknown; active?: unknown;
};
const id = (value: unknown) => String(value ?? "").trim();
const status = (value: unknown) => id(value).toLowerCase();
export const normalizeFeeCurrency = (value: unknown) => id(value).toUpperCase();
const usable = (row: {isDeleted?: unknown; active?: unknown}) =>
  row.isDeleted !== true && row.active !== false;

export type FeeLedgerAmount = {
  state:"ready"; currencyCode:string; billed:number; paid:number; balance:number;
  settledReceiptTotal:number; recordedPaid:number; paidSource:"receipts"|"invoice"|"both"|"balance"|"none";
};
export type FeeLedgerReview = {state:"review"; reason:string; currencyCode:string};
export type FeeLedger = FeeLedgerAmount | FeeLedgerReview;

export function feeCents(value: unknown): number | undefined {
  if (value == null || (typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !value.trim())) return undefined;
  const number = Number(value);
  const cents = Math.round(number * 100);
  return Number.isFinite(number) && number >= 0 && Number.isSafeInteger(cents) ? cents : undefined;
}
const hasValue = (value: unknown) => value != null && value !== "";

export function isIssuedFeeInvoice(invoice: Invoice) {
  return usable(invoice) && ["issued","part_paid","paid","overdue"].includes(status(invoice.status));
}

export function projectFeeLedger(invoice: Invoice, payments: readonly Payment[], fallbackCurrency = "GHS"): FeeLedger {
  const invoiceId = id(invoice.id), student = id(invoice.studentId);
  // Inputs must already be tenant-scoped by the calling workspace.
  const linked = payments.filter(p => usable(p) && id(p.invoiceId) === invoiceId && isSettledFeePayment(p));
  const explicitCodes = [...new Set(linked.map(p=>normalizeFeeCurrency(p.currencyCode)).filter(Boolean))];
  const currencyCode = normalizeFeeCurrency(invoice.currencyCode) ||
    (explicitCodes.length === 1 ? explicitCodes[0] : normalizeFeeCurrency(fallbackCurrency)) || "GHS";
  const review = (reason:string):FeeLedgerReview => ({state:"review",reason,currencyCode});
  if (!invoiceId || !student || !isIssuedFeeInvoice(invoice)) return review("Invoice is not an issued student fee record.");
  const billed = feeCents(invoice.total);
  if (billed === undefined) return review("The issued invoice has an invalid total.");
  if (linked.some(p => id(p.studentId) !== student)) return review("A receipt is linked to a different student.");
  if (explicitCodes.some(code=>code !== currencyCode)) return review("Receipt currency differs from the invoice.");
  const seen = new Set<string>();
  let receiptTotal = 0;
  for (const payment of linked) {
    const key=id(payment.id), amount=feeCents(payment.amount);
    if (!key || seen.has(key) || amount === undefined) return review("A settled receipt is duplicated or has an invalid amount.");
    seen.add(key); receiptTotal += amount;
    if (!Number.isSafeInteger(receiptTotal)) return review("Receipt total is invalid.");
  }
  let recorded = 0;
  let source:FeeLedgerAmount["paidSource"] = "none";
  if (hasValue(invoice.amountPaid)) {
    const amount=feeCents(invoice.amountPaid);
    if (amount === undefined) return review("The invoice has an invalid recorded paid amount.");
    recorded=amount; source="invoice";
  } else if (hasValue(invoice.balance)) {
    const balance=feeCents(invoice.balance);
    if (balance === undefined || balance > billed) return review("The invoice has an invalid recorded balance.");
    recorded=billed-balance; source="balance";
  }
  // Reversed or refunded history plus a larger invoice aggregate cannot be
  // reconciled safely without knowing if the aggregate was already corrected.
  const reversed = payments.some(p=>usable(p) && id(p.invoiceId)===invoiceId &&
    id(p.studentId)===student && ["refunded","reversed"].includes(status(p.status)));
  if (reversed && recorded > receiptTotal) return review("Refund or reversal history needs reconciliation before displaying a balance.");
  if (!hasValue(invoice.amountPaid) && !hasValue(invoice.balance) && !receiptTotal &&
      ["paid","part_paid"].includes(status(invoice.status)) && billed>0)
    return review("Invoice status indicates payment but no amount or receipt is recorded.");
  const paid=Math.max(recorded,receiptTotal);
  if (receiptTotal > recorded) source="receipts";
  else if (receiptTotal && receiptTotal===recorded) source="both";
  return {state:"ready",currencyCode,billed:billed/100,paid:paid/100,
    balance:Math.max(0,billed-paid)/100,settledReceiptTotal:receiptTotal/100,
    recordedPaid:recorded/100,paidSource:source};
}

export type StudentTermInvoice<T> =
  | {state:"none"; reason:string}
  | {state:"review"; reason:string}
  | {state:"ready"; invoice:T};

/** The term-notice workflow issues one invoice per student / class / period.
 * Never silently pick one when there are duplicates or an ambiguous class.
 */
export function selectStudentTermInvoice<T extends Invoice>(
  invoices:readonly T[], studentId:string, classId:string, structureId:string, periodId:string,
):StudentTermInvoice<T> {
  if (!studentId || !classId || !structureId || !periodId) return {state:"none",reason:"Select an academic period and class."};
  const matching=invoices.filter(row=>isIssuedFeeInvoice(row) && id(row.studentId)===studentId &&
    id(row.academicStructureId)===structureId && id(row.academicPeriodId)===periodId);
  const exact=matching.filter(row=>id(row.classId)===classId);
  if (exact.length>1) return {state:"review",reason:"Multiple issued invoices exist for this student and term."};
  if (matching.some(row=>id(row.classId)!==classId)) {
    return {state:"review",reason:"An issued invoice is associated with another or missing class. Review the invoice records."};
  }
  return exact.length===1 ? {state:"ready",invoice:exact[0]} : {state:"none",reason:"No issued invoice for this student and term."};
}

/** Use the student's enrollment for the requested academic period. A current
 * class is only a fallback for the current/future period, not past terms. */
export function resolveFeePeriodClass(args:{
  studentId:string; currentClassId?:unknown; structureId:string; periodId:string;
  enrollments:readonly Enrollment[]; invoices:readonly Invoice[]; allowCurrentFallback:boolean;
}):string {
  const {studentId,structureId,periodId,enrollments,invoices,allowCurrentFallback}=args;
  if (!studentId || !structureId || !periodId) return "";
  const exact=enrollments.filter(e=>usable(e) && status(e.status)!=="withdrawn" &&
    id(e.studentId)===studentId && id(e.academicStructureId)===structureId && id(e.academicPeriodId)===periodId && id(e.classId));
  const active=exact.filter(e=>status(e.status)==="active");
  const candidates=active.length?active:exact;
  const classes=[...new Set(candidates.map(e=>id(e.classId)))];
  if(classes.length===1)return classes[0];
  if(classes.length>1)return ""; // conflicting enrollments require review
  const billedClasses=[...new Set(invoices.filter(e=>isIssuedFeeInvoice(e) && id(e.studentId)===studentId &&
    id(e.academicStructureId)===structureId && id(e.academicPeriodId)===periodId).map(e=>id(e.classId)).filter(Boolean))];
  if(billedClasses.length===1)return billedClasses[0];
  if(billedClasses.length>1)return "";
  return allowCurrentFallback?id(args.currentClassId):"";
}

/** The next period must be a real, later calendar entry, not an arbitrary array
 * neighbor. Respect explicit period order inside a structure when dates are missing. */
export function findNextFeePeriod<T extends {id?:unknown; academicStructureId?:unknown; startDate?:unknown; endDate?:unknown; order?:unknown}>(periods:readonly T[], current:T|undefined):T|undefined {
  if(!current)return undefined;
  const currentId=id(current.id), end=Date.parse(id(current.endDate));
  const same=periods.filter(p=>id(p.id)!==currentId && id(p.academicStructureId)===id(current.academicStructureId));
  const order=Number(current.order);
  const dateCandidates=periods.filter(p=>id(p.id)!==currentId && Number.isFinite(end) &&
    Number.isFinite(Date.parse(id(p.startDate))) && Date.parse(id(p.startDate))>end)
    .sort((a,b)=>Date.parse(id(a.startDate))-Date.parse(id(b.startDate)));
  // If the calendar gives a future date, prefer it globally (including another year).
  if(dateCandidates.length)return dateCandidates[0];
  if(!Number.isFinite(order))return undefined;
  return same.filter(p=>Number.isFinite(Number(p.order)) && Number(p.order)>order &&
    (!Number.isFinite(end) || !Number.isFinite(Date.parse(id(p.startDate)))))
    .sort((a,b)=>Number(a.order)-Number(b.order))[0];
}
