import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
// Resolve the usual Next.js extensionless TypeScript imports in the Node test runner.
registerHooks({ resolve(specifier, context, next) {
  if (specifier === "../sync/syncUtils") return next(new URL("./fixtures/mockSync.mjs", import.meta.url).href, context);
  if (specifier.startsWith(".") && context.parentURL && !specifier.endsWith(".ts")) {
    const target = new URL(specifier + ".ts", context.parentURL);
    if (existsSync(fileURLToPath(target))) return next(target.href, context);
    const fixture = new URL("./fixtures/" + specifier.split("/").at(-1) + ".ts", import.meta.url);
    if (existsSync(fileURLToPath(fixture))) return next(fixture.href, context);
  }
  return next(specifier, context);
}});
const { invoiceCancellationReason, isCancelledInvoice } = await import("../frontend/app/lib/finance/issuedNoticeCancellation.ts");
const { paymentDeletionPlan } = await import("../frontend/app/lib/finance/paymentDeletionPlan.ts");
const invoice = { id:"i", invoiceNumber:"EFE-TERM-1", status:"issued", amountPaid:0, total:100, currencyCode:"GHS" };
const row = { invoiceId:"i", feeStructureId:"f", quantity:3 };
const desc = (received, events) => "ELEEVEON_REQUIREMENT_V1:"+JSON.stringify({sourceKey:"a",unit:"pcs",required:true,received,events});
const pay = (id, amount, status="paid") => ({id,invoiceId:"i",amount,status,currencyCode:"GHS"});
test("unpaid issued notice may be cancelled including zero-receipt requirements",()=>assert.equal(invoiceCancellationReason(invoice,[{...row,description:desc(0,[])}],[],true),null));
test("paid and locked invoices remain protected until payment records are removed",()=>{
 for(const patch of [{status:"paid"},{status:"part_paid"},{amountPaid:1},{paidAt:"2026-12-17"},{locked:true}]) assert.ok(invoiceCancellationReason({...invoice,...patch},[],[],true));
});
test("pending and reversed payment history is protected",()=>{
 for(const status of ["paid","pending","reversed","refunded"]) assert.ok(invoiceCancellationReason(invoice,[],[pay("p",5,status)],true));
});
test("received or invalid physical item history is protected",()=>{
 assert.ok(invoiceCancellationReason(invoice,[{...row,description:desc(1,[{quantity:1,at:"2026-12-17"}])}],[],true));
 assert.ok(invoiceCancellationReason(invoice,[{...row,description:desc(2,[])}],[],true));
});
test("other fee invoice and mixed sources are not deleted by term notices",()=>{
 assert.ok(invoiceCancellationReason({...invoice,invoiceNumber:"INV-1"},[],[],true));
 assert.ok(invoiceCancellationReason(invoice,[row,{...row,feeStructureId:"other"}],[],true));
});
test("previous cancellation is not a new cancellation",()=>{
 assert.ok(isCancelledInvoice({status:"void"}));assert.ok(isCancelledInvoice({status:"cancelled"}));
 assert.ok(invoiceCancellationReason({...invoice,status:"cancelled"},[],[],true));
});
test("delete one payment recalculates balance without deleting others",()=>{
 const p=pay("p",40), q=pay("q",60);
 const result=paymentDeletionPlan({...invoice,status:"paid",amountPaid:100},p,[p,q]);
 assert.equal(result.amountPaid,60);assert.equal(result.balance,40);assert.equal(result.status,"part_paid");assert.equal(result.paidAt,null);
});
test("delete last payment makes unpaid invoice eligible for cancellation",()=>{
 const p=pay("p",100);const result=paymentDeletionPlan({...invoice,status:"paid",amountPaid:100,paidAt:"2026-12-17"},p,[p]);
 assert.equal(result.amountPaid,0);assert.equal(result.balance,100);assert.equal(result.status,"issued");
 assert.equal(invoiceCancellationReason({...invoice,...result},[],[],true),null);
});
test("retain imported paid balance not represented by payment rows",()=>{
 const p=pay("p",20);const result=paymentDeletionPlan({...invoice,amountPaid:60},p,[p]);
 assert.equal(result.amountPaid,40); assert.equal(result.balance,60);
});
test("currency mismatches rejected and cancelled balance never reopens",()=>{
 const p=pay("p",20);assert.throws(()=>paymentDeletionPlan(invoice,p,[{...p,currencyCode:"USD"}]));
 assert.equal(paymentDeletionPlan({...invoice,status:"cancelled",amountPaid:20},p,[p]).balance,0);
});
test("pending or failed payment deletion does not change invoice money",()=>assert.equal(paymentDeletionPlan(invoice,pay("p",20,"pending"),[]),null));

const { state } = await import("./fixtures/mockSync.mjs");
const { deleteFeePayment } = await import("../frontend/app/lib/finance/deleteFeePayment.ts");
const scope={accountId:"a",schoolId:"s",branchId:"b"};
function reset(){
 state.studentFeeInvoices=[{...invoice,...scope,studentId:"student",status:"paid",amountPaid:100,balance:0,paidAt:"2026-12-17",version:1,updatedAt:1}];
 state.studentFeePayments=[{...pay("p",40),...scope,studentId:"student",version:1,updatedAt:1},{...pay("q",60),...scope,studentId:"student",version:1,updatedAt:1}];
 state.failDelete=false;
}
test("workflow soft-deletes only selected payment and updates invoice",async()=>{
 reset();await deleteFeePayment(scope,"p");
 assert.equal(state.studentFeePayments[0].isDeleted,true);assert.ok(!state.studentFeePayments[1].isDeleted);
 assert.equal(state.studentFeeInvoices[0].amountPaid,60);assert.equal(state.studentFeeInvoices[0].balance,40);
});
test("workflow compensates when deletion fails and keeps original money",async()=>{
 reset();state.failDelete=true;await assert.rejects(deleteFeePayment(scope,"p"),/Delete failed/);
 assert.equal(state.studentFeeInvoices[0].amountPaid,100);assert.equal(state.studentFeeInvoices[0].balance,0);
 assert.equal(state.studentFeeInvoices[0].status,"paid");assert.ok(!state.studentFeePayments[0].isDeleted);
});
test("workflow rejects a payment from another branch",async()=>{
 reset();state.studentFeePayments[0].branchId="foreign";await assert.rejects(deleteFeePayment(scope,"p"),/no longer available/);
 assert.equal(state.studentFeeInvoices[0].amountPaid,100);assert.ok(!state.studentFeePayments[0].isDeleted);
});
test("workflow removes standalone records without modifying an invoice",async()=>{
 reset();delete state.studentFeePayments[0].invoiceId;await deleteFeePayment(scope,"p");
 assert.equal(state.studentFeeInvoices[0].amountPaid,100);assert.equal(state.studentFeePayments[0].isDeleted,true);
});
