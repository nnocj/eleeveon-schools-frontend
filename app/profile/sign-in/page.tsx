"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "../../context/account-context";
import { apiRequest } from "../../lib/platformApi";
import SchoolsGoogleButton from "../../components/auth/SchoolsGoogleButton";

type LinkStatus = { userId: string; linked: boolean; linkedAt: string | null };
const enabled = process.env.NEXT_PUBLIC_SCHOOLS_GOOGLE_AUTH_ENABLED === "true" &&
  process.env.NEXT_PUBLIC_SCHOOLS_GOOGLE_LINK_ENABLED === "true";

function SignInMethods({ userId }: { userId: string }) {
  const [status, setStatus] = useState<LinkStatus | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    apiRequest<LinkStatus>("/auth/google/link/status", { cache: "no-store" })
      .then(result => {
        if (result.userId !== userId) throw new Error("Your online session does not match this profile.");
        if (mounted.current) setStatus(result);
      })
      .catch(e => { if (mounted.current) setError(e instanceof Error ? e.message : "Online sign-in is required."); });
    return () => { mounted.current = false; };
  }, [userId]);

  async function link(credential: string) {
    if (!password || busy || !status || status.userId !== userId || status.linked) throw new Error("Enter your current Schools password and start again.");
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<LinkStatus>("/auth/google/link", {
        method: "POST", body: JSON.stringify({ credential, currentPassword: password }), cache: "no-store",
      });
      if (result.userId !== userId || !result.linked) throw new Error("Link status could not be confirmed. Reopen this page.");
      if (mounted.current) { setStatus(result); setNotice("Google sign-in added. Your original sign-in and all school data remain unchanged."); }
    } finally {
      if (mounted.current) { setPassword(""); setBusy(false); }
    }
  }

  return <section className="space-y-4 rounded-2xl border p-5">
    <h2 className="text-xl font-semibold">Google sign-in</h2>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
    {!status && !error && <p>Checking your online account…</p>}
    {status?.linked && <p>Google is linked to your existing Schools account. You can continue to use your original sign-in method if you have one.</p>}
    {status && !status.linked && <>
      <p className="text-sm">Add a Google identity you personally control. It may have a different email from your Schools login. Your current login email, password, roles, memberships and school records will not change.</p>
      <label className="block text-sm font-medium" htmlFor="current-schools-password">Current Schools password</label>
      <input id="current-schools-password" type="password" autoComplete="current-password" maxLength={1024}
        value={password} onChange={e => setPassword(e.target.value)} disabled={busy}
        className="w-full rounded-xl border bg-transparent px-3 py-2" />
      <SchoolsGoogleButton purpose="link" disabled={!password || busy} onCredential={link} />
      <p className="text-xs">Linking requires internet access and both credentials. No Google Drive or Gmail permissions are requested.</p>
    </>}
  </section>;
}

export default function SignInMethodsPage() {
  const { user, authenticated, loading } = useAccount() as any;
  return <main className="mx-auto max-w-xl space-y-5 p-5">
    <Link href="/profile" className="text-sm underline">Back to profile</Link>
    <h1 className="text-2xl font-semibold">Sign-in methods</h1>
    {!enabled ? <p>Google linking is not currently enabled.</p> : loading ? <p>Opening your profile…</p> :
      !authenticated || !user?.id ? <p>Please <Link href="/login" className="underline">sign in</Link> with your existing Schools account first.</p> :
      <SignInMethods key={String(user.id)} userId={String(user.id)} />}
  </main>;
}
