/** Use the portal's normal local-first writes; no new endpoint or schema.
 * The invoice is adjusted first (the still-present payment remains visible if
 * the second write fails); compensate if the payment deletion did not commit.
 * This does not submit a refund or edit processor transaction records.
 */
import { listActiveLocal, updateLocal, softDeleteLocal, deleteFeePaymentAtomic } from "../sync/syncUtils";
import { paymentDeletionPlan } from "./paymentDeletionPlan";

type Scope = { accountId: string; schoolId: string; branchId: string };
type Row = Record<string, any>;
const sameScope = (row: Row, scope: Scope) =>
  String(row.accountId) === scope.accountId && String(row.schoolId) === scope.schoolId && String(row.branchId) === scope.branchId;
const expected = (row: Row) => ({ accountId: row.accountId, schoolId: row.schoolId, branchId: row.branchId,
  version: row.version, updatedAt: row.updatedAt, isDeleted: row.isDeleted });
export async function deleteFeePayment(scope: Scope, paymentId: string, reason?:string) {
  if(await deleteFeePaymentAtomic(scope,paymentId,reason))return;
  const [payments, invoices] = await Promise.all([
    listActiveLocal<Row>("studentFeePayments"), listActiveLocal<Row>("studentFeeInvoices"),
  ]);
  const payment = payments.find(r => String(r.id) === paymentId && sameScope(r, scope));
  if (!payment) throw Error("Payment is no longer available.");
  const invoice = payment.invoiceId ? invoices.find(r => String(r.id) === String(payment.invoiceId) && sameScope(r, scope)) : undefined;
  if (invoice && String(invoice.studentId) !== String(payment.studentId)) throw Error("Payment belongs to a different student.");
  const plan = invoice ? paymentDeletionPlan(invoice, payment, payments.filter(r => sameScope(r, scope))) : null;
  let updated: Row | undefined;
  if (invoice && plan) {
    updated = await updateLocal("studentFeeInvoices", String(invoice.id), {...plan,auditReason:reason}, expected(invoice));
    if (!updated) throw Error("Unable to update the invoice.");
  }
  try {
    const removed = await softDeleteLocal("studentFeePayments", paymentId, { ...expected(payment), invoiceId: payment.invoiceId, amount: payment.amount, status: payment.status },reason);
    if (!removed) throw Error("Unable to delete payment.");
  } catch (error) {
    // Never blindly roll back a newer invoice update or resurrect a payment.
    if (invoice && updated) {
      const current = (await listActiveLocal<Row>("studentFeePayments")).find(r => String(r.id) === paymentId && sameScope(r, scope));
      if (!current) throw error;
      try {
        await updateLocal("studentFeeInvoices", String(invoice.id), {
          amountPaid: invoice.amountPaid ?? 0, balance: invoice.balance ?? invoice.total,
          status: invoice.status, paidAt: invoice.paidAt ?? null,
        }, expected(updated));
      } catch { throw Error("Payment was kept. The linked invoice needs review."); }
    }
    throw error;
  }
}
