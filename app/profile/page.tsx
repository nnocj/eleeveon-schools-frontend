"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import OwnerAccountProfile from "../owner/AccountProfile";
import WorkspaceAppUserProfile from "../components/profile/WorkspaceAppUserProfile";
import { useAccount } from "../context/account-context";
import { useActiveMembership } from "../context/active-membership-context";

function selectedRole(): string {
  if (typeof window === "undefined") return "";
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const value = storage.getItem("eleeveon_open_workspace");
      if (!value) continue;
      const ws = JSON.parse(value);
      return String(ws?.role || ws?.membership?.role || "").trim().toLowerCase();
    } catch {}
  }
  return "";
}

/** Display route only. Backend MUST enforce owner-only Account permissions. */
export default function ProfilePage() {
  const { user, loading } = useAccount();
  const { activeRole } = useActiveMembership();
  const [accountSettings, setAccountSettings] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => { setRole(selectedRole()); }, [user?.id]);
  if (loading || role === null) return <main style={{padding:20}}>Opening profile…</main>;
  // Owner is the sole Account identity. Other selected roles get AppUser-only.
  const isOwnerRole = ["super_admin", "owner", "school_owner"].includes(activeRole || role);
  return <>
    {user?.id && process.env.NEXT_PUBLIC_SCHOOLS_GOOGLE_AUTH_ENABLED === "true" &&
      process.env.NEXT_PUBLIC_SCHOOLS_GOOGLE_LINK_ENABLED === "true" &&
      <div className="mx-auto max-w-5xl px-4 pt-4"><Link href="/profile/sign-in" className="inline-flex rounded-xl border px-4 py-2 text-sm font-semibold">Manage sign-in methods</Link></div>}
    {isOwnerRole && <div className="mx-auto max-w-3xl px-4 pt-3"><button type="button" className="rounded-xl border px-4 py-2 text-sm font-semibold" onClick={() => setAccountSettings(value => !value)}>{accountSettings ? "My personal profile" : "Account settings"}</button></div>}
    {isOwnerRole && accountSettings ? <OwnerAccountProfile /> : <WorkspaceAppUserProfile />}
  </>;
}
