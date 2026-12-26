-- Add the Phase 5 certificate registry. Run against the existing Schools database.
-- No changes to existing subscription, entitlement, user, school, sync or billing tables.
-- Deliberately one transaction: any failure rolls back this entire migration.
BEGIN;
CREATE TABLE "SchoolCertificateTemplate" (
 "id" TEXT NOT NULL, "accountId" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "branchId" TEXT NOT NULL,
 "design" JSONB NOT NULL, "name" TEXT NOT NULL, "createdBy" TEXT NOT NULL,
 "updatedAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SchoolCertificateTemplate_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SchoolCertificateBatch" (
 "id" TEXT NOT NULL, "accountId" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "branchId" TEXT NOT NULL,
 "requestId" TEXT NOT NULL, "requestHash" TEXT NOT NULL, "templateName" TEXT NOT NULL, "design" JSONB NOT NULL,
 "schoolName" TEXT NOT NULL, "branchName" TEXT NOT NULL, "award" TEXT NOT NULL, "awardDate" TEXT NOT NULL,
 "issuedBy" TEXT NOT NULL, "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "SchoolCertificateBatch_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SchoolCertificate" (
 "id" TEXT NOT NULL, "batchId" TEXT NOT NULL, "accountId" TEXT NOT NULL, "schoolId" TEXT NOT NULL, "branchId" TEXT NOT NULL,
 "recipientType" TEXT NOT NULL, "recipientId" TEXT, "recipientName" TEXT NOT NULL, "admissionNumber" TEXT, "className" TEXT,
 "certificateNumber" TEXT NOT NULL, "publicToken" TEXT NOT NULL, "showNamePublicly" BOOLEAN NOT NULL DEFAULT false,
 "status" TEXT NOT NULL DEFAULT 'active', "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "revokedAt" TIMESTAMP(3), "revokedBy" TEXT, "revocationReason" TEXT,
 CONSTRAINT "SchoolCertificate_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "SchoolCertificate_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SchoolCertificateBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SchoolCertificateTemplate_accountId_schoolId_branchId_updat_idx" ON "SchoolCertificateTemplate"("accountId", "schoolId", "branchId", "updatedAt");
CREATE UNIQUE INDEX "SchoolCertificateBatch_accountId_schoolId_branchId_requestI_key" ON "SchoolCertificateBatch"("accountId", "schoolId", "branchId", "requestId");
CREATE INDEX "SchoolCertificateBatch_accountId_schoolId_branchId_issuedAt_idx" ON "SchoolCertificateBatch"("accountId", "schoolId", "branchId", "issuedAt");
CREATE UNIQUE INDEX "SchoolCertificate_certificateNumber_key" ON "SchoolCertificate"("certificateNumber");
CREATE UNIQUE INDEX "SchoolCertificate_publicToken_key" ON "SchoolCertificate"("publicToken");
CREATE INDEX "SchoolCertificate_accountId_schoolId_branchId_issuedAt_idx" ON "SchoolCertificate"("accountId", "schoolId", "branchId", "issuedAt");
CREATE INDEX "SchoolCertificate_accountId_schoolId_branchId_status_idx" ON "SchoolCertificate"("accountId", "schoolId", "branchId", "status");
CREATE INDEX "SchoolCertificate_batchId_idx" ON "SchoolCertificate"("batchId");
-- Access via Nest/Prisma only; do not expose records to Supabase anonymous REST clients.
ALTER TABLE "SchoolCertificateTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SchoolCertificateBatch" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SchoolCertificate" ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
  REVOKE ALL ON "SchoolCertificateTemplate","SchoolCertificateBatch","SchoolCertificate" FROM anon;
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
  REVOKE ALL ON "SchoolCertificateTemplate","SchoolCertificateBatch","SchoolCertificate" FROM authenticated;
 END IF;
END $$;
COMMIT;
