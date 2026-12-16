"use client";
/** App-wide Eleeveon Center unread count; no message plaintext in events or badges. */
import { useEffect } from "react";
import { useAccount } from "../../context/account-context";
import { supportApi } from "../../lib/support/supportApi";
import { setEleeveonAppUnreadBadge } from "../../lib/support/appBadge";

export const SUPPORT_UNREAD_EVENT = "eleeveon:support-unread";
export const SUPPORT_UNREAD_REFRESH = "eleeveon:support-unread-refresh";
export default function SupportUnreadRuntime() {
  const { accountId, user } = useAccount() as any;
  useEffect(() => {
    let disposed = false, pending = false, lastAttempt = 0, nextAllowed = 0, failures = 0;
    const publish = (total: number) => {
      if (disposed) return;
      window.dispatchEvent(new CustomEvent(SUPPORT_UNREAD_EVENT, { detail: { total } }));
      void setEleeveonAppUnreadBadge(total);
    };
    if (!accountId || !user?.id) {
      publish(0);
      return () => { disposed = true; };
    }
    const refresh = async (explicit = false) => {
      if (disposed || pending || document.hidden || !navigator.onLine) return;
      const now = Date.now();
      if (!explicit && (now < nextAllowed || now - lastAttempt < 10_000)) return;
      pending = true; lastAttempt = now;
      try { const result = await supportApi.unread(); publish(Math.max(0, Number(result.total) || 0)); failures = 0; nextAllowed = 0; }
      catch { failures++; nextAllowed = Date.now() + Math.min(300_000, 30_000 * 2 ** Math.min(4, failures - 1)); /* Keep previous count. */ }
      finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60000);
    const focus = () => void refresh();
    window.addEventListener("focus", focus);
    const explicit = () => void refresh(true);
    window.addEventListener("online", explicit);
    window.addEventListener(SUPPORT_UNREAD_REFRESH, explicit);
    const visibility = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      disposed = true; clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener("online", explicit);
      window.removeEventListener(SUPPORT_UNREAD_REFRESH, explicit);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [accountId, user?.id]);
  return null;
}
