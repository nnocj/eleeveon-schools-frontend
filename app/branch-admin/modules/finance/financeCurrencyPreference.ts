import {createLocal,listActiveLocal,updateLocal} from "../../../lib/sync/syncUtils";
import {getFinanceCurrency} from "./financeCurrency";

type BranchScope={accountId:string;schoolId:string;branchId:string};
/** Store defaults in the existing audited, synchronised currency settings
 * table only. Preserve currency codes of all other rows, payroll flags, and
 * every recorded invoice, payment and transaction. */
export async function saveBranchFinanceCurrency(scope:BranchScope,code:string){
 if(!scope.accountId||!scope.schoolId||!scope.branchId||!/^\s*[a-z]{3}\s*$/i.test(code))throw Error("Select a valid branch currency.");
 const rows=await listActiveLocal<any>("schoolCurrencySettings",scope);
 const currency=getFinanceCurrency(code);
 const selected=rows.find(row=>String(row.currencyCode||"").toUpperCase()===currency.code);
 const reason="Branch finance currency preference changed";
 const patch={currencyCode:currency.code,currencyName:currency.name,currencySymbol:currency.symbol,active:true,defaultForFees:true,defaultForIncomeExpense:true,auditReason:reason};
 const expected=(row:any)=>({version:row.version,updatedAt:row.updatedAt,isDeleted:row.isDeleted});
 // Write the new default first: never leave the branch without a default
 // if an individual write fails. Retry is safe and clears any remaining flags.
 const alreadySelected=selected&&selected.defaultForFees&&selected.defaultForIncomeExpense;
 const saved=alreadySelected?selected:selected?await updateLocal("schoolCurrencySettings",String(selected.id),patch,expected(selected)):await createLocal("schoolCurrencySettings",{...scope,...patch});
 if(!saved)throw Error("Currency save was not confirmed on this device.");
 for(const row of rows){
  if(String(row.id)===String(saved.id)||!row.defaultForFees&&!row.defaultForIncomeExpense)continue;
  const changed=await updateLocal("schoolCurrencySettings",String(row.id),{defaultForFees:false,defaultForIncomeExpense:false,auditReason:reason},expected(row));
  if(!changed)throw Error("Could not clear a previous default. Retry this save.");
 }
 return saved;
}
