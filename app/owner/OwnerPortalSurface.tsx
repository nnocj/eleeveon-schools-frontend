"use client";

import React from "react";
import "../components/platform-operations/platform-portal-skin.css";
import "./owner-portal-skin.css";

/**
 * Owner-specific presentation layered over the same theme tokens as Developer.
 * No context, permissions, subscription, payment or sync state is introduced.
 * Direct onboarding retains its own actions because it has no shared toolbar.
 */
export function OwnerPortalSurface({
  children,
  sharedToolbar = false,
}: {
  children: React.ReactNode;
  sharedToolbar?: boolean;
}) {
  return (
    <div className={`platform-native owner-native${sharedToolbar ? " owner-shared-toolbar" : ""}`}>
      {children}
    </div>
  );
}
