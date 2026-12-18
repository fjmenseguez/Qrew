-- AlterEnum
ALTER TYPE "IntegrationProvider" ADD VALUE 'TARGET_RECRUIT';

-- AlterTable
ALTER TABLE "candidates" ADD COLUMN "external_id" TEXT;
ALTER TABLE "jobs" ADD COLUMN "external_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "candidates_organization_id_external_id_key" ON "candidates"("organization_id", "external_id");
CREATE UNIQUE INDEX "jobs_organization_id_external_id_key" ON "jobs"("organization_id", "external_id");
