"use client";
import { useEffect } from "react";
import { useAccount } from "../../context/account-context";
import { supportApi } from "../../lib/support/supportApi";
import { setEleeveonAppUnreadBadge } from "../../lib/support/appBadge";
import { publishUnread, unreadScope } from "../../lib/support/unreadStore";
import { watchSupport } from "../../lib/support/supportWake";
import { IS_INDEPENDENT_RUNTIME, isIndependentPwaRoute } from "../../lib/independent/runtimeMode";
import { readOnlineServicesToken } from "../../lib/independent/onlineServicesSession";
export { SUPPORT_UNREAD_EVENT, SUPPORT_UNREAD_REFRESH } from "../../lib/support/unreadStore";

export default function SupportUnreadRuntime() {
  const { accountId, user, authenticated } = useAccount();
  useEffect(() => {
    let disposed = false;
    const scope = unreadScope(accountId, user?.id);
    const publish = (total: number) => {
      if (disposed || unreadScope(accountId, user?.id) !== scope) return;
      void setEleeveonAppUnreadBadge(publishUnread(scope, total));
    };
    if (!authenticated || !accountId || !user?.id) { publish(0); return; }
    const independent = IS_INDEPENDENT_RUNTIME || isIndependentPwaRoute();
    const stop = watchSupport({
      accountId,
      refresh: async () => {
        if (independent && (!IS_INDEPENDENT_RUNTIME || !readOnlineServicesToken())) return;
        const result = await supportApi.unread();
        publish(Number(result.total));
      },
    });
    return () => { disposed = true; stop(); };
  }, [authenticated, accountId, user?.id]);
  return null;
}
