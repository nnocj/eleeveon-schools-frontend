/** Shared display-only currency configuration. No conversion or exchange rates. */
export const FINANCE_CURRENCIES = [
  { code: "GHS", name: "Ghanaian Cedi", symbol: "GH₵" },
  { code: "NGN", name: "Nigerian Naira", symbol: "₦" },
  { code: "USD", name: "US Dollar", symbol: "US$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "XOF", name: "West African CFA Franc", symbol: "CFA" },
  { code: "GMD", name: "Gambian Dalasi", symbol: "D" },
  { code: "SLE", name: "Sierra Leonean Leone", symbol: "Le" },
  { code: "LRD", name: "Liberian Dollar", symbol: "L$" },
  { code: "GNF", name: "Guinean Franc", symbol: "FG" },
  { code: "CVE", name: "Cape Verdean Escudo", symbol: "Esc" },
  { code: "MRU", name: "Mauritanian Ouguiya", symbol: "UM" },
  { code: "XAF", name: "Central African CFA Franc", symbol: "FCFA" },
  { code: "KES", name: "Kenyan Shilling", symbol: "KSh" },
  { code: "ZAR", name: "South African Rand", symbol: "R" },
] as const;

export function getFinanceCurrency(code?: string | null) {
  const normalized = (code || "GHS").toUpperCase().trim();
  return FINANCE_CURRENCIES.find((item) => item.code === normalized) ||
    { code: normalized || "GHS", name: normalized || "Ghanaian Cedi", symbol: normalized || "GH₵" };
}

export function formatFinanceMoney(value: unknown, code = "GHS") {
  const amount = Number(value);
  const safe = Number.isFinite(amount) ? amount : 0;
  const currency = getFinanceCurrency(code);
  return `${currency.symbol} ${new Intl.NumberFormat("en", {
    minimumFractionDigits: ["XOF","XAF","GNF"].includes(currency.code) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe)}`;
}


type DefaultCurrencyRow={currencyCode?:string;active?:boolean;isDeleted?:boolean;updatedAt?:number;defaultForFees?:boolean;defaultForIncomeExpense?:boolean};
/** Newly selected preferences win if two local devices temporarily retain
 * different defaults. A record's own currency always takes precedence. */
export function preferredFinanceCurrency(rows:readonly DefaultCurrencyRow[],kind:"fees"|"incomeExpense",fallback="GHS"){
 const field=kind==="fees"?"defaultForFees":"defaultForIncomeExpense";
 const active=rows.filter(row=>row.active!==false&&row.isDeleted!==true&&!!row.currencyCode);
 const defaults=active.filter(row=>row[field]).sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0));
 return (defaults[0]?.currencyCode||active[0]?.currencyCode||fallback).toUpperCase();
}
