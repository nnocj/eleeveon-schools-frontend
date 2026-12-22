import { isCancelledInvoice } from "./issuedNoticeCancellation";

type Row = { id?: unknown; invoiceId?: unknown; studentId?: unknown; balance?: unknown; isDeleted?: unknown; active?: unknown; amount?: unknown; status?: unknown; total?: unknown; amountPaid?: unknown; dueDate?: unknown; paidAt?: unknown; currencyCode?: unknown };
const id = (v: unknown) => String(v ?? "");
export function isSettledFeePayment(payment: { status?: unknown }) {
  return ["paid", "part_paid", "success", "succeeded"].includes(String(payment.status ?? "paid").trim().toLowerCase());
}
function cents(value: unknown) {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n * 100))) throw Error("Invalid recorded fee amount.");
  return Math.round(n * 100);
}
/** Calculate after removing one payment, retaining any legacy/imported paid balance.
 * Never alter the billed total, and never convert currencies. */
export function paymentDeletionPlan(invoice: Row, target: Row, payments: readonly Row[], now = new Date()) {
  if (id(target.invoiceId) !== id(invoice.id) || !id(target.id)) throw Error("Payment does not belong to this invoice.");
  const related = payments.filter(p => id(p.invoiceId) === id(invoice.id) && p.isDeleted!==true && p.active!==false && isSettledFeePayment(p));
  if (related.some(p => invoice.studentId && p.studentId && id(p.studentId)!==id(invoice.studentId))) throw Error("A receipt belongs to a different student.");
  if (related.some(p => p.currencyCode && invoice.currencyCode && id(p.currencyCode).trim().toUpperCase() !== id(invoice.currencyCode).trim().toUpperCase())) throw Error("Payment currency differs from the invoice.");
  if (!isSettledFeePayment(target)) return null;
  const previousRows = related.reduce((sum, p) => sum + cents(p.amount), 0);
  const remainingRows = related.filter(p => id(p.id) !== id(target.id)).reduce((sum,p) => sum + cents(p.amount), 0);
  const total = cents(invoice.total);
  const recorded = invoice.amountPaid != null ? cents(invoice.amountPaid) :
    invoice.balance != null ? Math.max(0,total-cents(invoice.balance)) : 0;
  const paid = Math.max(remainingRows, Math.max(0, Math.max(recorded, previousRows) - cents(target.amount)));
  const cancelled = isCancelledInvoice(invoice);
  const fullyPaid = paid >= total && total > 0;
  const overdue = invoice.dueDate && Number.isFinite(Date.parse(String(invoice.dueDate))) && Date.parse(String(invoice.dueDate)) < now.getTime();
  return {
    amountPaid: paid / 100,
    balance: cancelled ? 0 : Math.max(0, total - paid) / 100,
    status: cancelled ? String(invoice.status) : fullyPaid ? "paid" : paid > 0 ? "part_paid" : overdue ? "overdue" : "issued",
    paidAt: fullyPaid ? invoice.paidAt || now.toISOString() : null,
  };
}
