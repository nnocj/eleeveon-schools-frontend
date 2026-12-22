"use client";

/**
 * reports/components/ClassBroadSheet.tsx
 * ---------------------------------------------------------
 * CLASS BROADSHEET — COMPATIBILITY WRAPPER
 * ---------------------------------------------------------
 *
 * Keeps the existing ClassBroadSheet public API intact while delegating
 * rendering, template resolution, preview controls and print behavior to
 * the shared BroadsheetCard router.
 */

import React from "react";
import AcademicDesignPreview from "../../../../components/templates/AcademicDesignPreview";

import BroadsheetCard from "./BroadsheetCard";

import type {
  ComputedClassBroadsheet,
  ReportHeaderData,
} from "../engine/report-types";

import type {
  BroadsheetTemplateDefinition,
  BroadsheetTemplateRecord,
  BroadsheetTemplateSettings,
} from "../broadsheet-templates";

export type ClassBroadSheetProps = {
  broadsheet?: ComputedClassBroadsheet | null;
  header: ReportHeaderData;

  template?: BroadsheetTemplateRecord | BroadsheetTemplateDefinition | null;
  settings?: BroadsheetTemplateSettings | null;

  compact?: boolean;
  showWatermark?: boolean;
  pageBreakAfter?: boolean;
  mobilePreview?: boolean;
  generatedAt?: string | number | Date;
  pageNumber?: number;
  totalPages?: number;

  className?: string;
  emptyMessage?: string;
};

export default function ClassBroadSheet({
  broadsheet,
  header,
  template,
  settings,
  compact = false,
  showWatermark = true,
  pageBreakAfter = true,
  mobilePreview = true,
  generatedAt,
  pageNumber,
  totalPages,
  className,
  emptyMessage,
}: ClassBroadSheetProps) {
  const original = (
    <BroadsheetCard
      kind="class"
      dataset={broadsheet}
      header={header}
      template={template}
      settings={settings}
      compact={compact}
      showWatermark={showWatermark}
      pageBreakAfter={pageBreakAfter}
      mobilePreview={mobilePreview}
      generatedAt={generatedAt}
      pageNumber={pageNumber}
      totalPages={totalPages}
      className={className}
      emptyMessage={emptyMessage}
    />
  );
  if (!broadsheet) return original;
  return <AcademicDesignPreview kind="Class broadsheet" data={{fields:{"School name":header.branding.schoolName,Class:broadsheet.className,Average:broadsheet.classAverage},images:{"School logo":header.branding.resolvedLogoUrl},rows:broadsheet.students.map(x=>({student:x.studentName,"admission number":x.admissionNumber,total:x.total,average:x.average,position:x.position,...Object.fromEntries(x.subjects.map(s=>[s.subjectName.toLowerCase(),s.percentage]))}))}}>{original}</AcademicDesignPreview>;
}
