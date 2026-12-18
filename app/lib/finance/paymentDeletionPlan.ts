import { isCancelledInvoice } from "./issuedNoticeCancellation";

type Row = { id?: unknown; invoiceId?: unknown; amount?: unknown; status?: unknown; total?: unknown; amountPaid?: unknown; dueDate?: unknown; paidAt?: unknown; currencyCode?: unknown };
const id = (v: unknown) => String(v ?? "");
export function isSettledFeePayment(payment: { status?: unknown }) {
  return ["paid", "part_paid", "success", "succeeded"].includes(String(payment.status ?? "paid").toLowerCase());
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
  const related = payments.filter(p => id(p.invoiceId) === id(invoice.id) && isSettledFeePayment(p));
  if (related.some(p => p.currencyCode && invoice.currencyCode && p.currencyCode !== invoice.currencyCode)) throw Error("Payment currency differs from the invoice.");
  if (!isSettledFeePayment(target)) return null;
  const previousRows = related.reduce((sum, p) => sum + cents(p.amount), 0);
  const remainingRows = related.filter(p => id(p.id) !== id(target.id)).reduce((sum,p) => sum + cents(p.amount), 0);
  const paid = Math.max(remainingRows, Math.max(0, Math.max(cents(invoice.amountPaid), previousRows) - cents(target.amount)));
  const total = cents(invoice.total);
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
