export const branchWorkspaceCss = `
.ba-workspace-wrapper, .ba-setup-page { min-width:0; width:100%; }
/* V14: report previews start immediately below the subtabs; full available width. */
.ba-reports-workspace { width:100%; max-width:none; min-width:0; margin:0; padding:0; }
.ba-reports-workspace .ba-report-subtabs {
  display:flex; align-items:center; gap:6px; flex-wrap:nowrap;
  min-width:0; width:100%; margin:0; padding:4px 0 5px;
  position:sticky; top:0; z-index:22;
  background:var(--eds-shell-bg,var(--bg,var(--surface,#fff)));
  border-bottom:1px solid var(--border,rgba(15,23,42,.10));
  backdrop-filter:blur(12px);
}
.ba-report-subtab-list { display:flex; flex:1 1 auto; min-width:0; gap:4px;
  overflow-x:auto; scrollbar-width:thin; overscroll-behavior-x:contain; white-space:nowrap; }
.ba-reports-workspace .ba-report-subtab-list button { flex:0 0 auto; min-height:31px;
  border-radius:7px; padding:4px 9px; font-size:11px; }
.ba-global-report-zoom { flex:0 0 auto; display:flex; align-items:center; gap:3px;
  margin-left:auto; white-space:nowrap; }
.ba-global-report-zoom button,.ba-global-report-zoom select {
  box-sizing:border-box; height:31px; min-height:31px; border:1px solid var(--border,rgba(0,0,0,.14));
  border-radius:7px; background:var(--surface,#fff); color:var(--text,#111827); font:inherit;
  font-size:12px; font-weight:650; padding:0 5px; cursor:pointer;
}
.ba-global-report-zoom button { width:29px; min-width:29px; font-size:19px; }
.ba-global-report-zoom select { width:103px; max-width:103px; }
.ba-reports-workspace > .student-reports-page,
.ba-reports-workspace > .ba-page { width:100%!important; max-width:none!important; min-width:0;
  padding:0!important; margin:0!important; background:transparent; }
.ba-reports-workspace .student-reports-page .ba-print-card { width:100%; max-width:none;
  margin:0!important; padding:0!important; border:0!important; border-radius:0!important;
  background:transparent!important; overflow:visible; box-shadow:none!important; }
.ba-reports-workspace .student-reports-page .ba-print-zone { width:100%; padding:0!important; }
.ba-reports-workspace .ba-print-head,
.ba-reports-workspace .ba-report-toolbar { display:none!important; }
/* V15 — mobile has dedicated full-width tab row, then a right-aligned zoom row. */
@media(max-width:640px) {
 .ba-reports-workspace .ba-report-subtabs {
   display:flex; flex-direction:column; align-items:stretch;
   gap:5px; width:100%; min-width:0; padding-bottom:5px;
 }
 .ba-reports-workspace .ba-report-subtab-list {
   display:flex; width:100%; min-width:0; flex:0 0 auto;
   overflow-x:auto; padding-bottom:1px;
 }
 .ba-reports-workspace .ba-report-subtab-list button {
   font-size:11px; padding:4px 9px;
 }
 .ba-reports-workspace .ba-global-report-zoom {
   display:flex; width:100%; flex:0 0 auto; justify-content:flex-end;
   margin:0; padding:0;
 }
 .ba-reports-workspace .ba-global-report-zoom button {
   height:32px; width:34px; min-width:34px;
 }
 .ba-reports-workspace .ba-global-report-zoom select {
   height:32px; width:100px; max-width:100px; font-size:12px;
 }
}
/* Failsafe for custom report templates not yet updated to respect mobilePreview. */
.ba-reports-workspace .src-mobile-toolbar,
.ba-reports-workspace .bs-viewer-toolbar { display:none!important; }

@media print {
 .ba-reports-workspace .ba-report-subtabs { display:none!important; }
 .ba-reports-workspace .student-reports-page .ba-print-card { overflow:visible!important; }
}

/* FINANCE subtabs use exactly the same dimensions, surfaces and active
   state as the Reports contextual subtabs; no separate finance treatment. */
.ba-finance-history-back { margin:10px 0; padding:9px 12px; border:1px solid var(--border,#d4dae3); border-radius:9px; background:var(--surface,#fff); color:var(--text,#111827); font-weight:700; cursor:pointer; }
.ba-finance-workspace { width:100%; max-width:none; min-width:0; margin:0; padding:0; }
.ba-finance-workspace .ba-report-subtabs {
  display:flex; align-items:center; gap:6px; flex-wrap:nowrap;
  min-width:0; width:100%; margin:0; padding:4px 0 5px;
  position:sticky; top:0; z-index:22;
  background:var(--eds-shell-bg,var(--bg,var(--surface,#fff)));
  border-bottom:1px solid var(--border,rgba(15,23,42,.10));
  backdrop-filter:blur(12px);
}
.ba-finance-workspace .ba-report-subtab-list {
  display:flex; flex:1 1 auto; min-width:0; gap:4px;
  overflow-x:auto; scrollbar-width:thin; overscroll-behavior-x:contain;
  white-space:nowrap;
}
.ba-finance-workspace .ba-report-subtab-list button {
  flex:0 0 auto; min-height:31px; border-radius:7px;
  padding:4px 9px; font-size:11px;
}
@media(max-width:640px) {
  .ba-finance-workspace .ba-report-subtabs {
    display:flex; flex-direction:column; align-items:stretch; gap:5px;
    width:100%; min-width:0; padding-bottom:5px;
  }
  .ba-finance-workspace .ba-report-subtab-list {
    display:flex; width:100%; min-width:0; flex:0 0 auto;
    overflow-x:auto; padding-bottom:1px;
  }
  .ba-finance-workspace .ba-report-subtab-list button {
    font-size:11px; padding:4px 9px;
  }
}
@media print { .ba-finance-workspace .ba-report-subtabs { display:none!important; } }

.ba-setup-page { display:grid; gap:0; padding:5px; box-sizing:border-box; }
.ba-contextual-actions { display:flex; flex-wrap:wrap; gap:7px; margin:0 0 10px; }
.ba-contextual-actions button:focus-visible, .ba-setup-empty-section button:focus-visible { outline:2px solid var(--primary-color,#2563eb); outline-offset:-2px; }
.ba-contextual-actions button, .ba-setup-empty-section button { min-height:34px; padding:7px 11px; border-radius:9px; border:1px solid var(--border,rgba(0,0,0,.14)); background:var(--surface,#fff); color:var(--text,#111827); cursor:pointer; font:inherit; font-size:12px; font-weight:700; }
.ba-contextual-actions button.is-active { border-color:var(--primary-color,#2563eb); background:color-mix(in srgb,var(--primary-color,#2563eb) 10%,var(--surface,#fff)); }
.ba-inline-editor { min-width:0; }
.ba-setup-empty-section { display:grid; gap:10px; }
.ba-setup-empty-section p { margin:0; color:var(--muted,#64748b); font-size:12px; }
.ba-setup-empty-section button { justify-self:start; }
@media (max-width:639px) { .ba-setup-page { padding:3px; } }
`;
