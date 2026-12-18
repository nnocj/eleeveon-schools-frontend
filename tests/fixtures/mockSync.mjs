export const state = {studentFeePayments:[], studentFeeInvoices:[], failDelete:false};
export async function listActiveLocal(table) {return state[table].filter(row=>!row.isDeleted).map(row=>({...row}));}
export async function updateLocal(table,id,patch,expected) {
 const row=state[table].find(r=>r.id===id);
 if(!row||Object.entries(expected).some(([k,v])=>row[k]!==v))throw Error("Conflict");
 Object.assign(row,patch,{version:row.version+1,updatedAt:row.updatedAt+1});
 return {...row};
}
export async function softDeleteLocal(table,id,expected) {
 if(state.failDelete)throw Error("Delete failed");
 return updateLocal(table,id,{isDeleted:true},expected);
}
