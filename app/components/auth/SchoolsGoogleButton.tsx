"use client";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../lib/platformApi";

type GoogleId = {
  initialize: (config: { client_id: string; nonce: string; callback: (result: { credential?: string }) => void; auto_select: boolean; ux_mode: "popup" }) => void;
  renderButton: (node: HTMLElement, options: { type: "standard"; theme: "outline"; size: "large"; text: "signin_with" | "signup_with"; shape: "rectangular" }) => void;
};
const getGoogle = () => (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;
let loadingScript: Promise<GoogleId> | undefined;
function loadGoogle(): Promise<GoogleId> {
  const existing = getGoogle();
  if (existing) return Promise.resolve(existing);
  if (!loadingScript) {
    loadingScript = new Promise<GoogleId>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      const timer = window.setTimeout(() => {
        script.remove();
        reject(new Error("Google sign-in did not load. Try again online."));
      }, 15000);
      script.onload = () => {
        window.clearTimeout(timer);
        const google = getGoogle();
        if (google) resolve(google);
        else { script.remove(); reject(new Error("Google sign-in is unavailable.")); }
      };
      script.onerror = () => {
        window.clearTimeout(timer);
        script.remove();
        reject(new Error("Google sign-in could not load."));
      };
      document.head.appendChild(script);
    }).catch((error) => { loadingScript = undefined; throw error; });
  }
  return loadingScript;
}

export default function SchoolsGoogleButton({ purpose, disabled, onCredential }: {
  purpose: "login" | "register" | "link";
  disabled?: boolean;
  onCredential: (credential: string) => Promise<void>;
}) {
  const enabled = process.env.NEXT_PUBLIC_SCHOOLS_GOOGLE_AUTH_ENABLED === "true" && (purpose !== "link" || process.env.NEXT_PUBLIC_SCHOOLS_GOOGLE_LINK_ENABLED === "true");
  const host = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const generation = useRef(0);
  const submitting = useRef(false);
  const latest = useRef({ onCredential, disabled });
  latest.current = { onCredential, disabled };
  const [stage, setStage] = useState<"idle" | "loading" | "ready">("idle");
  const [error, setError] = useState("");
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; generation.current++; };
  }, []);
  async function prepare() {
    if (disabled || stage === "loading" || submitting.current) return;
    const current = ++generation.current;
    setError("");
    if (!navigator.onLine) { setError("Connect to the internet to use Google."); return; }
    setStage("loading");
    host.current?.replaceChildren();
    try {
      const google = await loadGoogle();
      const challenge = await apiRequest<{ nonce: string; clientId: string }>(purpose === "link" ? "/auth/google/link/challenge" : "/auth/google/challenge", {
        method: "POST", body: JSON.stringify(purpose === "link" ? {} : { purpose }), cache: "no-store",
      });
      if (!active.current || generation.current !== current || !host.current) return;
      google.initialize({
        client_id: challenge.clientId, nonce: challenge.nonce, auto_select: false, ux_mode: "popup",
        callback: async ({ credential }) => {
          if (!active.current || generation.current !== current || submitting.current || latest.current.disabled) return;
          if (!credential) { setError("Google did not return a credential. Try again."); setStage("idle"); host.current?.replaceChildren(); return; }
          submitting.current = true;
          try { await latest.current.onCredential(credential); }
          catch (e) { if (active.current) setError(e instanceof Error ? e.message : "Google sign-in failed."); }
          finally {
            submitting.current = false;
            if (active.current && generation.current === current) {
              generation.current++;
              host.current?.replaceChildren();
              setStage("idle");
            }
          }
        },
      });
      google.renderButton(host.current, { type: "standard", theme: "outline", size: "large",
        text: purpose === "register" ? "signup_with" : "signin_with", shape: "rectangular" });
      setStage("ready");
    } catch (e) {
      if (active.current && generation.current === current) {
        setError(e instanceof Error ? e.message : "Google sign-in is unavailable.");
        setStage("idle");
      }
    }
  }
  if (!enabled) return null;
  return (
    <div style={{ display: "grid", gap: 8, marginTop: 8, minWidth: 0 }}>
      {stage !== "ready" && <button type="button" onClick={() => void prepare()} disabled={disabled || stage === "loading"}>
        {stage === "loading" ? "Loading Google…" : "Continue with Google"}
      </button>}
      <div ref={host} style={{ display: stage === "ready" ? "flex" : "none", justifyContent: "center", opacity: disabled ? 0.5 : 1, pointerEvents: disabled ? "none" : "auto", minWidth: 0 }} />
      {stage === "ready" && <button type="button" disabled={disabled} onClick={() => void prepare()}>Restart Google sign-in</button>}
      {error && <small role="alert">{error}</small>}
      <small>{purpose === "login" ? "For Google-registered or linked accounts. To link an existing account, sign in with your password and open My profile." : purpose === "link" ? "Adds Google sign-in to your current Schools user without changing its email, password or permissions." : "Creates a new Schools owner account; use a Gmail or Google Workspace address not already registered."}</small>
    </div>
  );
}
