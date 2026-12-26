-- Phase 7: new private Hub resource registry and class template assignments only.
-- Apply once after Phase 5 and Phase 6. Existing school/subscription/sync tables are untouched.
BEGIN;
-- Repair only a missing tutorial catalogue; retain any existing rows.
CREATE TABLE IF NOT EXISTS "eleeveon_help_tutorial" (
 "id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "category" TEXT NOT NULL,
 "instructions" TEXT NOT NULL DEFAULT '', "video" TEXT NOT NULL DEFAULT '',
 "roles" JSONB NOT NULL DEFAULT '[]'::jsonb, "published" BOOLEAN NOT NULL DEFAULT false
);
ALTER TABLE "eleeveon_help_tutorial" ENABLE ROW LEVEL SECURITY;
CREATE TABLE "SupportHelpResource" (
 "id" TEXT NOT NULL, "tutorialId" TEXT NOT NULL, "name" TEXT NOT NULL,
 "mimeType" TEXT NOT NULL, "sizeBytes" INTEGER NOT NULL, "storageKey" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'pending', "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "SupportHelpResource_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SupportHelpResource_storageKey_key" ON "SupportHelpResource"("storageKey");
CREATE INDEX "SupportHelpResource_tutorialId_status_idx" ON "SupportHelpResource"("tutorialId","status");
CREATE TABLE "SchoolAcademicTemplateAssignment" (
 "id" TEXT NOT NULL, "accountId" TEXT NOT NULL, "schoolId" TEXT NOT NULL,
 "branchId" TEXT NOT NULL, "classId" TEXT NOT NULL, "kind" TEXT NOT NULL,
 "templateId" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "SchoolAcademicTemplateAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SchoolAcademicTemplateAssignment_accountId_schoolId_branch_key" ON "SchoolAcademicTemplateAssignment"("accountId","schoolId","branchId","classId","kind");
CREATE INDEX "SchoolAcademicTemplateAssignment_accountId_schoolId_branch_idx" ON "SchoolAcademicTemplateAssignment"("accountId","schoolId","branchId","kind");
ALTER TABLE "SupportHelpResource" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SchoolAcademicTemplateAssignment" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
  REVOKE ALL ON "eleeveon_help_tutorial","SupportHelpResource","SchoolAcademicTemplateAssignment" FROM anon;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
  REVOKE ALL ON "eleeveon_help_tutorial","SupportHelpResource","SchoolAcademicTemplateAssignment" FROM authenticated;
 END IF;
END $$;
COMMIT;
