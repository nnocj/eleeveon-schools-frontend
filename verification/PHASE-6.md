# Eleeveon Schools — Phase 6 cumulative refinement
Base: December 26, 2026 frontend/backend snapshots, or the exact Phase 5 cumulative patch applied to them.

This package retains all Phase 5 files and the earlier phases already in the supplied snapshots. It is a targeted patch, not a replacement repository. No subscription/entitlement policy, authentication, sync transport, service worker, existing portal shell or dependency manifest changes in Phase 6.

## Phase 6 — custom academic reports
- Setup > Templates: make editable student reports, class broadsheets and subject broadsheets, starting from three formal A4 designs. Import/export a template JSON file, or use an uploaded raster design/background (PNG, JPEG or WebP), then position real fields and a repeating results table. Design image size limits: 10 MB source, up to 1.45 MB combined normalized design.
- Actual reports use branch identity, school logo, available student picture, academic period, selected results and permitted report fields. Keep the existing Eleeveon report layouts available as the default. The formal custom student report includes GPA.
- Branch administrators can publish a validated design. The existing Reports filter lets authorized admins and teachers load the branch catalogue, download a selected design, or revert to existing templates. A local branch admin draft can be chosen. The downloaded template can be reused offline on that device. There is no automatic template polling; selecting Update explicitly downloads the current version. Previously downloaded copies may remain available offline after an administrator archives a design.
- Print from the normal Reports Print control, including multi-student printing. Repeating tables paginate vertically and split wide broadsheets horizontally with repeated student identification and heading columns. A4 portrait/landscape as appropriate. Required identity/results fields are validated. When the document cannot fit or an image cannot load, printing is blocked instead of silently truncating. Custom designs are not automatically published when saved locally. For best results verify the preview and print at actual size.
- This feature changes academic reports only; the Phase 5 certificate and existing ID/finance template workflows remain.

## GPA correction
The supplied report engine expects each grading rule to contain a GPA point value. The prior Grade Rules form did not expose that value; the Report Configuration GPA toggle only controlled whether the summary was shown.

1. In Branch Admin, go to Setup > Grading Systems > Grade Rules.
2. Edit every active grade in the grading system used by the student's subjects. Enter the school's actual grade points (including 0 for a zero-point grade). For a school using a 4-point scale, an illustrative A/B/C/D/F mapping is 4/3/2/1/0; do not use it if not the school's policy.
3. Save the rules and enable GPA under Report Configuration, then reopen the continuous-assessment report. Existing authorized devices receive the edited rules via the existing sync path.
4. GPA is the unweighted arithmetic mean of the grade points matched by the student's subject results, rounded to two decimals. The engine now accepts zero and valid decimal points; missing, invalid or unmatched grade points still produce a dash, not a misleading partial average. If a dash remains, confirm the correct grading system is assigned and every subject's grade matches a rule, including decimal score boundaries.
5. No automatic GPA backfill, invented scale or modification of historical published separate-assessment results. Separate assessment (Mock, BECE-style etc.) results retain their existing aggregate/publication settings. Existing GPA tie-break logic in ranking is still in place, so correctly configured GPA may affect tied positions.

## Apply safely on Windows
Commit/backup your current source files and database first. Extract the ZIP under Downloads and run PowerShell in the extracted folder:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\APPLY.ps1 -CheckOnly
powershell -NoProfile -ExecutionPolicy Bypass -File .\APPLY.ps1
```
The script uses $HOME\github\eleeveon-schools-frontend and $HOME\github\eleeveon-schools-backend by default. Specify -FrontendRoot and -BackendRoot if necessary. Run the second command only after preflight passes. Unexpected local changes stop the preflight before writing. It accepts the exact original, already-applied Phase 5, and final hashes; no unknown intermediate edit is overwritten.

### Database and deploy
- If Phase 5 was never applied to your database, apply verification/DATABASE-CERTIFICATES.sql once. If it was already applied, skip it.
- Apply verification/DATABASE-ACADEMIC-TEMPLATES.sql once to the backend database (additive new table only). If you use Prisma migrations, integrate these SQL changes into that workflow; do not execute both migration and manual SQL twice.
- Generate the Prisma client using your normal backend command. Verify schema/build in the actual repository (the source uploads omit package/lockfile and other root build metadata). Deploy backend before frontend, then check the feature.
- Phase 5 details, including QR registry, certificate issuance, offline and screenshot-protection limitations: verification/PHASE-5.md.

## Verification performed
- Targeted frontend and backend TypeScript checks against the supplied source and local dependencies, Prisma schema validation/client generation.
- 66 Phase 4 assertions, 59 Phase 5 assertions, 2,833 Phase 6 assertions including grade point zero/missing and 1,380 distinct class result cells over 23 subjects and 60 students, validations, imports and tenant isolation with a mocked Prisma service.
- Three A4 sample previews rendered in Chromium (see verification/academic-preview). No content box overflow detected in those samples. Demo images are fictional sample assets.
- Manifest/hash application simulated from original and Phase 5 snapshots, with exact final bytes, including the eight previous public template-source deletions. The PowerShell script itself was not executed on Windows in this environment.
- No live deployment, live school database test or complete production build performed. Test the installed application with a real grading system and print/export workflow before deploying broadly.
