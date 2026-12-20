'use client';
import {useEffect,useState,type ReactNode} from 'react';
import RenewablePortalPreflight from './RenewablePortalPreflight';
import IndependentOriginalPortalHost from './IndependentOriginalPortalHost';
import IndependentBrowserActivation from './IndependentBrowserActivation';
import {readVerifiedBrowserLicense,independentWorkspaceUrl,listVerifiedBrowserLicenses} from '../../lib/independent/browserLicense';
import type {OfflineLicenseClaims} from '../../lib/independent/offlineLicense';
import {restoreVerifiedIndependentIdentity,type VerifiedIndependentIdentity} from '../../lib/auth/independentVerifiedIdentity';
import {performAtomicLogout} from '../../lib/auth/logout';
import {revalidateIndependentIdentity} from '../../lib/auth/revalidateIndependentIdentity';
import {getSessionGeneration,isSessionGenerationCurrent} from '../../lib/auth/sessionGeneration';
import {getAccountId} from '../../lib/sync/syncConfig';
import {rememberIndependentLaunch} from '../../lib/offline/launchResolver';

/** Independent uses the same central identity, with a signed grant for offline use.
 * No second local password and no implicit owner provisioning.
 */
export default function IndependentRuntimeShell({children}:{children?:ReactNode}) {
 const [license,setLicense]=useState<OfflineLicenseClaims|null>(null);
 const [identity,setIdentity]=useState<VerifiedIndependentIdentity|null>(null);
 const [state,setState]=useState<'loading'|'activate'|'ready'|'signin'|'blocked'|'renewable'>('loading');
 const [error,setError]=useState('');
 useEffect(()=>{
   let alive=true, checking=false;
   let identity:VerifiedIndependentIdentity|null=null;
   const generation=getSessionGeneration();
   const current=()=>alive&&isSessionGenerationCurrent(generation);
   const validate=async()=>{
     if(!identity||checking||!navigator.onLine||!current())return;
     checking=true;
     try{
       const result=await revalidateIndependentIdentity(identity);
       if(!current())return;
       if(result==='revoked'||result==='signin-required'){
         setIdentity(null);setState('signin');
         void performAtomicLogout({redirectTo:'/login'});
       }
     }finally{checking=false;}
   };
   const checkGeneration=()=>{
     if(alive&&(!isSessionGenerationCurrent(generation)||(identity&&getAccountId()!==identity.accountId))){
       setIdentity(null);setState('signin');
     }
   };
   (async()=>{try{
     const query=new URLSearchParams(window.location.search);
     if(query.get('renewable')==='1'){if(current())setState('renewable');return;}
     if(query.get('activate')==='1'){if(current())setState('activate');return;}
     const verified=await readVerifiedBrowserLicense();
     if(!current())return;
     if(!verified){setState('activate');return;}
     const restored=await restoreVerifiedIndependentIdentity();
     if(!current())return;
     if(!restored||getAccountId()!==restored.accountId||restored.accountId!==verified.claims.accountId||restored.grant.licenseId!==String(verified.claims.licenseId)){setState('signin');return;}
     identity=restored;
     setLicense(verified.claims);setIdentity(restored);setState('ready');
     rememberIndependentLaunch({userId:restored.userId,accountId:restored.accountId,licenseId:restored.grant.licenseId});
     void validate().catch(e=>console.warn('[independent] Background verification unavailable',e));
   }catch(e){if(current()){setError(e instanceof Error?e.message:'Authorization unavailable');setState('blocked');}}})();
   const reconnect=()=>{void validate().catch(e=>console.warn('[independent] Background verification unavailable',e));};
   window.addEventListener('online',reconnect);
   window.addEventListener('storage',checkGeneration);
   const timer=window.setInterval(checkGeneration,1000);
   return()=>{alive=false;window.removeEventListener('online',reconnect);window.removeEventListener('storage',checkGeneration);window.clearInterval(timer);};
 },[]);
 if(state==='renewable')return <RenewablePortalPreflight/>;
 if(state==='loading')return <main className="min-h-dvh grid place-items-center p-6">Verifying Independent authorization…</main>;
 if(state==='blocked')return <main role="alert" className="p-6"><h1 className="text-xl font-semibold">Independent authorization unavailable</h1><p>{error}</p><p>School records have not been modified.</p></main>;
 if(state==='activate')return <IndependentBrowserActivation onActivated={async claims=>{const all=await listVerifiedBrowserLicenses();const found=all.find(x=>x.claims.accountId===claims.accountId && String(x.claims.licenseId)===String(claims.licenseId));if(!found)throw new Error('Activated licence not found');window.location.replace(independentWorkspaceUrl(found.selector));}}/>;
 if(state==='signin')return <main className="mx-auto max-w-lg p-6"><h1 className="text-xl font-semibold">Central sign-in required</h1><p className="my-3">Sign in once with your Eleeveon email and password while online to enroll this installation for offline access. No additional Independent password is required.</p><a className="underline" href="/login">Continue to Eleeveon sign-in</a></main>;
 if(!license||!identity)return null;
 return <IndependentOriginalPortalHost identity={identity} license={license} onLogout={()=>void performAtomicLogout({redirectTo:'/login'})}/>;
}
