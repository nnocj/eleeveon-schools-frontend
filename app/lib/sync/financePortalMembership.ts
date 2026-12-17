import { getStoredActiveMembership } from '../auth/activeMembership';
import { normalizeMembership, normalizeRole } from '../auth/roleRedirect';
import { readSelectedPullMembership, type PullMembershipSelection } from './pullSync';
import { assertAccountId } from './syncConfig';

const id = (value: unknown): string | undefined => String(value ?? '').trim() || undefined;

/** Use the same selected membership maintained by ActiveMembershipProvider.
 * The backend still verifies membership ownership, tenant and subject access.
 * Never borrow a branch or profile from an unrelated saved workspace. */
export function readFinancePortalMembership(accountId = assertAccountId()): PullMembershipSelection {
  const stored = getStoredActiveMembership();
  if (!stored) {
    const selected = readSelectedPullMembership(accountId);
    return { ...selected, role: normalizeRole(selected.role) ?? selected.role };
  }
  const member = normalizeMembership(stored);
  if (!member || (member.accountId && id(member.accountId) !== accountId) || !id(member.id)) {
    throw new Error('Your session could not be restored. Refresh the page.');
  }
  const selected: PullMembershipSelection = {
    membershipId: id(member.id)!, role: member.role,
    schoolId: id(member.schoolId), branchId: id(member.branchId),
    teacherId: id(member.teacherId ?? member.teacher?.id ?? member.staffId),
    studentId: id(member.studentId), parentId: id(member.parentId),
  };
  if (!selected.schoolId || !selected.branchId || (selected.role === 'teacher' && !selected.teacherId)) {
    const opened = readSelectedPullMembership(accountId);
    if (opened.membershipId === selected.membershipId && normalizeRole(opened.role) === selected.role) {
      selected.schoolId ??= opened.schoolId;
      selected.branchId ??= opened.branchId;
      selected.teacherId ??= opened.teacherId;
    }
  }
  return selected;
}
