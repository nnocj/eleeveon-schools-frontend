import { assertNoUnmappedFinanceAssessmentStores } from "./financeAssessmentRecoveryCompatibility";
import { BASELINE_QUEUE, BASELINE_RECEIPTS, captureSnapshotJournalBaseline } from "./snapshotJournalBaseline";
import { stampMediaChecksums } from "./mediaIntegrity";
import type { SchoolArchive } from "./archive";
import { captureSchoolDatabase } from "./databaseSnapshot";
import { assertDriveSnapshotIsolation } from "./driveIsolation";

// Explicit school-data allowlist. Identity, license, sessions, credentials, billing
// and platform cache are never included in Google Drive school backups.
export const SCHOOL_STORES = new Set([
  "schools", "branches", "academicStructures", "academicPeriods", "organizations",
  "students", "teachers", "parents", "studentParents", "classes", "subjects",
  "programs", "curriculums", "curriculumPathways", "curriculumSubjects",
  "classSubjects", "subjectPrerequisites", "studentCurriculums", "subjectOfferings",
  "assignments", "classTeachers", "studentEnrollments", "assessmentApplicabilities",
  "gradingSystems", "gradingStructures", "gradeRules", "assessmentStructures", "assessmentStructureItems",
  "assessmentComponents", "assessmentEntries", "computedResults", "attendance",
  "teacherAttendance", "reportCards", "reportCardItems", "studentReportSnapshots",
  "studentPromotions", "feeStructures", "payments", "income", "incomes", "expenses",
  "currencies", "schoolCurrencySettings", "studentFeeInvoices",
  "studentFeeInvoiceItems", "studentFeePayments", "staffPayrollProfiles",
  "payrollRuns", "payrollItems", "staffPaymentRecords", "announcements",
  "announcementRecipients", "messageThreads", "messages", "communicationLogs",
  "notificationTemplates", "schoolBranchSettings", "calendarEvents",
  "calendarEventParticipants", "calendarEventReminders", "calendarEventResponses",
  "scheduleTimetables", "scheduleSessions", "scheduleResources", "scheduleConflicts",
  "mediaAssets", "mediaBlobs", "studentAttendanceSummaries", "reportCardTemplates", "reportCardTemplateSettings", "reportCardTemplateAssignments"
]);

// F7.5A: additional Owner snapshot-only stores. Never use this list to grant
// journal mutation or staff projection permissions. Issued credentials and devices
// remain excluded; restoring a visual design does not restore its credentials.
export const ADDITIONAL_SNAPSHOT_STORES = new Set([
  "schedulePeriodTemplates",
  "schedulePeriodTemplateAssignments",
  "schedulePeriodSlots",
  "scheduleSharedBlocks",
  "scheduleSharedBlockGroups",
  "scheduleSharedBlockTeachers",
  "scheduleGroups",
  "scheduleGroupMembers",
  "scheduleTeacherAvailability",
  "scheduleTeacherWorkloadRules",
  "scheduleSubjectRequirements",
  "scheduleRequirementGroups",
  "scheduleRequirementTeachers",
  "scheduleResourceRequirements",
  "scheduleConstraintRules",
  "scheduleSessionGroups",
  "scheduleSessionTeachers",
  "scheduleSessionResources",
  "scheduleGenerationRuns",
  "scheduleDrafts",
  "scheduleDraftSessions",
  "scheduleDraftSessionGroups",
  "scheduleDraftSessionTeachers",
  "scheduleDraftSessionResources",
  "scheduleGenerationIssues",
  "scheduleGenerationSuggestions",
  "scheduleSuggestionRequirements",
  "scheduleSuggestionGroups",
  "scheduleSuggestionTeachers",
  "scheduleSuggestionResources",
  "schedulePublishEvents",
  "scheduleVersionSnapshots",
  "identityCredentialDesignSettings",
]);
export const SNAPSHOT_SCHOOL_STORES = new Set([...SCHOOL_STORES, ...ADDITIONAL_SNAPSHOT_STORES]);

/**
 * A deliberately conservative export: a school record MUST carry the verified
 * accountId. Rows without one cannot be safely attributed to a tenant and
 * block the backup rather than being silently lost or leaked.
 *
 * This is NOT a restore implementation and is NOT live multi-device sync.
 */
export async function captureAccountScopedSchoolBackup(
  databaseName: string,
  verifiedAccountId: string,
  managed = false
): Promise<SchoolArchive> {
  if (!verifiedAccountId || !/^[\w.:-]{1,160}$/.test(verifiedAccountId)) {
    throw new Error("A verified account identity is required before backup.");
  }
  const selection = new Set(SNAPSHOT_SCHOOL_STORES);
  if (managed) { selection.add(BASELINE_QUEUE); selection.add(BASELINE_RECEIPTS); }
  const excludedPopulated: string[] = [];
  const source = await captureSchoolDatabase(databaseName, verifiedAccountId, { selection, excludedPopulated });
  // Never certify a partial backup as safe if dedicated records were omitted.
  assertNoUnmappedFinanceAssessmentStores(excludedPopulated);
  const schoolTables = source.tables.filter(table => SNAPSHOT_SCHOOL_STORES.has(table.name));
  if (!schoolTables.length) throw new Error("No recognized school-data stores exist in this database.");

  const snapshot: SchoolArchive = {
    ...source,
    tables: schoolTables,
    ...(managed ? {journalBaseline:captureSnapshotJournalBaseline(source,verifiedAccountId)} : {}),
    notes: [
      "Account-bound school-data-only encrypted backup; platform, live credentials and security stores excluded",
      "Not a full IndexedDB backup; excluded populated stores: " + (excludedPopulated.join(", ") || "none"),
      "External server-only media not included"
    ]
  };
  assertDriveSnapshotIsolation(snapshot, verifiedAccountId);
  const recordCount = schoolTables.reduce((n, t) => n + t.rows.length, 0);
  if (!recordCount) throw new Error("No account-bound school records available to back up.");
  const media = await stampMediaChecksums(snapshot);
  if (media.missing || media.unverified) snapshot.notes.push(`Media coverage: ${media.missing} missing local blobs; ${media.unverified} unverified assets. External files are not recovered by this backup.`);
  return snapshot;
}
