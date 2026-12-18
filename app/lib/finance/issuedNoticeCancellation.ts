/**
 * Cancellation is an existing invoice status, not a payment deletion.
 * Keep the original invoice amounts, lines and receipts for history.
 */
import { readRequirementReceiptHistory } from "./requirementReceiptHistory";

type Invoice = {
  id?: unknown; status?: unknown; amountPaid?: unknown; paidAt?: unknown;
  locked?: unknown; invoiceNumber?: unknown; isDeleted?: unknown; active?: unknown;
};
type Item = { invoiceId?: unknown; description?: string; quantity?: unknown; feeStructureId?: unknown; isDeleted?: unknown };
type Payment = { invoiceId?: unknown; isDeleted?: unknown };

const string = (value: unknown) => String(value ?? "").trim();
export function isCancelledInvoice(invoice: { status?: unknown } | null | undefined) {
  return ["void", "cancelled"].includes(string(invoice?.status).toLowerCase());
}
export function isTermNoticeInvoice(invoice: Invoice) {
  return string(invoice.invoiceNumber).startsWith("EFE-");
}
/** Return a concise reason to retain a record, or null when cancellation is safe. */
export function invoiceCancellationReason(
  invoice: Invoice, items: readonly Item[], payments: readonly Payment[],
  termNoticeOnly = false,
): string | null {
  if (!string(invoice.id) || invoice.isDeleted === true || invoice.active === false || isCancelledInvoice(invoice)) return "Invoice is no longer active.";
  if (termNoticeOnly && !isTermNoticeInvoice(invoice)) return "Invoice was created outside Term Notices.";
  const status = string(invoice.status).toLowerCase();
  if (!["draft", "issued", "overdue"].includes(status) || invoice.locked || invoice.paidAt ||
      !Number.isFinite(Number(invoice.amountPaid ?? 0)) || Number(invoice.amountPaid ?? 0) !== 0) {
    return "Invoice has payment history or is locked.";
  }
  // Even pending, reversed and refunded payments have history worth retaining.
  if (payments.some(row => string(row.invoiceId) === string(invoice.id) && row.isDeleted !== true)) return "Invoice has payment history.";
  const linkedItems = items.filter(row => string(row.invoiceId) === string(invoice.id) && row.isDeleted !== true);
  if (termNoticeOnly && linkedItems.length && (linkedItems.some(row => !string(row.feeStructureId)) ||
      new Set(linkedItems.map(row => string(row.feeStructureId))).size !== 1)) return "Invoice includes other fee records.";
  for (const item of linkedItems) {
    if (!item.description?.startsWith("ELEEVEON_REQUIREMENT_V1:")) continue;
    try {
      const state = readRequirementReceiptHistory(item.description, Number(item.quantity));
      if (state.received || state.events.length) return "Items have already been received.";
    } catch { return "Item receipt history needs review."; }
  }
  return null;
}
