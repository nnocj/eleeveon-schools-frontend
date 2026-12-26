// Directory rule subset from Teachers.tsx (shared visual conventions).
// Scoped so no other portal, certificate designer, or print layout changes.
export const certificateDirectoryCss = `
.cert-directory .ba-table-card,
.cert-directory .student-row {
  background: var(--card-bg, var(--surface, #fff));
  border: 1px solid var(--border, rgba(0,0,0,.10));
  box-shadow: 0 12px 28px rgba(15,23,42,.045);
}

.cert-directory .ba-list {
  display: grid;
  gap: 7px;
  margin-top: 10px;
}

.cert-directory .student-row {
  width: 100%;
  display: grid;
  grid-template-columns: auto minmax(0,1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border-radius: 22px;
  text-align: left;
  cursor: pointer;
  transition: transform .16s var(--ease), box-shadow .16s var(--ease), border-color .16s var(--ease);
}

.cert-directory .student-row:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--ba-primary) 24%, var(--border, rgba(0,0,0,.10)));
  box-shadow: 0 16px 34px rgba(15,23,42,.07);
}

.cert-directory .ba-avatar {
  width: 48px;
  height: 48px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 18px;
  color: #fff;
  font-size: 17px;
  font-weight: 1000;
  box-shadow: 0 12px 24px rgba(15,23,42,.12);
}

.cert-directory .student-main,
.cert-directory .student-main strong,
.cert-directory .student-main small,
.cert-directory .student-main em {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cert-directory .student-main strong {
  color: var(--text,#111827);
  font-size: 14px;
  font-weight: 1000;
  letter-spacing: -.02em;
}

.cert-directory .student-main small {
  margin-top: 3px;
  color: var(--muted,#64748b);
  font-size: 12px;
  font-weight: 850;
  font-style: normal;
}

.cert-directory .student-main em {
  margin-top: 3px;
  color: color-mix(in srgb, var(--muted,#64748b) 86%, var(--text,#111827));
  font-size: 11px;
  font-weight: 750;
  font-style: normal;
}

.cert-directory .student-side {
  display: grid;
  justify-items: end;
  gap: 6px;
  flex: 0 0 auto;
}

.cert-directory .student-side i {
  color: var(--muted,#64748b);
  font-style: normal;
  font-size: 18px;
  font-weight: 1000;
  line-height: 1;
}

.cert-directory .ba-chip {
  max-width: 100%;
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 950;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-transform: capitalize;
}

.cert-directory .ba-chip.green { background: rgba(34,197,94,.12); color: #16a34a; }
.cert-directory .ba-chip.red { background: rgba(239,68,68,.12); color: #dc2626; }
.cert-directory .ba-chip.blue { background: rgba(59,130,246,.12); color: #2563eb; }
.cert-directory .ba-chip.gray { background: color-mix(in srgb,var(--muted,#64748b) 14%,transparent); color: var(--muted,#64748b); }
.cert-directory .ba-chip.orange { background: rgba(245,158,11,.14); color: #b45309; }
.cert-directory .ba-chip.purple { background: rgba(147,51,234,.12); color: #7e22ce; }

.cert-directory .status-dot-mini {
  width: 10px;
  height: 10px;
  display: inline-block;
  border-radius: 999px;
  background: var(--muted,#64748b);
  box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 10%, transparent);
}

.cert-directory .status-dot-mini.green { background: #22c55e; }
.cert-directory .status-dot-mini.red { background: #ef4444; }
.cert-directory .status-dot-mini.blue { background: #3b82f6; }
.cert-directory .status-dot-mini.orange { background: #f59e0b; }
.cert-directory .status-dot-mini.gray { background: var(--muted,#64748b); }

.cert-directory .ba-table-card {
  padding: 13px;
  border-radius: 24px;
}

.cert-directory .ba-table-card {
  margin-top: 10px;
}

.cert-directory .ba-table-scroll {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  border-radius: 18px;
  border: 1px solid var(--border,rgba(0,0,0,.08));
}

.cert-directory .ba-table-scroll table {
  width: 100%;
  min-width: 1120px;
  border-collapse: collapse;
  background: var(--card-bg, var(--surface, var(--bg, transparent)));
}

.cert-directory .ba-table-scroll th,
.cert-directory .ba-table-scroll td {
  padding: 10px;
  border-bottom: 1px solid var(--border,rgba(0,0,0,.08));
  vertical-align: top;
  text-align: left;
  font-size: 13px;
}

.cert-directory .ba-table-scroll th {
  background: var(--table-header-bg, color-mix(in srgb, var(--ba-primary) 6%, var(--card-bg, var(--surface, var(--bg, transparent)))));
  color: var(--table-header-text, var(--muted, var(--text)));
  font-size: 11px;
  font-weight: 1000;
  text-transform: uppercase;
  letter-spacing: .07em;
}

.cert-directory .ba-table-scroll td strong,
.cert-directory .ba-table-scroll td span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cert-directory .ba-table-scroll td span {
  margin-top: 3px;
  color: var(--muted,#64748b);
  font-size: 11px;
}

.cert-directory .ba-table-actions {
  display: flex;
  flex-wrap: nowrap;
  gap: 7px;
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.cert-directory .ba-table-actions::-webkit-scrollbar {
  display: none;
}

.cert-directory .ba-table-actions button {
  flex: 0 0 auto;
  min-height: 34px;
  border: 1px solid var(--border,rgba(0,0,0,.10));
  border-radius: 999px;
  padding: 0 10px;
  background: var(--surface,#fff);
  color: var(--text,#111827);
  font-size: 11px;
  font-weight: 950;
  cursor: pointer;
  white-space: nowrap;
}

.cert-directory .ba-table-actions button:first-child {
  background: var(--ba-primary);
  color: #fff;
  border-color: var(--ba-primary);
}

.cert-directory .ba-delete,
.cert-directory .ba-table-actions button.ba-delete {
  color: #991b1b;
  background: color-mix(in srgb,#dc2626 7%,var(--surface,#fff));
  border-color: color-mix(in srgb,#dc2626 24%,var(--border,rgba(0,0,0,.10)));
}

@media (min-width: 680px) {

  .cert-directory .ba-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .cert-directory .student-row {
    border-radius: 24px;
    padding: 12px;
  }

}

@media (min-width: 1040px) {

  .cert-directory .ba-list,
  .cert-directory .ba-table-card {
    max-width: 1180px;
    margin-left: auto;
    margin-right: auto;
  }

  .cert-directory .ba-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

}
.cert-directory .ba-list { gap: 9px; margin-top: 2px; }
.cert-directory .student-row, .cert-directory .ba-table-card {
  background: color-mix(in srgb, var(--card-bg, var(--surface, #fff)) 93%, var(--text, #182235) 7%);
  border: 1px solid color-mix(in srgb, var(--border, #d4dae3) 85%, var(--text, #182235) 15%);
  box-shadow: none; border-radius: 13px; transition: border-color .12s ease;
}
.cert-directory .student-row:hover { transform: none; box-shadow: none; }
.cert-directory .ba-table-card { padding: 4px; margin-top: 2px; }
.cert-directory .ba-table-scroll { border-radius: 10px; }
.cert-directory .ba-table-scroll table { background: color-mix(in srgb, var(--card-bg, var(--surface,#fff)) 95%, var(--text,#182235) 5%); }
.cert-directory .ba-table-scroll thead th { position: sticky; top: 0; z-index: 2;
  background: color-mix(in srgb, var(--card-bg, var(--surface,#fff)) 85%, var(--text,#182235) 15%); }
.cert-directory .ba-table-scroll tbody tr:nth-child(even) { background: color-mix(in srgb, var(--card-bg, var(--surface,#fff)) 89%, var(--text,#182235) 11%); }
.cert-directory .ba-table-scroll td { background: transparent; }
.cert-directory .ba-avatar { box-shadow: none; border-radius: 12px; }
.cert-directory .student-row::before { display: none; }
.cert-directory .student-main em { white-space:normal; overflow-wrap:anywhere; line-height:1.35; }
@media (min-width: 1024px) { .cert-directory .ba-list { grid-template-columns: repeat(4,minmax(0,1fr)); } }
@media (max-width: 639px) { .cert-directory .student-row { padding: 9px; } }
@media (prefers-reduced-motion: reduce) { .cert-directory .student-row { transition: none; } }

.cert-directory .ba-list,
.cert-directory .ba-table-card {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: none;
  margin-left: 0;
  margin-right: 0;
}
.cert-directory .ba-list {
  gap: 9px;
  margin-top: 2px;
  align-items: stretch;
}
.cert-directory .ba-list > .student-row {
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 9px 10px;
}
.cert-directory .ba-table-card {
  display: block;
  padding: 4px;
  margin-top: 2px;
  overflow: visible;
}
.cert-directory .ba-table-scroll {
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  margin: 0;
  overflow-x: auto;
  overflow-y: auto;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
  border-radius: 10px;
}
.cert-directory .ba-table-scroll table {
  width: 100%;
  margin: 0;
}
.cert-directory .ba-table-scroll th,
.cert-directory .ba-table-scroll td {
  padding: 9px 10px;
}
@media (min-width: 680px) and (max-width: 1023px) {
  .cert-directory .ba-list { grid-template-columns: repeat(2, minmax(0,1fr)); }
}
@media (min-width: 1024px) {
  .cert-directory .ba-list { grid-template-columns: repeat(4, minmax(0,1fr)); }
}
@media (max-width: 679px) {
  .cert-directory .ba-list { grid-template-columns: minmax(0,1fr); }
}
@media (max-width: 639px) {
  .cert-directory .ba-list { gap: 7px; }
  .cert-directory .ba-list > .student-row { padding: 9px; }
  .cert-directory .ba-table-scroll th,
  .cert-directory .ba-table-scroll td { padding: 8px 9px; }
}
.cert-directory .ba-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  color: #fff;
  isolation: isolate;
}
.cert-directory .ba-avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  border-radius: inherit;
  flex: 1 1 auto;
}
.cert-directory .ba-table-person {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 160px;
}
.cert-directory .ba-table-person .ba-avatar {
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 10px;
  font-size: 12px;
}
.cert-directory .ba-table-person-details {
  display: grid;
  min-width: 0;
  gap: 3px;
}
.cert-directory .ba-table-person-details > strong,
.cert-directory .ba-table-person-details > span {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Certificate selection and document actions use the same native surfaces.
   Only minimum table width and the card layout's selection control differ. */
.cert-directory { --ease: cubic-bezier(.2,.8,.2,1); min-width:0; width:100%; color:var(--text,#111827); font-family:var(--font-family,system-ui,sans-serif); font-size:var(--font-size,14px); }
.cert-directory *, .cert-directory *::before, .cert-directory *::after { box-sizing:border-box; min-width:0; }
.cert-directory .ba-table-scroll table { min-width: 0; }
.cert-directory .ba-table-scroll th:first-child, .cert-directory .ba-table-scroll td:first-child { width: 1%; white-space: nowrap; }
.cert-directory .ba-table-scroll td .ba-avatar { display:inline-flex; align-items:center; justify-content:center; margin-top:0; color:#fff; }
.cert-directory .ba-table-scroll td .ba-chip { display:inline-flex; margin-top:0; font-size:10px; }
.cert-directory .ba-table-scroll td .ba-chip.green { color:#16a34a; }
.cert-directory .ba-table-scroll td .ba-chip.red { color:#dc2626; }
.cert-directory .ba-table-scroll td .ba-chip.blue { color:#2563eb; }
.cert-directory .ba-table-scroll td .ba-chip.orange { color:#b45309; }
.cert-directory input[type=checkbox] { width:16px; height:16px; margin:0; flex:none; accent-color:var(--ba-primary,#2563eb); cursor:pointer; }
.cert-directory input[type=checkbox]:disabled { cursor:not-allowed; }
.cert-directory .ba-table-actions a { display:inline-flex; flex:0 0 auto; align-items:center; min-height:34px; border:1px solid var(--border,rgba(0,0,0,.10)); border-radius:999px; padding:0 10px; background:var(--surface,#fff); color:var(--text,#111827); font-size:11px; font-weight:950; text-decoration:none; white-space:nowrap; }
.cert-directory .cert-issued-row { cursor:default; }
.cert-directory .cert-issued-row .ba-table-actions { grid-column:1/-1; flex-wrap:wrap; }
/* The workspace selects one layout, irrespective of viewport width.
   When table view is explicitly selected on a phone, keep columns readable
   within the existing horizontal table scroll viewport. */
@media (max-width:899px) {
  .cert-directory .ba-table-scroll table { min-width: 640px; }
  .cert-directory .ba-table-scroll[aria-label="Issued certificates table"] table { min-width: 900px; }
}
`;
