-- Phase 6: create a private branch-published template catalogue.
-- Run once after Phase 5 migration, or integrate this additive SQL into the existing migration workflow.
BEGIN;
CREATE TABLE "SchoolAcademicTemplate" (
 "id" TEXT NOT NULL, "accountId" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "branchId" TEXT NOT NULL,
 "designId" TEXT NOT NULL, "kind" TEXT NOT NULL, "name" TEXT NOT NULL, "design" JSONB NOT NULL,
 "archived" BOOLEAN NOT NULL DEFAULT false, "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "SchoolAcademicTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SchoolAcademicTemplate_accountId_schoolId_branchId_designId_key" ON "SchoolAcademicTemplate"("accountId","schoolId","branchId","designId");
CREATE INDEX "SchoolAcademicTemplate_accountId_schoolId_branchId_kind_arc_idx" ON "SchoolAcademicTemplate"("accountId","schoolId","branchId","kind","archived","updatedAt");
ALTER TABLE "SchoolAcademicTemplate" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN REVOKE ALL ON "SchoolAcademicTemplate" FROM anon; END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN REVOKE ALL ON "SchoolAcademicTemplate" FROM authenticated; END IF;
END $$;
COMMIT;
