'use client';
import React,{useEffect,useState} from 'react';
import {APP_DB_NAME} from '../../lib/db/db-version';
import {staffRecoveryEnabled,staffDatabaseMatches} from '../../lib/independent/staffRecoveryScope';
import dynamic from 'next/dynamic';
import OwnerProposalMaintenance from './OwnerProposalMaintenance';
import StaffSyncReadiness from './StaffSyncReadiness';
import AutomaticBackupRuntime from './AutomaticBackupRuntime';
import DatabaseBootstrap from '../DatabaseBootstrap';
import {VerifiedIndependentAccountProvider} from '../../context/account-context';
import {SettingsProvider} from '../../context/settings-context';
import {ActiveBranchProvider} from '../../context/active-branch-context';
import {VerifiedIndependentMembershipProvider} from '../../context/active-membership-context';
import {WindowChromeProvider} from '../../context/window-chrome-context';
import {ThemeProvider} from '../../context/theme-context';
import PortalAppearanceRuntime from '../PortalAppearanceRuntime';
import LocalAppearanceRuntime from '../LocalAppearanceRuntime';
import {IndependentRealtimeProvider} from '../../context/realtime-context';
import {SyncBootstrapProvider,useSyncBootstrap} from '../../context/sync-bootstrap-context';
import {SyncProvider} from '../../context/sync-context';
import {SubscriptionProvider} from '../../context/subscription-context';
import type {VerifiedIndependentIdentity} from '../../lib/auth/independentVerifiedIdentity';
import type {OfflineLicenseClaims} from '../../lib/independent/offlineLicense';
import { IndependentPortalIdentityProvider } from '../../lib/independent/independentPortalContext';

const OwnerPortal=dynamic(()=>import('../../owner/page'),{ssr:false});
const BranchPortal=dynamic(()=>import('../../branch-admin/page'),{ssr:false});
const TeacherPortal=dynamic(()=>import('../../teacher/page'),{ssr:false});
function OfflineStatus(){const {markSyncOffline}=useSyncBootstrap();useEffect(()=>{markSyncOffline();},[markSyncOffline]);return null;}
/** No local credential or LocalSession. Online-only operations still need API authorization.
 * Existing school database is opened by DatabaseBootstrap; no migrations or deletion here.
 */
export default function IndependentOriginalPortalHost({identity,license,onLogout}:{identity:VerifiedIndependentIdentity;license:OfflineLicenseClaims;onLogout:()=>void}){
 const membership=identity.membership;
 // A conditional certificate must not keep a mounted offline portal open indefinitely.
 const deadline=Math.min(license.expiresAt===null?Infinity:license.expiresAt*1000,identity.grant.expiresAt?Date.parse(identity.grant.expiresAt):Infinity);
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{if(!Number.isFinite(deadline))return;const update=()=>setNow(Date.now());update();const id=window.setInterval(update,1000);window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);return()=>{window.clearInterval(id);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};},[deadline]);
 if(!Number.isFinite(deadline)&&deadline!==Infinity||now>=deadline)return <main role="alert" className="p-6"><h1>Offline authorization expired</h1><p>Your local school records are preserved. Reconnect and renew access.</p><a href="/commercial/flex" className="underline">Manage Flex purchase</a><p><a href="/login" className="underline">Sign in</a></p></main>;

 // Renewable sessions require a dedicated data-access boundary; never enter the legacy host.
 if(license.acquisition==='independent_subscription'||identity.grant.renewable)return <main role="alert">Renewable workspace data access is not yet enabled.</main>;
 if(identity.accountId!==license.accountId||identity.edition!==license.edition)return <main role="alert">Independent identity and licence do not match.</main>;
 if(staffRecoveryEnabled(identity.accountId)&&(['teacher','branch_admin'].includes(membership.role)?!staffDatabaseMatches(APP_DB_NAME,membership):APP_DB_NAME.includes('_staff_recovery_v1_')))return <main role="alert" className="p-6"><p>Selected local database does not match the verified membership. No records have been changed.</p><a href="/login" className="underline">Sign in again</a></main>;
 if(identity.edition==='independent_essentials'&&membership.role==='teacher')return <main role="alert">Teacher portal is unavailable on Independent Essentials.</main>;
 return <IndependentPortalIdentityProvider value={{verified:identity,license}}><DatabaseBootstrap>
  <VerifiedIndependentAccountProvider identity={identity} onLogout={onLogout}>
   <SettingsProvider><ActiveBranchProvider>
    <VerifiedIndependentMembershipProvider membership={membership}>
     <WindowChromeProvider>
      <SubscriptionProvider accountId={identity.accountId} authenticated={true} autoRefresh={false}>
       <ThemeProvider><PortalAppearanceRuntime><LocalAppearanceRuntime>
        <IndependentRealtimeProvider><SyncBootstrapProvider><SyncProvider>
         <OfflineStatus/>
         {membership.role==='super_admin'?<OwnerProposalMaintenance key={identity.accountId+':'+membership.id} accountId={identity.accountId} installationId={identity.grant.installationId??''}><AutomaticBackupRuntime accountId={identity.accountId} databaseName={APP_DB_NAME} installationId={identity.grant.installationId??''}><OwnerPortal/></AutomaticBackupRuntime></OwnerProposalMaintenance>:membership.role==='branch_admin'?<><StaffSyncReadiness identity={identity}/><BranchPortal/></>:membership.role==='teacher'?<><StaffSyncReadiness identity={identity}/><TeacherPortal/></>:<main role="alert">This Independent workspace role is not supported by this portal.</main>}
        </SyncProvider></SyncBootstrapProvider></IndependentRealtimeProvider>
       </LocalAppearanceRuntime></PortalAppearanceRuntime></ThemeProvider>
      </SubscriptionProvider>
     </WindowChromeProvider>
    </VerifiedIndependentMembershipProvider>
   </ActiveBranchProvider></SettingsProvider>
  </VerifiedIndependentAccountProvider>
 </DatabaseBootstrap></IndependentPortalIdentityProvider>;
}
