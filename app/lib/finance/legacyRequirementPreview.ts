/** Read-only preview of the existing TermFeesRequirements invoice encoding.
 * No conversion, delete, invoice recalculation or receipt write happens here.
 * Caller supplies rows already read for the authenticated branch. */
export const LEGACY_REQUIREMENT_MARKER = 'ELEEVEON_REQUIREMENT_V1:';
export type Scope = { accountId: string; schoolId: string; branchId: string };
export type LegacyInvoice = Scope & { id: string; studentId: string; classId?: string; academicPeriodId?: string; isDeleted?: boolean };
export type LegacyInvoiceItem = Scope & { id: string; invoiceId: string; name: string; description?: string; quantity?: number; amount: number; unitAmount?: number; isDeleted?: boolean };
export interface LegacyReceiptPreview { sourceEventIndex: number; quantity: number; receivedAt: number; note?: string }
export interface LegacyRequirementPreview {
  legacyInvoiceItemId: string; invoiceId: string; studentId: string; classId: string;
  academicPeriodId: string; name: string; unit: string; sourceKey: string; required: boolean;
  quantity: number; received: number; outstanding: number; instructions?: string; receipts: LegacyReceiptPreview[];
}
export interface LegacyPreviewIssue { legacyInvoiceItemId: string; reason: string }
const isText = (v: unknown): v is string => typeof v === 'string' && !!v.trim();
const sameScope = (row: Scope, scope: Scope) => row.accountId === scope.accountId && row.schoolId === scope.schoolId && row.branchId === scope.branchId;
const whole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const record = (v: unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function previewLegacyRequirements(scope: Scope, invoices: readonly LegacyInvoice[], items: readonly LegacyInvoiceItem[]) {
  if (![scope.accountId,scope.schoolId,scope.branchId].every(isText)) throw Error('Verified branch scope is required');
  const invoiceById = new Map<string,LegacyInvoice>();
  const duplicateInvoices = new Set<string>();
  for (const invoice of invoices) {
    if (!sameScope(invoice,scope) || invoice.isDeleted) continue;
    if (invoiceById.has(invoice.id)) duplicateInvoices.add(invoice.id);
    invoiceById.set(invoice.id,invoice);
  }
  const candidates = items.filter(item => sameScope(item,scope) && !item.isDeleted && typeof item.description === 'string' && item.description.startsWith(LEGACY_REQUIREMENT_MARKER));
  const idCounts = new Map<string,number>();
  for(const item of candidates) idCounts.set(item.id,(idCounts.get(item.id)??0)+1);
  const requirements: LegacyRequirementPreview[] = [], issues: LegacyPreviewIssue[] = [];
  for (const item of candidates) {
    try {
      if (!isText(item.id) || idCounts.get(item.id)!==1) throw Error('Missing or duplicate invoice item identity');
      const invoice = invoiceById.get(item.invoiceId);
      if (!invoice || duplicateInvoices.has(item.invoiceId) || !isText(invoice.studentId) || !isText(invoice.classId) || !isText(invoice.academicPeriodId)) throw Error('Invoice or academic scope requires reconciliation');
      if (item.amount !== 0 || (item.unitAmount !== undefined && item.unitAmount !== 0)) throw Error('Non-zero monetary amount; do not convert');
      if (!isText(item.name) || !whole(item.quantity) || item.quantity <= 0) throw Error('Invalid requirement name or quantity');
      const state:unknown = JSON.parse(item.description!.slice(LEGACY_REQUIREMENT_MARKER.length));
      if (!record(state) || !isText(state.sourceKey) || !whole(state.received) || state.received<0 || state.received>item.quantity || !Array.isArray(state.events)) throw Error('Invalid legacy receipt state');
      if (state.unit !== undefined && typeof state.unit !== 'string' || state.required !== undefined && typeof state.required !== 'boolean' || state.instructions !== undefined && typeof state.instructions !== 'string') throw Error('Invalid requirement metadata');
      const receipts: LegacyReceiptPreview[] = [];
      let sum=0;
      for (const [index,event] of state.events.entries()) {
        if (!record(event) || !whole(event.quantity) || event.quantity<=0 || !isText(event.at) || !Number.isFinite(Date.parse(event.at)) || event.note!==undefined && typeof event.note!=='string') throw Error('Invalid receipt history');
        sum+=event.quantity;
        if (!Number.isSafeInteger(sum)) throw Error('Receipt total exceeds safe integer range');
        receipts.push({sourceEventIndex:index,quantity:event.quantity,receivedAt:Date.parse(event.at),...(event.note!==undefined?{note:event.note}:{})});
      }
      if(sum!==state.received) throw Error('Stored received quantity differs from receipt history');
      requirements.push({legacyInvoiceItemId:item.id,invoiceId:invoice.id,studentId:invoice.studentId,classId:invoice.classId,academicPeriodId:invoice.academicPeriodId,name:item.name,unit:isText(state.unit)?state.unit.trim():'pcs',sourceKey:state.sourceKey,required:state.required!==false,quantity:item.quantity,received:state.received,outstanding:item.quantity-state.received,...(isText(state.instructions)?{instructions:state.instructions}:{}),receipts});
    } catch(error) { issues.push({legacyInvoiceItemId:item.id,reason:error instanceof Error?error.message:'Invalid legacy record'}); }
  }
  return { requirements, issues, candidateCount:candidates.length, readyForReview:issues.length===0 };
}
