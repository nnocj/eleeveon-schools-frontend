"use client";

import type {
  ReactNode,
} from "react";
import { isRestrictedPlatformRole,getPortalPathByRole } from "./lib/auth/roleRedirect";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { APP_DB_NAME, resolveRuntimeDatabaseName } from "./lib/db/db-version";

import AppUpdateManager from "./components/AppUpdateManager";
import DatabaseBootstrap from "./components/DatabaseBootstrap";
import LocalAppearanceRuntime from "./components/LocalAppearanceRuntime";
import PortalAppearanceRuntime from "./components/PortalAppearanceRuntime";
import SyncBootstrap from "./components/SyncBootstrap";
import WindowChromeRuntime from "./components/window/WindowChromeRuntime";
import WindowTitleBar from "./components/window/WindowTitleBar";

import {
  SubscriptionBootstrap,
} from "./components/subscription/SubscriptionBootstrap";

import {
  AccountProvider,
  useAccount,
} from "./context/account-context";

import {
  ActiveBranchProvider,
} from "./context/active-branch-context";

import {
  ActiveMembershipProvider,
  useActiveMembership,
} from "./context/active-membership-context";

import {
  RealtimeProvider,IndependentRealtimeProvider,
} from "./context/realtime-context";

import {
  SettingsProvider,
} from "./context/settings-context";

import {
  SyncBootstrapProvider,
} from "./context/sync-bootstrap-context";

import {
  SyncProvider,
} from "./context/sync-context";

import {
  ThemeProvider,
} from "./context/theme-context";

import {
  useDatabase,
} from "./context/database-context";

import {
  WindowChromeProvider,
} from "./context/window-chrome-context";

function SubscriptionAccessRuntime({
  children,
}: {
  children: ReactNode;
}) {
  const accountContext =
    useAccount();

  const membershipContext =
    useActiveMembership();

  const accountId =
    accountContext.account?.id ??
    accountContext.accountId ??
    membershipContext
      .activeMembership
      ?.accountId ??
    null;

  const authenticated =
    Boolean(
      accountId &&
      membershipContext
        .activeMembership,
    );

  if(isRestrictedPlatformRole(accountContext.user?.role))return <>{children}</>;

  return (
    <SubscriptionBootstrap
      accountId={accountId}
      authenticated={authenticated}
    >
      {children}
    </SubscriptionBootstrap>
  );
}

function DatabaseReadyRuntime() {
  const database =
    useDatabase();
  const {user}=useAccount();

  if (isRestrictedPlatformRole(user?.role)||!database.ready) {
    return null;
  }

  return (
    <>
      <AppUpdateManager />
      <SyncBootstrap />
    </>
  );
}

function RoleAwareRealtime({children}:{children:ReactNode}){
 const {user}=useAccount();
 return isRestrictedPlatformRole(user?.role)?<IndependentRealtimeProvider>{children}</IndependentRealtimeProvider>:<RealtimeProvider>{children}</RealtimeProvider>;
}
function RestrictedRouteBoundary({children}:{children:ReactNode}){
 const {user,authenticated}=useAccount();const pathname=usePathname();
 const allowed=!isRestrictedPlatformRole(user?.role)||pathname===getPortalPathByRole(user?.role)||pathname==="/"||pathname==="/login"||pathname==="/select-role";
 useEffect(()=>{if(authenticated&&!allowed)window.location.replace(getPortalPathByRole(user?.role));},[authenticated,allowed,user?.role]);
 return allowed?<>{children}</>:<main className="p-6">Opening your assigned workspace…</main>;
}
function CloudProviders({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <DatabaseBootstrap>
      <AccountProvider>
        <SettingsProvider>
          <ActiveBranchProvider>
            <ActiveMembershipProvider>
              <WindowChromeProvider>
                <SubscriptionAccessRuntime>
                  <ThemeProvider>
                    <PortalAppearanceRuntime>
                      <LocalAppearanceRuntime>
                        <WindowChromeRuntime />
                        <WindowTitleBar />

                        <RoleAwareRealtime>
                          <SyncBootstrapProvider>
                            <SyncProvider>
                              <DatabaseReadyRuntime />
                              <RestrictedRouteBoundary>{children}</RestrictedRouteBoundary>
                            </SyncProvider>
                          </SyncBootstrapProvider>
                        </RoleAwareRealtime>
                      </LocalAppearanceRuntime>
                    </PortalAppearanceRuntime>
                  </ThemeProvider>
                </SubscriptionAccessRuntime>
              </WindowChromeProvider>
            </ActiveMembershipProvider>
          </ActiveBranchProvider>
        </SettingsProvider>
      </AccountProvider>
    </DatabaseBootstrap>
  );
}


// Independent builds never mount Cloud AccountProvider, SubscriptionBootstrap,
// RealtimeProvider, SyncBootstrap, or the cloud update manager.

import IndependentRuntimeShell from './components/independent/IndependentRuntimeShell';

export default function Providers({children}:{children: ReactNode}) {
  const pathname=usePathname();
  const independent=Boolean(pathname?.startsWith("/independent/workspace"));
  const dbMismatch=APP_DB_NAME !== resolveRuntimeDatabaseName();
  useEffect(()=>{if(dbMismatch)window.location.reload();},[dbMismatch]);
  if(dbMismatch)return <main className="p-6">Switching school workspace…</main>;
  if (independent) return <IndependentRuntimeShell>{children}</IndependentRuntimeShell>;
  return <CloudProviders>{children}</CloudProviders>;
}
