# Eleeveon Schools — Refinement Phases 1 + 2 (Cumulative)

This package supersedes Phase 1 and can be applied to the 21 December 2026 frontend app snapshot, or to that same snapshot with Phase 1 already installed. It does not contain backend, database schema, sync, session, offline-worker or offline readiness files. It uses the existing local finance stores and standard local write APIs, without adding network requests, a migration or any new database.

## Phase 1 retained
- Ordinary online browser visits to the root stay on the public site; signing in is deliberate. The existing installed/offline launch paths remain unchanged.
- About links to https://eleeveon.com/about.
- Authentic Classic Formal and Modern Clean student reports, Classic class and subject broadsheets, fictional school logo/student portrait, selectable and rotatable previews, and the actual IdentityCredentialCard component including demonstration QR and front/back.
- Individual student Term Notices register with desktop table, mobile cards, class/year/period filters, search, individual preview/edit and class management.

## Phase 2 — Finance accuracy
- Fee tracking table/cards, summaries, preview/print register and individual notices read the exact student's issued invoice for the chosen academic structure, term and class, using the same projection for billed, paid and outstanding. Receipts are linked by invoice ID and student; pending, failed, deleted, refunded/reversed receipts are not counted as settled.
- Configured fees (a plan) are separate from billed fees (an issued invoice). A missing invoice is marked Not issued, not a zero balance. Duplicate or mismatched issued invoices, currency mismatches, invalid amounts and unresolved refund histories are marked Needs review; monetary totals exclude these ambiguous records. A recorded paid aggregate may contain imported payments; use the higher of it and the settled receipt total, rather than adding them together. If the paid amount is missing but a valid stored balance exists, derive the recorded amount from that balance. This is a compatibility policy, not a reconstruction of unknown legacy transactions.
- Select period-specific enrollment or a unique matching invoice class instead of assigning historical records to the present class. Current/future periods can fall back to current class where no enrollment exists. Existing withdrawn-student filtering is preserved; the phase does not migrate historical data.
- Next-term notice resolves the actual chronological next period (including a new academic structure), applicable class/person configuration, and issued invoice when available. Actual issued total and receipts override planned charges; personal overrides do not accidentally affect other students. Current arrears remain visible even when next term has not been prepared. Planned fees are labeled as estimates. Mixed currencies are never combined. 
- Payments are rechecked against fresh local invoice/receipt data before collection, cents and remaining balance are validated, and stale invoice writes are refused using existing expected-record guards. Payment history shows only the selected period's invoice and identifies additional recorded paid amounts without matched receipt rows. Deleting a receipt preserves the recorded/imported legacy amount and updates the invoice through the existing deletion path.
- The receipt creation and invoice update still use the existing two local operations, not one database transaction. If a write confirmation fails, review the receipt and invoice before recording again; the app will not claim a successful payment without confirmation. Concurrent cross-device payment reconciliation remains governed by the existing sync system.

## Apply 
Extract the ZIP into a new folder. From that folder in PowerShell, preflight:
    
    powershell -NoProfile -ExecutionPolicy Bypass -File ".\APPLY.ps1" -FrontendRoot "$HOME\github\eleeveon-schools-frontend" -CheckOnly

If verified, apply:

    powershell -NoProfile -ExecutionPolicy Bypass -File ".\APPLY.ps1" -FrontendRoot "$HOME\github\eleeveon-schools-frontend"

All payload hashes and original/Phase 1 destination hashes are checked before copying; final hashes are verified. Already-current files are skipped. No changes to backend, no builds, commits or pushes. If an original has been edited independently, stop and review it instead of forcing an overwrite.

## Validation
- Compared the 1,437 original frontend files: only eight existing frontend files changed, plus one new pure finance helper and the ten Phase 1 preview assets. All 235 backend source files are byte-for-byte unchanged. No schema/configuration change.
- Targeted strict TypeScript validation using dependencies from the available tooling environment passed for the new finance projection and changed tracking/notice components and their imports. 
- 37 finance assertions and seven React server-render scenarios passed, including imported aggregates, partial payments, incorrect currencies, wrong student, duplicate invoices, cancellations, historic enrollment, next term, missing invoice and printed totals.
- Phase 1 root-opening decision checks (9 cases), marketing controls and notice register projection (8 checks) repeated successfully. Prior Phase 1 report/ID previews statically rendered from the actual supplied components and verified image assets.
- Full repo package/build scripts and some original public assets were not supplied. Neither a production build nor full browser/device regression is claimed. Verify actual school fee notices against known invoices/receipts, partial payments, payment deletion, offline navigation, both mobile and desktop and print before deployment. No production records were edited.

## Next phase
Standardize card-based navigation using the existing Enter Scores design, without changing the working database/sync/session/offline systems. Documents, Hub, accountant, help and support, certificate designer and importable custom template engine remain planned subsequent phases.
