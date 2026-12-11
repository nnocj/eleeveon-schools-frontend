import type {planRenewablePortal} from './renewablePortalPreflight';
/** Called exclusively after signed paired-session preflight. Never accept a
 * caller-supplied return URL or select a database from an unverified hint. */
export function renewableWorkspaceEntryPath(plan:ReturnType<typeof planRenewablePortal>,automatic=false){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(plan.licenseId)||!plan.membership.accountId||!plan.membership.id||!['super_admin','branch_admin','teacher'].includes(plan.membership.role)||!Number.isFinite(plan.expiresAt)||plan.expiresAt*1000<=Date.now())throw Error('Verified renewable workspace required');
 return '/independent/workspace?renewable=1&license='+encodeURIComponent(plan.licenseId)+(automatic?'&recover=1':'');
}
