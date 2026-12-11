'use client';
import {useEffect,useState,useRef} from 'react';
import {apiClient,getAuthToken} from '../../lib/api/apiClient';
import {commercialCheckoutPath,parseCommercialSelection,safePaystackUrl,type QuoteRequest} from '../../lib/commercial/publicCatalogue';

type Order={id:string;status:string;amountDue:number;currency:string;billingCycle:string;toPlanId:string;quoteExpiresAt:string;calculation?:{students?:number|null;version?:string}};
type Recovery={status:string;applied:boolean;paymentStatus:string|null;authorizationUrl?:string|null;requiresManualReview?:boolean};
const base='/billing/subscription-quotes/';
const money=(n:number)=>new Intl.NumberFormat('en-GH',{style:'currency',currency:'GHS'}).format(n);
export default function CommercialSubscriptionCheckout(){
 const [ready,setReady]=useState(false),[signedIn,setSignedIn]=useState(false),[selection,setSelection]=useState<QuoteRequest|null>(null),[order,setOrder]=useState<Order|null>(null),[recovery,setRecovery]=useState<Recovery|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false),[email,setEmail]=useState(''),[method,setMethod]=useState<'momo'|'card'|'bank'>('momo');
 const inFlight=useRef(false);
 const run=async(fn:()=>Promise<void>)=>{if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Unable to complete request.');}finally{inFlight.current=false;setBusy(false);}};
 const recover=async(o:Order)=>{const r=await apiClient<Recovery>(`${base}${encodeURIComponent(o.id)}/recover`);setRecovery(r);};
 const load=async()=>{const s=await apiClient<{order:Order|null}>('/billing/commercial/subscription-status');setOrder(s.order);setRecovery(null);setLoaded(true);if(s.order&&s.order.status!=='quoted')await recover(s.order);};
 useEffect(()=>{const q=parseCommercialSelection(new URLSearchParams(window.location.search).get('configuration'));setSelection(q?.acquisition==='subscription'?q:null);const signed=Boolean(getAuthToken());setSignedIn(signed);setReady(true);if(signed)void run(load);},[]);
 const create=()=>void run(async()=>{if(!selection)return;const o=await apiClient<Order>('/billing/commercial/subscription-quote',{method:'POST',body:selection});setOrder(o);setRecovery(null);});
 const pay=()=>void run(async()=>{if(!order||!email.trim())return;try{sessionStorage.setItem('eleeveon_owner_student_checkout_quote',order.id);}catch{};try{const r=await apiClient<{authorizationUrl?:string}>(`${base}${encodeURIComponent(order.id)}/pay`,{method:'POST',body:{paymentMethod:method,provider:'paystack',payerEmail:email.trim()}});const url=safePaystackUrl(r.authorizationUrl);if(!url)throw Error('Checkout was saved but the payment link is unavailable. Recover the existing transaction.');window.location.assign(url);}catch(e){try{await load();}catch{}throw e;}});
 const cancel=()=>void run(async()=>{if(!order)return;await apiClient(`${base}${encodeURIComponent(order.id)}/cancel`,{method:'POST'});await load();});
 const reconcile=()=>void run(async()=>{if(!order)return;await apiClient(`${base}${encodeURIComponent(order.id)}/reconcile`,{method:'POST'});await recover(order);});
 const intent=selection?JSON.stringify(selection):'recover';
 const status=recovery?.status??order?.status;
 const resume=safePaystackUrl(recovery?.authorizationUrl);
 const button='rounded-xl bg-[var(--primary-color,#2563eb)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50';
 return <main className="mx-auto max-w-2xl space-y-5 p-5 sm:p-10"><h1 className="text-2xl font-semibold">Eleeveon Schools subscription checkout</h1><p className="text-sm">Pay for a new Cloud subscription or renew an ended period. Only verified payment activates access. Existing paid periods are not replaced.</p>
 {!ready?<p>Preparing checkout…</p>:!signedIn?<div className="space-y-3"><p>Sign in as the account Owner, or register a new school account.</p><a className="block underline" href={`/login?commercialCheckout=${encodeURIComponent(intent)}`}>Sign in</a>{selection&&<a className="block underline" href={`/register?commercialCheckout=${encodeURIComponent(intent)}`}>Register a school account</a>}</div>:<>
 {error&&<p role="alert" className="rounded-xl border border-amber-500 p-3 text-sm">{error} If a payment may already have been made, recover it before trying again. <a className="underline" href={`/login?commercialCheckout=${encodeURIComponent(intent)}`}>Sign in again</a>.</p>}
 <button type="button" disabled={busy} className="underline disabled:opacity-50" onClick={()=>void run(load)}>Check existing checkout</button>
 {busy&&<p role="status">Contacting Eleeveon Services…</p>}
 {!order&&loaded&&!busy&&<div className="space-y-3">{selection?<><p>Selected capacity: {selection.students??'Unlimited'} · {selection.period}</p><button className={button} onClick={create}>Create current payable quotation</button></>:<p>No unresolved configured checkout was found. Choose a published configuration on the website to purchase or renew.</p>}</div>}
 {order&&<section className="space-y-3 rounded-2xl border p-5"><p className="text-xs break-all">Quotation: {order.id}</p><p className="text-2xl font-semibold">{money(order.amountDue)} / {order.billingCycle}</p><p>Student allowance: {order.calculation?.students===null?'Unlimited':order.calculation?.students??'See quotation'}</p><p role="status">{status}</p>
 {status==='quoted'&&<><p className="text-sm">Valid until {new Date(order.quoteExpiresAt).toLocaleString()}. This is the server-calculated amount.</p><label className="block text-sm">Payer email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 block w-full rounded-lg border p-2 bg-transparent"/></label><label className="block text-sm">Payment method<select className="mt-1 block w-full rounded-lg border p-2 bg-transparent" value={method} onChange={e=>setMethod(e.target.value as typeof method)}><option value="momo">Mobile Money</option><option value="card">Card</option><option value="bank">Bank</option></select></label><button className={button} disabled={busy||!email.includes('@')} onClick={pay}>Pay securely with Paystack</button><button className="ml-3 underline" disabled={busy} onClick={cancel}>Cancel unpaid quotation</button></>}
 {status==='applied'&&recovery?.applied&&<p className="font-semibold">Payment confirmed and subscription applied. Open your Owner portal to check current access.</p>}
 {status!=='quoted'&&status!=='applied'&&<><p className="text-sm">Do not pay again. Recover or reconcile the existing transaction.</p>{resume&&<a className="block underline" href={resume}>Resume existing Paystack checkout</a>}<button className={button} disabled={busy} onClick={reconcile}>Verify existing payment</button>{recovery?.paymentStatus==='failed'&&<button className="ml-3 underline" disabled={busy} onClick={cancel}>Cancel confirmed failed checkout</button>}</>}
 </section>}
 </>}
 <nav className="flex flex-wrap gap-4 text-sm"><a className="underline" href="/">Return to purchase configurations</a><a className="underline" href="/owner">Open Owner portal</a>{selection&&<a className="underline" href={commercialCheckoutPath()}>Recover without changing configuration</a>}</nav></main>;
}
