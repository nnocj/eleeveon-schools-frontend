import { ALL_APP_ROLES, getPortalPathByRole, normalizeMembership, type UserMembership } from "./roleRedirect";

/**
 * This is a startup scheduling decision, not a permission grant.
 * An online-only workspace needs the authoritative online profile.
 * An offline lease must never be augmented by the saved selection.
 */
export function canUseProvisionalOfflineProfile(args: {
  pathname: string;
  accountId: string;
  selected: UserMembership | null;
  signedMemberships: UserMembership[];
}): boolean {
  const path = args.pathname.replace(/\/+$/, "") || "/";
  const signed = args.signedMemberships.map(normalizeMembership).filter(
    (member): member is UserMembership => Boolean(member?.id && member.accountId === args.accountId),
  );
  const isPortal = ALL_APP_ROLES.some(role => getPortalPathByRole(role) === path);
  if (isPortal && !signed.some(member => getPortalPathByRole(member.role) === path)) return false;
  const selected = normalizeMembership(args.selected);
  if (!selected?.id || (selected.accountId && selected.accountId !== args.accountId)) return true;
  // A provisional user must not clear a legitimate stored online-only role.
  // Compare exact signed identity, role and scope, including profile links.
  return signed.some(member => member.id === selected.id &&
    member.role === selected.role &&
    (member.schoolId || null) === (selected.schoolId || null) &&
    (member.branchId || null) === (selected.branchId || null) &&
    (member.teacherId || null) === (selected.teacherId || null) &&
    (member.studentId || null) === (selected.studentId || null) &&
    (member.parentId || null) === (selected.parentId || null));
}
