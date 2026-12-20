"use client";
import { useSyncExternalStore } from "react";
import { useAccount } from "../../context/account-context";
import { readUnread, subscribeUnread, unreadScope } from "./unreadStore";

/** All badges share the one root runtime, including components mounted after the response. */
export function useSupportUnread() {
  const { accountId, user } = useAccount();
  const scope = unreadScope(accountId, user?.id);
  return useSyncExternalStore(subscribeUnread, () => readUnread(scope), () => 0);
}
