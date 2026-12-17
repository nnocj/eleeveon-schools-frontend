/** Strict decoding for receipt mutations. The existing permissive display parser
 * is not an authority for writes. Never repair inconsistent history silently. */
import {LEGACY_REQUIREMENT_MARKER} from './legacyRequirementPreview';
export type RequirementReceiptEvent={quantity:number;at:string;note?:string};
export type ReceiptState={sourceKey:string;unit:string;required:boolean;instructions?:string;received:number;events:RequirementReceiptEvent[]};
const whole=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v);
export function readRequirementReceiptHistory(description:string|undefined,quantity:number):ReceiptState {
 if(!whole(quantity)||quantity<=0||!description?.startsWith(LEGACY_REQUIREMENT_MARKER))throw Error('Invalid requirement record');
 const raw=JSON.parse(description.slice(LEGACY_REQUIREMENT_MARKER.length));
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.sourceKey!=='string'||!raw.sourceKey.trim()||!whole(raw.received)||raw.received<0||raw.received>quantity||!Array.isArray(raw.events))throw Error('Invalid receipt history');
 if(raw.unit!==undefined&&typeof raw.unit!=='string'||raw.required!==undefined&&typeof raw.required!=='boolean'||raw.instructions!==undefined&&typeof raw.instructions!=='string')throw Error('Invalid requirement metadata');
 let total=0;
 for(const e of raw.events){if(!e||typeof e!=='object'||!whole(e.quantity)||e.quantity<=0||typeof e.at!=='string'||!Number.isFinite(Date.parse(e.at))||e.note!==undefined&&typeof e.note!=='string')throw Error('Invalid receipt event');total+=e.quantity;if(!whole(total))throw Error('Invalid total');}
 if(total!==raw.received)throw Error('Receipt history needs reconciliation');
 return {...raw,unit:raw.unit?.trim()||'pcs',required:raw.required!==false};
}
export function appendRequirementReceipt(description:string|undefined,quantity:number,count:number,at:string,note?:string):string {
 const state=readRequirementReceiptHistory(description,quantity);
 if(!whole(count)||count<=0||count>quantity-state.received)throw Error(`Enter a whole quantity from 1 to ${quantity-state.received}.`);
 if(!Number.isFinite(Date.parse(at))||note!==undefined&&typeof note!=='string')throw Error('Invalid receipt details');
 return LEGACY_REQUIREMENT_MARKER+JSON.stringify({...state,received:state.received+count,events:[...state.events,{quantity:count,at,...(note?.trim()?{note:note.trim()}:{})}]});
}
/** Exact compare-before-write guard for local receipt edits. */
export function assertExpectedLocalRecord(current:Record<string,unknown>,expected:Readonly<Record<string,unknown>>){
 if(Object.entries(expected).some(([key,value])=>current[key]!==value))throw Error('This record changed while it was being edited. Reload it and try again.');
}
