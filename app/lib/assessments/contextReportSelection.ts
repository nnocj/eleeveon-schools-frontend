/** Selection only: never changes assessment scores, grading rules or legacy report filters. */
import type { Row } from "./contextScoreEntry";
import type { Scope } from "../sync/financeAssessmentOutbox";

export type ReportChoice = { context: Row; classId: string };
export type AssessmentOption = { id: string; name: string; periodId: string; classIds: string[] };
export const CONTINUOUS_ASSESSMENT = "";

export function assessmentOptions(choices: readonly ReportChoice[]): AssessmentOption[] {
  const options = new Map<string, AssessmentOption>();
  const conflicts = new Set<string>();
  for (const { context, classId } of choices) {
    const id = typeof context.id === "string" ? context.id : "";
    const name = typeof context.name === "string" ? context.name : "";
    const periodId = typeof context.academicPeriodId === "string" ? context.academicPeriodId : "";
    if (!id || !name || !periodId || !classId) continue;
    let option = options.get(id);
    if (option && (option.periodId !== periodId || option.name !== name)) {
      conflicts.add(id);
      continue;
    }
    if (!option) {
      option = { id, name, periodId, classIds: [] };
      options.set(id, option);
    }
    if (!option.classIds.includes(classId)) option.classIds.push(classId);
  }
  return [...options.values()].filter(option => !conflicts.has(option.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.periodId.localeCompare(b.periodId) || a.id.localeCompare(b.id));
}

/** A previously selected but no longer authorized value never silently
 * changes to another candidate or class. Defaults are for a new selection. */
export function resolveReportSelection(
  allowed: readonly string[], selected: string, preferred?: string
): string {
  if (selected) return allowed.includes(selected) ? selected : "";
  return preferred && allowed.includes(preferred) ? preferred : allowed[0] ?? "";
}
export function sameReportScope(
  expected: Pick<Scope, "accountId" | "schoolId" | "branchId" | "membershipId"> & { role: string },
  received: Pick<Scope, "accountId" | "schoolId" | "branchId" | "membershipId"> & { role: string }
): boolean {
  return expected.accountId === received.accountId && expected.schoolId === received.schoolId &&
    expected.branchId === received.branchId && expected.membershipId === received.membershipId &&
    expected.role === received.role;
}
