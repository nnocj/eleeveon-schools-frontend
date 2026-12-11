"use client";
import {useEffect,useRef,useState} from 'react';
import {apiRequest,getAuthToken} from '../../lib/platformApi';
import {parseCommercialSelection,quoteMatches,safePaystackUrl,type Quote,type QuoteRequest} from '../../lib/commercial/publicCatalogue';
import {provisionBrowserLicense} from '../../lib/independent/browserLicense';
import {getSessionGeneration,isSessionGenerationCurrent} from '../../lib/auth/sessionGeneration';

type Purchase={paymentId:string;accountId:string;configured:boolean;status:string;amount:number;currency:string;authorizationUrl?:string|null;licenseId?:string|null};
const base='/licenses/independent-checkout';
const money=(n:number)=>new Intl.NumberFormat('en-GH',{style:'currency',currency:'GHS'}).format(n);
const button='rounded-xl bg-[var(--primary-color,#2563eb)] px-4 py-3 text-white font-semibold disabled:opacity-50';
export default function PermanentPurchasePage(){
 const [ready,setReady]=useState(false),[signed,setSigned]=useState(false),[selection,setSelection]=useState<QuoteRequest|null>(null),[quote,setQuote]=useState<Quote|null>(null),[purchase,setPurchase]=useState<Purchase|null>(null),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[email,setEmail]=useState(''),[notice,setNotice]=useState('');
 const ref=useRef(false),generation=useRef(0),paymentId=useRef('');
 function current(){if(!isSessionGenerationCurrent(generation.current))throw Error('Session changed. Sign in again to recover your purchase.');}
 async function run(fn:()=>Promise<void>){if(ref.current)return;ref.current=true;setBusy(true);setError('');setNotice('');try{current();await fn();}catch(e){setError(e instanceof Error?e.message:'Unable to complete request.');}finally{ref.current=false;setBusy(false);}}
 async function load(q:QuoteRequest|null){
  const path=paymentId.current?`${base}/${encodeURIComponent(paymentId.current)}`:`${base}/latest`;
  const p=await apiRequest<Purchase|null>(path,{cache:'no-store'});current();
  setPurchase(p);setLoaded(true);
  if(p){paymentId.current=p.paymentId;return;}
  if(q){const result=await apiRequest<Quote>('/billing/commercial/quote',{method:'POST',body:JSON.stringify(q),cache:'no-store'});current();if(!quoteMatches(result,q)||!result.checkoutEnabled)throw Error('This published quotation is no longer payable. Return to the configurator.');setQuote(result);}
 }
 useEffect(()=>{generation.current=getSessionGeneration();const params=new URLSearchParams(window.location.search);const parsed=parseCommercialSelection(params.get('configuration'));const q=parsed?.acquisition==='outright'?parsed:null;setSelection(q);const id=params.get('paymentId')||'';if(/^[a-zA-Z0-9_-]{1,128}$/.test(id))paymentId.current=id;const authenticated=Boolean(getAuthToken());setSigned(authenticated);setReady(true);if(authenticated)void run(()=>load(q));},[]);
 const start=()=>void run(async()=>{if(!quote||!selection||purchase||!loaded)return;
  try{const p=await apiRequest<Purchase>(`${base}/configured`,{method:'POST',body:JSON.stringify({configuration:selection,payerEmail:email.trim()})});current();paymentId.current=p.paymentId;const url=safePaystackUrl(p.authorizationUrl);if(!url)throw Error('Payment link unavailable. Recover the existing purchase before trying again.');window.location.assign(url);}catch(e){try{current();await load(selection);}catch{}throw e;}
 });
 const verify=()=>void run(async()=>{if(!purchase)return;const p=await apiRequest<Purchase>(`${base}/${encodeURIComponent(purchase.paymentId)}/verify`,{method:'POST'});current();if(p.paymentId!==purchase.paymentId)throw Error('Unexpected payment reference.');await load(selection);setNotice(p.licenseId?'Payment verified. Permanent license issued.':'No permanent license issued yet. Do not pay again; recover the existing transaction.');});
 const activate=()=>void run(async()=>{if(!purchase?.licenseId||!purchase.accountId)return;const record=await provisionBrowserLicense(purchase.accountId,purchase.licenseId);current();if(!record||String(record.claims.licenseId)!==purchase.licenseId||record.claims.expiresAt!==null||record.claims.acquisition!==undefined)throw Error('Browser provisioning did not return the purchased license. Recover the purchase or contact support.');setNotice('Permanent license installed. Sign in again while online to renew your signed offline session. Keep your existing browser storage and school records.');});
 const intent=selection?JSON.stringify(selection):'recover-purchase';const url=safePaystackUrl(purchase?.authorizationUrl);
 return <main className="mx-auto max-w-2xl space-y-5 p-5 sm:p-10"><h1 className="text-2xl font-semibold">Eleeveon Schools permanent purchase</h1><p>Purchase an Independent license and activate it in your browser or installed PWA. No native installer is required.</p>
 {!ready?<p>Preparing purchase…</p>:!signed?<div className="space-y-3"><a className="block underline" href={`/login?commercialCheckout=${encodeURIComponent(intent)}`}>Sign in as account Owner</a>{selection&&<a className="block underline" href={`/register?commercialCheckout=${encodeURIComponent(intent)}`}>Register a new school account</a>}</div>:<>
 {error&&<p role="alert" className="rounded-xl border border-amber-500 p-3">{error} If checkout may have started, recover it before paying again.</p>}{notice&&<p role="status">{notice}</p>}
 <button type="button" disabled={busy} onClick={()=>void run(()=>load(selection))} className="underline">Recover existing purchase</button>{busy&&<p role="status">Contacting Eleeveon Services…</p>}
 {!purchase&&loaded&&quote&&<section className="space-y-3 rounded-xl border p-4"><p className="text-2xl font-semibold">{money(quote.amount)} one-time</p><p>Student capacity: {quote.students??'Unlimited'}</p><p className="text-sm">The server revalidates the published configuration before creating checkout. Existing Cloud record migration is not included.</p><p className="text-sm">If you are converting an eligible Independent trial, sign in to the original school account and select the same package and edition with equal or greater allowances. Do not register again or clear browser storage.</p><label className="block">Payer email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} className="block w-full rounded-lg border p-2 bg-transparent"/></label><button className={button} disabled={busy||!email.includes('@')} onClick={start}>Continue to Paystack</button></section>}
 {purchase&&<section className="space-y-3 rounded-xl border p-4"><p className="text-xs break-all">Purchase reference: {purchase.paymentId}</p><p className="text-2xl font-semibold">{money(purchase.amount)}</p><p>{purchase.licenseId?'Permanent license issued':purchase.status}</p>{!purchase.licenseId&&<>{url&&<a className="block underline" href={url}>Resume existing Paystack checkout</a>}<p>Do not pay again. Verify the existing payment first.</p></>}<button className={button} disabled={busy} onClick={verify}>Verify payment / recover license</button>{purchase.licenseId&&<button className={button} disabled={busy} onClick={activate}>Activate this browser</button>}</section>}
 <a className="block underline" href="/login">Sign in to initialize your workspace after activation</a></>}
 <nav className="flex gap-4 text-sm"><a className="underline" href="/">Return to configurations</a><a className="underline" href="/owner">Owner portal</a></nav></main>;
}
