"use client";
import React from "react";
import {WorkspacePickerTrail} from "../../../components/role-portals/assessments/WorkspacePickerCards";
import TermFeesRequirements from "./TermFeesRequirements";
import FinanceAuditWorkspace from "./FinanceAuditWorkspace";
import FinanceHistoricalReviewWorkspace from "./FinanceHistoricalReviewWorkspace";
import Incomes from "../Incomes";
import Expenses from "../Expenses";
import {branchWorkspaceCss} from "./branchWorkspaceCss";
type RouteProps = { navigate: (key: string) => void };
type FinanceView = "notices" | "tracking" | "incomes" | "expenses" | "audit";

export default function BranchFinanceWorkspace(_props: RouteProps) {
  const [view, setView] = React.useState<FinanceView>("notices");
  const [historicalOpen, setHistoricalOpen] = React.useState(false);
  React.useEffect(() => {
    const open = () => setHistoricalOpen(true);
    window.addEventListener("eleeveon:finance-historical-review", open);
    return () => window.removeEventListener("eleeveon:finance-historical-review", open);
  }, []);
  return (
    <div className="ba-workspace-wrapper ba-finance-workspace">
      <style>{branchWorkspaceCss}</style>
      {!historicalOpen && <div className="ba-contextual-actions ba-report-subtabs ba-finance-subtabs report-no-print" aria-label="Finance workspaces">
        <div className="ba-report-subtab-list ba-finance-subtab-list" role="group" aria-label="Finance sections">
          {([
            ["notices", "Term Notices"],
            ["tracking", "Fee Tracking"],
            ["incomes", "Incomes"],
            ["expenses", "Expenses"],
            ["audit", "Audit"],
          ] as const).map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={view === key}
              className={view === key ? "is-active" : ""}
              onClick={() => {
                setView(key);
                setHistoricalOpen(false);
                const pane = document.querySelector<HTMLElement>(
                  ".role-shell.workspace-locked-scroll .app-content",
                );
                if (pane) pane.scrollTop = 0;
              }}
            >{label}</button>
          ))}
        </div>
      </div>}
      {/* Mount one workspace at a time so the shared toolbar belongs to the active tab. */}
      {historicalOpen ? (
        <section className="ba-finance-history-context">
          <WorkspacePickerTrail back={{label:"Finance",onClick:()=>setHistoricalOpen(false)}} context="Historical review"/>
          <FinanceHistoricalReviewWorkspace />
        </section>
      ) : view === "incomes" ? (
        <Incomes />
      ) : view === "expenses" ? (
        <Expenses />
      ) : view === "audit" ? (
        <FinanceAuditWorkspace />
      ) : (
        <TermFeesRequirements key={view} mode={view} />
      )}
    </div>
  );
}

