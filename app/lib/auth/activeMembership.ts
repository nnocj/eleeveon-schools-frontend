// ======================================================
// FILE: app/lib/auth/activeMembership.ts
// ======================================================

"use client";

import { UserMembership } from "./roleRedirect";
import { clearCachedSyncPolicy } from "../sync/syncPolicyCache";

const ACTIVE_MEMBERSHIP_KEY = "activeMembership";

const ACTIVE_ROLE_KEY = "activeRole";

const ACTIVE_TEACHER_ID_KEY = "activeTeacherId";
const ACTIVE_STUDENT_ID_KEY = "activeStudentId";
const ACTIVE_PARENT_ID_KEY = "activeParentId";

const ACTIVE_SCHOOL_ID_KEY = "activeSchoolId";
const ACTIVE_BRANCH_ID_KEY = "activeBranchId";

const ACTIVE_MEMBERSHIP_ID_KEY = "activeMembershipId";

export function getStoredActiveMembership(): UserMembership | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = localStorage.getItem(ACTIVE_MEMBERSHIP_KEY);

    if (!raw) return null;

    return JSON.parse(raw) as UserMembership;
  } catch {
    return null;
  }
}

export function setStoredActiveMembership(
  membership: UserMembership | null
) {
  if (typeof window === "undefined") return;

  const previous = getStoredActiveMembership();
  // Ordinary school/branch changes do not change an account's commercial
  // policy. Keep a valid offline policy for those selections. Invalidate on
  // account switches or changes across the privileged developer boundary.
  const privileged = (role?: string | null) => role === "developer" || role === "platform_team";
  if (previous && (!membership || previous.accountId !== membership.accountId || privileged(previous.role) !== privileged(membership.role))) {
    clearCachedSyncPolicy();
  }

  // ======================================================
  // CLEAR
  // ======================================================

  if (!membership) {
    localStorage.removeItem(ACTIVE_MEMBERSHIP_KEY);
    localStorage.removeItem("eleeveon_open_workspace");
    sessionStorage.removeItem("eleeveon_open_workspace");

    localStorage.removeItem(ACTIVE_ROLE_KEY);

    localStorage.removeItem(ACTIVE_TEACHER_ID_KEY);
    localStorage.removeItem(ACTIVE_STUDENT_ID_KEY);
    localStorage.removeItem(ACTIVE_PARENT_ID_KEY);

    localStorage.removeItem(ACTIVE_SCHOOL_ID_KEY);
    localStorage.removeItem(ACTIVE_BRANCH_ID_KEY);

    localStorage.removeItem(ACTIVE_MEMBERSHIP_ID_KEY);
    for (const key of [ACTIVE_MEMBERSHIP_KEY, ACTIVE_ROLE_KEY, ACTIVE_TEACHER_ID_KEY,
      ACTIVE_STUDENT_ID_KEY, ACTIVE_PARENT_ID_KEY, ACTIVE_SCHOOL_ID_KEY,
      ACTIVE_BRANCH_ID_KEY, ACTIVE_MEMBERSHIP_ID_KEY]) sessionStorage.removeItem(key);

    return;
  }

  // ======================================================
  // STORE MEMBERSHIP OBJECT
  // ======================================================

  localStorage.setItem(
    ACTIVE_MEMBERSHIP_KEY,
    JSON.stringify(membership)
  );

  // ======================================================
  // STORE ROLE
  // ======================================================

  localStorage.setItem(
    ACTIVE_ROLE_KEY,
    membership.role || ""
  );

  // ======================================================
  // STORE MEMBERSHIP ID
  // ======================================================

  if (membership.id) {
    localStorage.setItem(
      ACTIVE_MEMBERSHIP_ID_KEY,
      String(membership.id)
    );
  } else {
    localStorage.removeItem(ACTIVE_MEMBERSHIP_ID_KEY);
  }

  // ======================================================
  // STORE SCHOOL ID
  // ======================================================

  if (
    membership.schoolId !== undefined &&
    membership.schoolId !== null
  ) {
    localStorage.setItem(
      ACTIVE_SCHOOL_ID_KEY,
      String(membership.schoolId)
    );
  } else {
    localStorage.removeItem(ACTIVE_SCHOOL_ID_KEY);
  }

  // ======================================================
  // STORE BRANCH ID
  // ======================================================

  if (
    membership.branchId !== undefined &&
    membership.branchId !== null
  ) {
    localStorage.setItem(
      ACTIVE_BRANCH_ID_KEY,
      String(membership.branchId)
    );
  } else {
    localStorage.removeItem(ACTIVE_BRANCH_ID_KEY);
  }

  // ======================================================
  // STORE TEACHER ID
  // ======================================================

  if (
    membership.teacherId !== undefined &&
    membership.teacherId !== null
  ) {
    localStorage.setItem(
      ACTIVE_TEACHER_ID_KEY,
      String(membership.teacherId)
    );
  } else {
    localStorage.removeItem(ACTIVE_TEACHER_ID_KEY);
  }

  // ======================================================
  // STORE STUDENT ID
  // ======================================================

  if (
    membership.studentId !== undefined &&
    membership.studentId !== null
  ) {
    localStorage.setItem(
      ACTIVE_STUDENT_ID_KEY,
      String(membership.studentId)
    );
  } else {
    localStorage.removeItem(ACTIVE_STUDENT_ID_KEY);
  }

  // ======================================================
  // STORE PARENT ID
  // ======================================================

  if (
    membership.parentId !== undefined &&
    membership.parentId !== null
  ) {
    localStorage.setItem(
      ACTIVE_PARENT_ID_KEY,
      String(membership.parentId)
    );
  } else {
    localStorage.removeItem(ACTIVE_PARENT_ID_KEY);
  }
}

export function clearStoredActiveMembership() {
  setStoredActiveMembership(null);
}

// ======================================================
// HELPERS
// ======================================================

export function getStoredActiveRole() {
  if (typeof window === "undefined") return null;

  return localStorage.getItem(ACTIVE_ROLE_KEY);
}

export function getStoredSchoolId(): string | null {
  if (typeof window === "undefined") return null;

  const value = localStorage.getItem(ACTIVE_SCHOOL_ID_KEY);

  return value?.trim() || null;
}

export function getStoredBranchId(): string | null {
  if (typeof window === "undefined") return null;

  const value = localStorage.getItem(ACTIVE_BRANCH_ID_KEY);

  return value?.trim() || null;
}

export function getStoredTeacherId(): string | null {
  if (typeof window === "undefined") return null;

  const value = localStorage.getItem(ACTIVE_TEACHER_ID_KEY);

  return value?.trim() || null;
}

export function getStoredStudentId(): string | null {
  if (typeof window === "undefined") return null;

  const value = localStorage.getItem(ACTIVE_STUDENT_ID_KEY);

  return value?.trim() || null;
}

export function getStoredParentId(): string | null {
  if (typeof window === "undefined") return null;

  const value = localStorage.getItem(ACTIVE_PARENT_ID_KEY);

  return value?.trim() || null;
}

export function getStoredMembershipId(): string | null {
  if (typeof window === "undefined") return null;

  return localStorage.getItem(ACTIVE_MEMBERSHIP_ID_KEY);
}